-- Candidate only. Never execute against an active project without separate approval.
-- Requires the existing Supabase Auth and profiles schema.
begin;
create schema commercial_private;
revoke all on schema commercial_private from public, anon, authenticated;

create table commercial_private.role_grants (
  organization_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('comercial')),
  granted_at timestamptz not null default statement_timestamp(),
  updated_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  expires_at timestamptz,
  primary key (organization_id, user_id, role)
);
alter table commercial_private.role_grants enable row level security;
revoke all on commercial_private.role_grants from public, anon, authenticated;

create table commercial_private.grant_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  user_id uuid not null,
  actor_id uuid not null,
  enabled boolean not null,
  expires_at timestamptz,
  created_at timestamptz not null default statement_timestamp()
);
alter table commercial_private.grant_audit enable row level security;
revoke all on commercial_private.grant_audit from public, anon, authenticated;

-- PostgREST validates the access JWT. The function only resolves its own subject/session.
create function public.commercial_access_context()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_jwt jsonb := auth.jwt();
  v_sid uuid;
  v_org uuid;
  v_admin boolean;
  v_commercial boolean;
begin
  if v_uid is null or v_jwt->>'role' is distinct from 'authenticated'
     or coalesce(v_jwt->>'session_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
  then return null; end if;
  -- PostgREST may allow a clock-skew window. Enforce strict token times here
  -- as well, including direct RPC calls that bypass the BFF.
  if coalesce(v_jwt->>'exp','') !~ '^[0-9]{1,12}$' then return null; end if;
  if (v_jwt->>'exp')::numeric <= extract(epoch from statement_timestamp()) then return null; end if;
  if v_jwt ? 'nbf' then
    if coalesce(v_jwt->>'nbf','') !~ '^[0-9]{1,12}$' then return null; end if;
    if (v_jwt->>'nbf')::numeric > extract(epoch from statement_timestamp()) then return null; end if;
  end if;
  v_sid := (v_jwt->>'session_id')::uuid;

  if not exists (
    select 1 from auth.sessions s join auth.users u on u.id = s.user_id
    where s.id = v_sid and s.user_id = v_uid
      and (s.not_after is null or s.not_after > statement_timestamp())
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= statement_timestamp())
  ) then return null; end if;

  select p.organization_id, p.role = 'admin' into v_org, v_admin
    from public.profiles p where p.id = v_uid and p.is_active is true;
  if v_org is null then return null; end if;

  select exists (
    select 1 from commercial_private.role_grants g
    where g.organization_id = v_org and g.user_id = v_uid and g.role = 'comercial'
      and g.revoked_at is null
      and (g.expires_at is null or g.expires_at > statement_timestamp())
  ) into v_commercial;
  if not coalesce(v_admin,false) and not v_commercial then return null; end if;
  return jsonb_build_object('userId',v_uid,'orgId',v_org,'sessionId',v_sid,
    'roles',to_jsonb(array_remove(array[
      case when v_admin then 'admin'::text end,
      case when v_commercial then 'comercial'::text end
    ],null)));
end;
$$;
revoke all on function public.commercial_access_context() from public, anon, authenticated;
grant execute on function public.commercial_access_context() to authenticated;

-- Optional future administration through the existing admin role.
-- No grants are created by this candidate.
create function public.commercial_set_grant(p_user_id uuid, p_enabled boolean, p_expires_at timestamptz default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_ctx jsonb := public.commercial_access_context();
  v_org uuid;
  v_actor uuid;
begin
  if v_ctx is null or not (v_ctx->'roles' ? 'admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_org := (v_ctx->>'orgId')::uuid;
  v_actor := (v_ctx->>'userId')::uuid;
  if p_enabled is null or p_user_id is null or not exists (
    select 1 from public.profiles p where p.id = p_user_id
      and p.organization_id = v_org and p.is_active is true
  ) then raise exception 'invalid target' using errcode = '42501'; end if;
  if p_enabled and p_expires_at is not null and p_expires_at <= statement_timestamp() then
    raise exception 'invalid expiry' using errcode = '22023';
  end if;
  insert into commercial_private.role_grants
    (organization_id,user_id,role,updated_by,revoked_at,expires_at)
    values (v_org,p_user_id,'comercial',v_actor,
      case when not p_enabled then statement_timestamp() end,
      case when p_enabled then p_expires_at end)
    on conflict (organization_id,user_id,role) do update set
      updated_by=excluded.updated_by, revoked_at=excluded.revoked_at, expires_at=excluded.expires_at;
  insert into commercial_private.grant_audit(organization_id,user_id,actor_id,enabled,expires_at)
    values (v_org,p_user_id,v_actor,p_enabled,case when p_enabled then p_expires_at end);
end;
$$;
revoke all on function public.commercial_set_grant(uuid,boolean,timestamptz) from public, anon, authenticated;
grant execute on function public.commercial_set_grant(uuid,boolean,timestamptz) to authenticated;
commit;
