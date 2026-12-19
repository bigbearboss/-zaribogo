-- One atomic release per source digest. No user queries or raw addresses.
create table report_private.reb_cache (
  release_hash text not null check (release_hash ~ '^[a-f0-9]{64}$'),
  prefix text not null check (prefix ~ '^[a-f0-9]{2}$'),
  entries jsonb not null check (jsonb_typeof(entries)='object'),
  primary key (release_hash,prefix)
);
alter table report_private.reb_cache enable row level security;
revoke all on report_private.reb_cache from public,anon,authenticated;

create function public.reb_fill(p_release text,p_shards jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if (select count(*) from jsonb_object_keys(p_shards))<>256 then
    raise exception 'Incomplete release';
  end if;
  insert into report_private.reb_cache(release_hash,prefix,entries)
    select p_release,key,value from jsonb_each(p_shards)
    on conflict do nothing;
  return true;
end;
$$;
create function public.reb_read(p_release text,p_keys text[])
returns jsonb language sql stable security definer set search_path='' as $$
  select case when cardinality(p_keys) between 1 and 90 and exists(
    select from report_private.reb_cache where release_hash=p_release and prefix='00')
  then (select jsonb_object_agg(k,c.entries->k)
    from unnest(p_keys) as t(k) join report_private.reb_cache c
    on c.release_hash=p_release and c.prefix=left(k,2))
  else null end;
$$;
revoke all on function public.reb_fill(text,jsonb),public.reb_read(text,text[]) from public,anon,authenticated;
grant execute on function public.reb_fill(text,jsonb),public.reb_read(text,text[]) to service_role;
