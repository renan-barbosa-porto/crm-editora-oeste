import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../bench/pocketbase-candidate.pb.js',import.meta.url),'utf8');
const U1='11111111-1111-4111-8111-111111111111';
const U2='22222222-2222-4222-8222-222222222222';
const S='33333333-3333-4333-8333-333333333333';
const AUTH='Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.signature';
function invoke({rpc,token=AUTH,query={},data=[{id:'one',org:U1},{id:'two',org:U2}],
  origin='https://synthetic.example.test',key='public-synthetic-key'}={}) {
  let handler,requested=0,queries=[];
  const sandbox={
    routerAdd:(method,path,h)=>{assert.equal(path,'/api/commercial-prototype/v1/categories');if(method==='GET')handler=h;else assert.equal(method,'POST');},
    $os:{getenv:k=>k==='COMMERCIAL_SUPABASE_ORIGIN'?origin:key},
    $http:{send:opts=>{
      requested++; assert.equal(opts.url,origin+'/rest/v1/rpc/commercial_access_context');
      assert.equal(opts.headers.Authorization,token);
      assert.equal(opts.method,'POST');assert.equal(opts.timeout,5);
      return rpc ?? {statusCode:200,json:{userId:U1,orgId:U1,sessionId:S,roles:['comercial']}};
    }},
    $app:{findRecordsByFilter:(collection,filter,sort,limit,offset,params)=>{
      queries.push({collection,filter,sort,limit,offset,params});
      return data.filter(d=>d.org===params.org).slice(offset,offset+limit).map(d=>({id:d.id,get:()=>{throw Error('payload must not be read')}}));
    }}
  };
  runInNewContext(source,sandbox,{timeout:1000});
  assert.equal(typeof handler,'function');
  const headers=new Map();
  const e={request:{header:{get:()=>token},url:{query:()=>({get:k=>query[k]??null})}},
    response:{header:()=>({set:(k,v)=>headers.set(k,v)})},
    json:(status,payload)=>({status,payload})};
  return {result:handler(e),requested,queries,headers};
}
test('candidate is read-only and queries the verified organization',()=>{
 const o=invoke();
 assert.equal(o.result.status,200);
 assert.equal(JSON.stringify(o.result.payload.items),JSON.stringify([{id:'one'}]));
 assert.equal(o.requested,1);
 assert.equal(o.queries[0].params.org,U1);
 assert.equal(o.queries[0].limit,20);
 assert.equal(o.headers.get('Cache-Control'),'no-store');
});
test('rejects absent/invalid token before accessing Supabase or PocketBase',()=>{
 for(const token of ['','Basic e30','Bearer abc']) {
   const o=invoke({token});
   assert.equal(o.result.status,401); assert.equal(o.requested,0);assert.equal(o.queries.length,0);
 }
});
test('fails closed for revoked, unavailable or cross-org identity authority',()=>{
 for(const rpc of [{statusCode:403},{statusCode:503},{statusCode:200,json:null},
   {statusCode:200,json:{userId:U1,orgId:U1,sessionId:S,roles:['atendente']}},
   {statusCode:200,json:{userId:U1,orgId:U1,sessionId:S,roles:['admin','unexpected']}}]) {
   const o=invoke({rpc});
   assert.ok([403,503].includes(o.result.status));assert.equal(o.queries.length,0);
 }
});
test('rejects unsafe configuration and pagination before querying collection',()=>{
 const noTls=invoke({origin:'http://localhost:1234'});
 assert.equal(noTls.result.status,503);assert.equal(noTls.queries.length,0);
 for (const query of [{limit:'51'},{page:'0'},{limit:'1.5'},{page:'99999999'}]) {
   const o=invoke({query});assert.equal(o.result.status,400);assert.equal(o.queries.length,0);
 }
});
