import { compareOutlet } from './outletComparison';
import { districtMarket } from './seoulMatch';
import { buildConsultingAnalysis, type ConsultingAnalysis } from './consultingAnalysis';
import { calculateUnitEconomics, type EconomicsInput } from './unitEconomics';
import { buildFreeReportPreview } from './reportPreview';
import { emptyPublicData, populationEvidence } from './analysisEvidence';
import type { PublicDataResult } from './types';

export interface ReportRequest {
  requestId: string;
  location: { lat: number; lng: number; address: string };
  radiusM: number;
  industryCode: string;
  industryName: string;
  financial: EconomicsInput;
}
export const isReportId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const requiredCosts = ['rent', 'maintenance', 'labor', 'insurance', 'loanAmount', 'premium'];
const optionalCosts = ['otherFixed', 'variableCostRate', 'ownerPay', 'annualInterestRate', 'loanPrincipal', 'operatingDays', 'ticketPrice', 'expectedRevenue', 'targetProfit', 'availableCash'];
const invalid = () => { throw new Error('INVALID_INPUT'); };
const record = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : invalid();
const exactKeys = (value: Record<string, unknown>, keys: string[]) => { if (Object.keys(value).some(k => !keys.includes(k))) invalid(); };
const text = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[\u0000-\u001f]/.test(v) ? v.trim() : invalid();

/** Reject client report/evidence/price/user fields; only user-entered conditions are accepted. */
export function parseReportRequest(raw: unknown): ReportRequest {
  const r = record(raw), l = record(r.location), f = record(r.financial);
  exactKeys(r, ['requestId', 'location', 'radiusM', 'industryCode', 'industryName', 'financial']);
  exactKeys(l, ['lat', 'lng', 'address']);
  exactKeys(f, [...requiredCosts, ...optionalCosts]);
  if (!isReportId(r.requestId)) invalid();
  if (typeof l.lat !== 'number' || !Number.isFinite(l.lat) || l.lat < 33 || l.lat > 39.5 || typeof l.lng !== 'number' || !Number.isFinite(l.lng) || l.lng < 124 || l.lng > 132) invalid();
  if (typeof r.radiusM !== 'number' || !Number.isInteger(r.radiusM) || r.radiusM < 100 || r.radiusM > 1000) invalid();
  const financial: Record<string, number | null> = {};
  for (const key of [...requiredCosts, ...optionalCosts]) {
    const v = f[key];
    if (v === null && optionalCosts.includes(key)) { financial[key] = null; continue; }
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1_000_000_000_000) invalid();
    financial[key] = v as number;
  }
  const industryCode = text(r.industryCode, 80);
  if (!/^[a-zA-Z0-9_-]+$/.test(industryCode)) invalid();
  const input = financial as unknown as EconomicsInput;
  try { calculateUnitEconomics(input); } catch { invalid(); }
  return { requestId: r.requestId as string, location: { lat: l.lat as number, lng: l.lng as number, address: text(l.address, 250) },
    radiusM: r.radiusM as number, industryCode, industryName: text(r.industryName, 100), financial: input };
}

export function deepReportBlockers(report: ConsultingAnalysis): string[] {
  const reasons: string[] = [];
  if (report.economics.missing.length || report.economics.contributionRate === null) reasons.push('손익 계산에 필요한 비용 조건을 보완해야 합니다.');
  const f = report.economics.input;
  if ([f.expectedRevenue, f.ticketPrice, f.operatingDays, f.availableCash].some(v => v === null)) reasons.push('매출 가정·객단가·영업일·운영 예비자금을 입력해야 합니다.');
  if (report.population.radius?.status !== 'estimated' || !report.population.referenceYear || !report.population.radius.boundaryYear) reasons.push('반경 인구의 범위와 기준연도를 확인해야 합니다.');
  if (report.competition.status === 'unsupported') reasons.push('선택 업종은 경쟁점 분류를 지원하지 않습니다.');
  else if (report.competition.status !== 'available') reasons.push('경쟁점 조회가 완료되지 않았습니다. 잠시 후 다시 분석해 주세요.');
  else if (!recentStoreMonth(report.competition.referenceMonth, report.createdAt)) reasons.push('경쟁점 수의 근거가 되는 모든 페이지에서 같은 기준월이 확인되어야 합니다. 한국 시간으로 이번 달과 직전 3개월만 인정합니다.');
  return reasons;
}

/** This module is bundled for Edge Functions; it does not read browser state. */
export function prepareReportSnapshot(input: ReportRequest, census: unknown, createdAt: string, trustedEvidence?: PublicDataResult) {
  // trustedEvidence is injected by the server/test harness, never accepted from a request.
  const data = trustedEvidence ?? emptyPublicData(input.radiusM);
  if (!trustedEvidence) data.populationEvidence = populationEvidence(census, input.radiusM);
  const report = buildConsultingAnalysis(input.financial, data, input.location.address, input.industryName, createdAt);
  report.districtMarket = districtMarket(census,input.industryCode);
  report.outletComparison=compareOutlet(report.districtMarket,report.economics);
  const blockers = deepReportBlockers(report);
  const preview = buildFreeReportPreview(report);
  preview.site = { lat: input.location.lat, lng: input.location.lng, industryCode: input.industryCode };
  return { report, preview, blockers, purchasable: blockers.length === 0 };
}

import { recentStoreMonth } from "./nearbyStores";
export { nearbyStores } from './nearbyStores';
export function localEvidence(census: unknown, radiusM: number, stores?: PublicDataResult['competitionEvidence']) {
  const data = emptyPublicData(radiusM);
  data.populationEvidence = populationEvidence(census, radiusM);
  if (stores?.radiusM === radiusM) data.competitionEvidence = stores;
  return data;
}
