import { escapeReportText as e } from './reportFormat';
import type { ReportAccess } from '../services/reportService';

// These are product contents, not invented findings about the selected location.
export const deepReportContents = [
  { key: 'cash', label: '손익 시나리오', title: '매출이 20% 줄어도 버틸 수 있을까요?', detail: '매출 3단계별 현금 흐름 · 원가 상승 영향 · 예비자금으로 버틸 기간' },
  { key: 'cost', label: '비용 조정과 투자 회수', title: '월세를 낮추면 필요한 매출은 얼마나 줄까요?', detail: '임대료 조정 효과 · 목표 잉여금 기준 · 권리금 회수 조건' },
  { key: 'competition', label: '경쟁점별 검토', title: '가장 먼저 확인할 경쟁점은 어디일까요?', detail: '가까운 점포 목록과 거리 · 업종 매칭 근거 · 비교할 현장 항목' },
  { key: 'action', label: '계약 전 실행안', title: '계약 전에 무엇부터 확인해야 할까요?', detail: '입력 조건에 따른 점검 순서 · 현장 조사 · 임대인에게 확인할 질문' },
] as const;

export function reportOfferDialogHtml(): string {
  return `<dialog id="deepReportOffer" class="consult-report consult-offer-dialog" aria-labelledby="deepOfferTitle" aria-describedby="deepOfferDescription">
    <div class="consult-offer-top"><span class="consult-tier" id="deepOfferTier">심층 보고서 · 유료 공개 준비 중</span><button type="button" data-offer-close aria-label="심층 보고서 안내 닫기">×</button></div>
    <h2 id="deepOfferTitle" tabindex="-1">숫자 다음에 필요한 판단까지</h2>
    <p id="deepOfferDescription">무료 요약으로 기준을 확인하고, 심층 보고서에서 비용·경쟁·계약 조건을 구체적으로 검토하는 방식입니다.</p>
    <dl class="consult-offer-list">${deepReportContents.map(item => `<div><dt>${e(item.label)}</dt><dd>${e(item.detail)}</dd></div>`).join('')}</dl>
    <div class="consult-alert" id="deepOfferState" role="status"><strong>아직 결제를 받지 않습니다.</strong><p>심층 보고서는 자료와 분석 검증을 마친 뒤 공개합니다. 미확인 자료가 결제로 보완되는 것은 아닙니다.</p></div>
    <p class="consult-offer-policy">무료 요약은 크레딧 차감 없이 이용합니다. 심층 보고서는 공개 후 1크레딧으로 열람하며, 구매한 동일 보고서는 마이페이지에서 추가 차감 없이 다시 볼 수 있습니다.</p>
    <p id="deepOfferError" role="alert" hidden></p>
    <button type="button" class="consult-deep-cta consult-offer-unlock" id="deepOfferUnlock" hidden>1크레딧 사용하고 열기</button>
    <a class="consult-offer-topup" id="deepOfferTopup" hidden>크레딧 충전하기</a>
    <button type="button" class="consult-offer-refresh" id="deepOfferRefresh" hidden>열람 상태 다시 확인</button>
    <button type="button" class="consult-offer-return" data-offer-close>무료 요약 계속 보기</button>
  </dialog>`;
}

