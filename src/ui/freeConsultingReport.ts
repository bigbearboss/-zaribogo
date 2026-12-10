import type { FreeReportPreview } from '../engine/reportPreview';
import { money } from '../engine/consultingAnalysis';
import { escapeReportText as e } from './reportFormat';
import { deepReportContents } from './reportOffer';
import type { ReportOffer } from '../services/reportService';

const value = (n: number | null, unit: string) => n === null ? '미확인' : `${n.toLocaleString('ko-KR')}${unit}`;
const year = (n: number | null) => n === null ? '기준연도 미확인' : `${n}년`;
const metric = (label: string, main: string, note: string) => `<div class="consult-metric"><span>${e(label)}</span><strong>${e(main)}</strong><small>${e(note)}</small></div>`;

/** Only accepts the free DTO. Blurred shapes contain no actual premium content. */
export function freeConsultingReportHtml(report: FreeReportPreview, access?: { id: string; offer: ReportOffer }): string {
  const p = report.population, c = report.competition;
  const title = report.cashBreakEven === null ? '필요한 매출을 계산하려면 비용 조건을 더 알려주세요.'
    : report.costsIncomplete ? `입력한 비용만으로도 월 ${money(report.cashBreakEven)}이 필요합니다.`
    : `생활비·대출까지 감당하려면 월 ${money(report.cashBreakEven)}이 필요합니다.`;
  return `<article class="consult-report consult-free" data-report-access="free" aria-label="무료 상권 요약과 심층 보고서 안내">
    <header class="consult-hero"><div class="consult-tier-row"><p class="consult-eyebrow">ZARIBOGO · 내 자리 미리보기</p><span class="consult-free-badge">무료 요약</span></div>
      <h2>${e(title)}</h2><p>${e(report.address)} · ${e(report.industry)} · 반경 ${report.radiusM}m</p><span class="consult-status">${e(report.decision)}</span>
      <small class="consult-hero-date">생성 ${e(new Date(report.createdAt).toLocaleDateString('ko-KR'))} · 통계 기준연도는 아래에 표시</small>
    </header>
    <section class="consult-section"><p class="consult-section-kicker">먼저 확인할 네 가지</p><h3>이 자리의 기본 조건</h3>
      <div class="consult-metrics">
        ${metric('현금 손익분기 월매출', report.cashBreakEven === null ? '입력 필요' : money(report.cashBreakEven), report.costsIncomplete ? '누락 비용을 제외한 하한 · 추가 입력 필요' : '입력한 운영비·생활비·대출 상환을 충당')}
        ${metric('손익분기 하루 주문 수', report.dailyBreakEvenOrders === null ? '객단가·영업일 입력 필요' : value(report.dailyBreakEvenOrders, '건'), '위 월매출 기준 · 실제 주문 수 예측이 아닙니다')}
        ${metric(`반경 ${report.radiusM}m 거주인구 추정`, p.status === 'estimated' ? `약 ${value(p.count, '명')}` : p.status === 'partial' ? '일부 자료 누락' : '미확인', p.status === 'estimated' ? `${year(p.referenceYear)} 통계 · 집계구 면적 비례 추정` : '미확인은 인구 0명을 뜻하지 않습니다')}
        ${metric('등록 경쟁점', c.status === 'available' ? value(c.count, '개') : c.status === 'unsupported' ? '업종 분류 미지원' : '미확인', c.status === 'available' ? '분류·상호 기준 후보 · 실제 영업 여부 확인 필요' : '조회되지 않은 자료는 결제로 채워지지 않습니다')}
      </div>
      <p>필요 매출은 입력 비용을 역산한 금액이며 매출 전망이 아닙니다. 부가세 제외 기준으로 계산하며 세금·시설 투자 회수는 별도입니다.</p>
      <details><summary>출처와 데이터 한계 확인</summary><dl class="consult-facts">
        <div><dt>인구 출처 / 기준</dt><dd>${e(p.source)} / ${year(p.referenceYear)} 통계 · ${year(p.boundaryYear)} 경계</dd></div>
        <div><dt>인구 확인 범위</dt><dd>${p.confirmedCells} / ${p.totalCells}개 집계구${p.totalCells === 0 ? ' · 자료 미확인' : ''}</dd></div>
        <div><dt>점포 자료 / 기준일</dt><dd>${e(c.datasets.join(', ') || '미확인')} / ${e(c.referenceDate || '미확인')}</dd></div>
      </dl><p>${e(p.note)}</p>${c.limitations.map(text => `<p>${e(text)}</p>`).join('')}<p>등록 점포가 0개여도 미등록·최근 개업·대체 업종까지 없다는 뜻은 아닙니다.</p></details>
    </section>
    <section class="consult-section consult-free-warnings"><p class="consult-section-kicker">주의사항도 무료로 확인하세요</p><h3>지금 놓치면 안 되는 점</h3><ul>${report.warnings.map(text => `<li>${e(text)}</li>`).join('')}</ul></section>
    <section class="consult-deep-section" aria-labelledby="deepPreviewTitle"><div class="consult-deep-heading"><span class="consult-tier">DEEP REPORT · ${access?.offer.available ? '심층 분석' : '유료 공개 준비 중'}</span><h3 id="deepPreviewTitle">숫자 다음, 어떤 선택을 해야 할까요?</h3><p>심층 보고서에서는 조건이 바뀔 때의 손익과 계약 전 행동을 구체적으로 살펴봅니다.</p></div>
      <div class="consult-locked-grid">${deepReportContents.map((item, i) => `<section class="consult-locked-card"><div class="consult-locked-label"><span>${String(i + 1).padStart(2, '0')} · ${e(item.label)}</span><span>${item.key === 'competition' && c.status !== 'available' ? '자료 미확인' : '심층 항목'}</span></div><h4>${e(item.title)}</h4><p>${e(item.detail)}</p>
        <div class="consult-blur-illustration" aria-hidden="true"><div class="consult-blur-bars"><i></i><i></i><i></i></div><div class="consult-blur-lines"><i></i><i></i><i></i></div></div>
        <div class="consult-locked-caption"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><span>심층 보고서에서 다룰 내용</span></div>
      </section>`).join('')}</div>
      <div class="consult-upgrade-panel"><div><strong>요약에서 한 걸음 더 들어가 보세요.</strong><p>포함 항목과 이용 준비 상태를 먼저 확인할 수 있습니다.</p></div><button type="button" class="consult-deep-cta" data-report-offer ${access ? `data-report-id="${e(access.id)}"` : ''} aria-haspopup="dialog">${access?.offer.available ? '심층 보고서 열기' : '심층 보고서 구성 보기'} <span aria-hidden="true">↗</span></button><small>${access?.offer.available ? `열람 시 ${access.offer.creditCost}크레딧 사용 · 같은 보고서의 재열람은 추가 차감이 없습니다.` : '현재는 무료 요약만 제공하며 결제·크레딧 차감은 없습니다.'} 흐린 영역은 분석 항목을 안내하는 예시입니다.</small></div>
    </section>
  </article>`;
}
