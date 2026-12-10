import { escapeReportText as e } from './reportFormat';

// These are product contents, not invented findings about the selected location.
export const deepReportContents = [
  { key: 'cash', label: '손익 시나리오', title: '매출이 20% 줄어도 버틸 수 있을까요?', detail: '매출 3단계별 현금 흐름 · 원가 상승 영향 · 예비자금으로 버틸 기간' },
  { key: 'cost', label: '비용 조정과 투자 회수', title: '월세를 낮추면 필요한 매출은 얼마나 줄까요?', detail: '임대료 조정 효과 · 목표 잉여금 기준 · 권리금 회수 조건' },
  { key: 'competition', label: '경쟁점별 검토', title: '가장 먼저 확인할 경쟁점은 어디일까요?', detail: '가까운 점포 목록과 거리 · 업종 매칭 근거 · 비교할 현장 항목' },
  { key: 'action', label: '계약 전 실행안', title: '계약 전에 무엇부터 확인해야 할까요?', detail: '입력 조건에 따른 점검 순서 · 현장 조사 · 임대인에게 확인할 질문' },
] as const;

export function reportOfferDialogHtml(): string {
  return `<dialog id="deepReportOffer" class="consult-report consult-offer-dialog" aria-labelledby="deepOfferTitle" aria-describedby="deepOfferDescription">
    <div class="consult-offer-top"><span class="consult-tier">심층 보고서 · 유료 공개 준비 중</span><button type="button" data-offer-close aria-label="심층 보고서 안내 닫기">×</button></div>
    <h2 id="deepOfferTitle" tabindex="-1">숫자 다음에 필요한 판단까지</h2>
    <p id="deepOfferDescription">무료 요약으로 기준을 확인하고, 심층 보고서에서 비용·경쟁·계약 조건을 구체적으로 검토하는 방식입니다.</p>
    <dl class="consult-offer-list">${deepReportContents.map(item => `<div><dt>${e(item.label)}</dt><dd>${e(item.detail)}</dd></div>`).join('')}</dl>
    <div class="consult-alert"><strong>아직 결제를 받지 않습니다.</strong><p>심층 보고서는 자료와 분석 검증을 마친 뒤 공개합니다. 미확인 자료가 결제로 보완되는 것은 아닙니다.</p></div>
    <p class="consult-offer-policy">현재 무료 요약은 크레딧 차감 없이 이용합니다. 유료 열람은 기존 크레딧 연동을 준비 중이며, 이용 조건을 확정한 뒤 구매 전에 안내합니다.</p>
    <button type="button" class="consult-offer-return" data-offer-close>무료 요약 계속 보기</button>
  </dialog>`;
}

/** Informational only. No checkout, credit mutation, entitlement or local unlock. */
export function initReportOffer(): void {
  if (document.getElementById('deepReportOffer')) return;
  const mount = document.createElement('div');
  mount.innerHTML = reportOfferDialogHtml();
  const dialog = mount.firstElementChild as HTMLDialogElement;
  document.body.append(dialog);
  let trigger: HTMLElement | null = null;
  let previousOverflow = '';
  document.addEventListener('click', event => {
    const button = (event.target as Element | null)?.closest<HTMLElement>('[data-report-offer]');
    if (!button || dialog.open) return;
    trigger = button;
    previousOverflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = 'hidden';
    dialog.querySelector<HTMLElement>('#deepOfferTitle')?.focus();
  });
  dialog.querySelectorAll('[data-offer-close]').forEach(button => button.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const buttons = [...dialog.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement?.id === 'deepOfferTitle')) {
      event.preventDefault(); last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first?.focus();
    }
  });
  dialog.addEventListener('close', () => {
    document.body.style.overflow = previousOverflow;
    if (trigger?.isConnected) trigger.focus();
    trigger = null;
  });
}
