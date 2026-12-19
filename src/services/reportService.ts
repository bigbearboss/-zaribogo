import { supabase } from './supabase';
import type { ConsultingAnalysis } from '../engine/consultingAnalysis';
import type { FreeReportPreview } from '../engine/reportPreview';
import type { ReportRequest } from '../engine/serverReport';

export interface ReportOffer {
  available: boolean;
  purchased: boolean;
  priceKrw: number;
  orderStatus?: 'pending' | 'paid' | 'cancelled' | 'partial';
  blockers: string[];
  expiresAt: string;
}
export interface ReportAccess { ok: true; id: string; preview: FreeReportPreview; offer: ReportOffer; report?: ConsultingAnalysis }
export interface PurchasedReport { id: string; title: string; location: string; business_type: string; created_at: string; credits_used: number }
const messages: Record<string, string> = {
  UNAUTHORIZED: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  ACCOUNT_INACTIVE: '마이페이지에서 계정 상태를 확인해 주세요.',
  NOT_FOUND: '이 계정에서 열람할 수 있는 보고서가 아닙니다.',
  EXPIRED: '무료 요약을 볼 수 있는 24시간이 지났어요. 조건을 확인한 뒤 다시 분석해 주세요.',
  PAYMENT_UNVERIFIED: '결제 확인이 늦어지고 있어요. 중복 결제를 피하려면 결제 결과를 먼저 확인해 주세요.',
  NOT_READY: '자료 검증이 필요한 보고서입니다.',
  SALES_DISABLED: '심층 보고서는 아직 공개 준비 중입니다.',
  IDEMPOTENCY_CONFLICT: '분석 조건이 변경되었습니다. 새로 분석해 주세요.',
  INVALID_INPUT: '분석 조건을 확인해 주세요.',
};
export class ReportAccessError extends Error {
  constructor(public code: string) { super(messages[code] ?? '보고서 요청 결과를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.'); }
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
export type Buyer = { fullName: string; phoneNumber: string; email: string };
export interface ReportOrder { id: string; title: string; amount: number; paymentId: string; createdAt: string; status: 'paid' | 'cancelled' | 'partial' | 'pending' }
export async function reportOrders(): Promise<ReportOrder[]> {
  try {
    return (await invoke<{ orders: ReportOrder[] }>({ action: 'orders' })).orders;
  } catch (error) {
    // Older deployments do not implement orders yet. Keep historical payments visible.
    if (error instanceof ReportAccessError && error.code === 'INVALID_INPUT') return [];
    throw error;
  }
}

export async function purchaseReport(reportId: string, customer: Buyer, displayedPrice: number): Promise<ReportAccess> {
  const { requestPayment } = await import('@portone/browser-sdk/v2');
  const order = await invoke<{ purchased?: boolean; storeId: string; channelKey: string; paymentId: string; amount: number }>({ action: 'checkout', reportId });
  if (order.purchased) return getReportAccess(reportId);
  if (order.amount !== displayedPrice || !order.paymentId || !order.channelKey || !order.storeId) {
    throw new Error('주문 조건이 변경되었습니다. 가격을 다시 확인해 주세요.');
  }
  const redirect = new URL('/', location.origin);
  redirect.searchParams.set('report', reportId);
  redirect.searchParams.set('checkout', 'return');
  const result = await requestPayment({
    storeId: order.storeId, channelKey: order.channelKey, paymentId: order.paymentId,
    orderName: '자리보고 심층 보고서 1건', totalAmount: order.amount,
    currency: 'CURRENCY_KRW', payMethod: 'CARD', customer, redirectUrl: redirect.href,
  });
  const access = await getReportAccess(reportId);
  if (!access.offer.purchased && result?.code) throw new Error('결제가 완료되지 않았습니다. 결제 상태를 확인한 후 다시 시도해 주세요.');
  return access;
}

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
