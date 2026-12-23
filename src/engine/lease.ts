import type { UnitEconomics } from './unitEconomics';

export type Scenario = {
  sales: number; rent: number; variable: number; fixed: number;
  days: number | null; ticket: number | null;
};

export function leaseBase(f:UnitEconomics): Scenario | null {
  const i=f.input;
  if(f.missing.length || i.expectedRevenue==null || i.variableCostRate==null || i.variableCostRate>=1) return null;
  return {sales:i.expectedRevenue,rent:i.rent,variable:i.variableCostRate,fixed:f.fixedCashCosts,
    days:i.operatingDays,ticket:i.ticketPrice};
}

export function compareConditions(base: Scenario, salesChange: number, rentCut: number) {
  const sales = Math.round(base.sales * (100 + salesChange) / 100);
  const cut = Math.min(base.rent, Math.max(0, rentCut));
  const cash = sales - Math.round(sales * base.variable) - base.fixed + cut;
  const required = Math.ceil((base.fixed - cut) / (1 - base.variable));
  const extra = base.days && base.ticket ? Math.ceil(Math.max(0, required-sales)/(base.days*base.ticket)) : null;
  return {sales, cash, extra, rent:base.rent-cut};
}

// Signed ceilings distinguish zero affordable rent from a shortfall even at zero rent.
export function leasePlan(base:Scenario, change:number, cut:number, target:number, months:number, free:number) {
  if(!Number.isInteger(months)||months<1||months>120||!Number.isInteger(free)||free<0||free>months||
    !Number.isFinite(target)||target<0||!Number.isFinite(change)||change < -100||!Number.isFinite(cut)) {
    throw new RangeError('INVALID_LEASE');
  }
  const result=compareConditions(base,change,cut);
  const floor=result.cash+result.rent;
  const ceiling=floor-target;
  const residual=result.cash-target;
  const savings=(base.rent-result.rent)*months+free*result.rent;
  const cumulative=residual*months+free*result.rent;
  const neededSales=Math.ceil((base.fixed-base.rent+result.rent+target)/(1-base.variable));
  const daily=base.days && base.ticket ? Math.ceil(neededSales/(base.days*base.ticket)):null;
  return {...result,floor,ceiling,residual,savings,cumulative,neededSales,daily,
    requiredCut:ceiling<0?null:Math.max(0,base.rent-ceiling)};
}

export function rentGuide(f:UnitEconomics) {
  const b=leaseBase(f);
  if(!b)return null;
  const {ceiling,requiredCut,residual}=leasePlan(b,0,0,f.input.targetProfit??0,1,0);
  return {ceiling,requiredCut,residual};
}

// Keep the original report immutable. A change in rent affects both cash and rent.
export function changedLease(base:Scenario,staff:number,feePoints:number,rentIncrease:number,orders:number|null){
  if(![staff,feePoints,rentIncrease].every(n=>Number.isFinite(n)&&n>=0))throw new RangeError('비용을 확인하세요.');
  const variable=base.variable+feePoints/100;
  if(variable>=1)throw new RangeError('기존 변동비율과 추가 수수료의 합을 100% 미만으로 조정하세요.');
  let sales=base.sales;
  if(orders!==null){
    if(!Number.isInteger(orders)||orders<0||!base.ticket||!base.days)throw new RangeError('현장 주문 수와 객단가, 월 영업일을 확인하세요.');
    sales=orders*base.ticket*base.days;
    if(!Number.isSafeInteger(Math.round(sales)))throw new RangeError('월매출 계산 범위를 초과했습니다.');
  }
  return {...base,sales,variable,fixed:base.fixed+staff+rentIncrease,rent:base.rent+rentIncrease};
}

export function runway(cash:number,reserve:number|null){
  if(cash>=0)return '월 현금 부족 없음';
  if(reserve==null)return '운영자금 미입력';
  return Math.floor(reserve/-cash).toLocaleString('ko-KR')+'개월 후 다음 달 부족';
}
