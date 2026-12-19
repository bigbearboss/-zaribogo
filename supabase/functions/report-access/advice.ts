interface Facts {
  outletComparison?:{monthlyReference:number;cashFloorGap:number;gapPercent:number;extraOrders:number|null;cashAtReference:number|null;rentLimit?:number|null};
  districtMarket?:{quarter:number;sector:string;now:number[];prior:number[]};
  decision: string;
  economics: { cashBreakEven: number | null; targetRevenue: number | null; revenueDown20Cash: number | null;
    variableCostUp5Cash: number | null; dailyTargetOrders: number | null; input: {loanAmount?:number; loanPrincipal?:number|null; expectedRevenue: number | null; availableCash: number | null; rent: number} };
  population: {changes?:{metric:string;from:number;to:number;before:number;after:number}[];
    radius?: {status: string; population?: number | null}; referenceYear?: number};
  competition: {status: string; count?: number; stores: {distanceM: number;match?:string}[]};
}
export async function consult(key: string, sector: string, r: Facts, request = fetch) {
  const f = r.economics, c = r.competition, p = r.population;
  const debt = (f.input.loanAmount ?? 0) > 0 || (f.input.loanPrincipal ?? 0) > 0;
  const loss=f.revenueDown20Cash===null?null:Math.max(0,-f.revenueDown20Cash);
  const data = {debt,sector, decision:r.decision, cashFloor:f.cashBreakEven, target:f.targetRevenue,
    outletComparison:r.districtMarket&&r.outletComparison?r.outletComparison:null,
    districtMarket:r.districtMarket?{quarter:r.districtMarket.quarter,industry:r.districtMarket.sector,
      current:r.districtMarket.now,yearAgo:r.districtMarket.prior}:null,
    districtChanges:r.population.changes?.map(({metric,from,to,before,after})=>({metric,from,to,before,after}))??[],
    rentCutAloneInsufficient:loss===null?null:loss>f.input.rent,
    firstShortageMonthIfSalesFall:loss&&f.input.availableCash!=null?Math.floor(f.input.availableCash/loss)+1:null,
    dailyTarget:f.dailyTargetOrders, assumedSales:f.input.expectedRevenue, rent:f.input.rent,
    reserves:f.input.availableCash, cashIfSalesFall20Percent:f.revenueDown20Cash,
    cashIfCostRateRises5Points:f.variableCostUp5Cash,
    estimatedResidents:p.radius?.status==='estimated' ? p.radius.population : null, year:p.referenceYear,
    competition:c.status==='available' ? {count:c.count,nearestCategoryMeters:c.stores.filter(s=>s.match==="category").map(s=>s.distanceM).sort((a,b)=>a-b).slice(0,3)} : null};
  const fields = ['priority','demand','negotiation','stop'];
  const res = await request('https://api.openai.com/v1/responses', {
    method:'POST', signal:AbortSignal.timeout(30000),
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({model:'gpt-6.3-astra',store:false,reasoning:{effort:'low'},max_output_tokens:2200,
      instructions:'outletComparison은 서울시 해당 분기 업종 추정매출을 점포 수와 3개월로 나눈 단순 월 참고값과 현금 손익분기의 비교입니다. cashFloorGap이 양수면 우선 위험에 추가 주문 확보 필요성을 언급하고, demand에서 현장 확인법을, negotiation에서 고정비 절감 방안을 제시하세요. rentLimit이 음수이면 월세를 없애도 부족하니 원가나 인건비를 함께 점검하세요. cashFloorGap이 음수여도 수익성이나 안전을 단정하지 마세요. null이면 비교하지 마세요. districtMarket은 서울 행정동의 과거 분기 자료로 배열 순서는 개업 수, 폐업 수, 업종 전체 추정매출입니다. 전년 동기와 비교해 현장에서 검증할 질문을 제안하고 폐업률·개별 매출로 환산하지 마세요. 행정동 변화는 반경 매출이나 유동량이 아닙니다. 변화가 엇갈리면 직장인과 거주자 시간대를 구분하고, 자료가 없으면 추세를 추론하지 마세요. 월세 인하만으로 부족하면 인력·원가 재검토를 우선하세요. 카페는 피크 제조량, 베이커리는 마감 폐기량, 음식점은 좌석 회전과 포장 비중을 현장에서 검증하세요. 계약 전 점포 검토 메모를 한국어 존댓말로 항목당 두 문장씩 작성하세요. priority는 현금 부족 위험의 우선순위와 근거, demand는 업종에 맞는 시간대별 주문 검증법과 경쟁점 비교 방법, negotiation은 임대인에게 요청할 증빙과 협상 문구, stop은 어떤 확인 결과라면 계약을 보류하고 무엇을 바꿔 재검토할지 제안하세요. debt가 false이면 대출이나 상환을 언급하지 마세요. 창업자 개인의 자금 사정을 임대인에게 묻지 마세요. 금액과 수치는 화면에 별도 표시하므로 숫자를 쓰지 마세요. 입력 매출은 가정이며 현금흐름과 이익을 구분하세요. 인구를 고객으로 환산하거나 점포 수로 포화를 단정하지 마세요. null은 미확인입니다. 없는 현장 사실이나 전망을 만들지 마세요.',
      input:JSON.stringify(data),text:{format:{type:'json_schema',name:'consultation',strict:true,
        schema:{type:'object',additionalProperties:false,required:fields,properties:Object.fromEntries(fields.map(k=>[k,{type:'string'}]))}}}})
  });
  if (!res.ok) { console.warn('consultation HTTP',res.status); return; }
  const response = await res.json();
  if (response.status !== 'completed') return;
  const part = response.output?.find((o:{type:string})=>o.type==='message')?.content?.[0];
  if (part?.type !== 'output_text') return;
  let memo;
  try { memo=JSON.parse(part.text); } catch { return; }
  if(!memo || Object.keys(memo).length!==fields.length ||
    new Set(fields.map(k=>String(memo[k]).replace(/\s/g,''))).size!==fields.length) return;
  if(fields.some(k=>/[일이삼사오육칠팔구십백천만억]+(?:만|천|백|억)\s*원|[０-９]|수익률 보장|매출이? 확정/.test(memo[k]))) return;
  if (fields.some(k=>/매출이? (보장|확실)|무조건 계약|반드시 성공|수익 보장|확정 수익/.test(memo?.[k]))) return;
  if (!debt && fields.some(k=> /대출|상환|부채|융자|원리금|차입|채무/.test(memo?.[k]))) return;
  if (fields.every(k=>typeof memo?.[k]==='string' && memo[k].length<=450 && /[가-힣]/.test(memo[k]) && !/[0-9<>]|https?:/i.test(memo[k])))
    return Object.fromEntries(fields.map(k=>[k,memo[k]]));
}
