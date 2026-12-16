import test from 'node:test';
import assert from 'node:assert/strict';
import {SupabaseIdentity} from '../src/identity.mjs';
const user='33333333-3333-4333-8333-333333333333',org='11111111-1111-4111-8111-111111111111';
const instance='22222222-2222-4222-8222-222222222222',contact='44444444-4444-4444-8444-444444444444';
const conv='55555555-5555-4555-8555-555555555555', session='66666666-6666-4666-8666-666666666666';
const token=(overrides={})=>'a.'+Buffer.from(JSON.stringify({sub:user,iss:'https://test.supabase.co/auth/v1',
  aud:'authenticated',role:'authenticated',session_id:session,exp:Math.floor(Date.now()/1000)+300,...overrides})).toString('base64url')+'.c';
function fixture(state={}) {
  return new SupabaseIdentity({url:'https://test.supabase.co',publishableKey:'synthetic',
    fetchImpl:async (url,opts)=>{
      const path=new URL(url).pathname;
      if (state.down) throw new Error('offline');
      if (path.endsWith('/commercial_access_context')) {
        assert.equal(opts.method,'POST');
        if(state.invalidSignature) return new Response(null,{status:401});
        const roles=[];
        if(state.role==='admin') roles.push('admin');
        if(state.grant===true) roles.push('comercial');
        return Response.json(state.active===false || state.sessionActive===false || !roles.length ? null :
          {userId:user,orgId:org,sessionId:session,roles});
      }
      const value=path.endsWith('/conversations')?[{id:conv,contact_id:contact,instance_id:instance}]
        :path.endsWith('/user_instance_permissions')?(state.permission===false?[]:[{user_id:user,instance_id:instance,organization_id:org}])
        :path.endsWith('/whatsapp_contacts')?[{id:contact,instance_id:instance,is_canonical:true}]:[];
      return Response.json(value);
    }});
}
test('fresh grants, profile and session revocation are checked on every request',async()=>{
  const state={role:'atendente'}; const i=fixture(state);
  await assert.rejects(i.authenticate(token()),e=>e.status===403);
  state.grant=true; assert.deepEqual((await i.authenticate(token())).roles,['comercial']);
  state.grant=false; await assert.rejects(i.authenticate(token()),e=>e.status===403);
  state.role='admin'; assert.deepEqual((await i.authenticate(token())).roles,['admin']);
  state.sessionActive=false; await assert.rejects(i.authenticate(token()),e=>e.status===403);
  state.sessionActive=true; state.active=false; await assert.rejects(i.authenticate(token()),e=>e.status===403);
});
test('expired, wrong issuer, audience, subject and missing session rejected',async()=>{
  const i=fixture({role:'admin'});
  for(const claims of [{exp:1},{iss:'https://other.test/auth/v1'},{aud:'other'},{session_id:null}])
    await assert.rejects(i.authenticate(token(claims)),e=>e.status===401);
  await assert.rejects(i.authenticate('bad'),e=>e.status===401);
  await assert.rejects(fixture({role:'admin',invalidSignature:true}).authenticate(token()),e=>e.status===401);
  await assert.rejects(fixture({down:true}).authenticate(token()),e=>e.status===503);
});
test('conversation requires explicit organization membership and canonical contact',async()=>{
  const state={role:'admin'},i=fixture(state),ctx=await i.authenticate(token());
  assert.deepEqual(await i.resolveConversation(ctx,conv),{contactId:contact,conversationId:conv});
  state.permission=false; assert.equal(await i.resolveConversation(ctx,conv),null);
});
test('mismatched authority context fails closed',async()=>{
  const i=new SupabaseIdentity({url:'https://test.supabase.co',publishableKey:'synthetic',
    fetchImpl:async()=>Response.json({userId:user,orgId:org,sessionId:contact,roles:['admin']})});
  await assert.rejects(i.authenticate(token()),e=>e.status===403);
});
