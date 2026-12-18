import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,cp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {createServer as httpsServer} from 'node:https';
import {createServer as httpServer,request as proxyRequest} from 'node:http';
import {createServer as netServer} from 'node:net';
import {once} from 'node:events';
import {createHash,createHmac} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {allowedCommercialRoute} from '../goja/gateway-policy.mjs';
import {rssMiB,stats} from '../bench/measure.mjs';

const binary=process.env.PB_COMMERCE_BINARY||process.env.PB_BINARY;
const org='11111111-1111-4111-8111-111111111111';
const orgB='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const user='22222222-2222-4222-8222-222222222222';
const userB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const session='33333333-3333-4333-8333-333333333333';
const conversation='44444444-4444-4444-8444-444444444444';
const contact='55555555-5555-4555-8555-555555555555';
const canonical='66666666-6666-4666-8666-666666666666';
const instance='77777777-7777-4777-8777-777777777777';
const secret='synthetic-authority-only';
const sign=s=>createHmac('sha256',secret).update(s).digest('base64url');
const jwt=(sub,exp=Math.floor(Date.now()/1000)+1200)=>{
  const body=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({
    sub,iss:'https://synthetic.example.test/auth/v1',aud:'authenticated',role:'authenticated',
    session_id:session,exp
  })).toString('base64url')].join('.');
  return body+'.'+sign(body);
};
const token=jwt(user),tokenB=jwt(userB);
function verify(t){
  try{
    const parts=t.split('.'),body=parts.slice(0,2).join('.');
    const c=JSON.parse(Buffer.from(parts[1],'base64url').toString());
    return parts.length===3&&sign(body)===parts[2]&&c.iss==='https://synthetic.example.test/auth/v1'&&
      c.aud==='authenticated'&&c.role==='authenticated'&&c.session_id===session&&c.exp>Date.now()/1000&&
      [user,userB].includes(c.sub)?c:null;
  }catch{return null;}
}
async function port(){
  const s=netServer();s.listen(0,'127.0.0.1');await once(s,'listening');
  const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
async function ready(url){
  for(let i=0;i<100;i++){
    try{if((await fetch(url+'/api/health',{signal:AbortSignal.timeout(500)})).ok)return;}catch{}
    await new Promise(r=>setTimeout(r,100));
  }
  throw Error('PocketBase startup failed');
}
function cpuTicks(pid){
  try{
    const s=readFileSync('/proc/'+pid+'/stat','utf8').trim();
    const a=s.slice(s.lastIndexOf(')')+2).split(' ');return Number(a[11])+Number(a[12]);
  }catch{return null;}
}
test('Goja commercial contracts, scoped access, gateway and measured read workload',
  {skip:!binary,timeout:90000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'commercial-goja-'));
  const hooks=join(dir,'hooks'),migrations=join(dir,'migrations');
  await mkdir(hooks);await mkdir(migrations);
  let pb,authority,gateway,bff;
  let revoked=false,permitted=true,role='admin',calls=0;
  try{
    const crt=join(dir,'cert.pem'),key=join(dir,'key.pem');
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
      '-keyout',key,'-out',crt,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
    authority=httpsServer({key:await readFile(key),cert:await readFile(crt)},(req,res)=>{
      calls++;
      const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
      const t=req.headers.authorization;
      const claims=verify(String(t||'').replace(/^Bearer /,''));
      if(!claims)return send(401,{});
      const second=claims.sub===userB,u=second?userB:user,o=second?orgB:org;
      const url=new URL(req.url,'https://localhost');
      if(url.pathname==='/rest/v1/rpc/commercial_access_context'&&req.method==='POST')
        return send(200,revoked?null:{userId:u,orgId:o,sessionId:session,roles:[role]});
      if(url.pathname==='/rest/v1/conversations')
        return send(200,!second&&url.searchParams.get('id')==='eq.'+conversation?[{id:conversation,contact_id:contact,instance_id:instance}]:[]);
      if(url.pathname==='/rest/v1/user_instance_permissions')
        return send(200,permitted&&!second?[{user_id:u,instance_id:instance,organization_id:o}]:[]);
      if(url.pathname==='/rest/v1/whatsapp_contacts'){
        const id=url.searchParams.get('id')?.slice(3);
        return send(200,id===contact?[{id:contact,instance_id:instance,merged_into:canonical,is_canonical:false}]:
          id===canonical?[{id:canonical,instance_id:instance,merged_into:null,is_canonical:true}]:[]);
      }
      return send(404,{});
    });
    authority.listen(0,'127.0.0.1');await once(authority,'listening');
    const authOrigin='https://127.0.0.1:'+authority.address().port;
    await cp(new URL('../pocketbase/001_commercial_schema.js',import.meta.url),join(migrations,'001_commercial_schema.js'));
    await cp(new URL('../goja/commercial.pb.js',import.meta.url),join(hooks,'commercial.pb.js'));
    await cp(new URL('../goja/commercial-lib.js',import.meta.url),join(hooks,'commercial-lib.js'));
    const flags=['--dir='+join(dir,'data'),'--migrationsDir='+migrations,'--hooksDir='+hooks,'--automigrate=false'];
    execFileSync(binary,['migrate','up',...flags],{stdio:'pipe',timeout:10000});
    execFileSync(binary,['superuser','create','local@example.test','synthetic-only-password-123',...flags],{stdio:'pipe',timeout:10000});
    const p=await port(),origin='http://127.0.0.1:'+p;
    pb=spawn(binary,['serve','--http=127.0.0.1:'+p,...flags],{stdio:'ignore',
      env:{...process.env,COMMERCIAL_SUPABASE_ORIGIN:authOrigin,COMMERCIAL_SUPABASE_PUBLISHABLE_KEY:'synthetic',SSL_CERT_FILE:crt}});
    await ready(origin);
    // Real local proxy exercising the same allowlist. It is not the deployed gateway.
    gateway=httpServer((req,res)=>{
      if(!allowedCommercialRoute(req.method,req.url)){res.writeHead(404).end();return;}
      const upstream=proxyRequest(origin+req.url,{method:req.method,headers:req.headers},r=>{
        res.writeHead(r.statusCode,r.headers);r.pipe(res);
      });
      upstream.on('error',()=>{if(!res.headersSent)res.writeHead(503);res.end();});req.pipe(upstream);
    });
    gateway.listen(0,'127.0.0.1');await once(gateway,'listening');
    const base='http://127.0.0.1:'+gateway.address().port;
    const path='/api/commercial/v1/';
    const call=(method,route,body,key,tk=token)=>fetch(base+path+route,{method,headers:{
      ...(tk?{Authorization:'Bearer '+tk}:{}),...(body?{'Content-Type':'application/json'}:{}),
      ...(key?{'Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{})});
    const create=async(kind,body,key,tk=token)=>{
      const r=await call('POST',kind,body,key,tk);
      assert.equal(r.status,201,kind+': '+await r.clone().text());return r.json();
    };
    assert.equal((await call('GET','categories',null,null,null)).status,401);
    assert.equal((await call('GET','categories',null,null,jwt(user,1))).status,401);
    assert.equal((await call('GET','categories',null,null,token.slice(0,-4)+'fake')).status,401);
    assert.equal((await fetch(base+'/api/collections/commercial_quotes/records')).status,404);
    assert.equal((await fetch(base+'/_/')).status,404);
    assert.equal((await fetch(base+'/api/collections/_superusers/auth-with-password',{method:'POST'})).status,404);
    const category=await create('categories',{name:'Livro'},'cat');
    const item=await create('items',{name:'Impresso',categoryId:category.id,unit:'un',priceMode:'fixed_price',priceCents:1234},'item');
    const tpl=await create('templates',{templateKey:'livro',version:1,name:'Livro',categoryId:category.id,
      fields:[{key:'titulo',label:'Título',type:'text',required:true}]},'tpl');
    const op=await create('opportunities',{title:'Livro',contactId:canonical,conversationId:conversation},'op');
    const quote=await create('quotes',{opportunityId:op.id},'quote');
    const rev=await create('revisions',{quoteId:quote.id,revisionNo:1,templateId:tpl.id,
      answers:{titulo:'Livro'},items:[{itemId:item.id,quantity:3}]},'rev');
    assert.equal(rev.data.totalCents,3702);assert.equal(rev.data.items[0].unitPriceCents,1234);
    const manual=await create('items',{name:'Manual',categoryId:category.id,unit:'un',priceMode:'manual_review'},'manual');
    const pod=await create('items',{name:'POD',categoryId:category.id,unit:'un',priceMode:'pod_engine'},'pod');
    const revisionInput={quoteId:quote.id,revisionNo:2,templateId:tpl.id,answers:{titulo:'Livro'}};
    role='comercial';
    assert.equal((await call('POST','revisions',{...revisionInput,items:[{itemId:manual.id,quantity:1,reviewedPriceCents:100}]},'manual-denied')).status,403);
    assert.equal((await call('POST','revisions',{...revisionInput,items:[{itemId:pod.id,quantity:1}]},'pod-denied')).status,409);
    role='admin';
    const read=await call('GET','revisions/'+rev.id);
    assert.deepEqual((await read.json()).data,rev.data);
    const pdf=await call('GET','revisions/'+rev.id+'/pdf');
    assert.equal(pdf.status,200);assert.match(pdf.headers.get('content-type'),/application\/pdf/);
    assert.match(await pdf.text(),/^%PDF-1\.4/);
    assert.equal((await call('GET','quotes/'+quote.id,null,null,tokenB)).status,404);
    assert.equal((await call('POST','opportunities',{title:'X',contactId:contact,conversationId:conversation},'bad')).status,403);
    permitted=false;
    assert.equal((await call('GET','quotes/'+quote.id)).status,404);
    assert.equal((await call('POST','opportunities',{title:'X',contactId:canonical,conversationId:conversation},'bad2')).status,403);
    permitted=true;role='comercial';
    assert.equal((await call('POST','categories',{name:'Denied'},'deny')).status,403);
    role='admin';revoked=true;
    assert.equal((await call('GET','categories')).status,403);
    revoked=false;
    const writes=await Promise.all(Array.from({length:5},()=>create('categories',{name:'Concurrent'},'concurrent')));
    assert.equal(new Set(writes.map(x=>x.id)).size,1);
    assert.equal((await call('POST','categories',{name:'Different'},'concurrent')).status,409);
    assert.equal((await call('POST','revisions',{quoteId:quote.id,revisionNo:1,templateId:tpl.id,
      answers:{titulo:'Livro'},items:[{itemId:item.id,quantity:1}]},'duplicate-revision')).status,409);
    // Simulate partial chat failure by creating the first idempotent step.
    const digest=s=>createHash('sha256').update([org,user,conversation,'chat-key',s].join(':')).digest('hex');
    const partial=await create('opportunities',{title:'Chat',contactId:canonical,conversationId:conversation},digest('opportunity'));
    const chat=await call('POST','conversations/'+conversation+'/quote-drafts',{title:'Chat'},'chat-key');
    assert.equal(chat.status,201,await chat.clone().text());
    assert.equal((await chat.json()).opportunityId,partial.id);

    const adminAuth=await fetch(origin+'/api/collections/_superusers/auth-with-password',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({identity:'local@example.test',password:'synthetic-only-password-123'})});
    assert.equal(adminAuth.status,200);const superToken=(await adminAuth.json()).token;
    const serviceCreate=await fetch(origin+'/api/collections/commercial_services/records',{method:'POST',
      headers:{Authorization:superToken,'Content-Type':'application/json'},body:JSON.stringify({
      email:'svc@example.test',password:'synthetic-service-password-123',passwordConfirm:'synthetic-service-password-123',
      verified:true,organization_id:org})});
    assert.equal(serviceCreate.status,200,await serviceCreate.clone().text());
    const serviceRecord=await serviceCreate.json();
    const serviceAuth=await fetch(origin+'/api/collections/commercial_services/auth-with-password',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({identity:'svc@example.test',password:'synthetic-service-password-123'})});
    assert.equal(serviceAuth.status,200);const serviceToken=(await serviceAuth.json()).token;
    const bp=await port(),bffOrigin='http://127.0.0.1:'+bp;
    bff=spawn(process.execPath,[new URL('../bench/bff-child.mjs',import.meta.url).pathname],{
      stdio:['ignore','ignore','ignore','ipc'],env:{PATH:process.env.PATH,HOME:dir,NODE_EXTRA_CA_CERTS:crt}});
    const startup=new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('BFF startup timeout')),5000);
      bff.once('message',m=>{clearTimeout(timer);m.kind==='ready'?resolve():reject(Error('BFF startup failed'));});
      bff.once('exit',()=>{clearTimeout(timer);reject(Error('BFF exited'));});
    });
    bff.send({kind:'synthetic_start',port:bp,pocketOrigin:origin,authorityOrigin:authOrigin,token,serviceToken,
      serviceCollectionId:serviceRecord.collectionId,org,user,session});
    await startup;
    const runs=[];let baseline;
    const tickHz=Number(execFileSync('getconf',['CLK_TCK'],{encoding:'utf8'}).trim());
    for(const variant of ['A-BFF','B-Goja']){
      if(variant==='B-Goja'){
        bff.disconnect();await once(bff,'exit');
      }
      for(const concurrency of [1,3,5]){
        const timings=[],before=cpuTicks(pb.pid),nodeBefore=variant==='A-BFF'?cpuTicks(bff.pid):null;
        let peakPb=0,peakNode=0;
        const sample=()=>{
          peakPb=Math.max(peakPb,rssMiB(pb.pid)||0);
          if(variant==='A-BFF')peakNode=Math.max(peakNode,rssMiB(bff.pid)||0);
        };
        const timer=setInterval(sample,10);
        const work=async()=>{
          const start=performance.now();
          const r=variant==='A-BFF'?await fetch(bffOrigin+path+'categories?page=1&limit=20',{
            headers:{Authorization:'Bearer '+token}}):await call('GET','categories?page=1&limit=20');
          assert.equal(r.status,200,await r.clone().text());
          const data=await r.json();const row=data.items.find(x=>x.id===category.id);assert.ok(row);
          if(!baseline)baseline=row;else assert.deepEqual(row,baseline,'A/B category DTO parity');
          timings.push(performance.now()-start);sample();
        };
        try{
          await work();timings.length=0;
          const begin=performance.now();
          for(let i=0;i<30;i+=concurrency)await Promise.all(Array.from({length:Math.min(concurrency,30-i)},work));
          const elapsed=performance.now()-begin,after=cpuTicks(pb.pid);
          runs.push({variant,concurrency,requests:30,latency:stats(timings),elapsedMs:+elapsed.toFixed(2),
            peakPbRssMiB:peakPb,peakBffRssMiB:variant==='A-BFF'?peakNode:null,
            pbCpuTicks:before===null||after===null?null:after-before,
            bffCpuTicks:variant==='A-BFF'&&nodeBefore!==null?cpuTicks(bff.pid)-nodeBefore:null});
        }finally{clearInterval(timer);}
      }
    }
    // Consistent native data-directory recovery on the disposable instance only.
    const stopped=once(pb,'exit');pb.kill('SIGTERM');await stopped;
    const restored=join(dir,'restored-data'),startRestore=performance.now();
    await cp(join(dir,'data'),restored,{recursive:true});
    await cp(new URL('../goja/002_lock_native_api.js',import.meta.url),join(migrations,'002_lock_native_api.js'));
    const restoreFlags=flags.map(x=>x.startsWith('--dir=')?'--dir='+restored:x);
    execFileSync(binary,['migrate','up',...restoreFlags],{stdio:'pipe',timeout:10000});
    const integrity=execFileSync('python3',['-c',
      "import sqlite3,sys; c=sqlite3.connect('file:'+sys.argv[1]+'?mode=ro',uri=True); print(c.execute('pragma integrity_check').fetchone()[0]); c.close()",
      join(restored,'data.db')],{encoding:'utf8'}).trim();
    assert.equal(integrity,'ok');
    pb=spawn(binary,['serve','--http=127.0.0.1:'+p,...flags.map(x=>x.startsWith('--dir=')?'--dir='+restored:x)],{
      stdio:'ignore',env:{...process.env,COMMERCIAL_SUPABASE_ORIGIN:authOrigin,
        COMMERCIAL_SUPABASE_PUBLISHABLE_KEY:'synthetic',SSL_CERT_FILE:crt}});
    await ready(origin);
    const native=await fetch(origin+'/api/collections/commercial_revisions/records');
    assert.equal(native.status,403,'native collection locked in Goja candidate');
    const nativeAuth=await fetch(origin+'/api/collections/commercial_services/auth-with-password',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({identity:'svc@example.test',password:'synthetic-service-password-123'})});
    assert.ok(nativeAuth.status>=400&&nativeAuth.status<500,'technical password login disabled for Goja');
    const recovered=await call('GET','revisions/'+rev.id);
    assert.equal(recovered.status,200);
    assert.deepEqual((await recovered.json()).data,rev.data);
    const restoreMs=+(performance.now()-startRestore).toFixed(2);
    console.log('COMMERCIAL_C27_GOJA='+JSON.stringify({runs,tickHz,restoreMs,sqliteIntegrity:integrity,rpcCalls:calls,
      caveat:'Synthetic HTTPS authority and local allowlist proxy; RSS PB only, CPU ticks not percent; no deployed gateway or production sizing.'}));
  }finally{
    if(pb&&pb.exitCode===null){pb.kill('SIGTERM');await Promise.race([once(pb,'exit'),new Promise(r=>setTimeout(r,1000))]);if(pb.exitCode===null)pb.kill('SIGKILL');}
    if(bff&&bff.exitCode===null){bff.kill('SIGTERM');await Promise.race([once(bff,'exit'),new Promise(r=>setTimeout(r,1000))]);}
    if(gateway)await new Promise(r=>gateway.close(r));
    if(authority)await new Promise(r=>authority.close(r));
    await rm(dir,{recursive:true,force:true});
  }
});
