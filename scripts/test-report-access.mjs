import { build } from 'esbuild';
import { mock } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import assert from 'node:assert/strict';
import { parseReportRequest, prepareReportSnapshot, nearbyStores, localEvidence } from '../supabase/functions/report-access/engine.generated.js';

const db = new PGlite();
const out = mkdtempSync(join(tmpdir(), 'zaribogo-access-'));
let passed = 0;
async function test(name, fn) { await fn(); passed++; console.log(`PASS ${name}`); }
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const input = () => ({ requestId: crypto.randomUUID(), location: { lat: 37.7, lng: 126.7, address: '검증용 가상 주소' }, radiusM: 500,
  industryCode: 'cafe', industryName: '카페', financial: { rent: 2000000, maintenance: 300000, labor: 3000000, otherFixed: 700000, insurance: 0,
    variableCostRate: 0.4, ownerPay: 3000000, loanAmount: 20000000, annualInterestRate: 6, loanPrincipal: 500000,
    operatingDays: 25, ticketPrice: 8000, expectedRevenue: 20000000, targetProfit: 1200000, availableCash: 1000000, premium: 12000000 } });
const rpc = async (user, action, id, payload = {}) => (await db.query('select public.report_access_v1($1::uuid, $2, $3::uuid, $4::jsonb) as result', [user, action, id ?? null, JSON.stringify(payload)])).rows[0].result;
const asAdmin = async (sql) => { await db.exec('reset role'); try { return await db.exec(sql); } finally { await db.exec('set role service_role'); } };
const balances = async () => (await db.query('select used_credits from public.usage_credits where user_id=$1', [A])).rows[0].used_credits;
const stage = async ({ user = A, ready = true, requestId = crypto.randomUUID(), hash = 'a'.repeat(64) } = {}) => {
  const snapshot = prepareReportSnapshot(parseReportRequest(input()), null, new Date().toISOString());
  snapshot.report.actions.push('PRIVATE_SENTINEL_ACTION');
  snapshot.report.competition.stores.push({ id: 'private', name: 'PRIVATE_SENTINEL_STORE', address: 'PRIVATE_SENTINEL_ADDRESS', category: '카페', distanceM: 30, match: 'category' });
  return rpc(user, 'stage', null, { request_id: requestId, input_hash: hash, title: '테스트 보고서', industry_code: 'cafe',
    report: snapshot.report, preview: snapshot.preview, purchasable: ready, blockers: ready ? [] : ['점포 자료 검증 필요'] });
};

