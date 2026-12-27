import { operatingVerdict, capacity, sector, stress, type Sector } from '../engine/operations';
import { leaseBase, type Scenario } from '../engine/lease';
import type { UnitEconomics } from '../engine/unitEconomics';
import { escapeReportText } from './reportFormat';

const profiles = {
  cafe: ['피크 시간에 몇 잔까지 만들 수 있나요?', '시간당 제조량(잔)', '피크 시간(분)', '주문당 잔 수', '피크 주문 비중(%)', 40,120,1.5,50,
    '가장 바쁜 시간에 결제부터 음료 전달까지 완료한 잔 수를 재보세요. 나머지 시간은 충분하다고 가정합니다.'],
  bakery: ['폐기분을 빼면 몇 건을 팔 수 있나요?', '하루 생산량(개)', '', '주문당 개수', '폐기율(%)', 280,1,3,15,
    '마감 때 남는 수량을 생산량과 비교하세요. 폐기 비용은 기존 변동비율에 포함된 것으로 봅니다.'],
  restaurant: ['지금 좌석으로 목표 주문을 받을 수 있나요?', '좌석 수', '하루 좌석 회전 수', '매장 주문당 인원', '포장·배달 비중(%)', 32,4,2,20,
    '매장 주문은 일행당 한 건으로 계산합니다. 주방 처리량과 배달 대기 시간은 따로 확인하세요.']
} as const;
type Model = {kind:Sector,base:Scenario,goal:number|null,minimum:number|null,premium:number};
const won = (n:number)=>n.toLocaleString('ko-KR')+'원';
const row = (label:string,value:string)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
function field(key:string,label:string,value:number|null,max=100000,step='1'){
  return `<label>${label}<input type="number" inputmode="${step==='1'?'numeric':'decimal'}" data-op="${key}" min="0" max="${max}" step="${step}" value="${value??''}" required></label>`;
}

function update(root:HTMLElement) {
  const m:Model=JSON.parse(root.dataset.ops!);
  const out=root.querySelector<HTMLElement>('[data-flow]')!;
  const result=root.querySelector<HTMLElement>('[data-limit]')!;
  function read(key:string, fallback=0){
    const el=root.querySelector<HTMLInputElement>(`[data-op="${key}"]`);
    if(!el) return fallback;
    if(key==='reserve' && !el.value && !el.validity.badInput) return null;
    if(!el.validity.valid) throw RangeError();
    return el.valueAsNumber;
  }
  const {limit,flow,verdict,constrained}=render(m,read);
  const top=root.closest('article')?.querySelector<HTMLElement>('[data-operating-verdict]');
  const heading=root.closest('article')?.querySelector<HTMLElement>('[data-original-decision]');
  const action=root.closest('article')?.querySelector<HTMLElement>('.decision-facts strong');
  if(action) action.textContent='월세 상한은 입력한 매출 기준입니다. 변경한 운영 조건에서 필요한 주문을 처리할 수 있는지 확인하세요.';
  if(heading) heading.textContent=constrained?'운영 가정상 손익분기 도달 불가':heading.dataset.originalDecision!;
  if(top) top.textContent=verdict?'운영 가정 · '+verdict:'운영 조건을 확인해야 처리 한도를 판단할 수 있습니다.';
  result.innerHTML=limit;
  out.innerHTML=flow;
}

