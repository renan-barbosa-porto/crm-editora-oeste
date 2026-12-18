import test from 'node:test';
import assert from 'node:assert/strict';
import {allowedCommercialRoute,createCommercialGatewayGuard} from '../goja/gateway-policy.mjs';
const origin='https://crm-hml.example.test';
const base='/api/commercial/v1/';
const uuid='11111111-1111-4111-8111-111111111111';
test('C2.9 rejects altered route casing and native or encoded bypasses',()=>{
  assert.equal(allowedCommercialRoute('POST',base+'conversations/'+uuid+'/quote-drafts'),true);
  assert.equal(allowedCommercialRoute('POST','/API/COMMERCIAL/V1/CONVERSATIONS/'+uuid+'/QUOTE-DRAFTS'),false);
  const native=['/_/','/api/collections','/api/collections/_superusers/auth-with-password',
    '/api/backups','/api/batch','/api/settings','/api/files/token',
    '/api/realtime','/api/health'];
  for(const raw of native)for(const path of [raw,raw.replaceAll('/','%2f'),
    base+'../'+raw,base+'%2e%2e'+raw,base+raw,base+'%252e%252e'+raw])
    for(const method of ['GET','POST','PATCH','DELETE','OPTIONS'])
      assert.equal(allowedCommercialRoute(method,path),false,method+' '+path);
});
test('C2.9 exact origins and route-aware preflight never forward OPTIONS',()=>{
  assert.throws(()=>createCommercialGatewayGuard(['*']));
  assert.throws(()=>createCommercialGatewayGuard(['http://example.test']));
  const guard=createCommercialGatewayGuard([origin]);
  const preflight={method:'OPTIONS',raw:base+'quotes',origin,requestedMethod:'POST',
    requestedHeaders:'Authorization, Content-Type, Idempotency-Key'};
  assert.equal(guard(preflight).status,204);assert.equal(guard(preflight).forward,false);
  assert.equal(guard({...preflight,origin:'https://evil.example.test'}).status,403);
  assert.equal(guard({...preflight,requestedHeaders:'x-admin'}).status,403);
  assert.equal(guard({...preflight,raw:'/_/'}).status,403);
  assert.equal(guard({...preflight,requestedMethod:'DELETE'}).status,403);
  assert.equal(guard({method:'GET',raw:base+'quotes',origin:'null'}).status,403);
  assert.equal(guard({method:'GET',raw:base+'quotes',origin}).forward,true);
  assert.equal(guard({method:'GET',raw:base+'quotes'}).forward,true);
});

test('C2.9 raw HTTP request targets cannot reach native routes through reference guard',async()=>{
  const {createServer,request}=await import('node:http');
  const {once}=await import('node:events');
  const guard=createCommercialGatewayGuard([origin]);
  let forwarded=0;
  const server=createServer((req,res)=>{
    const d=guard({method:req.method,raw:req.url,origin:req.headers.origin,
      requestedMethod:req.headers['access-control-request-method'],
      requestedHeaders:req.headers['access-control-request-headers']});
    if(d.forward)forwarded++;
    res.writeHead(d.status,d.headers);res.end();
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const send=(path,method='GET',headers={})=>new Promise((resolve,reject)=>{
    const r=request({host:'127.0.0.1',port:server.address().port,path,method,headers},res=>{
      res.resume();res.once('end',()=>resolve(res.statusCode));
    });r.on('error',reject);r.end();
  });
  try{
    assert.equal(await send(base+'quotes'),200);assert.equal(forwarded,1);
    for(const path of ['/_/','/api/collections/_superusers/auth-with-password','/api/backups',
      '/api/batch','/%5f/','/%61pi/collections','/api/commercial/v1/../../collections',
      '/api/commercial/v1/%2e%2e/%2e%2e/collections','/api/commercial/v1/%252e%252e/collections',
      '/api//collections','/api\\\\collections'])
      for(const method of ['GET','POST'])assert.equal(await send(path,method),404,path);
    assert.equal(await send(base+'quotes','OPTIONS',{Origin:origin,
      'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization'}),204);
    assert.equal(forwarded,1);
  }finally{await new Promise(r=>server.close(r));}
});
