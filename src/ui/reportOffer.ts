import { escapeReportText as e } from './reportFormat';
import type { Buyer, ReportAccess } from '../services/reportService';

// These are product contents, not invented findings about the selected location.
export const deepReportContents = [
  { key: 'cash', label: '손익 시나리오', title: '매출이 20% 줄어도 버틸 수 있을까요?', detail: '매출 3단계별 현금 흐름 · 원가 상승 영향 · 예비자금으로 버틸 기간' },
  { key: 'cost', label: '비용 조정과 투자 회수', title: '목표 금액을 남기려면 월세를 얼마까지 낼 수 있을까요?', detail: '월세 상한과 협상 문구 · 월세 면제 효과 · 권리금 회수 조건' },
  { key: 'competition', label: '경쟁점 비교', title: '가장 먼저 확인할 경쟁점은 어디일까요?', detail: '가까운 점포 목록과 거리 · 업종 매칭 근거 · 비교할 현장 항목' },
  { key: 'action', label: '계약 전 체크리스트', title: '계약 전에 무엇부터 확인해야 할까요?', detail: '입력 조건에 따른 점검 순서 · 현장 조사 · 임대인에게 확인할 질문' },
] as const;

export function reportOfferDialogHtml(): string {
  return `<dialog id="deepReportOffer" class="consult-report consult-offer-dialog" aria-labelledby="deepOfferTitle" aria-describedby="deepOfferDescription">
    <div class="consult-offer-top"><span class="consult-tier" id="deepOfferTier">오픈 특가 · 1건 2,900원</span><button type="button" data-offer-close aria-label="심층 보고서 안내 닫기">×</button></div>
    <h2 id="deepOfferTitle" tabindex="-1">이 자리의 손익과 계약 조건</h2>
    <p id="deepOfferDescription">월세 협상부터 현장 점검까지, 한 건의 보고서에 담았어요. PDF로도 내려받을 수 있어요.</p>
    <dl class="consult-offer-list">${deepReportContents.map(item => `<div><dt>${e(item.label)}</dt><dd>${e(item.detail)}</dd></div>`).join('')}</dl>
    <div class="consult-alert" id="deepOfferState" role="status"><strong>먼저 무료로 분석하세요.</strong><p>판매 준비 중입니다. 오픈 특가 종료 후에는 1건 6,900원으로 변경할 예정입니다.</p></div>
    <p class="consult-offer-policy">선택한 보고서 한 건만 결제합니다. 정기 결제는 없으며 같은 보고서는 마이페이지에서 무료로 다시 볼 수 있어요.</p>
    <form id="reportBuyer" hidden>
      <strong>카드 결제에 필요한 정보</strong>
      <label>이름<input required name="fullName" autocomplete="name" maxlength="60" pattern=".*[^ ].*"></label>
      <label>휴대전화<input required name="phoneNumber" autocomplete="tel" type="tel" maxlength="13" pattern="01[0-9]-?[0-9]{3,4}-?[0-9]{4}" placeholder="010-1234-5678"></label>
      <label>이메일<input required name="email" type="email" autocomplete="email" maxlength="254"></label>
      <label class="zb-agree"><input type="checkbox" required><span>결제 확인 즉시 보고서가 제공되며, 제공이 시작되면 단순 변심에 따른 청약철회가 제한될 수 있음을 확인했습니다.</span></label>
    </form>
    <div data-seller-slot></div>
    <p id="deepOfferError" role="alert" hidden></p>
    <button type="button" class="consult-deep-cta consult-offer-unlock" id="deepOfferUnlock" hidden>결제하기</button>
    <button type="button" class="consult-offer-refresh" id="deepOfferRefresh" hidden>결제 결과 다시 확인</button>
    <button type="button" class="consult-offer-return" data-offer-close>무료 요약 계속 보기</button>
  </dialog>`;
}