interface ReportOfferActions {
  get: (reportId: string) => Promise<ReportAccess>;
  unlock: (reportId: string) => Promise<ReportAccess>;
  opened: (access: ReportAccess) => void;
}
/** Purchase is an explicit action; only an authorized server response can reveal the report. */
export function initReportOffer(actions?: ReportOfferActions): void {
  if (document.getElementById('deepReportOffer')) return;
  const mount = document.createElement('div');
  mount.innerHTML = reportOfferDialogHtml();
  const dialog = mount.firstElementChild as HTMLDialogElement;
  document.body.append(dialog);
  let trigger: HTMLElement | null = null;
  let previousOverflow = '';
  let reportId: string | null = null;
  let current: ReportAccess | undefined;
  let busy = false;
  let generation = 0;
  const status = dialog.querySelector<HTMLElement>('#deepOfferState')!;
  const tier = dialog.querySelector<HTMLElement>('#deepOfferTier')!;
  const initialTier = tier.textContent;
  const initialStatus = status.innerHTML;
  const error = dialog.querySelector<HTMLElement>('#deepOfferError')!;
  const unlock = dialog.querySelector<HTMLButtonElement>('#deepOfferUnlock')!;
  const topup = dialog.querySelector<HTMLAnchorElement>('#deepOfferTopup')!;
  const refresh = dialog.querySelector<HTMLButtonElement>('#deepOfferRefresh')!;
  const busyState = (value: boolean) => {
    busy = value;
    dialog.setAttribute('aria-busy', String(value));
    dialog.querySelectorAll<HTMLButtonElement>('button').forEach(button => button.disabled = value);
  };
  const showAccess = (access: ReportAccess) => {
    current = access;
    const offer = access.offer;
    tier.textContent = offer.purchased ? '심층 보고서 · 구매 완료' : offer.available ? `심층 보고서 · ${offer.creditCost}크레딧` : initialTier;
    unlock.hidden = !offer.purchased && (!offer.available || offer.remainingCredits < offer.creditCost);
    unlock.textContent = offer.purchased ? '구매한 보고서 다시 보기' : `${offer.creditCost}크레딧 사용하고 열기`;
    topup.hidden = offer.purchased || !offer.available || offer.remainingCredits >= offer.creditCost;
    topup.href = `/mypage.html?view=billing&report=${encodeURIComponent(access.id)}`;
    status.innerHTML = offer.purchased ? '<strong>이미 구매한 보고서입니다.</strong><p>추가 차감 없이 다시 볼 수 있습니다.</p>'
      : offer.available ? `<strong>${offer.creditCost}크레딧으로 심층 보고서 열람</strong><p>현재 보유 ${offer.remainingCredits}크레딧 · ${offer.remainingCredits < offer.creditCost ? '크레딧 충전 후 이 보고서로 돌아와 열람을 선택해 주세요. 충전만으로 자동 구매되지는 않습니다.' : '아래 열람 버튼을 누를 때만 차감합니다. 구매한 동일 보고서의 재열람은 무료입니다.'}</p>`
      : `<strong>아직 열람할 수 없습니다.</strong><ul>${offer.blockers.map(reason => `<li>${e(reason)}</li>`).join('')}</ul><p>크레딧은 차감되지 않습니다.</p>`;
    refresh.hidden = false;
  };
  const load = async () => {
    if (!reportId || !actions || busy) return;
    const sequence = ++generation;
    busyState(true); error.hidden = true; unlock.hidden = true; topup.hidden = true; status.textContent = '열람 조건과 보유 크레딧을 확인하고 있습니다.';
    try { const access = await actions.get(reportId); if (sequence === generation) showAccess(access); }
    catch (cause) { if (sequence === generation) { status.textContent = '열람 상태를 확인하지 못했습니다.'; error.textContent = cause instanceof Error ? cause.message : '잠시 후 다시 확인해 주세요.'; error.hidden = false; refresh.hidden = false; } }
    finally { if (sequence === generation) busyState(false); }
  };
  document.addEventListener('click', event => {
    const button = (event.target as Element | null)?.closest<HTMLElement>('[data-report-offer]');
    if (!button || dialog.open) return;
    trigger = button;
    reportId = button.dataset.reportId ?? null;
    current = undefined; error.hidden = true; unlock.hidden = true; topup.hidden = true; refresh.hidden = true;
    tier.textContent = initialTier;
    status.innerHTML = initialStatus;
    previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    dialog.querySelector<HTMLElement>('#deepOfferTitle')?.focus();
    if (reportId && actions) void load();
  });
  refresh.addEventListener('click', () => void load());
  unlock.addEventListener('click', async () => {
    if (!reportId || !actions || busy || !current) return;
    busyState(true); error.hidden = true;
    try {
      const access = current.offer.purchased ? await actions.get(reportId) : await actions.unlock(reportId);
      if (!access.offer.purchased || !access.report) throw new Error('열람 권한을 확인하지 못했습니다. 다시 확인해 주세요.');
      busyState(false); dialog.close(); actions.opened(access);
    } catch (cause) {
      status.textContent = '요청 결과를 확인하지 못했습니다. 열람 상태를 다시 확인해 주세요.';
      tier.textContent = '심층 보고서 · 열람 상태 확인 필요';
      error.textContent = cause instanceof Error ? cause.message : '요청 결과를 확인하지 못했습니다. 열람 상태를 다시 확인해 주세요.';
      error.hidden = false; unlock.hidden = true; refresh.hidden = false; busyState(false);
    }
  });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.querySelectorAll('[data-offer-close]').forEach(button => button.addEventListener('click', () => { if (!busy) dialog.close(); }));
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const buttons = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]):not([hidden]), a[href]:not([hidden])')];
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (!first || !last) { event.preventDefault(); return; }
    if (event.shiftKey && (document.activeElement === first || document.activeElement?.id === 'deepOfferTitle')) {
      event.preventDefault(); last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first?.focus();
    }
  });
  dialog.addEventListener('close', () => {
    generation++; reportId = null; current = undefined;
    document.body.style.overflow = previousOverflow;
    if (trigger?.isConnected) trigger.focus();
    trigger = null;
  });
}
