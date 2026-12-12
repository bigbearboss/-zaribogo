import { createPreviewAnalysis } from './responsivePreview';
import { buildFreeReportPreview } from '../engine/reportPreview';
import type { ReportAccess } from '../services/reportService';

/** DEV-only interaction fixture. No API, payment, storage or real credit operations. */
export function createReportAccessPreview(mode: 'ready' | 'empty' | 'error') {
  const report = createPreviewAnalysis().consulting!;
  let purchased = false;
  const get = async (): Promise<ReportAccess> => ({ ok: true, id: '33333333-3333-4333-8333-333333333333',
    preview: buildFreeReportPreview(report), offer: { available: !purchased && mode !== 'empty', purchased, priceKrw: 4900,
      blockers: mode === 'empty' ? ['경쟁점 자료 확인이 필요합니다.'] : [], expiresAt: new Date(Date.now() + 86400000).toISOString() },
    ...(purchased ? { report } : {}),
  });
  return { get, purchase: async () => {
    if (mode === 'empty') throw new Error('자료가 부족합니다.');
    const wasPurchased = purchased; purchased = true;
    if (mode === 'error' && !wasPurchased) throw new Error('화면 검토용 응답 오류입니다. 열람 상태를 다시 확인해 주세요. 다시 결제하지 마세요.');
    return get();
  } };
}
