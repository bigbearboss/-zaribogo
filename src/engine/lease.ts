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
