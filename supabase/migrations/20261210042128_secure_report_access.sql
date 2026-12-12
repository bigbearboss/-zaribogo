-- Additive report access. Existing payment/refund calculation and client policies are unchanged.
-- Restore the intended server-only ACL: the live payment completion RPC had an
-- explicit anon EXECUTE grant left over despite its earlier PUBLIC revocation.
revoke execute on function public.process_successful_payment(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.process_successful_payment(text, text, timestamptz) to service_role;
-- Private data and the RPC are accessible only to the verified Edge Function's service role.
create schema if not exists report_private;
revoke all on schema report_private from public, anon, authenticated;
grant usage on schema report_private to service_role;

create table report_private.sales_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into report_private.sales_settings (singleton, enabled) values (true, false);

create table report_private.snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  input_hash text not null check (length(input_hash) = 64),
  title text not null check (length(title) between 1 and 400),
  industry_code text not null,
  report jsonb not null check (jsonb_typeof(report) = 'object' and report->>'version' = '3'),
  preview jsonb not null check (jsonb_typeof(preview) = 'object'),
  purchasable boolean not null default false,
  blockers jsonb not null check (jsonb_typeof(blockers) = 'array'),
  credit_cost integer not null default 1 check (credit_cost = 1),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  unique (user_id, request_id),
  unique (id, user_id)
);
create index snapshots_user_created on report_private.snapshots (user_id, created_at desc);

create table report_private.unlocks (
  report_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  credit_transaction_id uuid not null unique references public.credit_transactions(id),
  credits_used integer not null check (credits_used = 1),
  unlocked_at timestamptz not null default now(),
  foreign key (report_id, user_id) references report_private.snapshots(id, user_id) on delete cascade
);
create index unlocks_user_created on report_private.unlocks (user_id, unlocked_at desc);

alter table report_private.sales_settings enable row level security;
alter table report_private.snapshots enable row level security;
alter table report_private.unlocks enable row level security;
revoke all on all tables in schema report_private from public, anon, authenticated;
grant select on report_private.sales_settings to service_role;
grant select, insert on report_private.snapshots, report_private.unlocks to service_role;
-- PostgreSQL requires UPDATE on at least one column for SELECT FOR UPDATE.
-- Report/preview contents themselves remain immutable through these grants.
grant update (id) on report_private.snapshots to service_role;

