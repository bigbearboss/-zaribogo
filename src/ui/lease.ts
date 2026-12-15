import { escapeReportText as escape } from './reportFormat';
import { leaseBase, leasePlan, type Scenario } from '../engine/lease';
import type { UnitEconomics } from '../engine/unitEconomics';

const won=(n:number)=>Math.round(Math.abs(n)).toLocaleString('ko-KR')+'원';
const balance=(n:number)=>n<0?won(n)+' 부족':n===0?'목표와 일치':won(n)+' 여유';
const cap=(n:number)=>n<0?'무상이어도 '+won(n)+' 부족':won(n);
const fact=(name:string,value:string)=>`<div><dt>${name}</dt><dd>${value}</dd></div>`;

function render(base:Scenario,change:number,cut:number,target:number,months:number,free:number) {
  const r=leasePlan(base,change,cut,target,months,free);
  const stress=leasePlan(base,-20,cut,target,months,free);
  const summary=r.ceiling<0?'월세를 전액 면제받아도 목표에 못 미쳐요.':
    r.residual<0?`제안 월세에서 ${won(-r.residual)} 더 낮춰야 해요.`:
    r.residual===0?'목표를 딱 맞춰요. 매출이 줄면 여유가 없어요.':'제안 월세라면 입력한 목표를 충족해요.';
  const action=r.ceiling<0?`월세가 0원이어도 매달 ${won(-r.ceiling)}이 부족합니다. 다른 고정비를 줄이거나 매출 근거를 다시 확인할 때까지 계약 판단을 보류하세요.`:
    r.requiredCut?`“관리비는 별도로 두고 월세를 ${won(r.ceiling)} 이하로 조정할 수 있을까요? 계약 기간 중 인상 조건도 서면으로 확인하고 싶습니다.”`:
    '“월세 외에 관리비와 별도 청구 비용을 최근 12개월 명세서로 확인할 수 있을까요?”';
  return `<p class="lease-lead">${summary}</p>
    <dl class="lease-facts">
      ${fact('가정 월매출',won(r.sales))}
      ${fact('현금 부족을 피하는 월세 상한',cap(r.floor))}
      ${fact('목표까지 남기는 월세 상한',cap(r.ceiling))}
      ${fact('최초 월세 대비 필요 인하액',r.requiredCut===null?'인하만으로 불가':won(r.requiredCut))}
    </dl>
    <h4>이 조건으로 계약한다면</h4>
    <dl class="lease-facts">
      ${fact('인하 후 월세',won(r.rent))}
      ${fact('월세를 내는 달의 잉여현금',r.cash<0?won(r.cash)+' 부족':won(r.cash))}
      ${fact('월 목표 대비',balance(r.residual))}
      ${fact('목표 달성에 필요한 월매출',won(r.neededSales))}
      ${r.daily===null?'':fact('하루 필요 주문',r.daily.toLocaleString('ko-KR')+'건')}
      ${fact(months+'개월 임대료 절감액',won(r.savings))}
      ${fact(months+'개월 누적 목표 대비',balance(r.cumulative))}
    </dl>
    ${free?`<p>면제 ${free}개월 동안 월세만 제외합니다. ${free===months?'입력한 계약 기간 전체가 면제됩니다.':r.residual<0?'면제가 끝나면 매달 목표보다 '+won(r.residual)+' 부족합니다.':'면제 종료 후에도 월 목표를 충족합니다.'}</p>`:''}
    <h4>처음 입력한 매출이 20% 줄면</h4>
    <p>월매출 ${won(stress.sales)} 기준으로 목표 월세 상한은 ${stress.ceiling<0?'없습니다. 월세가 없어도 '+won(stress.ceiling)+' 부족합니다.':won(stress.ceiling)+'입니다.'} 인하 후 월세를 내는 달에는 ${stress.cash<0?'현금이 '+won(stress.cash)+' 부족합니다.':won(stress.cash)+'이 남습니다.'}</p>
    <h4>${r.ceiling<0?'계약 전 재검토':'임대인에게 이렇게 물어보세요'}</h4><p>${action}</p>`;
}

export function simulator(f:UnitEconomics) {
  const b=leaseBase(f);
  if(!b) return '<section class="consult-section"><h3>월세 협상 기준</h3><p>월매출과 빠진 비용을 확인하고 변동비율을 100% 미만으로 입력해야 월세 상한을 계산할 수 있어요.</p></section>';
  const target=f.input.targetProfit??0;
  const field=(label:string,key:string,value:number,max:number,min=0)=>
    `<label>${label}<input type="number" data-lease="${key}" inputmode="numeric" min="${min}" max="${Number(max)}" step="1" value="${Number(value)}"></label>`;
  return `<section class="consult-section cr-sim" data-base="${escape(JSON.stringify(b))}">
    <h3>월세를 얼마까지 감당할 수 있을까요?</h3>
    <p>처음 월세 ${won(b.rent)} · 월매출 ${won(b.sales)} 기준</p>
    <small>생활비와 상환액을 뺀 뒤 추가로 남길 금액을 설정하세요. 목표 미입력 시 0원으로 계산합니다. 계약 기간은 24개월 예시입니다.</small>
    <label>월매출 변화 <b>0%</b><input data-lease="change" type="range" min="-40" max="40" step="5" value="0" aria-label="월매출 변화율"></label>
    <div class="demand-fields">
      ${field('월 목표 잉여금 (원)','target',target,1e12)}
      ${field('월세 인하액 (원)','cut',0,b.rent)}
      ${field('계약 기간 (개월)','months',24,120,1)}
      ${field('월세 면제 (개월)','free',0,120)}
    </div>
    <div data-lease-output aria-live="polite">${render(b,0,0,target,24,0)}</div>
    <button type="button" data-reset>처음 조건으로</button>
    <details><summary>계산 기준과 한계</summary><p>월세 상한은 월매출에서 변동비와 월세 외 현금 지출을 뺀 금액입니다. 여기서 목표 잉여금을 빼면 목표 기준 상한이 됩니다. 계약 기간 동안 월매출과 비용이 같다고 가정하며, 인하 후 월세에 면제를 적용합니다. 관리비는 계속 납부합니다. 세금, 보증금 기회비용, 초기 투자금 회수와 임대료 인상은 제외합니다. 주변 시세나 실제 매출을 예측하지 않습니다.</p></details>
  </section>`;
}

function refresh(event:Event) {
  if(!(event.target instanceof Element)) return;
  const root=event.target.closest<HTMLElement>('.cr-sim');
  if(!root || !event.target.matches(event.type==='click'?'[data-reset]':'[data-lease]')) return;
  const inputs=Array.from(root.querySelectorAll<HTMLInputElement>('[data-lease]'));
  if(event.type==='click') inputs.forEach(i=>i.value=i.defaultValue);
  const values=Object.fromEntries(inputs.map(i=>[i.dataset.lease!,i.valueAsNumber]));
  const {change,target,cut,months,free}=values;
  root.querySelector('b')!.textContent=change+'%';
  const out=root.querySelector<HTMLElement>('[data-lease-output]')!;
  if(inputs.some(i=>!i.value||!i.validity.valid)||free>months){
    out.textContent='인하액은 최초 월세 이내, 계약 기간은 1~120개월, 면제 기간은 계약 기간 이내로 입력하세요. 모든 값은 0 이상의 정수로 입력하세요.';
    return;
  }
  out.innerHTML=render(JSON.parse(root.dataset.base!),change,cut,target,months,free);
}
if(typeof document!=='undefined'){
  document.addEventListener('input',refresh);
  document.addEventListener('click',refresh);
}
