import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated;
  create schema auth; create schema report_private;
  create function auth.uid() returns integer language sql as $$select current_setting('test.uid')::int$$;
  create table public.profiles(id int, is_admin boolean,is_active boolean,created_at timestamptz default now(),full_name text);
  grant all on public.profiles to authenticated;
  insert into public.profiles values(1,true,true),(2,false,true),(3,true,false);
  create table report_private.sales_settings(singleton boolean,enabled boolean,price_krw int);
  insert into report_private.sales_settings values(true,false,2900);
  create table report_private.snapshots(id int,user_id int,purchasable boolean,blockers jsonb,preview jsonb,question_started timestamptz, created_at timestamptz default now());
  insert into report_private.snapshots values
    (1,2,true,'[]','{"aiQuestion":"private"}',now(),now()),
    (2,2,false,'["private","private"]','{}',null,now()),
    (3,2,true,'[]','{}',null,now()-interval '91 days');
  create table report_private.orders(report_id int,status text,amount int,created_at timestamptz default now(),paid_at timestamptz default now());
  insert into report_private.orders values (1,'paid',2900),(3,'partial',6900);
  create table public.refund_requests(request_status text);
`);
await db.exec(readFileSync('supabase/migrations/20261220050824_admin_overview.sql','utf8'));
const rpc = d => db.query('select public.admin_overview_v1($1) as data',[d]).then(r=>r.rows[0].data);
await db.exec("set role anon; set test.uid='1'");
await assert.rejects(rpc(7),{code:'42501'});
await db.exec("set role authenticated; set test.uid='2'");
await assert.rejects(db.exec('update profiles set is_admin=true'),{code:'42501'});
await assert.rejects(rpc(7),{code:'42501'});
await db.exec("set test.uid='3'");
await assert.rejects(rpc(7),{code:'42501'});
await db.exec("set test.uid='1'");
await assert.rejects(rpc(999),{code:'22023'});
for (const d of [1,7,30,90]) {
  const a=await rpc(d);
  assert.equal(a.daily.length,d);
  assert.equal(a.daily.at(-1).total,2);
  assert.equal(a.reports,2);
  assert.equal(a.ready,1);
  assert.equal(a.users,1);
  assert.equal(a.answers,1);
  assert.equal(a.issues[0].value,1);
  assert.equal(a.payments.amount,2900);
  assert.equal(JSON.stringify(a).includes('private'),false);
}
await db.close();
console.log('Admin authorization, period, privacy and metrics passed');