function render(m:Model,read:(key:string,fallback?:number)=>number|null){
  let limit='';
  try {
    const cap=capacity(m.kind,read('a')!,read('b',1)!,read('c')!,read('d')!);
    if(cap!==null){
      const gap=(n:number)=>cap<n ? `${n-cap}건 부족` : `${cap-n}건 여유`;
      limit=`<h3>하루 처리 한도 약 ${cap}건</h3><dl class="lease-facts">
        ${row('현금 손익분기 '+m.minimum+'건',gap(m.minimum!))}
        ${m.goal===null?'':row('목표 이익 달성 '+m.goal+'건',gap(m.goal))}</dl>`;
    }
    const reserve=read('reserve');
    const {sales,cash,periods,shortage}=stress(m.base,cap,read('drop')!,reserve,read('exit')!);
    const alert=reserve===null?'운영자금을 입력하면 부족 시점을 계산합니다.' :
      shortage===0?'현재 자금으로 정리 비용을 확보하기 어렵습니다.' :
      shortage===null?'이 조건에서는 매달 운영자금이 줄지 않습니다.' :
      `${shortage}개월 차에 운영자금이 부족해집니다. ${shortage===1?'개업 전':(shortage-1)+'개월 차까지'} 비용 조정이나 영업 지속 여부를 검토하세요.`;
    const flow=`<h3>월 ${won(Math.abs(cash))} ${cash<0?'부족':'잔여'}</h3><p>${alert}</p>
      <dl class="lease-facts">${row('계산에 적용한 월매출',won(sales))}
      ${periods.map(p=>row(p.month+'개월 누적 증감',won(p.delta)+(p.balance===null?'':' · 잔액 '+won(p.balance)))).join('')}
      ${m.premium>0?row('월 잔여액으로 권리금 회수',cash>0?Math.ceil(m.premium/cash)+'개월':'회수 어려움'):''}</dl>`;
    const constrained=cap!==null && m.minimum!==null && cap<m.minimum;
    const verdict=operatingVerdict(m.base,cap,m.minimum,m.goal);
    if(constrained) limit+='<p>'+escapeReportText(verdict)+'</p>';
    return {limit,flow,verdict,constrained};
  } catch {
    return {limit,constrained:false,verdict:'',flow:'입력 범위를 확인하세요. 주문당 수량, 시간, 회전 수와 피크 비중은 0보다 커야 합니다.'};
  }
}

export function operationsView(name:string,f:UnitEconomics){
  const base=leaseBase(f);
  if(!base || f.cashBreakEven===null) return {html:'',verdict:'',constrained:false};
  const kind=base.ticket && base.days ? sector(name):null;
  const p=kind?profiles[kind]:null;
  const model:Model={kind,base,minimum:base.days&&base.ticket?Math.ceil(f.cashBreakEven/(base.days*base.ticket)):null,
    goal:f.input.targetProfit===null?null:f.dailyTargetOrders,premium:f.input.premium};
  const defaults:Record<string,number|null>={a:p?.[5]??0,b:p?.[6]??1,c:p?.[7]??1,d:p?.[8]??0,
    reserve:f.input.availableCash,drop:20,exit:0};
  const {limit,flow,verdict,constrained}=render(model,key=>defaults[key]??null);
  const html=`<section class="consult-section cr-sim" data-ops="${escapeReportText(JSON.stringify(model))}">
    ${p?`<h2>${p[0]}</h2><p>아래 운영 수치는 예시입니다. 매장 조건에 맞게 바꿔보세요.</p>
    <div class="demand-fields">${field('a',p[1],p[5])}${p[2]?field('b',p[2],p[6],kind==='cafe'?1440:100,'any'):''}
    ${field('c',p[3],p[7],10000,'any')}${field('d',p[4],p[8],kind==='restaurant'?99:100)}</div><p>${p[9]}</p>`:''}
    <div data-limit>${limit}</div><h2>운영자금은 얼마나 버틸까요?</h2>
    <p>처음 입력한 월매출 ${won(base.sales)}에서 감소율을 적용합니다. ${p?'하루 처리 한도에 객단가와 영업일을 곱한 금액까지만 반영합니다.':'처리 한도는 적용하지 않습니다.'} 실제 매출 예측은 아닙니다.</p>
    <div class="demand-fields">${field('drop','매출 감소율(%)',20,100)}${field('reserve','운영자금(원, 선택)',f.input.availableCash,1e12).replace(' required','')}${field('exit','정리 비용(원)',0,1e12)}</div>
    <div data-flow aria-live="polite">${flow}</div><p>정리 비용은 시작할 때 한 번 떼어둡니다. 매달 같은 조건을 가정하며 음수 잔액은 추가로 필요한 돈입니다. 보증금 반환과 설비 매각은 제외합니다.</p></section>`;
  return {html,verdict,constrained};
}

if(typeof document!=='undefined'){
  document.addEventListener('input',event=>{
    if(event.target instanceof HTMLInputElement && event.target.hasAttribute('data-op')){
      const root=event.target.closest<HTMLElement>('[data-ops]');
      if(root) update(root);
    }
  });
}
