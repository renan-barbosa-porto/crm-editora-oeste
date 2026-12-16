import test from 'node:test';
import assert from 'node:assert/strict';
import {createPocketTokenProvider} from '../src/pocket-token-provider.mjs';

const org='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const col='servicecollection';
const jwt=exp=>'e30.'+Buffer.from(JSON.stringify({collectionId:col,id:'record',exp})).toString('base64url')+'.sig';
test('coalesces, renews and invalidates on rotation',async()=>{
  let time=1700000000000,calls=0;
  const provider=createPocketTokenProvider({baseUrl:'https://pb.example.test',collectionId:col,
    now:()=>time,refreshMarginMs:1000,credentials:async organizationId=>({organizationId,identity:'svc',password:'secret',recordId:'record'}),
    fetchImpl:async()=>{calls++;return Response.json({token:jwt(Math.floor(time/1000)+10),
      record:{id:'record',collectionId:col,organization_id:org,verified:true}});}});
  const results=await Promise.all([provider(org),provider(org),provider(org)]);
  assert.equal(calls,1); assert.equal(new Set(results).size,1);
  time+=9500; await provider(org); assert.equal(calls,2);
  provider.invalidate(org); await provider(org); assert.equal(calls,3);
  await assert.rejects(provider(other),e=>e.status===503);
});
test('fails closed on bad credentials, response and expired token',async()=>{
  const options={baseUrl:'https://pb.example.test',collectionId:col,
    credentials:async organizationId=>({organizationId,identity:'svc',password:'secret',recordId:'record'})};
  for(const response of [
    ()=>new Response('',{status:401}),
    ()=>Response.json({token:jwt(1),record:{id:'record',collectionId:col,organization_id:org,verified:true}}),
    ()=>Response.json({token:jwt(9999999999),record:{id:'wrong',collectionId:col,organization_id:org,verified:true}})
  ]) await assert.rejects(createPocketTokenProvider({...options,fetchImpl:async()=>response()})(org),e=>e.status===503);
  assert.throws(()=>createPocketTokenProvider({...options,baseUrl:'http://pb.example.test'}));
});
test('rotation prevents a pending old token being cached',async()=>{
  let release; const gate=new Promise(r=>release=r);
  const p=createPocketTokenProvider({baseUrl:'https://pb.example.test',collectionId:col,
    credentials:async organizationId=>({organizationId,identity:'svc',password:'secret',recordId:'record'}),
    fetchImpl:async()=>{await gate;return Response.json({token:jwt(9999999999),
      record:{id:'record',collectionId:col,organization_id:org,verified:true}});}});
  const pending=p(org); p.invalidate(org); release();
  await assert.rejects(pending,e=>e.status===503);
});
