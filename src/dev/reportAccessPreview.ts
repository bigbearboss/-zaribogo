import { createPreviewAnalysis } from './responsivePreview';
import { buildFreeReportPreview } from '../engine/reportPreview';
import type { ReportAccess } from '../services/reportService';

/** DEV-only interaction fixture. No API, payment, storage or real credit operations. */
export function createReportAccessPreview(mode: 'ready' | 'empty' | 'error') {
  const report = createPreviewAnalysis().consulting!;
  let purchased = false;
  const get = async (): Promise<ReportAccess> => ({ ok: true, id: '33333333-3333-4333-8333-333333333333',
    preview: buildFreeReportPreview(report), offer: { available: !purchased, purchased, creditCost: 1,
      remainingCredits: mode === 'empty' || purchased ? 0 : 1, blockers: [], expiresAt: new Date(Date.now() + 86400000).toISOString() },
    ...(purchased ? { report } : {}),
  });
  return { get, unlock: async () => {
    if (mode === 'empty') throw new Error('보유 크레딧이 부족합니다.');
    const wasPurchased = purchased; purchased = true;
    if (mode === 'error' && !wasPurchased) throw new Error('화면 검토용 응답 오류입니다. 열람 상태를 다시 확인해 주세요. 중복 차감하지 않습니다.');
    return get();
  } };
}