-- SECURITY INVOKER: no definer privilege escalation. The caller must have service_role
-- privileges; the Edge handler gets p_user_id from Auth, never from request JSON.
create function public.report_access_v1(
  p_user_id uuid, p_action text, p_report_id uuid default null, p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  s report_private.snapshots%rowtype;
  c public.usage_credits%rowtype;
  v_id uuid;
  v_transaction uuid;
  v_owned boolean;
  v_enabled boolean;
  v_reasons jsonb;
  v_balance integer;
  v_items jsonb;
  v_offset integer;
  v_limit integer;
  v_active boolean;
  v_withdrawn timestamptz;
begin
  if p_user_id is null then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  -- Keep the existing withdrawal/rejoin policy: old reports stay hidden after rejoin.
  -- This lock also serializes unlock against the existing profile deactivation.
  select is_active, withdrawn_at into v_active, v_withdrawn from public.profiles where id = p_user_id for share;
  if not found or v_active is false then
    if p_action = 'list' then return jsonb_build_object('ok', true, 'reports', '[]'::jsonb, 'nextOffset', null); end if;
    return jsonb_build_object('ok', false, 'code', 'ACCOUNT_INACTIVE');
  end if;
  if p_action = 'list' then
    v_offset := coalesce((p_payload->>'offset')::integer, 0);
    v_limit := coalesce((p_payload->>'limit')::integer, 100);
    if v_offset < 0 or v_offset > 100000 or v_limit < 1 or v_limit > 100 then
      return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
    end if;
    select coalesce(jsonb_agg(x.item order by x.unlocked_at desc, x.id desc), '[]'::jsonb) into v_items from (
      select q.id, u.unlocked_at, jsonb_build_object('id', q.id, 'title', q.title,
        'location', q.preview->>'address', 'business_type', q.industry_code,
        'created_at', u.unlocked_at, 'report_created_at', q.created_at, 'credits_used', u.credits_used) as item
      from report_private.unlocks u join report_private.snapshots q on q.id = u.report_id and q.user_id = u.user_id
      where u.user_id = p_user_id and (v_withdrawn is null or q.created_at > v_withdrawn)
      order by u.unlocked_at desc, q.id desc limit v_limit offset v_offset
    ) x;
    return jsonb_build_object('ok', true, 'reports', v_items,
      'nextOffset', case when jsonb_array_length(v_items) = v_limit then v_offset + v_limit else null end);
  elsif p_action in ('stage', 'resume') then
    if p_payload->>'request_id' is null or length(p_payload->>'input_hash') is distinct from 64 then
      return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
    end if;
    -- Serializes stage attempts by this user, including request-key retries.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text, 4141));
    select * into s from report_private.snapshots where user_id = p_user_id and request_id = (p_payload->>'request_id')::uuid;
    if found then
      if v_withdrawn is not null and s.created_at <= v_withdrawn then return jsonb_build_object('ok', false, 'code', 'EXPIRED'); end if;
      if s.input_hash <> p_payload->>'input_hash' then return jsonb_build_object('ok', false, 'code', 'IDEMPOTENCY_CONFLICT'); end if;
    elsif p_action = 'resume' then
      return jsonb_build_object('ok', false, 'code', 'NOT_FOUND');
    else
      if jsonb_typeof(p_payload->'report') is distinct from 'object' or p_payload->'report'->>'version' is distinct from '3'
        or jsonb_typeof(p_payload->'preview') is distinct from 'object' or jsonb_typeof(p_payload->'blockers') is distinct from 'array' then
        return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
      end if;
      insert into report_private.snapshots (user_id, request_id, input_hash, title, industry_code, report, preview, purchasable, blockers)
      values (p_user_id, (p_payload->>'request_id')::uuid, p_payload->>'input_hash', p_payload->>'title',
        p_payload->>'industry_code', p_payload->'report', p_payload->'preview',
        coalesce(p_payload->'purchasable' = 'true'::jsonb, false) and jsonb_array_length(p_payload->'blockers') = 0, p_payload->'blockers') returning * into s;
    end if;
  elsif p_action in ('get', 'unlock') then
    select * into s from report_private.snapshots where id = p_report_id and user_id = p_user_id
      and (v_withdrawn is null or created_at > v_withdrawn) for update;
    if not found then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  else return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;

  select exists(select 1 from report_private.unlocks where report_id = s.id and user_id = p_user_id) into v_owned;
  select enabled into v_enabled from report_private.sales_settings where singleton = true;
  v_enabled := coalesce(v_enabled, false);
  if not v_owned and s.expires_at <= now() then return jsonb_build_object('ok', false, 'code', 'EXPIRED'); end if;

  if p_action = 'unlock' and not v_owned then
    if not v_enabled then return jsonb_build_object('ok', false, 'code', 'SALES_DISABLED'); end if;
    if not s.purchasable then return jsonb_build_object('ok', false, 'code', 'NOT_READY'); end if;
    -- Same snapshot is locked above; different snapshots share this account lock.
    select * into c from public.usage_credits where user_id = p_user_id for update;
    if not found or c.total_credits is null or c.used_credits is null or c.total_credits < 0 or c.used_credits < 0
      or c.total_credits - c.used_credits < s.credit_cost then
      return jsonb_build_object('ok', false, 'code', 'INSUFFICIENT_CREDITS');
    end if;
    update public.usage_credits set used_credits = used_credits + s.credit_cost, updated_at = now() where id = c.id;
    insert into public.credit_transactions (user_id, amount, type, description)
      values (p_user_id, -s.credit_cost, 'usage', '심층 보고서 열람: ' || s.id::text) returning id into v_transaction;
    insert into report_private.unlocks (report_id, user_id, credit_transaction_id, credits_used)
      values (s.id, p_user_id, v_transaction, s.credit_cost);
    v_owned := true;
  end if;
  -- These writes share one transaction: any insert failure also rolls back credit use.
  select greatest(coalesce(total_credits, 0) - coalesce(used_credits, 0), 0) into v_balance from public.usage_credits where user_id = p_user_id;
  v_reasons := s.blockers;
  if not v_enabled then v_reasons := v_reasons || jsonb_build_array('심층 보고서는 검증을 마친 뒤 공개합니다.'); end if;
  return jsonb_build_object('ok', true, 'id', s.id, 'preview', s.preview,
    'offer', jsonb_build_object('available', v_enabled and s.purchasable and not v_owned,
      'purchased', v_owned, 'creditCost', s.credit_cost, 'remainingCredits', coalesce(v_balance, 0),
      'blockers', case when v_owned then '[]'::jsonb else v_reasons end, 'expiresAt', s.expires_at))
    || case when v_owned then jsonb_build_object('report', s.report) else '{}'::jsonb end;
end;
$$;
revoke all on function public.report_access_v1(uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.report_access_v1(uuid, text, uuid, jsonb) to service_role;
comment on function public.report_access_v1(uuid, text, uuid, jsonb) is 'Verified server callers only. Free snapshots, atomic credit unlock, and owner-only retrieval.';
