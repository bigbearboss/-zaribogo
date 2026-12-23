import type { ConsultingAnalysis } from '../engine/consultingAnalysis';
import { compareOutlet } from '../engine/outletComparison';
import { sector } from '../engine/operations';
import { escapeReportText as e } from './reportFormat';

const won=(n:number)=>n.toLocaleString('ko-KR')+'원';
type Risk={title:string;detail:string};

export function contractPlan(r:ConsultingAnalysis){
  const f=r.economics,i=f.input,risks:Risk[]=[];
  const add=(title:string,detail:string)=>risks.push({title,detail});
  const missing=[...f.missing];
  if(i.expectedRevenue===null)missing.push('예상 월매출');
  if(missing.length||f.cashBreakEven===null||i.expectedRevenue===null||f.contributionRate===null){
    add('손익 판단 보류',missing.length?missing.join(', ')+' 항목을 보완한 뒤 월세를 다시 계산하세요.':'매출에서 변동비를 제외한 금액으로 고정비를 충당할 수 있는지 확인하세요.');
    return {risks,orders:null,offer:'월세와 관리비 세부 항목, 부가세 포함 여부를 서면으로 받을 수 있을까요?',basis:'비용과 매출을 확인하기 전에는 협상 금액을 제시하지 않습니다.'};
  }
  const orders=i.ticketPrice&&i.operatingDays?Math.ceil(f.cashBreakEven/(i.ticketPrice*i.operatingDays)):null;
  const base=Math.round(i.expectedRevenue*f.contributionRate-f.fixedCashCosts);
  if(base<0)add('예상 매출로는 지출을 감당하기 어려워요',`입력한 월매출에서도 매달 ${won(-base)}이 부족합니다. 고정 지출을 줄이거나 매출 근거를 다시 확인할 때까지 계약을 보류하세요.`);
  const stresses=[{name:'매출 20% 감소',cash:f.revenueDown20Cash},{name:'변동비율 5%p 상승',cash:f.variableCostUp5Cash}]
    .filter((s):s is {name:string;cash:number}=>s.cash!==null).sort((a,b)=>a.cash-b.cash);
  const worst=stresses[0];
  if(worst&&worst.cash<0){
    const month=i.availableCash===null?null:Math.floor(i.availableCash/-worst.cash)+1;
    add(worst.name+' 시 현금 부족',`매달 ${won(-worst.cash)}이 부족합니다. ${month===null?'개업 후 남을 운영자금을 확인하세요.':`이 조건이 지속되면 ${month}개월 차에 운영자금이 부족해집니다.`}`);
  }
  const comparison=compareOutlet(r.districtMarket,f);
  if(comparison&&comparison.cashFloorGap>0){
    add('손익분기 매출이 동네 점포당 매출보다 높아요',`행정동의 점포당 월매출 참고값보다 ${won(comparison.cashFloorGap)}이 더 필요합니다. ${comparison.extraOrders?'하루 약 '+comparison.extraOrders+'건을 추가로 확보할 경로를 확인하세요.':'객단가와 영업일로 필요 주문량을 검증하세요.'}`);
  }
  if(r.competition.status!=='available'||(!r.competition.referenceDate&&!r.competition.referenceMonth))add('경쟁점 자료 확인 필요','최근 개업·폐업 여부와 실제 영업 중인 동종 점포를 직접 대조하세요.');
  if(r.population.radius?.status!=='estimated')add('반경 수요 확인 필요','단지 출입구와 횡단보도를 기준으로 걸어서 접근할 수 있는 범위를 확인하세요.');
  if(risks.length<3)add('실제 주문량 검증',orders?`하루 평균 ${orders}건이 가능한지 평일과 주말의 결제 내역을 구분해 대조하세요.`:'객단가와 월 영업일을 확인해야 필요한 주문 수를 계산할 수 있습니다.');
  const cap=i.rent+Math.min(base,worst?.cash??base);
  const basis=worst?`매출 20% 감소와 변동비율 5%p 상승을 각각 계산했습니다. 잔액이 더 낮은 ‘${worst.name}’ 조건에서 목표 이익을 제외하고 월세만 조정합니다.`:'입력 매출과 고정 지출을 기준으로 월세만 조정합니다.';
  let offer='현재 월세를 유지하는 조건으로 관리비 명세와 향후 인상 조건을 계약서에 명시할 수 있을까요?';
  if(cap<0)offer=`월세가 없어도 월 ${won(-cap)}이 부족합니다. 월세 협상에 앞서 인건비·원가 또는 운영 규모를 재검토하세요.`;
  else if(cap<i.rent)offer=`현재 월세 ${won(i.rent)}에서 매월 ${won(i.rent-cap)}을 낮춰 ${won(cap)} 이하로 계약할 수 있을까요? 관리비 인상 없이 적용되는지도 확인 부탁드립니다.`;
  return {risks:risks.slice(0,3),orders,offer,basis};
}

