import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// Optional local PostgreSQL WASM test. No connection to Supabase is made.
const modulePath=process.env.PGLITE_MODULE;
test('candidate authority enforces current session, role and organization in PostgreSQL',
  {skip:!modulePath,timeout:60000},async()=>{
  const {PGlite}=await import(modulePath);
  const db=new PGlite();
  const org='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
  const admin='33333333-3333-4333-8333-333333333333',seller='44444444-4444-4444-8444-444444444444';
  const outsider='55555555-5555-4555-8555-555555555555';
  const sid='66666666-6666-4666-8666-666666666666',sid2='77777777-7777-4777-8777-777777777777';
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth;
      create table auth.users(id uuid primary key, deleted_at timestamptz, banned_until timestamptz);
      create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
      create table public.profiles(id uuid primary key,organization_id uuid,role text,is_active boolean);
      create function auth.jwt() returns jsonb language sql stable as
        $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
      create function auth.uid() returns uuid language sql stable as
        $$ select (auth.jwt()->>'sub')::uuid $$;
      grant usage on schema auth to authenticated;
    `);
    await db.exec(await readFile(new URL('../supabase-candidate/authority.sql',import.meta.url),'utf8'));
    await db.query('insert into auth.users(id) values ($1),($2),($3)',[admin,seller,outsider]);
    await db.query('insert into public.profiles values ($1,$4,\'admin\',true),($2,$4,\'atendente\',true),($3,$5,\'admin\',true)',
      [admin,seller,outsider,org,other]);
    await db.query('insert into auth.sessions(id,user_id) values ($1,$2),($3,$4)',[sid,admin,sid2,seller]);
    const login=async(sub,session)=> {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub,session_id:session,role:'authenticated',exp:Math.floor(Date.now()/1000)+300})]);
      await db.exec('set role authenticated');
    };
    const context=async()=> (await db.query('select public.commercial_access_context() as ctx')).rows[0].ctx;
    await login(admin,sid); assert.deepEqual((await context()).roles,['admin']);
    await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:admin,session_id:sid,role:'authenticated',exp:1})]);
    assert.equal(await context(),null);
    await login(admin,sid);
    await assert.rejects(db.query('select * from commercial_private.role_grants'));
    await db.query('select public.commercial_set_grant($1,true,null)',[seller]);
    await assert.rejects(db.query('select public.commercial_set_grant($1,true,null)',[outsider]));
    await login(seller,sid2); assert.deepEqual((await context()).roles,['comercial']);
    await assert.rejects(db.query('select public.commercial_set_grant($1,true,null)',[admin]));
    await login(admin,sid); await db.query('select public.commercial_set_grant($1,false,null)',[seller]);
    await login(seller,sid2); assert.equal(await context(),null);
    await db.exec('reset role'); await db.query('update public.profiles set is_active=false where id=$1',[admin]);
    await login(admin,sid); assert.equal(await context(),null);
    await db.exec('reset role'); await db.query('update public.profiles set is_active=true where id=$1',[admin]);
    await db.query('update auth.sessions set not_after=now()-interval \'1 second\' where id=$1',[sid]);
    await login(admin,sid); assert.equal(await context(),null);
    await db.exec('reset role'); await db.query('update auth.sessions set not_after=null where id=$1',[sid]);
    await db.query("update auth.users set banned_until=now()+interval '1 hour' where id=$1",[admin]);
    await login(admin,sid); assert.equal(await context(),null);
    await db.exec('reset role'); await db.query('update auth.users set banned_until=null where id=$1',[admin]);
    await db.query('delete from auth.sessions where id=$1',[sid]);
    await login(admin,sid); assert.equal(await context(),null);
  } finally { await db.close(); }
});
