import type { ConsultingAnalysis } from '../engine/consultingAnalysis';
import type { FreeReportPreview } from '../engine/reportPreview';
import { rentGuide } from '../engine/lease';
import { recentStoreMonth } from '../engine/nearbyStores';
import { escapeReportText as escape } from './reportFormat';

const won=(n:number)=>Math.round(n).toLocaleString('ko-KR')+'원';

// Free and owned reports share the same source checks, based on the original analysis date.
export function sourceNote({population:p,competition:c,createdAt}:FreeReportPreview){
  const missing:string[]=[];
  if(p.status==='partial'){
    const coverage=p.totalCells>0?' ('+p.confirmedCells+'/'+p.totalCells+'개 집계구 확인)':'';
    missing.push('반경 인구 일부 누락'+coverage);
  }else if(p.status!=='estimated'||p.count==null||!p.referenceYear||!p.boundaryYear)missing.push('반경 인구 근거 미확인');
  if(c.status==='unsupported')missing.push('경쟁점 업종 분류 미지원');
  else if(c.status!=='available'||c.count==null)missing.push('경쟁점 미확인');
  else if(!recentStoreMonth(c.referenceMonth,createdAt))missing.push('경쟁점 기준월 확인 필요');
  return missing.length?missing.join(' · ')+' — 누락은 0을 뜻하지 않습니다.':
    '인구 '+p.referenceYear+'년 추정 · 경쟁점 '+c.referenceMonth+' 기준 · 실제 영업 여부는 현장에서 확인하세요.';
}

export function takeaways(r:ConsultingAnalysis,constrained=false){
  const f=r.economics,i=f.input,guide=rentGuide(f);
  const rows:[string,string][]=[['현재 월세',won(i.rent)]];
  if(guide){
    rows.push(['입력 매출 기준 월세 상한',guide.ceiling<0?'월세 0원도 부족':won(guide.ceiling)],
      [guide.ceiling<0?'월세 0원일 때 부족액':'필요 인하액',guide.requiredCut===null?won(-guide.ceiling):won(guide.requiredCut)]);
  }
  if(!f.missing.length && f.cashBreakEven!=null && i.ticketPrice && i.operatingDays)
    rows.push(['하루 손익분기 주문',Math.ceil(f.cashBreakEven/(i.ticketPrice*i.operatingDays)).toLocaleString('ko-KR')+'건']);
  if(guide && f.revenueDown20Cash!=null){
    const cash=f.revenueDown20Cash;
    rows.push(['매출 20% 감소 시',cash===0?'월 잔액 0원':'월 '+won(Math.abs(cash))+(cash<0?' 부족':' 남음')]);
  }
  const action=constrained?'예시 처리 한도에서는 손익분기에 미달합니다. 아래 월세 상한은 입력한 매출을 달성할 때만 적용됩니다.':
    !guide?'비용과 매출 가정을 확인한 뒤 월세 상한을 계산하세요.':
    guide.ceiling<0?'월세만 낮춰서는 목표를 채울 수 없습니다. 다른 지출과 매출 근거를 확인하세요.':
    guide.requiredCut?'목표를 지키려면 월세 인하를 협의하세요.':'입력한 매출을 달성하면 목표를 채웁니다. 하루 주문을 감당할 수 있는지 먼저 확인하세요.';
  const basis=guide?'입력 월매출 '+won(i.expectedRevenue!)+' · 월 목표 잉여금 '+won(i.targetProfit??0)+' 기준입니다. 매출 감소 시 잔액은 현재 월세와 생활비·대출 상환을 반영합니다.':'';
  return {rows,action,basis};
}

export function takeawayHtml(report:ConsultingAnalysis,constrained:boolean){
  const {rows,action,basis}=takeaways(report,constrained);
  return `<div class="decision-facts"><strong>${escape(action)}</strong>
    <dl>${rows.map(([name,value])=>`<div><dt>${escape(name)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
    ${basis?`<small>${escape(basis)}</small>`:''}</div>`;
}
