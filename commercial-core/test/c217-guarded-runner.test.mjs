import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,cp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {createServer as httpsServer} from 'node:https';
import {request} from 'node:http';
import {createServer as netServer} from 'node:net';
import {once} from 'node:events';

const binary=process.env.PB_GUARDED_BINARY;
const org='11111111-1111-4111-8111-111111111111';
const user='22222222-2222-4222-8222-222222222222';
const session='33333333-3333-4333-8333-333333333333';
const conversation='44444444-4444-4444-8444-444444444444';
const contact='55555555-5555-4555-8555-555555555555';
const instance='66666666-6666-4666-8666-666666666666';
const host='commercial.example.test', origin='https://crm.example.test';
async function port(){
  const s=netServer();s.listen(0,'127.0.0.1');await once(s,'listening');
  const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
function raw(port,method,path,headers={},body){
  return new Promise((resolve,reject)=>{
    const r=request({hostname:'127.0.0.1',port,method,path,headers:{Host:host,...headers}},res=>{
      const chunks=[];res.on('data',c=>chunks.push(c));res.on('error',reject);
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks).toString()}));
    });
    r.on('error',reject);r.end(body);
  });
}
test('C2.17 guarded runner protects the actual PocketBase handler', {skip:!binary,timeout:30000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'commercial-c217-'));
  let authority,pb,calls=0,revoked=false;
  try {
    const cert=join(dir,'cert.pem'),key=join(dir,'key.pem'),hooks=join(dir,'hooks'),migrations=join(dir,'migrations');
    await mkdir(hooks);await mkdir(migrations);
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-keyout',key,
      '-out',cert,'-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore'});
    authority=httpsServer({key:await readFile(key),cert:await readFile(cert)},(req,res)=>{
      calls++;
      const authenticated=req.headers.authorization==='Bearer aaa.bbb.ccc' &&
        req.headers.apikey==='synthetic';
      const url=new URL(req.url,'https://synthetic.example.test');
      let result=null,status=401;
      if(authenticated&&req.method==='POST'&&url.pathname==='/rest/v1/rpc/commercial_access_context'){
        status=200;
        result=!revoked?{userId:user,orgId:org,sessionId:session,roles:['admin']}:null;
      }else if(authenticated&&req.method==='GET'&&!revoked){
        if(url.pathname==='/rest/v1/conversations'){
          status=200;
          result=url.searchParams.get('id')==='eq.'+conversation?
            [{id:conversation,contact_id:contact,instance_id:instance}]:[];
        }else if(url.pathname==='/rest/v1/user_instance_permissions'&&
          url.searchParams.get('user_id')==='eq.'+user&&
          url.searchParams.get('instance_id')==='eq.'+instance&&
          url.searchParams.get('organization_id')==='eq.'+org){
          status=200;result=[{user_id:user,instance_id:instance,organization_id:org}];
        }else if(url.pathname==='/rest/v1/whatsapp_contacts'&&url.searchParams.get('id')==='eq.'+contact){
          status=200;result=[{id:contact,instance_id:instance,merged_into:null,is_canonical:true}];
        }
      }
      res.writeHead(status,{'Content-Type':'application/json'});
      res.end(JSON.stringify(result));
    });
    authority.listen(0,'127.0.0.1');await once(authority,'listening');
    const authOrigin='https://127.0.0.1:'+authority.address().port;
    for(const name of ['commercial.pb.js','commercial-lib.js'])
      await cp(new URL('../goja/'+name,import.meta.url),join(hooks,name));
    await cp(new URL('../pocketbase/001_commercial_schema.js',import.meta.url),join(migrations,'001_commercial_schema.js'));
    await cp(new URL('../goja/002_lock_native_api.js',import.meta.url),join(migrations,'002_lock_native_api.js'));
    const flags=['--dir='+join(dir,'data'),'--migrationsDir='+migrations,'--hooksDir='+hooks,'--automigrate=false'];
    execFileSync(binary,['migrate','up',...flags],{stdio:'pipe',timeout:10000});
    const p=await port();
    pb=spawn(binary,['serve','--http=127.0.0.1:'+p,...flags],{stdio:'ignore',env:{
      ...process.env,SSL_CERT_FILE:cert,COMMERCIAL_SUPABASE_ORIGIN:authOrigin,
      COMMERCIAL_SUPABASE_PUBLISHABLE_KEY:'synthetic',COMMERCIAL_INGRESS_HOST:host,
      COMMERCIAL_INGRESS_ORIGINS:origin}});
    let ready=false;
    for(let i=0;i<100;i++){
      if(pb.exitCode!==null)throw Error('runner exited: '+pb.exitCode);
      try{const r=await raw(p,'GET','/api/commercial/v1/categories');if(r.status===401){ready=true;break;}}catch{}
      await new Promise(r=>setTimeout(r,100));
    }
    assert.ok(ready,'guarded runner ready');
    const path='/api/commercial/v1/categories';
    for(const target of ['/_/','/api/health','/api/collections','/api/collections/_superusers/auth-with-password',
      '/api/backups','/api/batch',path+'/../../collections',path+'%2f..%2fcollections',
      '/api/commercial/v1//categories',path+'?unknown=1',path+'?limit=51',path+'?page=1&page=2']){
      const r=await raw(p,'GET',target);assert.equal(r.status,404,target);assert.equal(r.headers.location,undefined);
    }
    assert.equal((await raw(p,'GET',path,{Host:'other.example.test'})).status,404);
    assert.equal((await raw(p,'HEAD',path)).status,404);
    assert.equal((await raw(p,'GET',path,{Origin:'https://evil.example.test'})).status,403);
    const pre=await raw(p,'OPTIONS',path,{Origin:origin,'Access-Control-Request-Method':'POST',
      'Access-Control-Request-Headers':'Authorization, Content-Type, Idempotency-Key'});
    assert.equal(pre.status,204);assert.equal(pre.headers['access-control-allow-origin'],origin);
    assert.equal((await raw(p,'OPTIONS','/api/collections',{Origin:origin,'Access-Control-Request-Method':'GET'})).status,403);
    assert.equal((await raw(p,'OPTIONS',path,{Origin:origin,'Access-Control-Request-Method':'POST',
      'Access-Control-Request-Headers':'X-PB-Superuser'})).status,403);
    assert.equal(calls,0,'denied and preflight requests never reach authority');
    assert.equal((await raw(p,'POST',path,{'Content-Length':'65537'},'x'.repeat(65537))).status,413);
    const headers={Origin:origin,Authorization:'Bearer aaa.bbb.ccc','Content-Type':'application/json','Idempotency-Key':'cat'};
    const created=await raw(p,'POST',path,headers,JSON.stringify({name:'Synthetic'}));
    assert.equal(created.status,201,created.body);assert.equal(created.headers['access-control-allow-origin'],origin);
    const again=await raw(p,'POST',path,headers,JSON.stringify({name:'Synthetic'}));
    assert.equal(JSON.parse(again.body).id,JSON.parse(created.body).id);
    const list=await raw(p,'GET',path+'?page=1&limit=20',headers);
    assert.equal(list.status,200,list.body);
    // C2.20 — functional coverage for items/templates through the protected
    // PocketBase handler; only synthetic identifiers and HTTPS test authority.
    const categoryId=JSON.parse(created.body).id;
    const categoryRead=await raw(p,'GET',path+'/'+categoryId,headers);
    assert.equal(categoryRead.status,200,categoryRead.body);
    const itemPath='/api/commercial/v1/items';
    const itemKey={...headers,'Idempotency-Key':'c220-item'};
    const item=await raw(p,'POST',itemPath,itemKey,JSON.stringify({
      name:'Synthetic booklet',categoryId,unit:'unit',priceMode:'fixed_price',priceCents:1234
    }));
    assert.equal(item.status,201,item.body);
    const itemId=JSON.parse(item.body).id;
    const itemRead=await raw(p,'GET',itemPath+'/'+itemId,headers);
    assert.equal(itemRead.status,200,itemRead.body);
    assert.equal(JSON.parse(itemRead.body).data.priceCents,1234);
    assert.equal((await raw(p,'GET',itemPath+'?page=1&limit=20',headers)).status,200);

    const templatePath='/api/commercial/v1/templates';
    const templateKey={...headers,'Idempotency-Key':'c220-template'};
    const template=await raw(p,'POST',templatePath,templateKey,JSON.stringify({
      categoryId,templateKey:'synthetic-booklet',version:1,name:'Synthetic template',
      fields:[{key:'author',label:'Author',type:'text',required:true}]
    }));
    assert.equal(template.status,201,template.body);
    const templateId=JSON.parse(template.body).id;
    assert.equal((await raw(p,'GET',templatePath+'/'+templateId,headers)).status,200);
    assert.equal((await raw(p,'GET',templatePath+'?page=1&limit=20',headers)).status,200);
    const replay=await raw(p,'POST',templatePath,templateKey,JSON.stringify({
      categoryId,templateKey:'synthetic-booklet',version:1,name:'Synthetic template',
      fields:[{key:'author',label:'Author',type:'text',required:true}]
    }));
    assert.equal(JSON.parse(replay.body).id,templateId);

    // Deny attempts to create quote without a valid opportunity.
    const quote=await raw(p,'POST','/api/commercial/v1/quotes',
      {...headers,'Idempotency-Key':'c220-invalid-quote'},JSON.stringify({opportunityId:'abcdefghijklmno'}));
    assert.equal(quote.status,404,quote.body);
    // C2.21 — complete synthetic commercial chain behind the guarded runner.
    const opportunityPath='/api/commercial/v1/opportunities';
    const opportunity=await raw(p,'POST',opportunityPath,
      {...headers,'Idempotency-Key':'c221-opportunity'},
      JSON.stringify({title:'Synthetic publication',conversationId:conversation,contactId:contact}));
    assert.equal(opportunity.status,201,opportunity.body);
    const opportunityId=JSON.parse(opportunity.body).id;
    assert.equal((await raw(p,'GET',opportunityPath+'/'+opportunityId,headers)).status,200);
    assert.equal((await raw(p,'GET',opportunityPath+'?page=1&limit=20',headers)).status,200);

    const quotePath='/api/commercial/v1/quotes';
    const validQuote=await raw(p,'POST',quotePath,
      {...headers,'Idempotency-Key':'c221-quote'},JSON.stringify({opportunityId}));
    assert.equal(validQuote.status,201,validQuote.body);
    const quoteId=JSON.parse(validQuote.body).id;
    assert.equal((await raw(p,'GET',quotePath+'/'+quoteId,headers)).status,200);

    const revisionPath='/api/commercial/v1/revisions';
    const revisionBody={quoteId,templateId,revisionNo:1,answers:{author:'Synthetic Author'},
      items:[{itemId,quantity:2}]};
    const revisionHeaders={...headers,'Idempotency-Key':'c221-revision'};
    const revision=await raw(p,'POST',revisionPath,revisionHeaders,JSON.stringify(revisionBody));
    assert.equal(revision.status,201,revision.body);
    const revisionJSON=JSON.parse(revision.body);
    assert.equal(revisionJSON.data.totalCents,2468);
    const revisionId=revisionJSON.id;
    assert.equal((await raw(p,'GET',revisionPath+'/'+revisionId,headers)).status,200);
    const revisionReplay=await raw(p,'POST',revisionPath,revisionHeaders,JSON.stringify(revisionBody));
    assert.equal(JSON.parse(revisionReplay.body).id,revisionId);
    const pdfResponse=await raw(p,'GET',revisionPath+'/'+revisionId+'/pdf',headers);
    assert.equal(pdfResponse.status,200,pdfResponse.body);
    assert.ok((pdfResponse.headers['content-type']||'').includes('application/pdf'));
    assert.ok(pdfResponse.body.startsWith('%PDF-1.4'),pdfResponse.body.slice(0,120));
    assert.ok(pdfResponse.body.includes('24.68'));

    // C2.22 — chat-originated draft is created once and never sends a message.
    const chatPath='/api/commercial/v1/conversations/'+conversation+'/quote-drafts';
    const chatHeaders={...headers,'Idempotency-Key':'c222-chat-draft'};
    const draftBody=JSON.stringify({title:'Synthetic chat quote request'});
    const chatDraft=await raw(p,'POST',chatPath,chatHeaders,draftBody);
    assert.equal(chatDraft.status,201,chatDraft.body);
    const chatIds=JSON.parse(chatDraft.body);
    assert.match(chatIds.opportunityId,/^[a-z0-9]{15}$/);
    assert.match(chatIds.quoteId,/^[a-z0-9]{15}$/);
    assert.equal((await raw(p,'GET',opportunityPath+'/'+chatIds.opportunityId,headers)).status,200);
    assert.equal((await raw(p,'GET',quotePath+'/'+chatIds.quoteId,headers)).status,200);
    const chatReplay=await raw(p,'POST',chatPath,chatHeaders,draftBody);
    assert.equal(chatReplay.status,201,chatReplay.body);
    assert.deepEqual(JSON.parse(chatReplay.body),chatIds,'retry must not create a second draft');
    const deniedChat=await raw(p,'POST',
      '/api/commercial/v1/conversations/77777777-7777-4777-8777-777777777777/quote-drafts',
      {...headers,'Idempotency-Key':'c222-forbidden'},draftBody);
    assert.equal(deniedChat.status,403,deniedChat.body);
    assert.equal((await raw(p,'POST',chatPath,
      {...headers,'Idempotency-Key':'invalid key'},draftBody)).status,400);

    // After revocation, linked records, PDF and chat-draft writes must fail closed.
    revoked=true;
    assert.equal((await raw(p,'POST',chatPath,chatHeaders,draftBody)).status,403);
    for(const target of [path,itemPath,templatePath,opportunityPath,quotePath,revisionPath,
      revisionPath+'/'+revisionId+'/pdf']){
      assert.equal((await raw(p,'GET',target,headers)).status,403,target);
    }
  } finally {
    if(pb&&pb.exitCode===null){pb.kill('SIGTERM');await Promise.race([once(pb,'exit'),new Promise(r=>setTimeout(r,1000))]);if(pb.exitCode===null)pb.kill('SIGKILL');}
    if(authority)await new Promise(r=>authority.close(r));
    await rm(dir,{recursive:true,force:true});
  }
});
