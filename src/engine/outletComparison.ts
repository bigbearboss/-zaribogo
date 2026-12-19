import type { DistrictMarket } from './consultingAnalysis';
import type { UnitEconomics } from './unitEconomics';

export function monthlyReference(amount:number,count?:number){
  if(!Number.isSafeInteger(amount)||amount<=0||!count||!Number.isSafeInteger(count)||count<=0)return null;
  return amount/(3*count);
}

export function compareOutlet(q:DistrictMarket|undefined,f:UnitEconomics){
  if(!q||!f||f.missing.length||f.cashBreakEven===null)return;
  const reference=monthlyReference(q.now[2],q.stores);
  if(reference===null)return;
  const gap=f.cashBreakEven-reference;
  const days=f.input?.operatingDays, ticket=f.input?.ticketPrice;
  const extraOrders=days&&ticket?Math.ceil(Math.max(0,gap)/(days*ticket)):null;
  const cashAtReference=f.contributionRate==null||!Number.isFinite(f.fixedCashCosts)?null:
    Math.round(reference*f.contributionRate)-f.fixedCashCosts;
  return {
    monthlyReference:Math.round(reference),
    cashFloorGap:Math.round(gap),
    gapPercent:Number((100*gap/reference).toFixed(1)),
    extraOrders,
    cashAtReference,
    rentLimit:cashAtReference===null?null:f.input.rent+cashAtReference
  };
}