export function brief(r:ConsultingAnalysis){
  const plan=contractPlan(r);
  const kind=sector(r.industry);
  const task=kind==='cafe'?'피크 시간에 주문부터 전달까지 마친 음료 수와 주문당 잔 수를 기록하세요.':
    kind==='bakery'?'하루 생산량에서 마감 폐기량을 빼고 주문당 판매 개수로 나누세요.':
    kind==='restaurant'?'회전 수와 일행당 인원, 포장·배달 비중을 같은 날 기준으로 확인하세요.':
    '주문 한 건에 걸리는 시간과 동시에 응대할 수 있는 고객 수를 확인하세요.';
  const checks=[...new Set([task,
    '평일과 주말의 같은 시간대에 매장 앞 통행량과 실제 입장 수를 나눠 기록하세요.',
    '인근 경쟁점의 영업시간과 피크 시간 대기 줄을 현장에서 확인하세요.',
    '이전 점주의 일별 판매 기록에서 취소를 뺀 주문 수와 실제 영업일을 확인하세요.',
    '관리비 명세와 별도 청구 항목을 임대인에게 서면으로 요청하세요.',
    '배달 기사 정차 공간과 고객 주차·출입 동선을 직접 확인하세요.',
    ...(r.economics.input.premium>0?['권리금에 포함되는 설비와 교체 비용을 견적서로 확인하세요.']:[]),
    ...r.fieldChecks.map(x=>x.replace('하루 필요 주문 ','목표 이익 포함 하루 주문 ')),...r.contractChecks])];
  const f=r.economics;
  const balance=(v:number)=>v<0?won(-v)+' 부족':won(v)+' 잔여';
  const stress=!f.missing.length&&f.revenueDown20Cash!==null&&f.variableCostUp5Cash!==null?
    `<dl class="lease-facts"><div><dt>매출 20% 감소 시 월 잔액</dt><dd>${balance(f.revenueDown20Cash)}</dd></div><div><dt>변동비율 5%p 상승 시 월 잔액</dt><dd>${balance(f.variableCostUp5Cash)}</dd></div></dl>`:'';
  return `<section class="contract-guide" data-contract-guide>
    <h3>계약 전에 먼저 확인하세요</h3>
    <ol>${plan.risks.map(x=>`<li><strong>${e(x.title)}</strong><p>${e(x.detail)}</p></li>`).join('')}</ol>
    <h3>임대료 협상 조건</h3><p class="contract-offer">${e(plan.offer)}</p>
    ${stress}<small>${e(plan.basis)} 처음 입력한 비용으로 계산했어요. 아래에서 조건을 바꿔도 이 요약은 유지돼요.</small>
    <details><summary>현장·계약 체크리스트 <span data-progress aria-live="polite">0 / ${checks.length}</span></summary>
      <small>현장 기록은 직접 저장한 경우에만 이 브라우저에 남아요. 공용 기기에서는 저장하지 마세요. 개인정보는 입력하지 마세요.</small>
      ${checks.map(x=>`<label><input type="checkbox"><span>${e(x)}</span></label>`).join('')}
      <div class="visit-orders">
        <strong>하루 평균 실제 주문 수 (건)</strong>
        <small>여러 영업일에 확인한 주문 수를 하루 평균으로 입력하세요. 유동인구나 일부 시간대 주문 수만으로 추정하지 마세요.</small>
        <input type="number" inputmode="numeric" data-observed min="0" max="100000" step="1" aria-label="하루 평균 실제 주문 수" placeholder="예) 85">
        ${f.input.ticketPrice&&f.input.operatingDays&&!f.missing.length&&f.contributionRate&&f.input.expectedRevenue!=null?
          '<button type="button" data-apply-orders>이 주문 수로 월매출 다시 계산</button>':
          '<small>주문 수를 반영하려면 분석 시 객단가, 영업일, 예상 매출과 전체 비용이 필요합니다.</small>'}
      </div>
      <textarea placeholder="현장에서 확인한 주문량과 월세 조건을 적어두세요." aria-label="현장 메모" maxlength="3000"></textarea>
      <div class="visit-buttons"><button type="button" data-save-visit>이 기기에 저장</button>
        <button type="button" data-clear-visit>기록 삭제</button></div>
      <p role="status" data-visit-status></p>
      <button type="button" data-save-checks>확인 결과와 메모 내려받기</button>
    </details></section>`;
}

if(typeof document!=='undefined'){
  document.addEventListener('change',event=>{
    if(!(event.target instanceof HTMLInputElement)||event.target.type!=='checkbox')return;
    const root=event.target.closest('[data-contract-guide]');
    if(root)root.querySelector('[data-progress]')!.textContent=root.querySelectorAll('input:checked').length+' / '+root.querySelectorAll('input[type=checkbox]').length;
  });
  document.addEventListener('click',event=>{
    if(!(event.target instanceof Element))return;
    const root=event.target.closest('[data-save-checks]')?.closest('[data-contract-guide]');
    if(!root)return;
    const lines=['자리보고 · 계약 전 검토',root.closest('article')?.querySelector('.cr-location')?.textContent??'',
      ...Array.from(root.querySelectorAll('li'),li=>li.querySelector('strong')!.textContent+' — '+li.querySelector('p')!.textContent),
      '',root.querySelector('.contract-offer')!.textContent,root.querySelector('small')!.textContent,'',
      ...Array.from(root.querySelectorAll('label'),l=>(l.querySelector('input')!.checked?'[확인] ':'[미확인] ')+l.textContent),
      '','하루 평균 주문 수(건) '+(root.querySelector<HTMLInputElement>('[data-observed]')?.value||'미입력'),root.querySelector('textarea')!.value];
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\n')],{type:'text/plain;charset=utf-8'}));
    a.download='자리보고-현장확인.txt';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  });
}
