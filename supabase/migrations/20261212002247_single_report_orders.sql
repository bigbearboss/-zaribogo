-- Paid orders confer access. Legacy credit unlocks remain readable.
create table report_private.orders (
  report_id uuid primary key,
  user_id uuid not null,
  payment_id text unique not null default replace(gen_random_uuid()::text, '-', ''),
  amount integer not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','paid','partial','cancelled')),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  foreign key (report_id,user_id) references report_private.snapshots(id,user_id) on delete cascade
);
create index orders_user_created on report_private.orders(user_id,created_at desc);
alter table report_private.orders enable row level security;
revoke all on report_private.orders from public, anon, authenticated;
grant select, insert, update (status,paid_at) on report_private.orders to service_role;
alter table report_private.sales_settings add column price_krw integer not null default 4900 check(price_krw > 0);
update report_private.sales_settings set enabled=false;

create or replace function public.report_access_v1(
  p_user_id uuid, p_action text, p_report_id uuid default null, p_payload jsonb default '{}'::jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  s report_private.snapshots%rowtype;
  o report_private.orders%rowtype;

  v_price integer;
  v_owned boolean;
  v_enabled boolean;
  v_reasons jsonb;

  v_items jsonb;
  v_offset integer;
  v_limit integer;
  v_active boolean;
  v_withdrawn timestamptz;
begin
  -- Service-only lookup for a signed provider notification.
  if p_action = 'lookup' then
    select * into o from report_private.orders where payment_id = p_payload->>'paymentId';
    if not found then return jsonb_build_object('ok',false,'code','NOT_FOUND'); end if;
    return jsonb_build_object('ok',true,'userId',o.user_id,'id',o.report_id,'amount',o.amount,'paymentId',o.payment_id);
  end if;
  if p_user_id is null then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  -- Keep the existing withdrawal/rejoin policy: old reports stay hidden after rejoin.
  -- This lock also serializes unlock against the existing profile deactivation.
  select is_active, withdrawn_at into v_active, v_withdrawn from public.profiles where id = p_user_id for share;
  if not found or v_active is false then
    if p_action = 'list' then return jsonb_build_object('ok', true, 'reports', '[]'::jsonb, 'nextOffset', null); end if;
    return jsonb_build_object('ok', false, 'code', 'ACCOUNT_INACTIVE');
  end if;
  if p_action = 'orders' then
    select coalesce(jsonb_agg(jsonb_build_object('id',q.id,'title',q.title,'paymentId',r.payment_id,
      'createdAt',coalesce(r.paid_at,r.created_at),'amount',r.amount,'status',r.status) order by r.created_at desc),'[]'::jsonb)
      into v_items from report_private.orders r join report_private.snapshots q on r.report_id=q.id
      where r.user_id=p_user_id and (v_withdrawn is null or q.created_at>v_withdrawn)
        and (r.status <> 'pending' or q.expires_at > now());
    return jsonb_build_object('ok',true,'orders',v_items);
  elsif p_action = 'list' then
    v_offset := coalesce((p_payload->>'offset')::integer, 0);
    v_limit := coalesce((p_payload->>'limit')::integer, 100);
    if v_offset < 0 or v_offset > 100000 or v_limit < 1 or v_limit > 100 then
      return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
    end if;
    select coalesce(jsonb_agg(x.item order by x.unlocked_at desc, x.id desc), '[]'::jsonb) into v_items from (
      select q.id, u.unlocked_at, jsonb_build_object('id', q.id, 'title', q.title,
        'location', q.preview->>'address', 'business_type', q.industry_code,
        'created_at', u.unlocked_at, 'report_created_at', q.created_at, 'amount', u.amount) as item
      from (
        select report_id,user_id,unlocked_at,null::integer as amount from report_private.unlocks
        union all
        select report_id,user_id,paid_at,amount from report_private.orders where status='paid'
      ) u join report_private.snapshots q on q.id = u.report_id and q.user_id = u.user_id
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
  elsif p_action in ('get', 'checkout', 'verify', 'settle') then
    select * into s from report_private.snapshots where id = p_report_id and user_id = p_user_id
      and (v_withdrawn is null or created_at > v_withdrawn) for update;
    if not found then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  else return jsonb_build_object('ok', false, 'code', 'INVALID_INPUT');
  end if;

  select exists(select 1 from report_private.unlocks where report_id = s.id and user_id = p_user_id) into v_owned;
  select price_krw,enabled into v_price,v_enabled from report_private.sales_settings where singleton;
  select * into o from report_private.orders where report_id=s.id and user_id=p_user_id;
  if p_action='settle' then
    -- Only the server submits a state after looking up this order with the payment provider.
    if o.payment_id is null or o.payment_id is distinct from p_payload->>'paymentId'
       or o.amount is distinct from (p_payload->>'amount')::integer
       or (p_payload->>'status') is null or p_payload->>'status' not in ('paid','partial','cancelled') then
      return jsonb_build_object('ok',false,'code','INVALID_INPUT');
    end if;
    -- Late confirmations are valid even after expiry. Refunds cannot be reversed by older notifications.
    if o.status='pending' or (o.status='paid' and p_payload->>'status' in ('partial','cancelled'))
       or (o.status='partial' and p_payload->>'status'='cancelled') then
      update report_private.orders set status=p_payload->>'status', paid_at=coalesce(paid_at,now())
      where report_id=s.id returning * into o;
    end if;
    return jsonb_build_object('ok',true,'status',o.status);
  end if;
  v_owned := v_owned or coalesce(o.status='paid',false);
  if p_action='verify' then
    return jsonb_build_object('ok',true,'paymentId',o.payment_id,'amount',o.amount,'status',o.status);
  end if;
  if not v_owned and s.expires_at <= now() then return jsonb_build_object('ok',false,'code','EXPIRED'); end if;
  v_enabled := coalesce(v_enabled,false) and coalesce(o.status='pending',true);
  if p_action='checkout' then
    if v_owned then return jsonb_build_object('ok',true,'purchased',true); end if;
    if not v_enabled then return jsonb_build_object('ok',false,'code','SALES_DISABLED'); end if;
    if not s.purchasable then return jsonb_build_object('ok',false,'code','NOT_READY'); end if;
    if o.payment_id is null then
      insert into report_private.orders(report_id,user_id,amount) values(s.id,p_user_id,v_price) returning * into o;
    end if;
    return jsonb_build_object('ok',true,'paymentId',o.payment_id,'amount',o.amount);
  end if;
  v_reasons := s.blockers;
  if o.status in ('cancelled','partial') then v_reasons := jsonb_build_array('취소 또는 환불된 주문입니다.');
  elsif not v_enabled then v_reasons := v_reasons || jsonb_build_array('심층 보고서는 검증을 마친 뒤 공개합니다.'); end if;
  return jsonb_build_object('ok', true, 'id', s.id, 'preview', s.preview,
    'offer', jsonb_build_object('available', v_enabled and s.purchasable and not v_owned,
      'purchased', v_owned, 'priceKrw', coalesce(o.amount,v_price), 'orderStatus', o.status,
      'blockers', case when v_owned then '[]'::jsonb else v_reasons end, 'expiresAt', s.expires_at))
    || case when v_owned then jsonb_build_object('report', s.report) else '{}'::jsonb end;
end;
$$;
revoke all on function public.report_access_v1(uuid, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.report_access_v1(uuid, text, uuid, jsonb) to service_role;
comment on function public.report_access_v1(uuid, text, uuid, jsonb) is 'Verified server callers only. Free snapshots, verified single-report orders, and owner-only retrieval.';
