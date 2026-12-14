interface Facts {
  decision: string;
  economics: { cashBreakEven: number | null; targetRevenue: number | null; revenueDown20Cash: number | null;
    variableCostUp5Cash: number | null; dailyTargetOrders: number | null; input: {loanAmount?:number; loanPrincipal?:number|null; expectedRevenue: number | null; availableCash: number | null; rent: number} };
  population: {radius?: {status: string; population?: number | null}; referenceYear?: number};
  competition: {status: string; count?: number; stores: {distanceM: number}[]};
}
export async function consult(key: string, sector: string, r: Facts, request = fetch) {
  const f = r.economics, c = r.competition, p = r.population;
  const debt = (f.input.loanAmount ?? 0) > 0 || (f.input.loanPrincipal ?? 0) > 0;
  const data = {debt,sector, decision:r.decision, cashFloor:f.cashBreakEven, target:f.targetRevenue,
    dailyTarget:f.dailyTargetOrders, assumedSales:f.input.expectedRevenue, rent:f.input.rent,
    reserves:f.input.availableCash, cashIfSalesFall20Percent:f.revenueDown20Cash,
    cashIfCostRateRises5Points:f.variableCostUp5Cash,
    estimatedResidents:p.radius?.status==='estimated' ? p.radius.population : null, year:p.referenceYear,
    competition:c.status==='available' ? {count:c.count,nearestMeters:c.stores.map(s=>s.distanceM).sort((a,b)=>a-b).slice(0,3)} : null};
  const fields = ['priority','demand','negotiation','stop'];
  const res = await request('https://api.openai.com/v1/responses', {
    method:'POST', signal:AbortSignal.timeout(30000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({model:'gpt-6.3-astra',store:false,reasoning:{effort:'low'},max_output_tokens:2200,
      instructions:'계약 전 점포 검토 메모를 한국어 존댓말로 항목당 두 문장씩 작성하세요. priority는 현금 부족 위험의 우선순위와 근거, demand는 업종에 맞는 시간대별 주문 검증법과 경쟁점 비교 방법, negotiation은 임대인에게 요청할 증빙과 협상 문구, stop은 어떤 확인 결과라면 계약을 보류하고 무엇을 바꿔 재검토할지 제안하세요. debt가 false이면 대출이나 상환을 언급하지 마세요. 창업자 개인의 자금 사정을 임대인에게 묻지 마세요. 금액과 수치는 화면에 별도 표시하므로 숫자를 쓰지 마세요. 입력 매출은 가정이며 현금흐름과 이익을 구분하세요. 인구를 고객으로 환산하거나 점포 수로 포화를 단정하지 마세요. null은 미확인입니다. 없는 현장 사실이나 전망을 만들지 마세요.',
      input:JSON.stringify(data),text:{format:{type:'json_schema',name:'consultation',strict:true,
        schema:{type:'object',additionalProperties:false,required:fields,properties:Object.fromEntries(fields.map(k=>[k,{type:'string'}]))}}}})
  });
  if (!res.ok) { console.warn('consultation HTTP',res.status); return; }
  const response = await res.json();
  if (response.status !== 'completed') return;
  const part = response.output?.find((o:{type:string})=>o.type==='message')?.content?.[0];
  if (part?.type !== 'output_text') return;
  const memo = JSON.parse(part.text);
  if (!debt && fields.some(k=> /대출|상환|부채|융자|원리금|차입|채무/.test(memo?.[k]))) return;
  if (fields.every(k=>typeof memo?.[k]==='string' && memo[k].length<=450 && /[가-힣]/.test(memo[k]) && !/[0-9<>]|https?:/i.test(memo[k])))
    return Object.fromEntries(fields.map(k=>[k,memo[k]]));
}
