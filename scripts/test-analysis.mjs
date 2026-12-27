import ts from 'typescript';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const out = mkdtempSync(join(tmpdir(), 'zaribogo-analysis-'));
let passed = 0;
function test(name, fn) { fn(); passed++; console.log(`PASS ${name}`); }
try {
  for (const file of ['engine/nearbyStores','ui/reportTakeaways','ui/contractReview','engine/outletComparison','ui/seoulMarket','ui/siteReview','ui/competitionBands','engine/operations','ui/operations','engine/lease','ui/lease','engine/transit2025','ui/transit','ui/marketCheck','engine/apartmentIndex','ui/demand', 'ui/analysisForm', 'engine/unitEconomics', 'engine/consultingAnalysis', 'engine/analysisEvidence', 'engine/dataMergeRules', 'engine/poiQuery', 'engine/data/industryMatcher', 'engine/reportPreview', 'ui/consultingReport', 'ui/freeConsultingReport', 'ui/reportFormat', 'ui/reportOffer']) {
    const dest = join(out, `${file}.js`); mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, ts.transpileModule(readFileSync(join(root, 'src', `${file}.ts`), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText);
  }
  writeFileSync(join(out, 'ui/consultingReport.css'), '');
  const require = createRequire(join(out, 'test.cjs'));
  require.extensions['.css'] = () => {};
  const { calculateUnitEconomics: calc } = require('./engine/unitEconomics.js');
  const { censusNumber, emptyPublicData, populationEvidence } = require('./engine/analysisEvidence.js');
  const { queryPois, industryMatch, distanceMeters } = require('./engine/poiQuery.js');
  const { buildConsultingAnalysis } = require('./engine/consultingAnalysis.js');
  const { consultingReportHtml, compareConditions } = require('./ui/consultingReport.js');
  const { buildFreeReportPreview } = require('./engine/reportPreview.js');
  const base = { rent: 2000000, maintenance: 300000, labor: 3000000, otherFixed: 700000, insurance: 0,
    variableCostRate: 0.4, ownerPay: 3000000, loanAmount: 20000000, annualInterestRate: 6, loanPrincipal: 500000,
    operatingDays: 25, ticketPrice: 8000, expectedRevenue: 20000000, targetProfit: 1200000, availableCash: 1000000, premium: 12000000 };
  const {sourceNote,takeaways}=require('./ui/reportTakeaways.js');
  test('Report highlights reuse the lease ceiling, cash stress and rounded daily orders',()=>{
    const make=changes=>buildConsultingAnalysis({...base,rent:3000000,labor:5500000,otherFixed:200000,
      ownerPay:800000,variableCostRate:.35,targetProfit:4000000,loanAmount:0,loanPrincipal:0,...changes},
      emptyPublicData(300),'가상','카페');
    assert.deepEqual(takeaways(make({})).rows.map(row=>row[1]),
      ['3,000,000원','2,200,000원','800,000원','76건','월 600,000원 남음']);
    assert.equal(takeaways(make({otherFixed:null})).rows.length,1);
    assert.equal(takeaways(make({expectedRevenue:null})).basis,'');
    assert.equal(takeaways(make({targetProfit:7000000})).rows[2][1],'800,000원');
  });
  test('Source notes distinguish partial population and stale competition at KST rollover',()=>{
    const data={createdAt:'2026-04-30T15:00:00Z',
      population:{status:'estimated',count:100,referenceYear:2025,boundaryYear:2026},
      competition:{status:'available',count:0,referenceMonth:'2026-02'}};
    assert.match(sourceNote(data),/2026-02/);
    for(const referenceMonth of [null,'2026-01','2026-06'])
      assert.match(sourceNote({...data,competition:{...data.competition,referenceMonth}}),/기준월 확인/);
    assert.match(sourceNote({...data,population:{status:'partial',confirmedCells:14,totalCells:15}}),/14[/]15/);
  });
  const {brief,contractPlan}=require('./ui/contractReview.js');
  test('Contract guide ranks cash pressure and never suggests negative rent',()=>{
    const make=changes=>buildConsultingAnalysis({...base,...changes},emptyPublicData(300),'가상','베이커리');
    const loss=contractPlan(make({expectedRevenue:2000000}));
    assert.equal(loss.risks[0].title,'예상 매출로는 지출을 감당하기 어려워요');
    assert.match(loss.offer,/월세가 없어도/);
    assert.equal(loss.risks.length,3);
    assert.match(contractPlan(make({otherFixed:null})).basis,/제시하지/);
    const sample=make({loanAmount:0,loanPrincipal:0,rent:2500000,labor:3200000});
    assert.match(contractPlan(sample).offer,/2,400,000원/);
    sample.fieldChecks=['<img onerror=x>'];
    assert.doesNotMatch(brief(sample),/<img/);
    assert.match(brief(sample),/폐기량/);
  });
  const {compareSites,trends}=require('./ui/siteReview.js');
  test('only comparable district history; suppressed counts and zero bases',()=>{
    const row={adm_cd:'12345678',adm_nm:'가동',year:2024,tot_family:'300',tot_ppltn:'500'};
    const data={referenceYear:2024,regionMeta:row,population:row,history:[{...row,year:2021,tot_family:'0',tot_ppltn:'X'},
      {...row,year:2023,adm_nm:'나동'},{...row,year:2023,adm_cd:'12345679'}]};
    const p=populationEvidence(data);
    assert.equal(p.changes.length,1);
    assert.doesNotMatch(trends(p),/Infinity|NaN|%/);
  });
  test('site comparison excludes incompatible evidence and escapes labels',()=>{
    const a=buildConsultingAnalysis(base,emptyPublicData(300),'A','카페');
    const b=buildConsultingAnalysis({...base,rent:3000000,expectedRevenue:15000000},emptyPublicData(500),'<img>','카페');
    assert.match(compareSites(a,b),/A의 월 현금/);
    assert.doesNotMatch(compareSites(a,b),/<img>|20% 감소 시 월 잔액|경쟁 후보/);
    assert.match(compareSites(a,a),/20% 감소 시 월 잔액/);
    assert.doesNotMatch(consultingReportHtml(a),/site-compare|data-contract-guide/);
    assert.match(brief(a),/월 잔액/);
  });
  const { province, recentTotals, apartmentKeys } = require('./engine/apartmentIndex.js');
  async function asyncTest(name,fn){await fn(); passed++;console.log('PASS '+name);}
  await asyncTest('Synthetic apartment keys match without duplicates',async()=>{
    assert.equal(province('충청북도 청주시'),'충북');
    const p={address_name:'서울 중구 가동 1',road_address_name:'서울 중구 나길 2',distance:'1',place_name:'예시'};
    const {createHash}=await import('node:crypto');
    const h=s=>createHash('sha256').update(s).digest('hex');
    const pairs=await apartmentKeys([p]);
    assert.deepEqual(pairs,[[h('서울 중구 가동 1'),h('서울 중구 나길 2')]]);
    assert.deepEqual(await apartmentKeys([{address_name:'미확인'}]),[]);
  });
  await asyncTest('Household lookup shares concurrent searches and retries failures',async()=>{
    let calls=0;
    const lookup=recentTotals(async keys=>{calls++;if(calls===1)throw Error();return keys.length;});
    await assert.rejects(lookup([['a'],['b']]));
    assert.deepEqual(await Promise.all([lookup([['a'],['b']]),lookup([['b'],['a']])]),[2,2]);
    assert.equal(calls,2);
    await lookup([['c']]);
    assert.equal(calls,3);
  });
  test('Missing household counts remain unknown in the demand calculator',()=>{
    const {demandHtml}=require('./ui/demand.js');
    const r=buildConsultingAnalysis(base,emptyPublicData(300),'가상','카페');
    const html=demandHtml(buildFreeReportPreview(r));
    assert.match(html,/반경 가구 수는 미확인/);
    assert.match(html,/data-apt/);
  });
  const {quarterSummary,marketSection,monthlyReference}=require('./ui/seoulMarket.js');
  test('Required orders and cash use the same monthly reference',()=>{
    const {compareOutlet}=require('./engine/outletComparison.js');
    const q={now:[2,1,300000000],stores:10};
    const f=calc({...base,expectedRevenue:10000000});
    const c=compareOutlet(q,f);
    assert.equal(c.monthlyReference,10000000);
    assert.equal(c.extraOrders,Math.ceil((f.cashBreakEven-10000000)/200000));
    assert.equal(c.cashAtReference,6000000-f.fixedCashCosts);
    assert.equal(c.rentLimit,base.rent+c.cashAtReference);
    assert.ok(c.rentLimit<0);
    assert.equal(compareOutlet(q,{...f,missing:['원가']}),undefined);
    assert.equal(compareOutlet({...q,stores:0},f),undefined);
    assert.equal(compareOutlet({...q,stores:1},f).extraOrders,0);
  });
  test('Seoul outlet reference respects quarterly scope and incomplete expenses',()=>{
    assert.equal(monthlyReference(90000000,3),10000000);
    for(const count of [undefined,-1,0,1.2]) assert.equal(monthlyReference(1,count),null);
    const r={districtMarket:{area:'가동',sector:'커피',quarter:20254,now:[0,1,90000000],prior:[2,1,30000000],stores:3},economics:{missing:[],cashBreakEven:12000000}};
    assert.match(marketSection(r),/20.0%.*높습니다/);
    r.economics.missing=['비용'];
    assert.doesNotMatch(marketSection(r),/20.0%/);
  });
  test('Quarterly comparisons reject suppressed values and wrong districts',()=>{
    const row={area:'가동',quarter:20252,now:[2,1,125],prior:[1,3,100]};
    assert.match(quarterSummary(row,'가동'),/25.0%/);
    assert.match(marketSection({districtMarket:{...row,sector:'커피-음료'}}),/25.0% 증가/);
    assert.equal(quarterSummary(row,'나동'),'');
    assert.equal(quarterSummary({...row,now:[2,null,120]},'가동'),'');
  });
  test('Capacity warning takes priority for a constrained bakery',()=>{
    const r=buildConsultingAnalysis({...base,rent:2500000,labor:3200000,loanAmount:0,loanPrincipal:0},emptyPublicData(300),'가상','베이커리');
    const html=consultingReportHtml(r,{access:'full'});
    assert.match(html,/하루 한도 79건.*81건.*2건 부족.*220,000원.*2,280,000원/);
    assert.doesNotMatch(consultingReportHtml(r),/data-operating-verdict/);
  });
  const {exits}=require('./engine/transit2025.js');
  const {visitPlan,transitHtml}=require('./ui/transit.js');
  test('10 actual Metro profiles retain distinct day and hour recommendations',()=>{
    for (const station of ['시청','강남','홍대입구','성수','잠실','신촌','을지로입구','건대입구','사당','역삼']){
      const name=station+'역 2호선';
      const [wd,am,pm,we,wam,wpm]=exits[name];
      const rows=[{place_name:name,distance:'150'}];
      const plan=visitPlan(450,8100,rows,81);
      assert.ok(plan.includes(we>wd?'주말':'평일'));
      assert.ok(plan.includes((we>wd?wam>wpm:am>pm)?'오전 7~10시':'오후 5~8시'));
      assert.ok(plan.includes('450세대')&&plan.includes('8,100명')&&!plan.includes('8,550'));
      console.log(name,wd,we,plan.match(/(?:주말|평일) (?:오전|오후) [^에]+/)[0]);
    }
  });
  test('Metro exit demand keeps lines separate and rejects unrelated names',()=>{
    const row={place_name:'시청역 1호선',distance:'180'};
    const html=transitHtml([row,row,{...row,place_name:'시청역 2호선'}]);
    assert.equal((html.match(/<table/g)||[]).length,2);
    assert.match(html,/29,008/); assert.match(html,/28,416/);
    assert.match(transitHtml([{...row,place_name:'운정역 경의중앙선'}]),/찾지 못했어요/);
  });
  test('Employment is independent from residential coverage and rejects mismatched codes',()=>{
    const c={regionMeta:{adm_cd:'11020550'},workplace:{year:2024,areaName:'명동',admCode:'11020550',workers:113440}};
    const data=emptyPublicData(300);
    data.populationEvidence=populationEvidence(c,300);
    const r=buildConsultingAnalysis(base,data,'예시','카페');
    assert.equal(buildFreeReportPreview(r).workplace.workers,113440);
    assert.equal(r.population.radius.status,'unavailable');
    assert.match(consultingReportHtml(r),/행정동 전체/);
    assert.equal(populationEvidence({...c,regionMeta:{adm_cd:'31200570'}}).workplace,undefined);
    assert.equal(populationEvidence({...c,workplace:{...c.workplace,workers:null}}).workplace,undefined);
  });
  const { officeTarget, flowTarget, mixGap } = require('./ui/marketCheck.js');
  test('Office demand uses monthly orders once and rounds up',()=>{
    assert.equal(officeTarget(2917,21,0),139);
    assert.equal(officeTarget(2917,21,3000),0);
  });
  test('Station demand excludes non-pedestrian orders',()=>{
    assert.equal(flowTarget(117,0,3),3900);
    assert.equal(flowTarget(117,18,2.5),3960);
    assert.equal(flowTarget(117,120,3),0);
  });
  test('Mixed demand checks separate dayparts against daily target',()=>{
    assert.equal(mixGap(117,40,35,20),22);
    assert.equal(mixGap(117,40,35,42),0);
  });
  const {rentGuide,changedLease,runway}=require('./engine/lease.js');
  test('Rent guide distinguishes shortfall, zero rent, target and missing costs',()=>{
    const input={...base,rent:3000000,maintenance:300000,labor:5500000,otherFixed:200000,ownerPay:800000,
      variableCostRate:.35,loanAmount:0,loanPrincipal:0,targetProfit:4000000};
    assert.deepEqual(rentGuide(calc(input)),{ceiling:2200000,requiredCut:800000,residual:-800000});
    assert.equal(rentGuide(calc({...input,targetProfit:6200000})).ceiling,0);
    assert.equal(rentGuide(calc({...input,targetProfit:6200001})).requiredCut,null);
    assert.equal(rentGuide(calc({...input,loanAmount:12000000,annualInterestRate:6,loanPrincipal:500000})).ceiling,1640000);
    for(const delta of [{expectedRevenue:null},{otherFixed:null},{variableCostRate:1},{loanAmount:1,annualInterestRate:null}])
      assert.equal(rentGuide(calc({...input,...delta})),null);
  });
  const {leasePlan,leaseBase} = require('./engine/lease.js');
  test('Staff, fees, rent increase and observed orders are isolated from the saved report',()=>{
    const initial=Object.freeze(leaseBase(calc(base)));
    const revised=changedLease(initial,1000000,5,500000,80);
    assert.equal(revised.sales,16000000);
    assert.equal(leasePlan(revised,0,0,0,24,0).cash,8800000-initial.fixed-1500000);
    assert.equal(initial.sales,20000000);
    assert.equal(changedLease(initial,0,0,0,0).sales,0);
    assert.throws(()=>changedLease(initial,0,60,0,null));
    assert.throws(()=>changedLease({...initial,days:null},0,0,0,1));
    assert.throws(()=>changedLease(initial,-1,0,0,null));
    assert.match(runway(-100,200),/^2개월/);
    assert.match(runway(-100,null),/미입력/);
    assert.match(runway(0,0),/부족 없음/);
  });
  const {competitionBands}=require('./ui/competitionBands.js');
  test('competition bands preserve boundaries and label partial lists',()=>{
    const stores=[301,300,100,0].map(distanceM=>({distanceM,name:'<shop>',match:distanceM===300?'keyword':'category'}));
    const c={stores,status:'available',count:58,radiusM:500};
    const html=competitionBands(c);
    assert.match(html,/분류 일치 2곳 · 키워드 0곳/);
    assert.match(html,/분류 일치 0곳 · 키워드 1곳/);
    assert.match(html,/표시된 4곳/);
    assert.match(html,/&lt;shop&gt; \(0m\)/);
    assert.doesNotMatch(html,/<shop>/);
    assert.equal(competitionBands({...c,status:'unavailable'}),'');
  });
  const {sector,capacity,stress}=require('./engine/operations.js');
  test('sector and capacity limits',()=>{
    assert.equal(sector('베이커리 카페'),'bakery');
    assert.equal(sector('스터디카페'),null);
    assert.equal(capacity('cafe',40,120,1.5,50),106);
    assert.equal(capacity('bakery',280,1,3,15),79);
    assert.equal(capacity('restaurant',32,4,2,20),80);
    assert.throws(()=>capacity('restaurant',32,4,2,100));
  });
  const lease={sales:20000000,rent:2500000,fixed:9700000,variable:0.4,days:25,ticket:8000};
  test('capacity and sales stress apply the lower ceiling once',()=>{
    const r=stress(lease,70,20,11000000,1000000);
    assert.equal(r.sales,14000000);
    assert.equal(r.cash,-1300000);
    assert.equal(r.shortage,8);
    assert.deepEqual(r.periods.map(p=>p.balance),[6100000,2200000,-5600000]);
  });
  test('cash boundaries and unavailable reserves',()=>{
    assert.equal(stress(lease,null,20,100000,0).shortage,2);
    assert.equal(stress(lease,null,20,0,0).shortage,1);
    assert.equal(stress(lease,null,20,null,0).periods[0].balance,null);
    assert.equal(stress(lease,null,0,0,1).shortage,0);
    assert.equal(stress(lease,null,0,0,0).shortage,null);
  });
  test('Lease ceiling separates owner target and cash floor',()=>{
    const plan=leasePlan(lease,0,0,3000000,24,0);
    assert.equal(plan.floor,4800000);
    assert.equal(plan.ceiling,1800000);
    assert.equal(plan.requiredCut,700000);
    assert.equal(plan.cumulative,-16800000);
    assert.equal(leasePlan(lease,0,700000,3000000,24,0).residual,0);
  });
  test('Free months apply to reduced rent and cannot fix recurring deficit',()=>{
    const plan=leasePlan(lease,0,500000,3000000,24,3);
    assert.equal(plan.savings,18000000);
    assert.equal(plan.cumulative,1200000);
    assert.equal(plan.residual,-200000);
    assert.throws(()=>leasePlan(lease,0,0,0,12,13));
  });
  test('No affordable rent is distinct from an affordable zero',()=>{
    const stress=leasePlan(lease,-20,0,3000000,24,0);
    assert.equal(stress.ceiling,-600000);
    assert.equal(stress.requiredCut,null);
    assert.equal(leasePlan(lease,-20,0,2400000,24,0).requiredCut,2500000);
    assert.equal(leasePlan({...lease,days:null},0,0,0,12,0).daily,null);
  });
  test('Incomplete reports withhold rent guidance and free views never contain the simulator',()=>{
    for(const patch of [{expectedRevenue:null},{ownerPay:null},{variableCostRate:1}])
      assert.equal(leaseBase(calc({...base,...patch})),null);
    const r=buildConsultingAnalysis(base,emptyPublicData(300),'주소','카페');
    assert.doesNotMatch(consultingReportHtml(r),/data-ops|data-lease-output|제안 월세/);
    assert.match(consultingReportHtml(r,{access:'full'}),/data-lease-output/);
  });
  const { householdTarget } = require('./ui/demand.js');
  test('Household demand separates unknown, partial and insufficient markets', () => {
    assert.deepEqual(householdTarget(2917,4,30,400), {required:511, shortage:442, share:511 / 400 * 100});
    assert.equal(householdTarget(2917,4,30,null).share,null);
    assert.equal(householdTarget(2917,4,30,0).shortage,2042);
    assert.equal(householdTarget(2917,4,100,400).required,0);
  });
  const { estimateSummary } = require('./ui/analysisForm.js');
  const cafe = { ...base, loanAmount: 0, loanPrincipal: 0, rent: 2500000, labor: 7500000 };
  test('Live preview rounds daily orders up and compares monthly sales', () => {
    const result = estimateSummary(cafe);
    assert.equal(result.sales, 23333334);
    assert.equal(result.orders, 117);
    assert.match(result.next, /3,333,334원 낮습니다/);
    assert.equal(estimateSummary({...cafe, ticketPrice: null}).orders, null);
  });
  test('Preview distinguishes incomplete inputs, zero costs and no margin', () => {
    assert.equal(estimateSummary({...cafe, ownerPay: null}).floor, '최소 ');
    assert.equal(estimateSummary({...cafe, ownerPay: 0}).floor, '');
    assert.equal(estimateSummary({...cafe, variableCostRate: null}).sales, null);
    assert.match(estimateSummary({...cafe, variableCostRate: 1}).next, /전액/);
    assert.throws(() => estimateSummary({...cafe, variableCostRate: 1.1}));
  });
  test('Seoul cafe distinguishes a sales gap from cash shortfall', () => {
    const conditions = {sales:20000000,rent:2500000,variable:.4,fixed:14000000,days:25,ticket:8000};
    assert.deepEqual(compareConditions(conditions,0,0),{sales:20000000,cash:-2000000,extra:17,rent:2500000});
    assert.equal(compareConditions(conditions,0,2000000).cash,0);
    assert.equal(compareConditions(conditions,-20,2500000).cash,-1900000);
    assert.equal(compareConditions(conditions,20,0).cash,400000);
  });
  test('No debt prompts, premium controls or unverified AI attribution in the free fallback', () => {
    const report=buildConsultingAnalysis({...base,loanAmount:0,loanPrincipal:0,rent:2500000,labor:7500000},emptyPublicData(500),'주소','카페');
    const html=consultingReportHtml(report);
    assert.match(html,/3,333,334원 부족/);
    assert.match(html,/포장 주문/);
    assert.doesNotMatch(html,/cr-sim|대출|AI 추천 질문/);
    assert.match(consultingReportHtml(report,{access:'full'}),/cr-sim/);
  });
  test('Rent stress, reserve gap and extra orders remain private', () => {
    const r = buildConsultingAnalysis({...base,expectedRevenue: 15000000},emptyPublicData(500),'주소','카페');
    assert.match(r.decision,/현금 부족/);
    assert.match(r.stressAdvice.join(' '),/월세가 0원이어도 매달 400,000원/);
    assert.match(r.stressAdvice.join(' '),/6,200,000원/);
    assert.match(r.stressAdvice.join(' '),/하루 5건/);
    assert.equal(buildFreeReportPreview(r).stressAdvice,undefined);
    assert.ok(!consultingReportHtml(r).includes('6,200,000원'));
    assert.ok(consultingReportHtml(r,{access:'full'}).includes('6,200,000원'));
  });
  test('Thin margin and missing inputs yield different advice', () => {
    const run = patch => buildConsultingAnalysis({...base,...patch},emptyPublicData(500),'주소','카페');
    const thin = run({expectedRevenue:18000000});
    assert.match(thin.decision,/매출 하락/);
    assert.match(thin.stressAdvice[1],/1,040,000원/);
    assert.match(thin.stressAdvice[1],/960,000원/);
    for (const patch of [{ownerPay:null},{variableCostRate:1},{expectedRevenue:null}])
      assert.deepEqual(run(patch).stressAdvice,[]);
  });
  test('Operating and cash break-even correctly include variable costs, owner and debt', () => {
    const f = calc(base);
    assert.equal(f.fixedOperatingCosts, 6000000); assert.equal(f.monthlyInterest, 100000);
    assert.equal(f.operatingBreakEven, 10000000); assert.equal(f.cashBreakEven, 16000000);
    assert.equal(f.targetRevenue, 18000000); assert.equal(f.dailyTargetOrders, 90);
    assert.equal(f.scenarios[1].operatingProfit, 6000000); assert.equal(f.scenarios[1].cashAfterOwner, 2400000);
    assert.equal(f.premiumPaybackMonths, 5);
  });
  test('Missing sales do not become invented forecasts', () => {
    const f = calc({ ...base, expectedRevenue: null });
    assert.equal(f.input.expectedRevenue, null); assert.equal(f.revenueDown20Cash, null);
    assert.equal(f.premiumPaybackMonths, null); assert.match(f.scenarios[1].label, /손익분기/);
  });
  test('Zero sales are a real loss scenario, not an industry default', () => {
    const f = calc({ ...base, expectedRevenue: 0 });
    assert.equal(f.scenarios[1].cashAfterOwner, -9600000); assert.equal(f.premiumPaybackMonths, null);
  });
  test('Unknown and 100% variable costs cannot produce viable break-even', () => {
    for (const rate of [null, 1]) assert.equal(calc({ ...base, variableCostRate: rate }).cashBreakEven, null);
    assert.equal(calc({ ...base, variableCostRate: 0 }).cashBreakEven, 9600000);
    assert.throws(() => calc({ ...base, variableCostRate: 1.1 }));
  });
  test('Missing costs remain explicit rather than assumed zero facts', () => {
    const f = calc({ ...base, ownerPay: null, otherFixed: null, loanPrincipal: null, annualInterestRate: null });
    assert.equal(f.missing.length, 4); assert.equal(f.input.ownerPay, null);
    assert.equal(calc({ ...base, otherFixed: 0, ownerPay: 0, loanPrincipal: 0 }).missing.length, 0);
  });
  test('Revenue and variable-cost stress reveal cash risk and runway', () => {
    const f = calc({ ...base, expectedRevenue: 15000000 });
    assert.equal(f.revenueDown20Cash, -2400000);
    assert.equal(f.variableCostUp5Cash, -1350000);
    assert.ok(Math.abs(f.cashRunwayMonths - 1 / 2.4) < 1e-8);
  });
  test('Invalid numeric inputs are rejected', () => {
    for (const patch of [{ rent: -1 }, { labor: NaN }, { rent: Infinity }, { operatingDays: 0 }, { operatingDays: 32 }, { operatingDays: 1.5 }, { ticketPrice: 0 }]) assert.throws(() => calc({ ...base, ...patch }));
  });
  test('Census suppression, malformed and empty values remain unknown; true zero is preserved', () => {
    for (const v of [null, undefined, '', ' ', 'N/A', 'X', '-', '-1', Infinity]) assert.equal(censusNumber(v), null);
    assert.equal(censusNumber('0'), 0); assert.equal(censusNumber('2,400'), 2400);
  });
  test('Households use tot_family, never dwelling counts; geography/year are explicit', () => {
    const p = populationEvidence({ population: { tot_ppltn: '8000', tot_family: '3000', tot_house: '5000' } });
    assert.equal(p.households, 3000); assert.equal(p.geography, 'administrative_dong'); assert.equal(p.referenceYear, 2020);
    assert.equal(populationEvidence({ population: { tot_house: 5000 } }).households, null);
  });
  test('Unavailable feeds never manufacture people or zero-competition claims', () => {
    const data = emptyPublicData(500);
    assert.equal(data.populationEvidence.population, null); assert.equal(data.competitionEvidence.count, null);
    assert.equal(data._sources.population, 'unavailable'); assert.equal(data._sources.competitorsCount, 'unavailable');
  });
  test('Verified radius estimates keep the census year and never become administrative totals', () => {
    const p = populationEvidence({ schemaVersion: 2, population: { adm_cd: '11110690', tot_ppltn: '22000', year: 2024 },
      radiusPopulation: { status: 'estimated', radiusM: 500, population: 6200, households: 2400, cellCount: 20, knownPopulationCells: 20, boundaryCoverage: 1, boundaryYear: 2025 } }, 500);
    assert.equal(p.referenceYear, 2024); assert.equal(p.population, 22000); assert.equal(p.radius.population, 6200);
    assert.equal(p.radius.status, 'estimated'); assert.equal(p.radius.boundaryYear, 2025);
  });
  test('Partial and mismatched radius data cannot masquerade as complete population', () => {
    const value = { status: 'partial', radiusM: 500, population: 9000, knownPopulationEstimate: 8500, cellCount: 20, knownPopulationCells: 19, boundaryCoverage: 1 };
    const partial = populationEvidence({ radiusPopulation: value }, 500).radius;
    assert.equal(partial.population, null); assert.equal(partial.knownPopulationEstimate, 8500);
    const mismatch = populationEvidence({ radiusPopulation: { ...value, status: 'estimated', knownPopulationCells: 20 } }, 300).radius;
    assert.equal(mismatch.status, 'unavailable'); assert.equal(mismatch.population, null);
  });
  test('Radius census year survives an unavailable administrative total', () => {
    const p = populationEvidence({ schemaVersion: 2, referenceYear: 2024, population: null,
      radiusPopulation: { status: 'estimated', radiusM: 500, population: 6200, cellCount: 20, knownPopulationCells: 20, boundaryCoverage: 1 } }, 500);
    assert.equal(p.referenceYear, 2024); assert.equal(p.population, null); assert.equal(p.radius.population, 6200);
  });
  const shop = (overrides = {}) => ({ id: 'a', lat: 37, lng: 127, shopName: '커피', address: '가상주소', majorCode: 'I2', majorName: '음식', middleCode: 'I212', middleName: '카페', subCode: 'I21201', subName: '커피전문점', ...overrides });
  test('All matching categories and keyword candidates are considered without duplicates', () => {
    const shops = [shop(), shop(), shop({ id: 'b', subCode: 'I21001', shopName: '커피 베이커리', subName: '빵집' }), shop({ id: 'c', lat: 37.1 })];
    const q = queryPois(shops, 37, 127, 500, 'cafe_indie_small');
    assert.equal(q.competitorsCount, 2); assert.equal(q.poiTotalCount, 2);
    assert.equal(q.stores[1].match, 'keyword');
  });
  test('Multiple major categories are all searched', () => {
    const q = queryPois([shop({ id: 'a', majorCode: 'S2', subCode: 'S', shopName: '마사지' }), shop({ id: 'b', majorCode: 'Q1', subCode: 'Q', shopName: '마사지' })], 37, 127, 500, 'massage_spa');
    assert.equal(q.competitorsCount, 2);
  });
  test('Unsupported industries remain unsupported; actual zero matches remain valid zero', () => {
    assert.equal(queryPois([shop()], 37, 127, 500, 'unknown').supported, false);
    const zero = queryPois([], 37, 127, 500, 'cafe_indie_small'); assert.equal(zero.supported, true); assert.equal(zero.competitorsCount, 0);
  });
  test('Boundary distances and nearest ordering use real coordinates', () => {
    const d = distanceMeters(37, 127, 37.004, 127);
    assert.ok(d > 444 && d < 446);
    const q = queryPois([shop({ id: 'far', lat: 37.004 }), shop({ id: 'near', lat: 37.001 }), shop({ id: 'out', lat: 37.005 })], 37, 127, 500, 'cafe_indie_small');
    assert.deepEqual(q.stores.map(s => s.id), ['near', 'far']); assert.equal(q.competitorsCount, 2);
  });
  test('Precise beauty services do not count an entire beauty middle category', () => {
    assert.equal(industryMatch(shop({ majorCode: 'S2', middleCode: 'S207', subCode: 'S20702', shopName: '네일샵', subName: '네일' }), 'hair_salon'), null);
  });
  test('Store list is capped while total counts remain complete', () => {
    const q = queryPois(Array.from({ length: 45 }, (_, i) => shop({ id: String(i) })), 37, 127, 500, 'cafe_indie_small');
    assert.equal(q.stores.length, 30); assert.equal(q.competitorsCount, 45);
  });
  test('Consulting does not infer demand or safety from administrative population', () => {
    const data = emptyPublicData(500); data.populationEvidence = populationEvidence({ population: { tot_ppltn: 90000, tot_family: 30000 } });
    const r = buildConsultingAnalysis(base, data, '가상 주소', '카페');
    assert.equal(r.scoreWithheld, true); assert.ok(r.risks.some(s => s.includes('거주인구는 아직 확보되지')));
    assert.ok(r.actions.some(s => s.includes('하루 90건')));
  });
  test('Public strings are escaped in report HTML', () => {
    const r = buildConsultingAnalysis(base, emptyPublicData(500), '<img src=x onerror=alert(1)>', '카페');
    const html = consultingReportHtml(r);
    assert.ok(html.includes('&lt;img')); assert.ok(!html.includes('<img src=x'));
    assert.ok(html.includes('거주인구 추정')); assert.ok(html.includes('미확인')); assert.ok(!html.includes('GRADE A'));
  });
  test('Free output excludes deep report payload instead of hiding it with CSS', () => {
    const data = emptyPublicData(500);
    data.competitionEvidence = { ...data.competitionEvidence, status: 'available', count: 1,
      stores: [{ id: 'private-shop', name: 'DEEP_STORE_SENTINEL', category: '커피', address: 'DEEP_ADDRESS_SENTINEL', distanceM: 20, match: 'category' }] };
    const report = buildConsultingAnalysis(base, data, '무료 주소', '카페');
    report.actions = ['DEEP_ACTION_SENTINEL']; report.contractChecks = ['DEEP_CONTRACT_SENTINEL'];
    const preview = buildFreeReportPreview(report);
    const html = consultingReportHtml(report);
    for (const output of [JSON.stringify(preview), html]) {
      assert.ok(!output.includes('DEEP_'));
      for (const key of ['premiumPaybackMonths', 'cashRunwayMonths', 'scenarios', 'loanAmount']) assert.ok(!output.includes(key));
    }
    assert.equal(preview.cashBreakEven, 16000000);
    assert.equal(preview.dailyBreakEvenOrders, 80); // Free break-even is not the 90-order profit target.
    assert.match(html, /data-report-access="free"/);
    assert.match(html, /aria-hidden="true"/);
  });
  test('Material loss, stress and missing-data warnings remain visible for free', () => {
    const report = buildConsultingAnalysis({ ...base, expectedRevenue: 14000000, otherFixed: null }, emptyPublicData(500), '주소', '카페');
    const html = consultingReportHtml(report);
    for (const text of ['미입력 비용', '손익분기 매출보다 낮습니다', '매출이 20% 줄어드는', '변동비율이 5%p', '경쟁점 자료가 미확인', '종합 안전 등급은 보류']) assert.ok(html.includes(text), text);
    assert.ok(html.includes('유료 공개 준비 중'));
    assert.ok(!html.includes('결제하고 열기'));
  });
  test('Existing full report display preserves details without a new paywall', () => {
    const report = buildConsultingAnalysis(base, emptyPublicData(500), '주소', '카페');
    report.actions = ['OWNED_DETAIL_SENTINEL'];
    const html = consultingReportHtml(report, { access: 'full' });
    assert.match(html, /data-report-access="full"/);
    assert.ok(html.includes('OWNED_DETAIL_SENTINEL'));
    assert.ok(!html.includes('data-report-offer'));
  });
  test('Free overview preserves real zero and incomplete population without inventing results', () => {
    const data = emptyPublicData(500);
    data.populationEvidence = populationEvidence({ schemaVersion: 2, referenceYear: 2024,
      radiusPopulation: { status: 'partial', radiusM: 500, population: 12345, knownPopulationCells: 9, cellCount: 10 } }, 500);
    data.competitionEvidence = { ...data.competitionEvidence, status: 'available', count: 0 };
    const report = buildConsultingAnalysis({ ...base, rent: 0, maintenance: 0, labor: 0, otherFixed: 0, ownerPay: 0, loanAmount: 0, loanPrincipal: 0 }, data, '주소', '카페');
    const preview = buildFreeReportPreview(report);
    assert.equal(preview.cashBreakEven, 0); assert.equal(preview.dailyBreakEvenOrders, 0);
    assert.equal(preview.competition.count, 0); assert.equal(preview.population.count, null);
    assert.match(consultingReportHtml(report), /일부 자료 누락/);
  });
  console.log(`${passed} analysis checks passed.`);
} finally { rmSync(out, { recursive: true, force: true }); }
