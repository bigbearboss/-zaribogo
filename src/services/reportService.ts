import { supabase } from './supabase';
import type { ConsultingAnalysis } from '../engine/consultingAnalysis';
import type { FreeReportPreview } from '../engine/reportPreview';
import type { ReportRequest } from '../engine/serverReport';

export interface ReportOffer {
  available: boolean;
  purchased: boolean;
  creditCost: number;
  remainingCredits: number;
  blockers: string[];
  expiresAt: string;
}
export interface ReportAccess { ok: true; id: string; preview: FreeReportPreview; offer: ReportOffer; report?: ConsultingAnalysis }
export interface PurchasedReport { id: string; title: string; location: string; business_type: string; created_at: string; credits_used: number }
const messages: Record<string, string> = {
  UNAUTHORIZED: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  ACCOUNT_INACTIVE: '마이페이지에서 계정 상태를 확인해 주세요. 크레딧은 차감하지 않았습니다.',
  NOT_FOUND: '이 계정에서 열람할 수 있는 보고서가 아닙니다.',
  EXPIRED: '무료 요약의 유효기간이 지났습니다. 조건을 확인하고 다시 분석해 주세요.',
  INSUFFICIENT_CREDITS: '보유 크레딧이 부족합니다. 충전 후 다시 열 수 있습니다.',
  NOT_READY: '자료 검증이 필요한 보고서입니다. 크레딧을 차감하지 않았습니다.',
  SALES_DISABLED: '심층 보고서는 아직 공개 준비 중입니다. 크레딧을 차감하지 않았습니다.',
  IDEMPOTENCY_CONFLICT: '분석 조건이 변경되었습니다. 새로 분석해 주세요.',
  INVALID_INPUT: '분석 조건을 확인해 주세요.',
};
export class ReportAccessError extends Error {
  constructor(public code: string) { super(messages[code] ?? '보고서 요청 결과를 확인하지 못했습니다. 다시 시도하면 기존 처리 결과를 확인하며 중복 차감하지 않습니다.'); }
}
async function invoke<T>(body: Record<string, unknown>): Promise<T> {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session?.access_token) throw new ReportAccessError('UNAUTHORIZED');
  const { data, error } = await supabase.functions.invoke('report-access', { body,
    headers: { Authorization: `Bearer ${sessionData.session.access_token}` } });
  let result = data;
  if (error && !result) {
    try { result = await (error as any).context?.json(); } catch { /* Never expose provider internals. */ }
  }
  if (error || !result?.ok) throw new ReportAccessError(result?.code ?? 'SERVICE_UNAVAILABLE');
  return result as T;
}
let pendingPreview: { fingerprint: string; requestId: string } | undefined;
export async function createFreeReport(input: Omit<ReportRequest, 'requestId'>, userId: string): Promise<ReportAccess> {
  const fingerprint = JSON.stringify([userId, input]);
  if (pendingPreview?.fingerprint !== fingerprint) pendingPreview = { fingerprint, requestId: crypto.randomUUID() };
  try {
    const access = await invoke<ReportAccess>({ action: 'preview', input: { ...input, requestId: pendingPreview!.requestId } });
    pendingPreview = undefined;
    return access;
  } catch (error) {
    if (error instanceof ReportAccessError && ['EXPIRED', 'IDEMPOTENCY_CONFLICT'].includes(error.code)) pendingPreview = undefined;
    throw error;
  }
}
export const getReportAccess = (reportId: string) => invoke<ReportAccess>({ action: 'get', reportId });
export const unlockDeepReport = (reportId: string) => invoke<ReportAccess>({ action: 'unlock', reportId });
export async function listPurchasedReports(all = false): Promise<PurchasedReport[]> {
  const reports: PurchasedReport[] = [];
  let offset: number | null = 0;
  do {
    const page: { ok: true; reports: PurchasedReport[]; nextOffset: number | null } = await invoke({ action: 'list', offset, limit: all ? 100 : 3 });
    reports.push(...page.reports);
    if (!all || page.nextOffset === null) break;
    if (page.nextOffset <= offset || page.nextOffset > 100000) throw new Error('보고서 목록을 불러오지 못했습니다.');
    offset = page.nextOffset;
  } while (offset !== null);
  return reports;
}
