import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('C2.8 repeated links reuse request context and excessive fan-out fails closed',()=>{
  const source=readFileSync(new URL('../goja/commercial-lib.js',import.meta.url),'utf8');
  const org='11111111-1111-4111-8111-111111111111',user='22222222-2222-4222-8222-222222222222';
  const instance='33333333-3333-4333-8333-333333333333',contact='44444444-4444-4444-8444-444444444444';
  const conversation=n=>'55555555-5555-4555-8555-'+String(n).padStart(12,'0');
  let calls=0;
  const sandbox={$commercialRunner:()=> 'no-redirect-v1',module:{exports:{}},$os:{getenv:k=>k.endsWith('ORIGIN')?'https://identity.example.test':'synthetic'},
    $http:{send:({url})=>{
      calls++;
      if(url.endsWith('/rpc/commercial_access_context'))return {statusCode:200,json:{userId:user,orgId:org,sessionId:instance,roles:['admin']}};
      if(url.includes('/conversations?'))return {statusCode:200,json:[{id:url.split('eq.')[1],contact_id:contact,instance_id:instance}]};
      if(url.includes('/user_instance_permissions?'))return {statusCode:200,json:[{user_id:user,instance_id:instance,organization_id:org}]};
      if(url.includes('/whatsapp_contacts?'))return {statusCode:200,json:[{id:contact,instance_id:instance,is_canonical:true}]};
      throw Error('unexpected');
    }}};
  runInNewContext(source+'\nmodule.exports.auth=auth;',sandbox);
  const ctx=sandbox.module.exports.auth({request:{header:{get:()=> 'Bearer aaa.bbb.ccc'}}});
  assert.equal(calls,1);
  assert.equal(ctx.resolve(conversation(1)).contactId,contact);
  const before=calls;ctx.resolve(conversation(1));assert.equal(calls,before);
  assert.throws(()=>{for(let i=2;i<30;i++)ctx.resolve(conversation(i));},e=>e.status===503&&e.code==='identity_budget_exceeded');
  assert.equal(calls,64);
});