interface ReportOfferActions {
  onOffer?: (id:string)=>void;
  get: (reportId: string) => Promise<ReportAccess>;
  purchase: (reportId: string, buyer: Buyer, price: number) => Promise<ReportAccess>;
  isDemo?: () => boolean;
  opened: (access: ReportAccess) => void;
}
/** Purchase is an explicit action; only an authorized server response can reveal the report. */
export function initReportOffer(actions?: ReportOfferActions): void {
  if (document.getElementById('deepReportOffer')) return;
  const mount = document.createElement('div');
  mount.innerHTML = reportOfferDialogHtml();
  const dialog = mount.firstElementChild as HTMLDialogElement;
  const footer = document.querySelector('.zb-seller');
  if (footer) {
    const copy = footer.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('a[href^="/"]').forEach(link => {
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noopener');
      link.setAttribute('aria-label', link.textContent + ' (새 창)');
    });
    dialog.querySelector('[data-seller-slot]')!.append(copy);
  }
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
  const buyer = dialog.querySelector<HTMLFormElement>('#reportBuyer')!;
  buyer.addEventListener('submit', event => event.preventDefault());
  const refresh = dialog.querySelector<HTMLButtonElement>('#deepOfferRefresh')!;
  const busyState = (value: boolean) => {
    busy = value;
    dialog.setAttribute('aria-busy', String(value));
    dialog.querySelectorAll<HTMLButtonElement>('button').forEach(button => button.disabled = value);
  };
  const showAccess = (access: ReportAccess) => {
    current = access;
    const offer = access.offer;
    const available = offer.available && Number.isSafeInteger(offer.priceKrw) && offer.priceKrw > 0;
    const price = offer.priceKrw?.toLocaleString('ko-KR') + '원';
    tier.textContent = offer.purchased ? '구매 완료' : available ? '심층 보고서 · 1건' : '현재 구매할 수 없어요';
    unlock.hidden = !offer.purchased && !available;
    unlock.textContent = offer.purchased ? '구매한 보고서 다시 보기' : price + ' 결제하고 전체 보기';
    buyer.hidden = offer.purchased || !available || !!actions?.isDemo?.();
    status.innerHTML = `<strong>${e(access.preview.address)}</strong><p>${e(access.preview.industry)} · 반경 ${access.preview.radiusM}m</p>` +
      (offer.purchased ? '<p>이미 구매한 보고서입니다.</p>'
        : available ? `<p>심층 보고서 1건 · 총 ${price}</p>${offer.priceKrw === 2900 ? '<small>오픈 특가 종료 후 1건 6,900원 예정</small>' : ''}` :
        `<p>현재 무료 요약만 볼 수 있습니다.</p><ul>${offer.blockers.map(reason => `<li>${e(reason)}</li>`).join('')}</ul>`);
    refresh.hidden = !offer.orderStatus && available;
  };
  const load = async () => {
    if (!reportId || !actions || busy) return;
    const sequence = ++generation;
    busyState(true); error.hidden = true; unlock.hidden = true; buyer.hidden = true; status.textContent = '이 보고서의 구매 내역을 확인하고 있습니다.';
    try { const access = await actions.get(reportId); if (sequence === generation) showAccess(access); }
    catch (cause) { if (sequence === generation) { status.textContent = '열람 상태를 확인하지 못했습니다.'; error.textContent = cause instanceof Error ? cause.message : '잠시 후 다시 확인해 주세요.'; error.hidden = false; refresh.hidden = false; } }
    finally { if (sequence === generation) busyState(false); }
  };
  document.addEventListener('click', event => {
    const button = (event.target as Element | null)?.closest<HTMLElement>('[data-report-offer]');
    if (!button || dialog.open) return;
    buyer.reset();
    trigger = button;
    reportId = button.dataset.reportId ?? null;
    dialog.querySelector<HTMLElement>('.consult-offer-return')!.textContent = reportId ? '무료 요약 계속 보기' : '닫기';
    current = undefined; error.hidden = true; unlock.hidden = true; buyer.hidden = true; refresh.hidden = true;
    tier.textContent = initialTier;
    status.innerHTML = initialStatus;
    previousOverflow = document.body.style.overflow;
    dialog.showModal();
    if (reportId) actions?.onOffer?.(reportId);
    document.body.style.overflow = 'hidden';
    dialog.querySelector<HTMLElement>('#deepOfferTitle')?.focus();
    if (reportId && actions) void load();
  });
  refresh.addEventListener('click', () => void load());
  unlock.addEventListener('click', async () => {
    if (!reportId || !actions || busy || !current) return;
    if (!buyer.hidden && !buyer.reportValidity()) return;
    const fields = new FormData(buyer);
    busyState(true); error.hidden = true;
    try {
      const access = current.offer.purchased ? await actions.get(reportId) : await actions.purchase(reportId, {
        fullName: String(fields.get('fullName')).trim(), phoneNumber: String(fields.get('phoneNumber')).replaceAll('-', ''), email: String(fields.get('email')).trim(),
      }, current.offer.priceKrw);
      if (!access.offer.purchased || !access.report) throw new Error('열람 권한을 확인하지 못했습니다. 다시 확인해 주세요.');
      busyState(false); dialog.close(); actions.opened(access);
    } catch (cause) {
      status.textContent = '요청 결과를 확인하지 못했습니다. 열람 상태를 다시 확인해 주세요.';
      tier.textContent = '심층 보고서 · 열람 상태 확인 필요';
      error.textContent = cause instanceof Error ? cause.message : '요청 결과를 확인하지 못했습니다. 열람 상태를 다시 확인해 주세요.';
      buyer.hidden = true; error.hidden = false; unlock.hidden = true; refresh.hidden = false; busyState(false);
    }
  });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.querySelectorAll('[data-offer-close]').forEach(button => button.addEventListener('click', () => { if (!busy) dialog.close(); }));
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const buttons = [...dialog.querySelectorAll<HTMLElement>('button:not([disabled]):not([hidden]), form:not([hidden]) input, a[href]')];
    const first = buttons[0], last = buttons[buttons.length - 1];
    if (!first || !last) { event.preventDefault(); return; }
    if (event.shiftKey && (document.activeElement === first || document.activeElement?.id === 'deepOfferTitle')) {
      event.preventDefault(); last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first?.focus();
    }
  });
  dialog.addEventListener('close', () => {
    buyer.reset(); generation++; reportId = null; current = undefined;
    document.body.style.overflow = previousOverflow;
    if (trigger?.isConnected) trigger.focus();
    trigger = null;
  });
}
