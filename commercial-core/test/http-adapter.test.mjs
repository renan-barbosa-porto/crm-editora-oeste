import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createCommercialServer} from '../src/http-adapter.mjs';

async function run(options,fn) {
  const s=createCommercialServer(options);
  s.listen(0,'127.0.0.1'); await once(s,'listening');
  try { await fn('http://127.0.0.1:'+s.address().port); }
  finally { s.closeAllConnections(); await new Promise(r=>s.close(r)); }
}
test('HTTP adapter health, origin, preflight and safe errors',async()=>{
  await run({origins:['https://crm.example.test'],handler:async()=>{throw Error('secret');}},async base=>{
    let r=await fetch(base+'/health/live'); assert.equal(r.status,200);
    r=await fetch(base+'/health/ready'); assert.equal(r.status,200);
    r=await fetch(base+'/api/commercial/v1/items',{headers:{Origin:'https://evil.example.test'}});
    assert.equal(r.status,403); assert.equal(r.headers.get('access-control-allow-origin'),null);
    r=await fetch(base+'/api/commercial/v1/items',{method:'OPTIONS',headers:{
      Origin:'https://crm.example.test','Access-Control-Request-Method':'POST',
      'Access-Control-Request-Headers':'authorization, idempotency-key'}});
    assert.equal(r.status,204); assert.equal(r.headers.get('access-control-allow-origin'),'https://crm.example.test');
    r=await fetch(base+'/api/commercial/v1/items',{method:'OPTIONS',headers:{
      Origin:'https://crm.example.test','Access-Control-Request-Method':'DELETE'}});
    assert.equal(r.status,403);
    r=await fetch(base+'/api/commercial/v1/items');
    assert.equal(r.status,503); assert.deepEqual(await r.json(),{error:'service_unavailable'});
  });
});
test('HTTP adapter body, rate and timeout limits',async()=>{
  await run({maxBody:8,ratePerMinute:2,handler:async()=>new Response('{}')},async base=>{
    let r=await fetch(base+'/api/commercial/v1/items',{method:'POST',body:'123456789'});
    assert.equal(r.status,413);
    r=await fetch(base+'/api/commercial/v1/items'); assert.equal(r.status,200);
    r=await fetch(base+'/api/commercial/v1/items'); assert.equal(r.status,429);
  });
  await run({timeoutMs:50,handler:async()=>new Promise(()=>{})},async base=>{
    const r=await fetch(base+'/api/commercial/v1/items'); assert.equal(r.status,504);
  });
});
test('HTTP adapter refuses wildcard and insecure origins',()=>{
  assert.throws(()=>createCommercialServer({handler:()=>{},origins:['*']}));
  assert.throws(()=>createCommercialServer({handler:()=>{},origins:['http://crm.example.test']}));
});
