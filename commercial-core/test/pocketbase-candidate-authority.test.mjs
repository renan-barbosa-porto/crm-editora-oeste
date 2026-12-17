import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,cp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {createServer as tlsServer} from 'node:https';
import {createServer as portServer} from 'node:net';
import {once} from 'node:events';
import {performance} from 'node:perf_hooks';
import {rssMiB} from '../bench/measure.mjs';
import {stats} from '../bench/measure.mjs';
const binary=process.env.PB_BINARY;
const org='11111111-1111-4111-8111-111111111111';
const user='22222222-2222-4222-8222-222222222222';
const session='33333333-3333-4333-8333-333333333333';
const token=['eyJhbGciOiJIUzI1NiJ9',Buffer.from(JSON.stringify({
 sub:user,iss:'https://synthetic.example.test/auth/v1',aud:'authenticated',
 role:'authenticated',session_id:session,exp:Math.floor(Date.now()/1000)+1200
})).toString('base64url'),'synthetic'].join('.');
async function port() {
 const s=portServer();s.listen(0,'127.0.0.1');await once(s,'listening');
 const value=s.address().port;await new Promise(resolve=>s.close(resolve));return value;
}
async function ready(origin) {
 for(let i=0;i<80;i++){
   try{if((await fetch(origin+'/api/health',{signal:AbortSignal.timeout(400)})).ok)return;}catch{}
   await new Promise(r=>setTimeout(r,100));
 }
 throw new Error('Local PocketBase did not start');
}
test('PocketBase Goja candidate positively authorizes scoped synthetic HTTPS authority and revokes immediately',
 {skip:!binary,timeout:60000},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'commercial-goja-positive-'));
 const hooks=join(dir,'hooks'),migrations=join(dir,'migrations');
 await mkdir(hooks);await mkdir(migrations);
 let pb,authority,bff;
 let revoked=false,requests=0,role='comercial';
 try{
  const crt=join(dir,'server.pem'),key=join(dir,'server.key');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1',
    '-keyout',key,'-out',crt,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],
    {stdio:'ignore',timeout:10000});
  authority=tlsServer({key:await readFile(key),cert:await readFile(crt)},(req,res)=>{
    requests++;
    if(req.url!=='/rest/v1/rpc/commercial_access_context'||req.method!=='POST'||
       req.headers.authorization!=='Bearer '+token) {
      res.writeHead(403,{'Content-Type':'application/json'}).end(JSON.stringify({error:'forbidden'}));return;
    }
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(revoked?'null':JSON.stringify({userId:user,orgId:org,sessionId:session,roles:[role]}));
  });
  authority.listen(0,'127.0.0.1');await once(authority,'listening');
  const authOrigin='https://127.0.0.1:'+authority.address().port;
  await cp(new URL('../pocketbase/001_commercial_schema.js',import.meta.url),join(migrations,'001_commercial_schema.js'));
  await cp(new URL('../bench/pocketbase-candidate.pb.js',import.meta.url),join(hooks,'commercial.pb.js'));
  const flags=['--dir='+join(dir,'pb_data'),'--migrationsDir='+migrations,'--hooksDir='+hooks,'--automigrate=false','--dev=false'];
  execFileSync(binary,['migrate','up',...flags],{stdio:'pipe',timeout:10000});
  execFileSync(binary,['superuser','create','local@example.test','only-synthetic-password-123',...flags],{stdio:'pipe',timeout:10000});
  const pbPort=await port(),pbOrigin='http://127.0.0.1:'+pbPort;
  pb=spawn(binary,['serve','--http=127.0.0.1:'+pbPort,...flags],{
    stdio:'ignore',env:{...process.env,COMMERCIAL_SUPABASE_ORIGIN:authOrigin,
      COMMERCIAL_SUPABASE_PUBLISHABLE_KEY:'synthetic-public-key',SSL_CERT_FILE:crt}});
  await ready(pbOrigin);
  const post=async(path,data,auth)=>fetch(pbOrigin+path,{method:'POST',
    headers:{'Content-Type':'application/json',...(auth?{Authorization:auth}:{})},
    body:JSON.stringify(data)});
  let r=await post('/api/collections/_superusers/auth-with-password',
    {identity:'local@example.test',password:'only-synthetic-password-123'});
  assert.equal(r.status,200);const superToken=(await r.json()).token;
  r=await post('/api/collections/commercial_categories/records',{
    organization_id:org,request_key:'sample',fingerprint:'a'.repeat(64),
    actor_id:user,payload:{name:'Livro Sintético'}},superToken);
  assert.equal(r.status,200,await r.clone().text());const id=(await r.json()).id;
  const url=pbOrigin+'/api/commercial-prototype/v1/categories?page=1&limit=20';
  r=await fetch(url,{headers:{Authorization:'Bearer '+token}});
  assert.equal(r.status,200,await r.clone().text());
  const items=(await r.json()).items;assert.equal(items.length,1);assert.equal(items[0].id,id);

  // A/B read-only functional workload: real PocketBase 0.36, the existing
  // Node BFF domain/handler/HTTP path (A), and the Goja candidate (B).
  // Both use a synthetic authority. A synthetic fetch adapter stands in for
  // Supabase's HTTPS gateway and authenticates no real users.
  r=await post('/api/collections/commercial_services/records',{
    email:'service@example.test',password:'service-synthetic-password-123',
    passwordConfirm:'service-synthetic-password-123',verified:true,
    organization_id:org},superToken);
  assert.equal(r.status,200,await r.clone().text());
  const serviceRecord=await r.json();
  r=await post('/api/collections/commercial_services/auth-with-password',
    {identity:'service@example.test',password:'service-synthetic-password-123'});
  assert.equal(r.status,200,await r.clone().text());
  const serviceToken=(await r.json()).token;
  // Execute the BFF in a separate process for RSS attribution. Both A and B
  // use synthetic auth data and the same PocketBase SQLite instance.
  const bffPort=await port(),bffOrigin='http://127.0.0.1:'+bffPort;
  bff=spawn(process.execPath,[new URL('../bench/bff-child.mjs',import.meta.url).pathname],{
    stdio:['ignore','ignore','pipe','ipc'],
    env:{PATH:process.env.PATH||'/usr/bin:/bin',HOME:dir}
  });
  let bffStderr='';
  bff.stderr.on('data',d=>{bffStderr=(bffStderr+d.toString()).slice(-2000);});
  const startup=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('BFF readiness timeout')),5000);
    bff.once('message',m=>{clearTimeout(timer);if(m?.kind==='ready')resolve();else reject(new Error('BFF startup failed: '+bffStderr));});
    bff.once('exit',()=>{clearTimeout(timer);reject(new Error('BFF exited during startup'));});
  });
  bff.send({kind:'synthetic_start',port:bffPort,pocketOrigin:pbOrigin,
    token,serviceToken,serviceCollectionId:serviceRecord.collectionId,org,user,session});
  await startup;
  const runs=[];
  for(const variant of ['A-BFF','B-Goja']) {
    // B must have no BFF process resident at all; stopping it is the
    // difference between measured RSS of the actual topologies.
    if(variant==='B-Goja') {
      bff.disconnect();
      await Promise.race([once(bff,'exit'),new Promise(r=>setTimeout(r,1000))]);
      if(bff.exitCode===null)throw new Error('BFF did not exit; invalid B-only comparison');
    }
    for(const concurrency of [1,3,5]) {
      const endpoint=variant==='A-BFF'
        ? bffOrigin+'/api/commercial/v1/categories?page=1&limit=20'
        : url;
      const timings=[];const n=30;
      const worker=async()=> {
        const t=performance.now();
        const rr=await fetch(endpoint,{headers:{Authorization:'Bearer '+token}});
        assert.equal(rr.status,200,await rr.clone().text());
        const body=await rr.json();
        assert.equal(body.items.length,1);
        assert.equal(body.items[0].id,id);
        timings.push(performance.now()-t);
      };
      await worker();timings.length=0;
      const begin=performance.now();
      for(let k=0;k<n;k+=concurrency)await Promise.all(
        Array.from({length:Math.min(concurrency,n-k)},worker));
      const duration=performance.now()-begin;
      runs.push({variant,concurrency,n,latency:stats(timings),
        throughputRps:+(1000*n/duration).toFixed(2),
        pocketBaseRssMiB:rssMiB(pb.pid),
        nodeBffRssMiB:variant==='A-BFF'?rssMiB(bff.pid):null});
    }
  }
  console.log('COMMERCIAL_C26_AB_READONLY='+JSON.stringify({
    runType:'synthetic_read_only',results:runs,
    caveats:'BFF Node separate and terminated before B; PB and BFF RSS sampled separately but sums can double-count shared pages; benchmark order A then B, synthetic authority, TLS gateway excluded, read only; no production sizing'}));
  // Positive write experiment: catalog management requires current admin
  // grant and must remain idempotent against retries and concurrent requests.
  const write='/api/commercial-prototype/v1/categories';
  const putCategory=(body,key='synthetic-category-key')=>fetch(pbOrigin+write,{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',
      'Idempotency-Key':key},body:JSON.stringify(body)});
  let wr=await putCategory({name:'Brochura'});
  assert.equal(wr.status,403,'commercial-only role cannot manage catalog');
  role='admin';
  wr=await putCategory({name:'Brochura'});
  assert.equal(wr.status,201,'admin may write category; '+(await wr.clone().text()));
  const first=await wr.json();
  wr=await putCategory({name:'Brochura'});
  assert.equal(wr.status,201);assert.equal((await wr.json()).id,first.id);
  wr=await putCategory({name:'Banner'});
  assert.equal(wr.status,409,'conflicting replay must be denied');
  wr=await putCategory({name:'   '},'invalid-category-key');
  assert.equal(wr.status,400,'empty name denied');
  const concurrent=await Promise.all(Array.from({length:5},()=>
    putCategory({name:'Cartão de Visita'},'simultaneous-category-key')));
  assert.ok(concurrent.every(x=>x.status===201),'concurrent replays must agree');
  const ids=await Promise.all(concurrent.map(async x=>(await x.json()).id));
  assert.equal(new Set(ids).size,1,'one record per idempotency key');
  role='comercial';
  revoked=true;
  r=await fetch(url,{headers:{Authorization:'Bearer '+token}});
  assert.equal(r.status,403,'revocation must deny next request');
  wr=await putCategory({name:'Após revogação'},'after-revocation');
  assert.equal(wr.status,403,'revocation must also block catalog writes');
  assert.ok(requests>=2,'RPC must be consulted afresh');
 }finally{
  if(pb&&pb.exitCode===null){pb.kill('SIGTERM');
    await Promise.race([once(pb,'exit'),new Promise(r=>setTimeout(r,800))]);
    if(pb.exitCode===null)pb.kill('SIGKILL');
  }
  if(bff && bff.exitCode===null){bff.disconnect();await Promise.race([once(bff,'exit'),new Promise(r=>setTimeout(r,800))]);if(bff.exitCode===null)bff.kill('SIGKILL');}
  if(authority)await new Promise(resolve=>authority.close(resolve));
  await rm(dir,{recursive:true,force:true});
 }
});
