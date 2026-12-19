import type { ConsultingAnalysis } from './consultingAnalysis';

/** Explicit free response shape. Never spread a full report into this object. */
export interface FreeReportPreview {
  workplace?: import('./analysisEvidence').Workplace;
  site?: {lat:number; lng:number; industryCode:string};
  address: string;
  industry: string;
  radiusM: number;
  createdAt: string;
  decision: string;
  assumedSales?: number | null;
  fieldQuestion?: string;
  nextStep?: string;
  aiQuestion?: string;
  cashBreakEven: number | null;
  monthlyBreakEvenOrders?: number | null;
  dailyBreakEvenOrders: number | null;
  costsIncomplete: boolean;
  warnings: string[];
  population: {
    status: 'estimated' | 'partial' | 'unavailable';
    count: number | null;
    referenceYear: number | null;
    boundaryYear: number | null;
    source: string;
    note: string;
    households?: number | null;
    confirmedCells: number;
    totalCells: number;
  };
  competition: {
    status: 'available' | 'unavailable' | 'unsupported';
    count: number | null;
    referenceMonth?: string | null;
  referenceDate: string | null;
    datasets: string[];
    limitations: string[];
  };
}

export function buildFreeReportPreview(report: ConsultingAnalysis): FreeReportPreview {
  const f = report.economics;
  const radius = report.population.radius;
  const warnings: string[] = [];
  if (f.missing.length) warnings.push(`미입력 비용: ${f.missing.join(', ')}. 아래 필요 매출은 입력한 비용만 반영한 하한입니다.`);
  if (f.contributionRate === null) warnings.push(f.input.variableCostRate === 1
    ? '매출 전액이 변동비로 나가는 조건입니다. 판매량을 늘려도 고정비를 회수할 수 없습니다.'
    : '변동비율을 입력해야 필요한 매출을 계산할 수 있습니다.');
  if (f.input.expectedRevenue !== null && f.cashBreakEven !== null && f.input.expectedRevenue < f.cashBreakEven) {
    warnings.push('입력한 매출이 현금 손익분기 매출보다 낮습니다. 비용 구조 또는 매출 가정을 재검토하세요.');
  }
  // Risk signals stay free; the detailed stress calculation belongs to the deep report.
  if (f.revenueDown20Cash !== null && f.revenueDown20Cash < 0) warnings.push('매출이 20% 줄어드는 가정에서는 현금 부족이 발생합니다. 계약 전 운영 예비자금을 확인하세요.');
  if (f.variableCostUp5Cash !== null && f.variableCostUp5Cash < 0) warnings.push('변동비율이 5%p 오르는 가정에서는 현금 부족이 발생합니다. 원가와 판매 수수료를 다시 확인하세요.');
  if (radius?.status !== 'estimated') warnings.push(radius?.status === 'partial'
    ? '일부 집계구 인구가 누락되어 반경 전체 인구를 확정하지 않았습니다.'
    : '반경 인구를 확인하지 못했습니다. 수요가 없다는 의미는 아닙니다.');
  if (report.competition.status !== 'available') warnings.push('경쟁점 자료가 미확인입니다. 경쟁점이 없거나 시장이 비어 있다고 판단하지 마세요.');
  warnings.push('거주인구와 점포 수만으로 실제 구매 수요·달성 가능한 매출을 판단할 수 없습니다. 종합 안전 등급은 보류합니다.');
  return {
    workplace: report.population.workplace,
    address: report.address, industry: report.industry, radiusM: report.radiusM,
    createdAt: report.createdAt, decision: report.decision, nextStep: report.nextStep,
    assumedSales: f.input.expectedRevenue,
    fieldQuestion: f.missing.length ? '매달 고정으로 나가는 비용을 항목별로 확인할 수 있을까요?'
      : /카페|커피/.test(report.industry) ? '평일 아침과 주말 오후의 포장 주문 건수를 따로 볼 수 있을까요?'
      : /미용|네일/.test(report.industry) ? '최근 예약 중 재방문과 신규 고객 비중을 나눠 볼 수 있을까요?'
      : '성수기와 비수기의 요일별 결제 건수를 비교해 볼 수 있을까요?',
    cashBreakEven: f.cashBreakEven,
    monthlyBreakEvenOrders: f.cashBreakEven !== null && f.input.ticketPrice ? Math.ceil(f.cashBreakEven / f.input.ticketPrice) : null,
    dailyBreakEvenOrders: f.cashBreakEven !== null && f.input.operatingDays && f.input.ticketPrice
      ? Math.ceil(f.cashBreakEven / f.input.operatingDays / f.input.ticketPrice) : null,
    costsIncomplete: f.missing.length > 0, warnings,
    population: {
      households: radius?.status === 'estimated' ? radius.households : null,
      status: radius?.status ?? 'unavailable', count: radius?.status === 'estimated' ? radius.population : null,
      referenceYear: report.population.referenceYear, boundaryYear: radius?.boundaryYear ?? null,
      source: report.population.source, note: radius?.note ?? '선택 반경의 거주인구를 확보하지 못했습니다.',
      confirmedCells: radius?.knownPopulationCells ?? 0, totalCells: radius?.cellCount ?? 0,
    },
    competition: {
      status: report.competition.status,
      count: report.competition.status === 'available' ? report.competition.count : null,
      referenceMonth:report.competition.referenceMonth??null, referenceDate: report.competition.referenceDate, datasets: [...report.competition.datasets],
      limitations: [...report.competition.limitations],
    },
  };
}
