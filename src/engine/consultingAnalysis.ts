import { emptyPublicData, type PopulationEvidence, type CompetitionEvidence } from './analysisEvidence';
import { calculateUnitEconomics, type EconomicsInput, type UnitEconomics } from './unitEconomics';
import type { PublicDataResult } from './types';

export type DistrictMarket={stores?:number;priorStores?:number;area:string;sector:string;quarter:number;now:number[];prior:number[]};
export interface ConsultingAnalysis {
  districtMarket?:DistrictMarket;
  outletComparison?:ReturnType<typeof import('./outletComparison').compareOutlet>;
  version: 3;
  address: string;
  industry: string;
  radiusM: number;
  createdAt: string;
  economics: UnitEconomics;
  population: PopulationEvidence;
  competition: CompetitionEvidence;
  decision: string;
  summary: string;
  risks: string[];
  actions: string[];
  fieldChecks: string[];
  contractChecks: string[];
  advice?: {priority:string; demand:string; negotiation:string; stop:string};
  nextStep?: string;
  stressAdvice?: string[];
  scoreWithheld: true;
}

export const money = (value: number | null): string => value === null ? '입력 필요' : `${(Math.round(value / 1000) / 10).toLocaleString('ko-KR')}만원`;

export function buildConsultingAnalysis(input: EconomicsInput, data: PublicDataResult, address: string, industry: string, createdAt = new Date().toISOString()): ConsultingAnalysis {
  const economics = calculateUnitEconomics(input);
  const fallback = emptyPublicData(data.radiusM);
  const population = data.populationEvidence ?? fallback.populationEvidence!;
  const competition = data.competitionEvidence ?? fallback.competitionEvidence!;
  const risks: string[] = [];
  const actions: string[] = [];
  const baseCash = economics.scenarios.find(s => s.label === '입력 매출')?.cashAfterOwner;
  let decision = '매출·수요 검증 후 판단';
  if (economics.missing.length) decision = '비용 입력 보완 필요';
  if (input.variableCostRate === 1 || (baseCash !== undefined && baseCash < 0)) decision = '비용 구조 재검토';
  const stressAdvice: string[] = [];
  const won = (n: number) => Math.round(n).toLocaleString('ko-KR') + '원';
  const down = economics.revenueDown20Cash;
  const cashFloor = economics.cashBreakEven;
  const sales = input.expectedRevenue;
  let nextStep = '월매출 가정을 입력하고 이전 점주의 월별 매출 자료와 대조하세요.';
  if (economics.missing.length) {
    nextStep = '먼저 다음 비용을 확인하세요. ' + economics.missing.join(', ') + '. 미입력 비용이 있으면 필요 매출이 낮게 표시됩니다.';
  } else if (cashFloor !== null && sales !== null && down !== null) {
    const gap = sales - cashFloor;
    const costShock = economics.variableCostUp5Cash;
    if (gap < 0) {
      decision = '매달 현금 부족 예상';
      nextStep = input.rent > 0 && (down + input.rent < 0)
        ? '매출이 20% 줄면 월세를 전액 면제받아도 현금이 부족합니다. 비수기 매출 장부와 고정비부터 확인하세요.'
        : '이전 점주의 요일별 결제 건수와 객단가를 받아 필요한 매출에 도달할 수 있는지 대조하세요.';
    } else if (gap === 0) {
      decision = '현금 손익분기점과 일치';
      nextStep = '매출이 계획대로 나와도 남는 현금이 거의 없습니다. 비수기 비용을 따로 확보하세요.';
    } else if (down < 0 || (costShock !== null && costShock < 0)) {
      decision = down < 0 ? '매출 하락에 취약' : '원가 상승에 취약';
      nextStep = down < 0 ? '최근 한 해 중 매출이 가장 낮았던 달의 판매 기록을 받아 손익분기점과 비교하세요.'
        : '주요 품목의 매입 단가와 배달 수수료를 최신 정산서로 다시 계산하세요.';
    } else {
      decision = '비용 충당 가능 · 수요 검증 필요';
      nextStep = '입력한 매출을 뒷받침할 주문 기록을 확인하세요. 평일과 주말, 매장과 배달을 구분해 비교하세요.';
    }
    stressAdvice.push(gap < 0
      ? '매달 지출을 충당하려면 월매출이 입력값보다 ' + won(-gap) + ' 더 필요합니다.'
      : '입력 매출에서 월 ' + won(gap) + (sales > 0 ? ' (약 ' + (gap / sales * 100).toFixed(1) + '%)' : '') + ' 줄면 현금 손익분기점에 도달합니다.');
    const rentLimit = input.rent + down;
    stressAdvice.push('매출이 20% 줄고 나머지 비용 조건이 같다면 ' + (rentLimit < 0
      ? '월세가 0원이어도 매달 ' + won(-rentLimit) + '이 부족합니다. 월세 협상만으로는 해결하기 어렵습니다.'
      : '현금 부족 없이 낼 수 있는 월세 상한은 ' + won(rentLimit) + '입니다. ' +
        (down < 0 ? '현재 월세에서 최소 ' + won(-down) + ' 인하를 협의하세요.' : '현재 월세를 내고 매달 ' + won(down) + '이 남습니다.')));
    if (down < 0 && input.availableCash !== null) {
      const shortage = -down * 3 - input.availableCash;
      stressAdvice.push('같은 부진이 3개월 이어지면 운영자금 ' + won(-down * 3) + '이 필요합니다. ' +
        (shortage > 0 ? '현재 예비자금에서 ' + won(shortage) + '이 더 필요합니다.' : '현재 예비자금으로 충당할 수 있습니다.'));
    }
    if (input.ticketPrice && input.operatingDays) {
      const daily = input.ticketPrice * input.operatingDays;
      const needed = Math.ceil(cashFloor / daily);
      const planned = sales / daily;
      stressAdvice.push('객단가 ' + won(input.ticketPrice) + ' 기준 하루 평균 ' + planned.toFixed(1) + '건을 가정했습니다. ' +
        (gap < 0 ? '매일 같은 수량을 더 판다면 하루 ' + Math.ceil(-gap / daily) + '건을 추가로 확보해야 합니다.'
        : '하루 ' + needed + '건을 꾸준히 확보할 수 있는지 평일과 주말 주문 내역을 확인하세요.'));
    }
  }
  if (input.variableCostRate === 1) nextStep = '판매 한 건에서 남는 금액이 없습니다. 판매가와 매입 단가부터 조정하세요.';
  if (economics.contributionRate === null) {
    risks.push(input.variableCostRate === 1 ? '매출 전액이 변동비로 나가는 조건입니다. 판매량을 늘려도 고정비를 회수할 수 없습니다.' : '변동비율이 없어 손익분기 매출을 계산할 수 없습니다.');
    actions.push('상품·재료 매입, 폐기, 카드·배달 수수료, 포장·판매 로열티를 매출 비율로 합산하세요.');
  }
  if (baseCash !== undefined && baseCash < 0) risks.push(`월매출이 ${money(input.expectedRevenue)}이면 매달 ${money(-baseCash)}의 현금이 부족합니다.`);
  if (economics.revenueDown20Cash !== null && economics.revenueDown20Cash < 0) risks.push(`매출이 입력값보다 20% 낮으면 매월 ${money(-economics.revenueDown20Cash)}의 현금 부족이 발생합니다.${economics.cashRunwayMonths !== null ? ` 입력한 예비자금으로 약 ${economics.cashRunwayMonths.toFixed(1)}개월을 감당합니다.` : ' 계약금·보증금을 제외한 예비자금 확인이 필요합니다.'}`);
  if (economics.missing.length) risks.push(`미입력 비용: ${economics.missing.join(', ')}. 현재 계산은 미입력 금액을 제외한 하한이며 실제 필요 매출은 더 높을 수 있습니다.`);
  if (population.radius?.status === 'estimated') risks.push(`반경 ${data.radiusM}m 인구 약 ${population.radius.population?.toLocaleString()}명은 ${population.referenceYear}년 집계구 인구의 면적 비례 추정입니다. 실제 도보 접근 고객이나 구매 고객 수가 아니며 이후 입주는 반영하지 못합니다.`);
  else if (population.radius?.status === 'partial') risks.push(`반경 ${data.radiusM}m에 걸친 ${population.radius.cellCount}개 집계구 중 ${population.radius.knownPopulationCells}개의 인구만 확인했습니다. 누락 인구를 0명으로 처리하지 않으며 전체 반경 인구 확정은 보류합니다.`);
  else risks.push(`반경 ${data.radiusM}m 거주인구는 아직 확보되지 않았습니다.${population.status === 'available' ? ` ${population.areaName} ${population.referenceYear ?? '기준연도 미확인'}년 통계는 행정동 전체 참고 자료입니다.` : ' 인구 자료 조회도 완료되지 않았습니다.'}`);
  if (competition.status !== 'available') risks.push('경쟁점 집계가 확인되지 않아 경쟁 강도와 시장 공백 여부를 판단할 수 없습니다.');
  else {
    risks.push(`선택 반경·업종에 해당하는 등록 점포 ${competition.count}개를 확인했습니다. 영업 여부·매출·가격 우위는 미확인입니다. 점포 수만으로 시장 포화나 기회를 단정하지 않습니다.`);
    const near = [...competition.stores].sort((a, b) => a.distanceM - b.distanceM).slice(0, 3);
    if (near.length) actions.push(`${near.map(s => `${s.name}(${s.distanceM}m)`).join(', ')}의 주력 상품 가격·시간대별 주문 수·영업시간을 같은 기준으로 비교하세요.`);
  }
  if (economics.targetRevenue !== null) actions.push(`월 ${money(economics.targetRevenue)}${economics.dailyTargetOrders !== null ? `, 하루 ${economics.dailyTargetOrders}건(영업 ${input.operatingDays}일·객단가 ${input.ticketPrice!.toLocaleString()}원)` : ''}을 달성할 근거를 확인하세요. 이는 비용을 역산한 목표이지 예상 매출이 아닙니다.`);
  if (input.rent >= 100000 && economics.rentReductionEffect !== null) actions.push(`월세 10만원 인하는 필요한 월매출을 약 ${money(economics.rentReductionEffect)} 낮춥니다. 판매량 증가와 임대료 조정 중 실현 가능한 쪽을 검토하세요.`);
  if (input.premium > 0) actions.push(economics.premiumPaybackMonths !== null ? `예상 매출이 유지되고 남는 현금을 모두 권리금 회수에 쓰면 권리금 회수에 약 ${economics.premiumPaybackMonths.toFixed(1)}개월이 걸립니다. 시설 교체·세금은 별도입니다.` : '권리금 회수 기간은 계산할 수 없습니다. 매출과 비용을 확인하고, 양도인의 POS·부가세 신고 자료로 대조하세요.');
  const summary = economics.targetRevenue === null
    ? '변동비와 운영 조건을 먼저 확인해야 필요한 매출을 계산할 수 있습니다.'
    : `${input.targetProfit ? "생활비 외에 매달 " + money(input.targetProfit) + "을 더 남기려면" : "입력한 비용을 충당하려면"} 월 ${money(economics.targetRevenue)}${economics.dailyTargetOrders !== null ? ` · 하루 ${economics.dailyTargetOrders}건` : ''}이 필요합니다. 주변 매장의 시간대별 주문량을 확인해 이 목표가 현실적인지 살펴보세요.`;
  return {
    version: 3, address, industry, radiusM: data.radiusM, createdAt, economics, population, competition,
    decision, summary, risks, actions, nextStep, stressAdvice, scoreWithheld: true,
    fieldChecks: [
      `반경 ${data.radiusM}m 안에서 실제 입주한 가구를 확인하세요. 단지 출입구에서 매장까지 걸어 보고 큰길을 건너야 하는지도 살펴보세요.`,
      '평일 이틀과 주말 하루를 정해 오전·점심·저녁에 같은 곳에서 통행량과 주변 매장의 주문 건수를 기록하세요. 통행인 전원을 구매 고객으로 계산하지 마세요.',
      economics.dailyTargetOrders !== null ? `하루 필요 주문 ${economics.dailyTargetOrders}건을 매장·배달·포장으로 나누고, 각 채널에서 확보 가능한 주문 수와 중복을 검증하세요.` : '객단가와 월 영업일을 입력해 하루 필요 주문 수를 먼저 확인하세요.',
    ],
    contractChecks: [
      '월세의 부가세 포함 여부, 관리비 명세, 연간 인상 조건, 원상복구·수선 부담을 계약서와 대조하세요.',
      '동일 업종 입점 제한, 인허가·전력·배기·주차 조건을 확인하고 추가 시설 비용을 초기 투자에 반영하세요.',
      '보증금은 월 비용이 아닌 묶이는 자금입니다. 보증금·권리금·인테리어를 지출한 후 남는 운영 예비자금을 별도로 확보하세요.',
    ],
  };
}
