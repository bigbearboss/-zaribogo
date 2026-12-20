-- Self-service profile edits must never grant access to operations.
revoke insert, update on public.profiles from public, anon, authenticated;
revoke insert(is_admin,is_active), update(is_admin,is_active) on public.profiles from public, anon, authenticated;
grant update(full_name) on public.profiles to authenticated;

create or replace function public.admin_overview_v1(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Seoul')::date;
  first_day date;
  since timestamptz;
  result jsonb;
begin
  if not exists (
    select 1 from public.profiles where id = auth.uid() and is_admin is true and is_active is true
  ) then
    raise exception 'Admin access required' using errcode='42501';
  end if;
  if p_days is null or p_days not in (1,7,30,90) then
    raise exception 'Invalid period' using errcode='22023';
  end if;
  first_day := today - (p_days - 1);
  since := first_day::timestamp at time zone 'Asia/Seoul';
  with reports as materialized (
    select s.id,s.user_id,(s.created_at at time zone 'Asia/Seoul')::date as day,
      s.purchasable,s.blockers,s.question_started is not null as attempted,
      s.preview ? 'aiQuestion' as answered,o.status
    from report_private.snapshots s left join report_private.orders o on o.report_id=s.id
    where s.created_at between since and now()
  ), daily as (
    select day,count(*) as n,count(*) filter(where purchasable) as ready
    from reports group by day
  ), issues as (
    select category,count(distinct id) as n from (
      select r.id, case
        when b like '손익%' then '비용 조건 미입력'
        when b like '매출%' then '매출·운영 가정 미입력'
        when b like '반경%' then '반경 인구 근거 부족'
        when b like '선택 업종%' then '경쟁점 분류 미지원'
        when b like '경쟁점 수%' then '경쟁점 기준일 미확인'
        when b like '경쟁점%' then '경쟁점 조회 미완료'
        else '기타 검토 필요' end as category
      from reports r cross join lateral jsonb_array_elements_text(r.blockers) b
      where not r.purchasable
    ) reasons group by category
  )
  select jsonb_build_object(
    'asOf',now(),'days',p_days,
    'sales',(select jsonb_build_object('enabled',enabled,'price',price_krw) from report_private.sales_settings where singleton),
    'members',(select count(*) from public.profiles where is_active is true),
    'joined',(select count(*) from public.profiles where created_at between since and now()),
    'users',count(distinct user_id),'reports',count(*),
    'ready',count(*) filter(where purchasable),
    'ordered',count(status),'converted',count(*) filter(where status='paid'),
    'attempts',count(*) filter(where attempted),'answers',count(*) filter(where attempted and answered),
    'daily',(select jsonb_agg(jsonb_build_object('date',first_day+i,'total',coalesce(n,0),'ready',coalesce(ready,0)) order by i)
      from generate_series(0,p_days-1) i left join daily on day=first_day+i),
    'issues',coalesce((select jsonb_agg(jsonb_build_object('label',category,'value',n) order by n desc,category) from issues),'[]'::jsonb),
    'payments',(select jsonb_build_object(
      'paid',count(*) filter(where status='paid' and paid_at between since and now()),
      'amount',coalesce(sum(amount) filter(where status='paid' and paid_at between since and now()),0),
      'cancelled',count(*) filter(where status='cancelled' and created_at between since and now()),
      'partial',count(*) filter(where status='partial' and created_at between since and now()),
      'pending',count(*) filter(where status='pending' and created_at between since and now())
    ) from report_private.orders),
    'refundQueue',(select count(*) from public.refund_requests where request_status in ('requested','approved'))
  ) into result from reports;
  return result;
end;
$$;
revoke all on function public.admin_overview_v1(integer) from public, anon, authenticated;
grant execute on function public.admin_overview_v1(integer) to authenticated;
