import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {Commercial} from '../src/domain.mjs';
import {PocketRepository} from '../src/pocketbase.mjs';

const binary=process.env.PB_BINARY;
test('PocketBase 0.36 isolated schema, service rules and persistence', {skip:!binary,timeout:60000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'commercial-test-'));
  const migrations=join(dir,'migrations'); await mkdir(migrations);
  await cp(new URL('../pocketbase/001_commercial_schema.js',import.meta.url),join(migrations,'001_commercial_schema.js'));
  const flags=['--dir='+join(dir,'data'),'--migrationsDir='+migrations,'--hooksDir='+join(dir,'hooks'),'--automigrate=false','--dev=false'];
  const password='synthetic-test-password-123';
  let child;
  try {
    execFileSync(binary,['migrate','up',...flags],{stdio:'pipe'});
    execFileSync(binary,['superuser','create','test@example.test',password,...flags],{stdio:'pipe'});
    const socket=createServer(); socket.listen(0,'127.0.0.1'); await once(socket,'listening');
    const port=socket.address().port; await new Promise(r=>socket.close(r));
    child=spawn(binary,['serve','--http=127.0.0.1:'+port,...flags],{stdio:'ignore'});
    const base='http://127.0.0.1:'+port;
    for(let i=0;i<100;i++){
      try { if((await fetch(base+'/api/health')).ok) break; } catch {}
      await new Promise(r=>setTimeout(r,100));
    }
    const post=async(path,data,token)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',
      ...(token?{Authorization:token}:{})},body:JSON.stringify(data)});
    let r=await post('/api/collections/_superusers/auth-with-password',{identity:'test@example.test',password});
    assert.equal(r.status,200); const superToken=(await r.json()).token;
    r=await post('/api/collections/commercial_services/records',{email:'service@example.test',password,passwordConfirm:password,verified:true,organization_id:'11111111-1111-4111-8111-111111111111'},superToken);
    assert.equal(r.status,200,await r.text());
    r=await post('/api/collections/commercial_services/auth-with-password',{identity:'service@example.test',password});
    assert.equal(r.status,200,await r.clone().text()); const auth=await r.json(); const token=auth.token;
    const anon=await fetch(base+'/api/collections/commercial_categories/records');
    assert.equal((await anon.json()).items.length,0);
    const repo=new PocketRepository({baseUrl:'https://pb.example.test',token:async()=>token,serviceCollectionId:auth.record.collectionId,
      fetchImpl:(url,opts)=>fetch(url.replace('https://pb.example.test',base),opts)});
    const c=new Commercial(repo);
    const ctx={userId:'33333333-3333-4333-8333-333333333333',orgId:'11111111-1111-4111-8111-111111111111',roles:['admin']};
    const unsafe=new PocketRepository({baseUrl:'https://pb.example.test',token:async()=>superToken,
      serviceCollectionId:auth.record.collectionId,fetchImpl:()=>{throw new Error('must not call');}});
    await assert.rejects(unsafe.list('categories',ctx.orgId,1,20),e=>e.status===503);
    const cat=await c.create(ctx,'categories',{name:'Teste'},'cat');
    assert.equal((await c.get(ctx,'categories',cat.id)).data.name,'Teste');
    const concurrent=await Promise.all(Array.from({length:4},()=>c.create(ctx,'categories',{name:'Concorrente'},'concurrent')));
    assert.equal(new Set(concurrent.map(x=>x.id)).size,1);
    assert.equal((await c.create(ctx,'categories',{name:'Teste'},'cat')).id,cat.id);
    assert.deepEqual(await c.list({...ctx,orgId:'22222222-2222-4222-8222-222222222222'},'categories'),[]);
    // The database must reject cross-organization access even without BFF filters.
    const foreign='22222222-2222-4222-8222-222222222222';
    const forged=await post('/api/collections/commercial_categories/records',{
      organization_id:foreign,request_key:'forged',natural_key:'',fingerprint:'a'.repeat(64),
      actor_id:ctx.userId,payload:{name:'forged'}},token);
    assert.equal(forged.status,400);
    const direct=await fetch(base+'/api/collections/commercial_categories/records?filter='+encodeURIComponent('organization_id = "'+foreign+'"'),{headers:{Authorization:token}});
    assert.equal((await direct.json()).items.length,0);
    const authEdit=await fetch(base+'/api/collections/commercial_services/records/'+(await (async()=>{
      const a=await post('/api/collections/commercial_services/auth-with-password',{identity:'service@example.test',password});
      return (await a.json()).record.id;
    })()),{method:'PATCH',headers:{Authorization:token,'Content-Type':'application/json'},body:JSON.stringify({organization_id:foreign})});
    assert.equal(authEdit.status,403);
    const patch=await fetch(base+'/api/collections/commercial_categories/records/'+cat.id,{
      method:'PATCH',headers:{Authorization:token,'Content-Type':'application/json'},body:'{}'});
    assert.equal(patch.status,403);
    await assert.rejects(c.create(ctx,'categories',{name:'Diferente'},'cat'),e=>e.status===409);
  } finally {
    if(child && child.exitCode===null) { child.kill(); await once(child,'exit'); }
    await rm(dir,{recursive:true,force:true});
  }
});
