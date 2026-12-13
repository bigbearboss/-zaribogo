alter table report_private.snapshots
  add column question_started timestamptz,
  add column advice_started timestamptz,
  add column advice_attempts smallint not null default 0;

-- Claim under a row lock. Never hold the transaction open during generation.
create function public.report_enrichment_v1(p_user_id uuid,p_report_id uuid,p_action text,p_payload jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  access_result jsonb;
  s report_private.snapshots%rowtype;
begin
  if p_action = 'question' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user_id::text,9173));
  end if;
  access_result := public.report_access_v1(p_user_id,'get',p_report_id);
  if access_result->>'ok' is distinct from 'true' then return access_result; end if;
  select * into s from report_private.snapshots where id=p_report_id and user_id=p_user_id for update;
  if not found then return '{"ok":false}'::jsonb; end if;
  if p_action='question' then
    if p_payload is null then
      if s.question_started is not null or s.preview ? 'aiQuestion' or
        (select count(*) from report_private.snapshots where user_id=p_user_id and question_started>now()-interval '1 day') >= 20
        then return '{"claimed":false}'::jsonb; end if;
      update report_private.snapshots set question_started=now() where id=s.id;
      return '{"claimed":true}'::jsonb;
    elsif s.question_started is not null and not (s.preview ? 'aiQuestion') and jsonb_typeof(p_payload)='string' then
      update report_private.snapshots set preview=jsonb_set(preview,'{aiQuestion}',p_payload) where id=s.id;
    end if;
  elsif p_action='advice' and access_result->'offer'->>'orderStatus'='paid' and access_result ? 'report' then
    if p_payload is null then
      if s.report ? 'advice' or s.advice_attempts>=3 or s.advice_started>now()-interval '2 minutes'
        then return '{"claimed":false}'::jsonb; end if;
      update report_private.snapshots set advice_started=now(),advice_attempts=advice_attempts+1 where id=s.id;
      return '{"claimed":true}'::jsonb;
    elsif s.advice_started is not null and not (s.report ? 'advice') and jsonb_typeof(p_payload)='object' then
      update report_private.snapshots set report=jsonb_set(report,'{advice}',p_payload) where id=s.id;
    end if;
  end if;
  return public.report_access_v1(p_user_id,'get',p_report_id);
end;
$$;
revoke all on function public.report_enrichment_v1(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.report_enrichment_v1(uuid,uuid,text,jsonb) to service_role;