try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values ('${A}'), ('${B}');
    create table public.profiles(id uuid primary key references auth.users, is_active boolean default true, withdrawn_at timestamptz);
    insert into public.profiles(id) values ('${A}'), ('${B}');
    create function public.process_successful_payment(text,text,timestamptz) returns boolean language sql security definer as 'select true';
    create table public.usage_credits(id uuid primary key default gen_random_uuid(), user_id uuid unique not null references auth.users, total_credits integer, used_credits integer, updated_at timestamptz);
    create table public.credit_transactions(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users, amount integer not null check(amount<>0), type text not null, description text, created_at timestamptz default now());
    insert into public.usage_credits(user_id,total_credits,used_credits) values ('${A}',10,0), ('${B}',0,0);
    grant usage on schema public to service_role; grant select,update on public.usage_credits to service_role; grant select,insert on public.credit_transactions to service_role;
    grant select,update(id) on public.profiles to service_role;`);
  await db.exec(readFileSync(new URL('../supabase/migrations/20261210042128_secure_report_access.sql', import.meta.url), 'utf8'));
  await db.exec('set role service_role');
  await test('Client roles cannot read snapshots, change sales or execute the service RPC', async () => {
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`reset role; set role ${role}`);
      await assert.rejects(rpc(A, 'get', crypto.randomUUID()), /permission denied/);
      await assert.rejects(db.query('select report from report_private.snapshots'), /permission denied/);
      await assert.rejects(db.query('update report_private.sales_settings set enabled=true'), /permission denied/);
      await assert.rejects(db.query("select public.process_successful_payment('order','pg',now())"), /permission denied/);
    }
    await db.exec('reset role; set role service_role');
    assert.equal((await db.query("select public.process_successful_payment('order','pg',now()) ok")).rows[0].ok, true);
  });
  let free;
  await test('Free stage never charges or returns full report fields', async () => {
    free = await stage(); assert.equal(free.ok, true); assert.equal(await balances(), 0);
    assert.equal(free.report, undefined); assert.equal(free.offer.creditCost, 1); assert.equal(free.offer.available, false);
    assert.ok(!JSON.stringify(free).includes('PRIVATE_SENTINEL'));
    assert.equal((await db.query('select count(*)::int n from public.credit_transactions')).rows[0].n, 0);
  });
  await test('Wrong-owner and absent report IDs return the same result without credit use', async () => {
    for (const action of ['get', 'unlock']) assert.deepEqual(await rpc(B, action, free.id), await rpc(B, action, crypto.randomUUID()));
    assert.equal(await balances(), 0);
  });
  await test('Sales switch is enforced by the database, independently of ready snapshots', async () => {
    assert.equal((await rpc(A, 'unlock', free.id)).code, 'SALES_DISABLED'); assert.equal(await balances(), 0);
    await asAdmin('update report_private.sales_settings set enabled=true');
  });
  await test('Incomplete reports remain unavailable and do not charge when sales are enabled', async () => {
    const incomplete = await stage({ ready: false }); assert.equal(incomplete.offer.available, false);
    assert.equal((await rpc(A, 'unlock', incomplete.id)).code, 'NOT_READY'); assert.equal(await balances(), 0);
  });
  await test('Zero or corrupt credit balances cannot unlock a report', async () => {
    const empty = await stage({ user: B });
    assert.equal((await rpc(B, 'unlock', empty.id)).code, 'INSUFFICIENT_CREDITS');
    await asAdmin(`update public.usage_credits set total_credits=null where user_id='${B}'`);
    assert.equal((await rpc(B, 'unlock', empty.id)).code, 'INSUFFICIENT_CREDITS');
  });
  await test('Unlock issues ownership, an exact one-credit ledger entry, and full content atomically', async () => {
    const full = await rpc(A, 'unlock', free.id);
    assert.equal(full.offer.purchased, true); assert.equal(full.offer.remainingCredits, 9);
    assert.ok(JSON.stringify(full.report).includes('PRIVATE_SENTINEL_STORE')); assert.equal(await balances(), 1);
    const ledger = (await db.query('select amount,type from public.credit_transactions')).rows;
    assert.deepEqual(ledger, [{ amount: -1, type: 'usage' }]);
  });
  await test('Repeated and queued unlock requests return the same owned version without another charge', async () => {
    const responses = await Promise.all(Array.from({ length: 8 }, () => rpc(A, 'unlock', free.id)));
    assert.ok(responses.every(r => r.offer.purchased && r.id === free.id)); assert.equal(await balances(), 1);
    assert.equal((await db.query('select count(*)::int n from public.credit_transactions')).rows[0].n, 1);
  });
  await test('Purchased reports stay readable after the sales switch is off and the preview expires', async () => {
    await asAdmin(`update report_private.sales_settings set enabled=false; update report_private.snapshots set expires_at=now()-interval '1 day' where id='${free.id}'`);
    assert.equal((await rpc(A, 'get', free.id)).offer.purchased, true);
    assert.equal((await rpc(A, 'unlock', free.id)).offer.purchased, true); assert.equal(await balances(), 1);
    await asAdmin('update report_private.sales_settings set enabled=true');
  });
  await test('Expired unpaid previews do not charge or return detailed content', async () => {
    const old = await stage();
    await asAdmin(`update report_private.snapshots set expires_at=now()-interval '1 day' where id='${old.id}'`);
    assert.equal((await rpc(A, 'get', old.id)).code, 'EXPIRED'); assert.equal((await rpc(A, 'unlock', old.id)).code, 'EXPIRED');
    assert.equal(await balances(), 1);
  });
  await test('Retry keys reuse the original snapshot and reject altered conditions', async () => {
    const requestId = crypto.randomUUID(); const first = await stage({ requestId });
    assert.equal((await stage({ requestId })).id, first.id);
    assert.equal((await stage({ requestId, hash: 'b'.repeat(64) })).code, 'IDEMPOTENCY_CONFLICT');
  });
  await test('Failure to issue ownership rolls back both credit use and the ledger entry', async () => {
    const fail = await stage();
    await asAdmin(`create function report_private.test_failure() returns trigger language plpgsql as $$ begin raise exception 'Injected ownership failure'; end $$;
      create trigger test_failure before insert on report_private.unlocks for each row execute function report_private.test_failure();`);
    await assert.rejects(rpc(A, 'unlock', fail.id), /Injected ownership failure/);
    assert.equal(await balances(), 1); assert.equal((await rpc(A, 'get', fail.id)).offer.purchased, false);
    assert.equal((await db.query('select count(*)::int n from public.credit_transactions')).rows[0].n, 1);
    await asAdmin('drop trigger test_failure on report_private.unlocks; drop function report_private.test_failure();');
  });
  await test('Purchased list contains only owned metadata, and does not expose detailed JSON', async () => {
    const mine = await rpc(A, 'list', null, { limit: 100, offset: 0 }); const other = await rpc(B, 'list');
    assert.equal(mine.reports.length, 1); assert.equal(mine.reports[0].id, free.id); assert.deepEqual(other.reports, []);
    assert.ok(!JSON.stringify(mine).includes('PRIVATE_SENTINEL')); assert.equal(mine.reports[0].report, undefined);
  });

  // Upgrade the database with a legacy purchase already recorded.
  await db.exec('reset role');
  await db.exec(readFileSync(new URL('../supabase/migrations/20261212002247_single_report_orders.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../supabase/migrations/20261212104742_report_price_2900.sql', import.meta.url), 'utf8'));
  await db.exec(readFileSync(new URL('../supabase/migrations/20261213031744_report_consultation_cache.sql',import.meta.url),'utf8'));
  await db.exec('set role service_role');
  const enrich = async args => (await db.query('select public.report_enrichment_v1($1::uuid,$2::uuid,$3,$4::jsonb) as result',
    [args.p_user_id,args.p_report_id,args.p_action,JSON.stringify(args.p_payload) ?? null])).rows[0].result;
  let generations=0;
  await test('Upgrade preserves old ownership but retires credit purchases', async () => {
    assert.equal((await rpc(A, 'get', free.id)).offer.purchased, true);
    assert.equal((await rpc(A, 'unlock', free.id)).code, 'INVALID_INPUT');
    assert.equal((await rpc(A, 'checkout', (await stage()).id)).code, 'SALES_DISABLED');
    await asAdmin('update report_private.sales_settings set enabled=true');
    assert.equal((await rpc(A, 'checkout', (await stage({ready:false})).id)).code, 'NOT_READY');
    for (const role of ['anon','authenticated']) {
      await db.exec('reset role; set role ' + role);
      await assert.rejects(db.query('select * from report_private.orders'), /permission denied/);
      await assert.rejects(rpc(A, 'settle', free.id), /permission denied/);
    }
    await db.exec('reset role; set role service_role');
  });
  writeFileSync(join(out, 'engine.generated.js'), readFileSync(new URL('../supabase/functions/report-access/engine.generated.js', import.meta.url)));
  writeFileSync(join(out, 'package.json'), '{"type":"module"}');
  for (const name of ['handler','payment','question','advice']) {
    const code = readFileSync(new URL('../supabase/functions/report-access/' + name + '.ts', import.meta.url), 'utf8');
    writeFileSync(join(out, name + '.js'), ts.transpileModule(code.replace('./payment.ts','./payment.js'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText);
  }
  await test('Official matched district data remains paid, ambiguous profiles and mismatched regions are skipped',async()=>{
    const regionMeta={adm_cd:'11020550',sido_nm:'서울특별시',sgg_nm:'중구',emdong_nm:'명동'};
    const sample=(change={},industryCode='cafe')=>prepareReportSnapshot({...input(),industryCode},{regionMeta:{...regionMeta,...change}},new Date().toISOString());
    const snapshot=sample();
    assert.deepEqual(snapshot.report.districtMarket.now,[8,17,20869742444]);
    assert.deepEqual(snapshot.report.districtMarket.prior,[8,7,24536239839]);
    assert.equal(snapshot.report.districtMarket.quarter,20254);
    assert.equal(snapshot.report.districtMarket.stores,326);
    assert.equal(snapshot.report.outletComparison.monthlyReference,Math.round(20869742444/978));
    assert.ok(!('outletComparison' in snapshot.preview));
    assert.ok(!JSON.stringify(snapshot.preview).includes('20869742444'));
    assert.equal(sample({sgg_nm:'마포구'}).report.districtMarket,undefined);
    assert.equal(sample({sido_nm:'경기도'}).report.districtMarket,undefined);
    assert.equal(sample({},'restaurant_western').report.districtMarket,undefined);
    assert.equal(sample({sgg_nm:'강남구',emdong_nm:'역삼제1동'}).report.districtMarket.area,'강남구 역삼1동');
  });
  const fakeShop = {bizesId:'sample',bizesNm:'PRIVATE_CAFE',indsSclsCd:'I21201',lat:37.701,lon:126.7};
  const page = (items, totalCount=items.length) => Response.json({header:{resultCode:'00'},body:{items,totalCount}});
  await test('Server counts verified radius rows without exposing names or assuming a survey date', async () => {
    const req=input();
    const stores=await nearbyStores(req,'mock','',async url=>{
      assert.equal(url.searchParams.get('cx'),'126.7');
      assert.equal(url.searchParams.get('radius'),'500');
      assert.ok(!url.href.includes('address'));
      return url.searchParams.get('pageNo')==='1' ? page([fakeShop],2) : page([{...fakeShop,bizesId:'outside',lat:37.71}],2);
    });
    assert.equal(stores.count,1);
    assert.equal(stores.referenceDate,null);
    const census={population:{year:2024,tot_family:9999},radiusPopulation:{status:'estimated',radiusM:500,households:1400,population:3000,cellCount:3,knownPopulationCells:3,boundaryCoverage:1,boundaryYear:2024}};
    const snap=prepareReportSnapshot(req,census,new Date().toISOString(),localEvidence(census,500,stores));
    assert.equal(snap.preview.population.households,1400);
    assert.equal(snap.preview.competition.count,1);
    assert.equal(snap.purchasable,false);
    assert.ok(!JSON.stringify(snap.preview).includes('PRIVATE_CAFE'));
    assert.equal(localEvidence(census,300,stores).competitionEvidence.count,null);
  });
  await test('SEMAS months remain months and incompatible pages cannot be added',async()=>{
    const fetchMonth=(month,other=month)=>async url=>{
      const n=Number(url.searchParams.get('pageNo'));
      return Response.json({header:{resultCode:'00'},body:{stdrYm:n===1?month:other,totalCount:2,items:[{...fakeShop,bizesId:String(n)}]}});
    };
    const mixedRows = [ {...fakeShop,stdrYm:'202509'}, {...fakeShop,bizesId:'other'} ];
    await assert.rejects(nearbyStores(input(),'mock','',async()=>page(mixedRows)), /INCOMPLETE_STORE_MONTH/);
    const stores=await nearbyStores(input(),'mock','',fetchMonth('202509','2025-09'));
    assert.equal(stores.referenceMonth,'2025-09');
    assert.equal(stores.referenceDate,null);
    for(const value of ['202513','209901','202510',null])
      await assert.rejects(nearbyStores(input(),'mock','',fetchMonth('202509',value)));
    await assert.rejects(nearbyStores(input(),'mock','2025-06-30',fetchMonth('202509')));
  });
  await test('Retry only transient failures and preserve valid survey dates',async()=>{
    let calls=0;
    const data=await nearbyStores(input(),'mock','2025-09-30',async()=>++calls===1?new Response('',{status:503}):page([fakeShop]));
    assert.equal(calls,2);
    assert.equal(data.referenceDate,'2025-09-30');
    assert.equal(data.count,1);
    calls=0;
    await assert.rejects(nearbyStores(input(),'mock','',async()=>{calls++;return new Response('',{status:403});}));
    assert.equal(calls,1);
    const zero=await nearbyStores(input(),'mock','',async()=>page('',0));
    assert.equal(zero.count,0);
    await assert.rejects(nearbyStores(input(),'mock','',async()=>page('',1)));
  });
  await test('Incomplete, duplicate and invalid source pages cannot become zero competitors', async () => {
    for (const items of [[],[fakeShop],[{...fakeShop,lat:null}]]) {
      await assert.rejects(nearbyStores(input(),'mock','',async()=>page(items,2)));
    }
    const clear=await nearbyStores(input(),'mock','2025-02-30',async()=>page([]));
    assert.equal(clear.count,0);
    assert.equal(clear.referenceDate,null);
  });
  await test('Portal error 10 is distinct from an empty radius and never echoes raw input', async () => {
    const reply = async()=>Response.json({OpenAPI_ServiceResponse:{cmmMsgHeader:{
      returnReasonCode:'10', errMsg:'INVALID_REQUEST_PARAMETER_ERROR',returnAuthMsg:'private'
    }}});
    await assert.rejects(nearbyStores(input(),'mock','',reply),{message:'STORE_INVALID_PARAMETER'});
  });
  const { consult } = await import(pathToFileURL(join(out,'advice.js')));
  await test('Consultation excludes raw addresses and rejects invented amounts', async () => {
    const {report} = prepareReportSnapshot(parseReportRequest(input()),null,new Date().toISOString());
    report.districtMarket={area:'비공개동',sector:'커피-음료',quarter:20254,now:[1,3,100],prior:[2,2,90]};
    report.outletComparison={monthlyReference:10000000,cashFloorGap:3000000,gapPercent:30,extraOrders:15,cashAtReference:-1800000};
    report.population.changes=[{metric:'가구',from:2021,to:2024,before:100,after:130}];
    report.competition={status:'available',count:2,stores:[{match:'keyword',distanceM:1},{match:'category',distanceM:60}]};
    const run = priority => consult('mock','카페',report,async (_,opts)=>{
      const body=JSON.parse(opts.body);
      assert.equal(body.store,false);
      assert.ok(!body.input.includes('비공개동'));
      assert.equal(JSON.parse(body.input).outletComparison.extraOrders,15);
      assert.deepEqual(JSON.parse(body.input).districtMarket.current,[1,3,100]);
      assert.ok(!body.input.includes(report.address));
      assert.deepEqual(JSON.parse(body.input).districtChanges,report.population.changes);
      assert.deepEqual(JSON.parse(body.input).competition.nearestCategoryMeters,[60]);
      const text=JSON.stringify({priority,demand:'주문 확인',negotiation:'월세 협의',stop:'보류 조건'});
      return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]});
    });
    assert.equal((await run('비용 확인')).priority,'비용 확인');
    report.economics.input.loanAmount=0;
    report.economics.input.loanPrincipal=0;
    assert.equal(await run('대출 상환 내역을 확인하세요'),undefined);
    assert.equal(await run('매출 999만원'),undefined);
    assert.equal(await run('무조건 계약하세요'),undefined);
    assert.equal(await run('매출 삼천만원'),undefined);
    assert.equal(await run('주문 확인'),undefined);
    assert.equal(await run('매출 ９９만원'),undefined);
    assert.equal(await run('<script>위험</script>'),undefined);
  });
  await test('Only one worker can claim a question and no unpaid user can claim advice',async()=>{
    const sample=await stage();
    const task={p_user_id:A,p_report_id:sample.id,p_action:'question'};
    assert.equal((await enrich(task)).claimed,true);
    assert.equal((await enrich(task)).claimed,false);
    assert.ok(!(await enrich({...task,p_action:'advice'})).claimed);
    assert.ok(!(await enrich({...task,p_user_id:B})).claimed);
  });
  const { fieldQuestion } = await import(pathToFileURL(join(out,'question.js')));
  await test('AI accepts a question only, never numerical forecasts or markup', async () => {
    const run = text => fieldQuestion('mock',{},async () => Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text}]}]}));
    const good = '평일과 주말의 주문 내역을 나누어 보여주실 수 있나요?';
    assert.equal(await run(good),good);
    for (const text of ['대출 상환 자료를 볼 수 있을까요?', '가'.repeat(70)+'?', '매출이 20% 늘어난다고 하셨나요?', '<b>결과</b>', '확실히 성공합니다.']) assert.equal(await run(text),undefined);
  });
  const { createReportHandler } = await import(pathToFileURL(join(out, 'handler.js')));
  let rpcCalls = 0, censusCalls = 0, questions = 0;
  const handler = createReportHandler({ authenticate: async token => token === 'Bearer test-a' ? A : null,
    enrich, question: async facts => { questions++; assert.deepEqual(Object.keys(facts).sort(), ['competition','decision','population','sector']); return '요일별 주문 내역을 확인할 수 있을까요?'; },
    rpc: async args => { rpcCalls++; return rpc(args.p_user_id, args.p_action, args.p_report_id, args.p_payload); },
    census: async () => { censusCalls++; return null; } });
  const request = (body, token = 'Bearer test-a') => new Request('https://test.invalid/report-access', { method: 'POST', headers: { authorization: token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const settings = {storeId:'store',channelKey:'channel',secret:'private-secret',mode:'LIVE',webhookSecret:'hook'};
  let payment;
  const shop = createReportHandler({ authenticate: async () => A, rpc: args => rpc(args.p_user_id,args.p_action,args.p_report_id,args.p_payload),
    enrich, advice: async () => { generations++; return {priority:'테스트'}; },
    payment: settings, request: async () => payment ? Response.json(payment) : new Response(null,{status:404}), census: async () => null });
  const item = await stage();
  const buy = async (action, fields={}) => (await shop(request({action, reportId:item.id,...fields}))).json();
  await test('One report maps to a single order without debiting legacy credits', async () => {
    assert.equal((await rpc(A, 'orders')).orders.length,0);
    assert.equal((await rpc(B,'checkout',item.id)).code,'NOT_FOUND');
    assert.equal((await buy('checkout',{amount:1})).code,'INVALID_INPUT');
    assert.equal((await buy('settle')).code,'INVALID_INPUT');
    assert.equal((await buy('unlock')).code,'INVALID_INPUT');
    const order = await buy('checkout');
    assert.equal(order.amount,2900); assert.equal((await buy('checkout')).paymentId,order.paymentId);
    assert.equal((await buy('get')).report,undefined);
    assert.equal((await rpc(B,'orders')).orders.length,0);
    assert.ok(!JSON.stringify(order).includes('private-secret'));
    payment={id:order.paymentId,status:'PAID',storeId:'store',currency:'KRW',amount:{total:2900,cancelled:0},channel:{type:'LIVE',key:'channel'}};
  });
  await test('Wrong channel, test mode, store, currency, order and amount never grant access', async () => {
    const valid=payment;
    for(const patch of [{channel:{type:'TEST',key:'channel'}},{channel:{type:'LIVE',key:'other'}},{storeId:'other'},
      {currency:'USD'},{id:'other'},{amount:{total:4900,cancelled:0}},{amount:{total:1,cancelled:0}},{status:'FAILED'},{status:'PAY_PENDING'}]) {
      payment={...valid,...patch};
      const result=await buy('get'); assert.equal(result.report,undefined); assert.equal(result.offer.purchased,false);
    }
    payment=valid;
  });
  await test('Verified payment grants only this report once, even on delayed return',async()=>{
    await asAdmin(`update report_private.snapshots set expires_at=now()-interval '1 day' where id='${item.id}'`);
    assert.equal(generations,0);
    assert.equal((await buy('get')).report.advice.priority,'테스트');
    assert.equal((await buy('get')).report.advice.priority,'테스트');
    assert.equal(generations,1);
    assert.equal((await buy('checkout')).purchased,true);
    assert.equal((await rpc(A,'list')).reports.length,2);
    assert.equal((await rpc(B,'get',item.id)).code,'NOT_FOUND');
    assert.equal(await balances(),1);
  });
  await test('Full cancellation revokes access permanently even if paid notification arrives late',async()=>{
    const order=await rpc(null,'lookup',null,{paymentId:payment.id});
    assert.equal(order.userId,A); assert.equal(order.id,item.id);
    const {reconcile}=await import(pathToFileURL(join(out,'payment.js')));
    for(const status of ['CANCELLED','PAID']) {
      await reconcile(settings,args=>rpc(args.p_user_id,args.p_action,args.p_report_id,args.p_payload),A,item.id,order,async()=>Response.json({...payment,status}));
      assert.equal((await buy('get')).report,undefined);
      assert.equal((await rpc(A,'orders')).orders[0].status,'cancelled');
      assert.equal((await rpc(A,'list')).reports.length,1);
    }
  });
  await test('Missing/revoked authentication is rejected before database access', async () => {
    const before = rpcCalls;
    assert.equal((await handler(request({ action: 'get', reportId: free.id }, ''))).status, 401);
    assert.equal((await handler(request({ action: 'get', reportId: free.id }, 'Bearer revoked'))).status, 401);
    assert.equal(rpcCalls, before);
  });
  await test('Caller cannot supply another owner, fake evidence, a price or a full report', async () => {
    for (const field of ['userId', 'report', 'creditCost', 'purchasable']) {
      assert.equal((await handler(request({ action: 'unlock', reportId: free.id, [field]: B }))).status, 400);
      assert.equal((await handler(request({ action: 'preview', input: { ...input(), [field]: {} } }))).status, 400);
    }
  });
  await test('Server preview response is free-only and resumes retries without fetching data again', async () => {
    const body = { action: 'preview', input: input() };
    const response = await handler(request(body)); const first = await response.json();
    assert.equal(response.status, 200); assert.equal(first.report, undefined); assert.equal(first.offer.available, false);
    assert.match(first.preview.aiQuestion, /요일별/); const before = questions; const count = censusCalls; const again = await (await handler(request(body))).json();
    assert.equal(questions,before); assert.equal(again.id, first.id); assert.equal(censusCalls, count); assert.equal(await balances(), 1);
  });
  await test('Malformed numbers, geography, radii, unknown fields and oversized bodies fail closed', async () => {
    for (const patch of [{ radiusM: 1001 }, { location: { lat: 1, lng: 1, address: 'x' } }, { financial: { ...input().financial, rent: '2000000' } }, { financial: { ...input().financial, ownerPay: undefined } }]) {
      assert.equal((await handler(request({ action: 'preview', input: { ...input(), ...patch } }))).status, 400);
    }
    assert.equal((await handler(request({ action: 'preview', input: 'x'.repeat(17000) }))).status, 413);
    assert.equal((await handler(request({ action: 'list', offset: -1 }))).status, 400);
  });
  await test('Dependency errors never expose service credentials or provider response bodies', async () => {
    const fail = createReportHandler({ authenticate: async () => A, rpc: async () => { throw new Error('SECRET_PROVIDER_RESPONSE'); }, census: async () => null });
    const response = await fail(request({ action: 'get', reportId: free.id }));
    assert.equal(response.status, 503); assert.ok(!(await response.text()).includes('SECRET_PROVIDER_RESPONSE'));
  });
  await test('SEMAS two-page evidence controls preview offers across KST New Year', async () => {
    const ui = join(out,'ui.mjs');
    await build({stdin:{contents:"export * from './src/ui/freeConsultingReport'; export * from './src/ui/consultingReport'",resolveDir:process.cwd()},
      bundle:true,format:'esm',outfile:ui,loader:{'.css':'empty'}});
    const { freeConsultingReportHtml, consultingReportHtml } = await import(pathToFileURL(ui));
    const january = '2025-12-31T15:00:00Z';
    const december = '2025-12-31T14:59:59Z';
    const census = {population:{year:2024,tot_family:9999},radiusPopulation:{status:'estimated',radiusM:500,households:1400,population:3000,cellCount:3,knownPopulationCells:3,boundaryCoverage:1,boundaryYear:2024}};
    for (const [first, second, allowed, now = january, asOf = ''] of [
      ['202601','2026-01',true], ['202512','202512',true], ['202511','202511',true],
      ['202510','202510',true], ['202509','202509',false], ['202509','202509',true,december],
      ['202601','202601',false,december], [null,null,false,january,'2025-12-31'],
      ['202512',null,false], [null,'202512',false], ['202512','202511',false]
    ]) {
      let staged;
      const previewHandler = createReportHandler({
        authenticate: async () => B, payment: settings, now: () => now, census: async () => census,
        rpc: args => {
          if (args.p_action === 'stage') staged = args.p_payload;
          return rpc(args.p_user_id,args.p_action,args.p_report_id,args.p_payload);
        },
        stores: req => nearbyStores(req,'mock',asOf,async url => {
          const n = url.searchParams.get('pageNo');
          return Response.json({header:{resultCode:'00'},body:{stdrYm:n==='1'?first:second,
            totalCount:2,items:[{...fakeShop,bizesId:n}]}});
        })
      });
      let result;
      mock.timers.enable({apis:['Date'],now:Date.parse(now)});
      try {
        result = await (await previewHandler(request({action:'preview',input:input()}))).json();
      } finally { mock.timers.reset(); }
      assert.equal(result.offer?.available,allowed,JSON.stringify([first,second,now,result.code,result.offer?.blockers]));
      assert.equal(result.report,undefined);
      assert.ok(!JSON.stringify(result.preview).includes('PRIVATE_CAFE'));
      const html = freeConsultingReportHtml(result.preview,result);
      assert.equal(html.includes('유료 공개 준비 중'),!allowed);
      assert.ok(!html.includes('PRIVATE_CAFE'));
      const c = result.preview.competition;
      if (allowed) {
        const full = consultingReportHtml(staged.report,{access:'full'});
        assert.ok(full.includes('PRIVATE_CAFE') && full.includes(c.referenceMonth));
        assert.ok(html.includes(c.referenceMonth));
      }
      if ((first === second || allowed) && !(now === december && first === '202601')) {
        assert.equal(c.count,2);
        assert.deepEqual(c.datasets,['소상공인시장진흥공단 상가(상권)정보']);
        assert.equal(c.referenceMonth,first && first.slice(0,4)+'-'+first.slice(4));
        if (!allowed) assert.match(result.offer.blockers.join(' '),/기준월/);
      } else assert.equal(c.count,null);
    }
  });
  await test('Deactivation blocks access and rejoining does not restore reports hidden by withdrawal', async () => {
    await asAdmin(`update public.profiles set is_active=false,withdrawn_at=now() where id='${A}'`);
    assert.equal((await rpc(A, 'get', free.id)).code, 'ACCOUNT_INACTIVE');
    assert.deepEqual((await rpc(A, 'list')).reports, []);
    await asAdmin(`update public.profiles set is_active=true where id='${A}'`);
    assert.equal((await rpc(A, 'get', free.id)).code, 'NOT_FOUND');
    assert.deepEqual((await rpc(A, 'list')).reports, []);
    assert.equal(await balances(), 1);
  });
  console.log(`${passed} report access checks passed. PostgreSQL execution uses isolated PGlite; this is not a multi-connection load test.`);
} finally { await db.close(); rmSync(out, { recursive: true, force: true }); }
