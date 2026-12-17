// C.2.23 candidate: disposable real GoTrue/PostgREST/RLS with the protected Commercial Goja runner.
// Offline/manual only. Requires explicit binary paths; no operational endpoints or credentials.
// No external URLs, production secrets or remote databases are accepted.
import {spawn,execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,readdirSync,openSync,closeSync,cpSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes,randomUUID} from 'node:crypto';
import {createServer,request as proxyRequest} from 'node:http';
import {createServer as tcpServer} from 'node:net';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {createServer as httpsServer} from 'node:https';
import {performance} from 'node:perf_hooks';
import {SupabaseIdentity} from '../src/identity.mjs';
import {Commercial} from '../src/domain.mjs';
import {PocketRepository} from '../src/pocketbase.mjs';
import {commercialHandler} from '../src/handler.mjs';

const required=['PG_BIN','PG_MODULE','AUTH_BINARY','REST_BINARY','PB_BINARY'];
for(const k of required) if(!process.env[k]) throw new Error('Missing '+k);
const {default:pg}=await import(process.env.PG_MODULE);
const dir=mkdtempSync(join(tmpdir(),'commercial-c23-'));
const children=[],fds=[],checks=[];
for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>{
 for(const c of children)try{c.kill('SIGINT');}catch{}
 process.exit(signal==='SIGINT'?130:143);
});
const safeEnv={PATH:'/usr/bin:/bin',HOME:dir,LANG:'C',TZ:'UTC'};
const started=Date.now(); let peak=0, timer, gateway, tlsGateway, db;
const secret=()=>randomBytes(36).toString('hex');
const jwtSecret=secret(),password=secret().slice(0,32);
const orgA=randomUUID(),orgB=randomUUID(),instanceA=randomUUID(),instanceB=randomUUID();
const contactA=randomUUID(),contactB=randomUUID(),conversationA=randomUUID(),conversationB=randomUUID();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function pocketRequest(port,path,method='GET',headers={},body){
 return new Promise((resolve,reject)=>{
  const req=proxyRequest({hostname:'127.0.0.1',port,path,method,
   headers:{...headers,Host:'commercial.example.test'},timeout:20000},res=>{
    const chunks=[];
    res.on('data',chunk=>chunks.push(chunk));
    res.on('error',reject);
    res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,
      body:Buffer.concat(chunks).toString('utf8')}));
   });
  req.on('timeout',()=>req.destroy(new Error('PocketBase request timeout')));
  req.on('error',reject);
  if(body!==undefined)req.write(body);
  req.end();
 });
}
function check(name){checks.push(name);}
function launch(binary,args,env,name){
 const fd=openSync(join(dir,name+'.log'),'w');fds.push(fd);
 const p=spawn(binary,args,{env,stdio:['ignore',fd,fd]});children.push(p);return p;
}
async function port(){
 const s=tcpServer();s.listen(0,'127.0.0.1');await once(s,'listening');
 const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
async function ready(url,child){
 for(let i=0;i<150;i++){
  if(child?.exitCode!==null && child?.exitCode!==undefined) throw new Error('Process exited before readiness');
  try{const r=await fetch(url,{signal:AbortSignal.timeout(500)});if(r.ok)return;}catch{}
  await sleep(100);
 }
 throw new Error('Readiness timeout');
}
function sample(){
 try{
  const ids=new Set(children.map(c=>c.pid).filter(Boolean)),rows=[];
  for(const name of readdirSync('/proc').filter(x=>/^\d+$/.test(x))){
   try{
    const status=readFileSync('/proc/'+name+'/status','utf8');
    rows.push({pid:+name,ppid:+(/PPid:\s*(\d+)/.exec(status)?.[1]||0),
      rss:+(/VmRSS:\s*(\d+)/.exec(status)?.[1]||0)});
   }catch{}
  }
  for(let changed=true;changed;){changed=false;for(const r of rows)if(ids.has(r.ppid)&&!ids.has(r.pid)){ids.add(r.pid);changed=true;}}
  peak=Math.max(peak,rows.filter(r=>ids.has(r.pid)).reduce((n,r)=>n+r.rss,0));
 }catch{}
}
try{
 const pgPort=await port(),authPort=await port(),restPort=await port(),pbPort=await port();
 gateway=createServer((req,res)=>{
  const path=req.url||'';
  const target=path.startsWith('/auth/v1/')?{port:authPort,path:path.slice('/auth/v1'.length)}:
    path.startsWith('/rest/v1/')?{port:restPort,path:path.slice('/rest/v1'.length)}:null;
  if(!target){res.writeHead(404).end();return;}
  const upstream=proxyRequest({host:'127.0.0.1',port:target.port,path:target.path,method:req.method,headers:req.headers},r=>{
    res.writeHead(r.statusCode,r.headers);r.pipe(res);
  });
  upstream.on('error',()=>{if(!res.headersSent)res.writeHead(503);res.end();});req.pipe(upstream);
 });
 gateway.listen(0,'127.0.0.1');await once(gateway,'listening');
 const gatewayPort=gateway.address().port;
 const cert=join(dir,'cert.pem'),key=join(dir,'key.pem');
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',key,'-out',cert,
   '-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
 tlsGateway=httpsServer({key:readFileSync(key),cert:readFileSync(cert)},(req,res)=>{
   const upstream=proxyRequest({host:'127.0.0.1',port:gatewayPort,path:req.url,method:req.method,headers:req.headers},r=>{
     res.writeHead(r.statusCode,r.headers);r.pipe(res);
   });
   upstream.on('error',()=>{if(!res.headersSent)res.writeHead(503);res.end();});req.pipe(upstream);
 });
 tlsGateway.listen(0,'127.0.0.1');await once(tlsGateway,'listening');
 const origin='https://127.0.0.1:'+tlsGateway.address().port, local='http://127.0.0.1:'+gatewayPort;
 const bin=process.env.PG_BIN;
 execFileSync(join(bin,'initdb'),['-D',join(dir,'pg'),'-A','trust','-U','postgres','--no-locale','-E','UTF8'],{stdio:'ignore',env:safeEnv});
 const pgp=launch(join(bin,'postgres'),['-D',join(dir,'pg'),'-h','127.0.0.1','-p',String(pgPort),'-c','unix_socket_directories='],safeEnv,'postgres');
 sample();timer=setInterval(sample,1000);
 const connect=async()=>{
  for(let i=0;i<100;i++){
   const c=new pg.Client({connectionString:'postgres://postgres@127.0.0.1:'+pgPort+'/postgres'});
   try{await c.connect();return c;}catch{await c.end().catch(()=>{});await sleep(100);}
  }
  throw new Error('Postgres startup failed');
 };
 db=await connect();
 await db.query(`create role anon; create role authenticated; create role service_role bypassrls;
 create role authenticator login noinherit; grant anon,authenticated,service_role to authenticator;
 create role supabase_auth_admin login; grant all on database postgres to supabase_auth_admin;
 create schema auth authorization supabase_auth_admin; create schema extensions;
 create extension pgcrypto with schema extensions; create extension "uuid-ossp" with schema extensions;
 grant usage on schema extensions,public to supabase_auth_admin;
 alter role supabase_auth_admin set search_path=auth,public,extensions;`);
 const authEnv={...safeEnv,GOTRUE_API_HOST:'127.0.0.1',GOTRUE_API_PORT:String(authPort),
  API_EXTERNAL_URL:origin+'/auth/v1',GOTRUE_JWT_ISSUER:origin+'/auth/v1',
  GOTRUE_DB_DRIVER:'postgres',GOTRUE_DB_DATABASE_URL:'postgres://supabase_auth_admin@127.0.0.1:'+pgPort+'/postgres',
  GOTRUE_SITE_URL:'http://127.0.0.1',GOTRUE_JWT_SECRET:jwtSecret,GOTRUE_JWT_AUD:'authenticated',
  GOTRUE_JWT_EXP:'30',GOTRUE_JWT_DEFAULT_GROUP_NAME:'authenticated',GOTRUE_JWT_ADMIN_ROLES:'service_role',GOTRUE_EXTERNAL_EMAIL_ENABLED:'true',GOTRUE_MAILER_AUTOCONFIRM:'true',
  GOTRUE_SESSIONS_INACTIVITY_TIMEOUT:'5s',GOTRUE_DISABLE_SIGNUP:'false'};
 execFileSync(process.env.AUTH_BINARY,['migrate'],{env:authEnv,stdio:'ignore'});
 await db.query(`create or replace function auth.jwt() returns jsonb language sql stable as
  $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
 create or replace function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
 grant usage on schema auth to anon,authenticated;
 create table public.profiles(id uuid primary key references auth.users(id),organization_id uuid,role text,is_active boolean);
 alter table public.profiles enable row level security;
 create policy profile_read on public.profiles for select to authenticated using(id=auth.uid());
 create table public.user_instance_permissions(user_id uuid,instance_id uuid,organization_id uuid);
 alter table public.user_instance_permissions enable row level security;
 create policy permission_read on public.user_instance_permissions for select to authenticated using(user_id=auth.uid());
 create table public.whatsapp_contacts(id uuid primary key,instance_id uuid,merged_into uuid,is_canonical boolean);
 alter table public.whatsapp_contacts enable row level security;
 create policy contact_read on public.whatsapp_contacts for select to authenticated using(exists(
  select 1 from public.user_instance_permissions p where p.user_id=auth.uid() and p.instance_id=whatsapp_contacts.instance_id));
 create table public.conversations(id uuid primary key,contact_id uuid,instance_id uuid);
 alter table public.conversations enable row level security;
 create policy conversation_read on public.conversations for select to authenticated using(exists(
  select 1 from public.user_instance_permissions p where p.user_id=auth.uid() and p.instance_id=conversations.instance_id));
 grant select on public.profiles,public.user_instance_permissions,public.whatsapp_contacts,public.conversations to authenticated;`);
 await db.query(readFileSync(new URL('../supabase-candidate/authority.sql',import.meta.url),'utf8'));
 const auth=launch(process.env.AUTH_BINARY,['serve'],authEnv,'auth');
 await ready('http://127.0.0.1:'+authPort+'/health',auth);
 const rest=launch(process.env.REST_BINARY,[],{...safeEnv,PGRST_DB_URI:'postgres://authenticator@127.0.0.1:'+pgPort+'/postgres',
   PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:jwtSecret,PGRST_JWT_AUD:'authenticated',
   PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:String(restPort)},'rest');
 await ready('http://127.0.0.1:'+restPort+'/',rest);
 const http=async(path,token,data)=>fetch(local+path,{method:'POST',headers:{'Content-Type':'application/json',
   ...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data||{})});
 const signup=async label=>{
  const r=await http('/auth/v1/signup',null,{email:label+'@example.test',password});
  if(!r.ok)throw new Error('Signup failed '+r.status);
  const v=await r.json();if(!v.access_token||!v.user?.id)throw new Error('Signup missing session');
  return {id:v.user.id,token:v.access_token,refresh:v.refresh_token};
 };
 const signin=async label=>{
  const r=await http('/auth/v1/token?grant_type=password',null,{email:label+'@example.test',password});
  if(!r.ok)throw new Error('Sign in failed '+r.status);
  const v=await r.json();
  if(!v.access_token||!v.refresh_token||!v.user?.id)throw new Error('Sign in missing session');
  return {id:v.user.id,token:v.access_token,refresh:v.refresh_token};
 };
 const createdAdmin=await signup('admin-a'),createdSeller=await signup('seller-a'),createdOther=await signup('admin-b');
 const admin=await signin('admin-a'),seller=await signin('seller-a'),other=await signin('admin-b');
 assert.equal(admin.id,createdAdmin.id);assert.equal(seller.id,createdSeller.id);assert.equal(other.id,createdOther.id);
 check('real password login and access/refresh session issued');
 await db.query('insert into public.profiles values ($1,$4,\'admin\',true),($2,$4,\'atendente\',true),($3,$5,\'admin\',true)',
  [admin.id,seller.id,other.id,orgA,orgB]);
 await db.query('insert into public.user_instance_permissions values ($1,$4,$6),($2,$4,$6),($3,$5,$7)',
  [admin.id,seller.id,other.id,instanceA,instanceB,orgA,orgB]);
 await db.query('insert into public.whatsapp_contacts values ($1,$2,null,true),($3,$4,null,true)',[contactA,instanceA,contactB,instanceB]);
 await db.query('insert into public.conversations values ($1,$2,$3),($4,$5,$6)',[conversationA,contactA,instanceA,conversationB,contactB,instanceB]);
 // Only the test transport maps HTTPS to loopback HTTP. Production code retains HTTPS enforcement.
 const localFetch=(url,opts)=>fetch(url.replace(origin,local),opts);
 const identity=new SupabaseIdentity({url:origin,publishableKey:'local-test',fetchImpl:localFetch});
 const rpc=async(name,token,args)=>http('/rest/v1/rpc/'+name,token,args);
 const acl=(await db.query(`select pg_get_userbyid(p.proowner) as owner,p.prosecdef as definer,
   p.proconfig as config,has_function_privilege('anon',p.oid,'execute') as anon_execute,
   has_function_privilege('authenticated',p.oid,'execute') as authenticated_execute
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname='commercial_access_context'`)).rows[0];
 assert.equal(acl.owner,'postgres');assert.equal(acl.definer,true);
 assert.equal(acl.anon_execute,false);assert.equal(acl.authenticated_execute,true);
 assert.ok(acl.config.some(x=>x.startsWith('search_path=')));
 const privateAcl=(await db.query("select has_table_privilege('authenticated','commercial_private.role_grants','select') as readable")).rows[0];
 assert.equal(privateAcl.readable,false);check('RPC ownership, search path and privileges');
 assert.equal((await identity.authenticate(admin.token)).orgId,orgA);
 await assert.rejects(identity.authenticate(seller.token),e=>e.status===403);check('ungranted user denied by real RPC');
 let r=await rpc('commercial_set_grant',admin.token,{p_user_id:seller.id,p_enabled:true});
 assert.equal(r.status,204);
 assert.deepEqual((await identity.authenticate(seller.token)).roles,['comercial']);check('admin grant and commercial access');
 r=await rpc('commercial_set_grant',seller.token,{p_user_id:admin.id,p_enabled:true});
 assert.equal(r.status,403);
 r=await rpc('commercial_set_grant',admin.token,{p_user_id:other.id,p_enabled:true});assert.equal(r.status,403);
 assert.equal(await identity.resolveConversation(await identity.authenticate(admin.token),conversationB),null);
 assert.equal((await identity.authenticate(other.token)).orgId,orgB);check('cross-organization denial and admin-only grants');

 // C2.23: real GoTrue/PostgREST/RLS with guarded PocketBase over a disposable TLS identity endpoint.
 const hooks=join(dir,'hooks'),migrations=join(dir,'migrations'),data=join(dir,'pb-data');
 mkdirSync(hooks);mkdirSync(migrations);
 cpSync(new URL('../goja/commercial.pb.js',import.meta.url),join(hooks,'commercial.pb.js'));
 cpSync(new URL('../goja/commercial-lib.js',import.meta.url),join(hooks,'commercial-lib.js'));
 cpSync(new URL('../pocketbase/001_commercial_schema.js',import.meta.url),join(migrations,'001_commercial_schema.js'));
 cpSync(new URL('../goja/002_lock_native_api.js',import.meta.url),join(migrations,'002_lock_native_api.js'));
 const flags=['--dir='+data,'--migrationsDir='+migrations,'--hooksDir='+hooks,'--automigrate=false'];
 check('guarded PocketBase migration starting');
 execFileSync(process.env.PB_BINARY,['migrate','up',...flags],{stdio:'ignore',env:safeEnv});
 check('guarded PocketBase migration completed');
 const pbp=launch(process.env.PB_BINARY,['serve','--http=127.0.0.1:'+pbPort,...flags],
   {...safeEnv,SSL_CERT_FILE:cert,COMMERCIAL_SUPABASE_ORIGIN:origin,COMMERCIAL_SUPABASE_PUBLISHABLE_KEY:'local-test',COMMERCIAL_INGRESS_HOST:'commercial.example.test',COMMERCIAL_INGRESS_ORIGINS:'https://crm.example.test'},'goja');
 const base='http://127.0.0.1:'+pbPort;
 // Guarded runner deliberately denies the native /api/health endpoint.
 // A valid commercial route without Authorization must answer 401 when ready.
 let protectedReady=false,lastProbeStatus=null;
 for(let i=0;i<150;i++){
   if(pbp.exitCode!==null)throw Error('Guarded PocketBase exited during readiness');
   try{
     const probe=await pocketRequest(pbPort,'/api/commercial/v1/categories');
     lastProbeStatus=probe.status;
     if(probe.status===401){protectedReady=true;break;}
   }catch{}
   await sleep(100);
 }
 assert.ok(protectedReady,'Guarded PocketBase readiness, last HTTP '+lastProbeStatus);
 check('guarded PocketBase listener ready');
 async function call(method,path,token,body,key){
   const response=await pocketRequest(pbPort,'/api/commercial/v1/'+path,method,{
     ...(token?{Authorization:'Bearer '+token}:{}),
     ...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},
     body?JSON.stringify(body):undefined);
   return {status:response.status,headers:response.headers,text:async()=>response.body,
     json:async()=>JSON.parse(response.body)};
 }
 async function create(path,token,body,key){
   const r=await call('POST',path,token,body,key);
   if(r.status!==201)throw Error('Create '+path+' HTTP '+r.status);
   return r.json();
 }
 assert.equal((await call('GET','categories','invalid')).status,401);
 check('guarded PocketBase initial auth probe accepted');
 const cat=await create('categories',admin.token,{name:'Synthetic'},'cat');
 check('guarded PocketBase category creation accepted');
 const item=await create('items',admin.token,{name:'Livro',categoryId:cat.id,unit:'un',priceMode:'fixed_price',priceCents:1234},'item');
 const tpl=await create('templates',admin.token,{name:'Livro',categoryId:cat.id,templateKey:'livro',version:1,fields:[]},'tpl');
 assert.equal((await call('GET','categories',other.token)).status,200);
 assert.equal((await call('GET','categories/'+cat.id,other.token)).status,404);
 assert.equal((await call('POST','categories',seller.token,{name:'Denied'},'denied')).status,403);
 assert.equal((await call('POST','opportunities',seller.token,{title:'Denied',conversationId:conversationB,contactId:contactB},'cross')).status,403);
 const chatPath='conversations/'+conversationA+'/quote-drafts';
 const chats=await Promise.all(Array.from({length:3},()=>create(chatPath,seller.token,{title:'Synthetic'},'chat')));
 assert.equal(new Set(chats.map(x=>x.quoteId)).size,1);
 const timings=[],runs=[];
 function ticks(){
   return children.reduce((sum,c)=>{
     try{const line=readFileSync('/proc/'+c.pid+'/stat','utf8');const a=line.slice(line.lastIndexOf(')')+2).split(' ');
       return sum+Number(a[11])+Number(a[12]);}catch{return sum;}
   },0);
 }
 async function workload(i){
   const t=performance.now();
   const ch=await create(chatPath,seller.token,{title:'Opportunity '+i},'work-'+i);
   const rev=await create('revisions',seller.token,{quoteId:ch.quoteId,revisionNo:1,templateId:tpl.id,
     answers:{},items:[{itemId:item.id,quantity:3}]},'rev-'+i);
   assert.equal(rev.data.totalCents,3702);
   const rev2=await create('revisions',seller.token,{quoteId:ch.quoteId,revisionNo:2,templateId:tpl.id,
     answers:{},items:[{itemId:item.id,quantity:4}]},'rev2-'+i);
   assert.equal(rev2.data.totalCents,4936);
   const pdf=await call('GET','revisions/'+rev2.id+'/pdf',seller.token);
   assert.equal(pdf.status,200);assert.match(await pdf.text(),/^%PDF/);
   const read=await call('GET','quotes/'+ch.quoteId,seller.token);assert.equal(read.status,200);
   timings.push(performance.now()-t);
 }
 for(const concurrency of [1,5,10]){
   timings.length=0;const start=performance.now(),cpu=ticks();
   const sampler=setInterval(sample,50);
   try{
     for(let i=0;i<20;i+=concurrency)
       await Promise.all(Array.from({length:Math.min(concurrency,20-i)},(_,n)=>workload(concurrency*100+i+n)));
     timings.sort((a,b)=>a-b);sample();
     runs.push({concurrency,workloads:20,elapsedMs:Math.round(performance.now()-start),
       p50Ms:Math.round(timings[9]),p95Ms:Math.round(timings[18]),cpuTicks: ticks()-cpu});
   }finally{clearInterval(sampler);}
 }
 await rpc('commercial_set_grant',admin.token,{p_user_id:seller.id,p_enabled:false});
 assert.equal((await call('GET','categories',seller.token)).status,403);
 assert.equal((await pocketRequest(pbPort,'/api/collections/commercial_quotes/records')).status,404);
 assert.equal((await pocketRequest(pbPort,'/_/')).status,404); // Guard blocks native console before PocketBase mux.
 sample();timings.sort((a,b)=>a-b);
 console.log('COMMERCIAL_C28_REAL_AUTH='+JSON.stringify({result:'PASS',checks,runs,
   sampledPeakRssMiB:Math.round(peak/1024),versions:{auth:'2.199.0',postgrest:'14.18',postgres:'17.6',pocketbase:'0.36.0'}}));
}catch(e){
 console.error('C2.8 isolated failed:',e?.name||'Error',String(e?.message||'unknown').slice(0,300),'completed:',checks);process.exitCode=1;
}finally{
 clearInterval(timer);
 if(db)await db.end().catch(()=>{});
 for(const c of children.reverse())if(c.exitCode===null)c.kill('SIGTERM');
 await sleep(500);
 for(const c of children)if(c.exitCode===null)c.kill('SIGKILL');
 if(tlsGateway)await new Promise(r=>tlsGateway.close(r));
 if(gateway)await new Promise(r=>gateway.close(r));
 for(const fd of fds)closeSync(fd);
 rmSync(dir,{recursive:true,force:true});
}
