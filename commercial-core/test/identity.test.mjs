import test from 'node:test';
import assert from 'node:assert/strict';
import {SupabaseIdentity} from '../src/identity.mjs';
const user='33333333-3333-4333-8333-333333333333',org='11111111-1111-4111-8111-111111111111';
const instance='22222222-2222-4222-8222-222222222222',contact='44444444-4444-4444-8444-444444444444';
const conv='55555555-5555-4555-8555-555555555555';
function fixture(role='atendente',grants=[],permission=true) {
  return new SupabaseIdentity({url:'https://test.supabase.co',publishableKey:'synthetic',grants,
    fetchImpl:async url=>{
      const path=new URL(url).pathname;
      const value=path==='/auth/v1/user'?{id:user}:path.endsWith('/profiles')?[{id:user,role,is_active:true,organization_id:org}]
        :path.endsWith('/conversations')?[{id:conv,contact_id:contact,instance_id:instance}]
        :path.endsWith('/user_instance_permissions')?(permission?[{user_id:user,instance_id:instance,organization_id:org}]:[])
        :path.endsWith('/whatsapp_contacts')?[{id:contact,instance_id:instance,is_canonical:true}]:[];
      return Response.json(value);
    }});
}
test('only active admin or server-granted commercial identity',async()=>{
  await assert.rejects(fixture().authenticate('a.b.c'),e=>e.status===403);
  assert.deepEqual((await fixture('admin').authenticate('a.b.c')).roles,['admin']);
  const ctx=await fixture('atendente',[{userId:user,orgId:org,role:'comercial'}]).authenticate('a.b.c');
  assert.deepEqual(ctx.roles,['comercial']);
});
test('conversation requires instance membership and canonical contact',async()=>{
  const i=fixture('admin'); const ctx=await i.authenticate('a.b.c');
  assert.deepEqual(await i.resolveConversation(ctx,conv),{contactId:contact,conversationId:conv});
  assert.equal(await fixture('admin',[],false).resolveConversation(ctx,conv),null);
  await assert.rejects(i.authenticate('bad'),e=>e.status===401);
});
