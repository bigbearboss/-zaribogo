import type { Scenario } from './lease';

export function sector(name:string) {
  if (/스터디|PC방|피시방|키즈카페/i.test(name)) return null;
  if (/베이커리|제빵|빵집|제과/.test(name)) return 'bakery';
  if (/카페|커피/.test(name)) return 'cafe';
  if (/음식점|식당|한식|일식|양식|중식|분식|고깃집/.test(name)) return 'restaurant';
  return null;
}

export type Sector = ReturnType<typeof sector>;
export function capacity(kind:Sector, a:number, b:number, c:number, d:number) {
  if (!kind) return null;
  if (![a,b,c,d].every(Number.isFinite) || a<0 || b<=0 || c<=0 || d<0 || d>100 ||
      (kind==='cafe' && !d) || (kind==='restaurant' && d===100)) throw RangeError();
  // a = hourly drinks, items baked per day, or seats. c = units per order.
  const units = kind==='cafe' ? Math.floor(a*b/60) :
    kind==='bakery' ? Math.floor(a*(100-d)/100) : Math.floor(a*b);
  const share = kind==='cafe' ? d : kind==='bakery' ? 100 : 100-d;
  return Math.floor(units*100/(c*share));
}

export function stress(base:Scenario, cap:number|null, drop:number, reserve:number|null, exit:number) {
  if (![drop,exit,reserve??0,cap??0].every(n=>Number.isFinite(n)&&n>=0) || drop>100) throw RangeError();
  const planned = Math.round(base.sales*(100-drop)/100);
  const sales = cap===null || !base.days || !base.ticket ? planned : Math.min(planned,cap*base.days*base.ticket);
  const cash = sales-Math.round(sales*base.variable)-base.fixed;
  const usable = reserve===null ? null : reserve-exit;
  const shortage = usable===null ? null : usable<0 ? 0 : cash<0 ? Math.floor(usable/-cash)+1 : null;
  const periods = [3,6,12].map(month=>({month,delta:cash*month,balance:usable===null?null:usable+cash*month}));
  return {sales,cash,shortage,periods};
}

// Isolate the operating constraint from the separate downside scenario.
export function operatingVerdict(base:Scenario, cap:number|null, minimum:number|null, goal:number|null){
  if(cap===null || minimum===null) return '';
  const {cash}=stress(base,cap,0,null,0);
  const fmt=(n:number)=>n.toLocaleString('ko-KR')+'원';
  if(cap<minimum){
    const rent=base.rent+cash;
    const fix=rent<0?'월세를 전액 줄여도 부족합니다. 생산량이나 원가를 다시 확인하세요.':
      '다른 조건이 같다면 월세를 '+fmt(rent)+' 이하로 협상해야 합니다.';
    return `계약 전 운영 조건 재검토 · 하루 한도 ${cap}건으로 손익분기 ${minimum}건에 ${minimum-cap}건 부족합니다. 매출 감소를 따로 적용하지 않아도 월 ${fmt(-cash)}이 부족합니다. ${fix}`;
  }
  if(cash<0) return `주문 처리량은 충분하지만 가정 매출에서 월 ${fmt(-cash)}이 부족합니다.`;
  if(goal!==null&&cap<goal) return `하루 손익분기 ${minimum}건은 처리할 수 있지만 목표 ${goal}건까지 하루 ${goal-cap}건의 처리 여력이 더 필요합니다.`;
  return `하루 처리 한도 ${cap}건으로 손익분기 ${minimum}건을 소화할 수 있습니다. 실제 주문 수요는 현장에서 확인하세요.`;
}
