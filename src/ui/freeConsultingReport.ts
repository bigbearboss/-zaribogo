import {sourceNote} from './reportTakeaways';
import { demandHtml } from './demand';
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
  const ready = access?.offer.available && access.offer.priceKrw > 0;
  const price = (access?.offer.priceKrw ?? 2900).toLocaleString('ko-KR') + '원';
  const trigger = `data-report-offer ${access ? `data-report-id="${e(access.id)}"` : ''} aria-haspopup="dialog"`;
  const p = report.population, c = report.competition;
  const gap = !report.costsIncomplete && report.assumedSales != null && report.cashBreakEven !== null
    ? report.assumedSales - report.cashBreakEven : null;
  const ai = report.aiQuestion && report.aiQuestion.length <= 65 && !/대출|상환|생활비|원리금|부채/.test(report.aiQuestion) ? report.aiQuestion : undefined;
  const question = ai || report.fieldQuestion;
  return `<article class="consult-report consult-free" data-report-access="free" aria-label="무료 상권 요약과 심층 보고서 안내">
    <header class="consult-hero">
      <div class="consult-tier-row"><span class="consult-eyebrow">ZARIBOGO</span><span class="consult-free-badge">무료 요약</span></div>
      <p class="cr-location">${e(report.address)} · ${e(report.industry)} · 반경 ${report.radiusM}m</p>
      <h2>${e(report.decision)}</h2>
      <p class="evidence-note">${e(sourceNote(report))}</p>
      ${gap === null ? '' : `<div class="cr-gap" data-short="${gap < 0}"><span>입력한 월매출 ${money(report.assumedSales!)} 기준</span>
        <strong>${gap === 0 ? '현금 손익분기점과 일치' : '월매출 ' + Math.abs(gap).toLocaleString('ko-KR') + '원 ' + (gap < 0 ? '부족' : '초과')}</strong>
        <small>손익분기 매출과의 차이 · 순이익과 다릅니다</small></div>`}
      <div class="cr-numbers"><div>현금 손익분기 월매출<strong>${report.cashBreakEven === null ? '입력 필요' : report.cashBreakEven.toLocaleString('ko-KR')+'원'}</strong></div>
        <div>하루 필요 주문<strong>${report.dailyBreakEvenOrders === null ? '입력 필요' : value(report.dailyBreakEvenOrders,'건')}</strong></div></div>
      <p class="cr-context">${report.costsIncomplete ? '미입력 비용을 제외한 최소 기준입니다.' : '입력한 지출을 감당하기 위한 최소 기준입니다.'}
        ${report.dailyBreakEvenOrders === null ? '변동비율, 객단가와 영업일을 확인하세요.' : ''}</p>
      ${report.nextStep ? `<div class="cr-next"><b>먼저 확인하세요</b><p>${e(report.nextStep)}</p></div>` : ''}
      <small class="consult-hero-date">${e(new Date(report.createdAt).toLocaleDateString('ko-KR'))} 분석</small>
    </header>
    ${question ? `<section class="consult-section cr-question"><h3>${ai ? 'AI 추천 질문' : '현장 질문'} · 이전 점주에게</h3><p>${e(question)}</p></section>` : ''}
    ${demandHtml(report)}
    <section class="consult-section"><h3>주거인구와 경쟁점</h3>
      <div class="consult-metrics">
        ${metric(`반경 ${report.radiusM}m 거주인구 추정`, p.status === 'estimated' ? `약 ${value(p.count, '명')}` : p.status === 'partial' ? '일부 자료 누락' : '미확인', p.status === 'estimated' ? `${year(p.referenceYear)} 통계 · 집계구 면적 비례 추정` : '미확인은 인구 0명을 뜻하지 않습니다')}
        ${metric('경쟁점 후보', c.status === 'available' ? value(c.count, '개') : c.status === 'unsupported' ? '업종 분류 미지원' : '미확인', c.status === 'available' ? '분류·상호 기준 후보 · 실제 영업 여부 확인 필요' : '조회되지 않은 자료는 결제로 채워지지 않습니다')}
      </div>
      <p>필요 매출은 입력한 비용을 감당하려면 벌어야 하는 금액이에요. 실제 매출과 다를 수 있어요. 부가세 제외 기준으로 계산하며 세금·시설 투자 회수는 별도입니다.</p>
      <details><summary>출처와 데이터 한계 확인</summary><dl class="consult-facts">
        <div><dt>인구 출처 / 기준</dt><dd>${e(p.source)} / ${year(p.referenceYear)} 통계 · ${year(p.boundaryYear)} 경계</dd></div>
        <div><dt>인구 확인 범위</dt><dd>${p.confirmedCells} / ${p.totalCells}개 집계구${p.totalCells === 0 ? ' · 자료 미확인' : ''}</dd></div>
        <div><dt>점포 자료 / 기준 시점</dt><dd>${e(c.datasets.join(', ') || '미확인')} / ${e(c.referenceDate || c.referenceMonth || '미확인')}</dd></div>
      </dl><p>${e(p.note)}</p>${c.limitations.map(text => `<p>${e(text)}</p>`).join('')}<p>등록 점포가 0개여도 미등록·최근 개업·대체 업종까지 없다는 뜻은 아닙니다.</p></details>
    </section>
    <section class="consult-section consult-free-warnings"><p class="consult-section-kicker">계약 전 주의사항</p><h3>지금 놓치면 안 되는 점</h3><ul>${report.warnings.map(text => `<li>${e(text)}</li>`).join('')}</ul></section>
    <section class="consult-deep-section" aria-labelledby="deepPreviewTitle"><div class="consult-deep-heading"><span class="consult-tier">DEEP REPORT · ${ready ? (access?.offer.priceKrw === 2900 ? '오픈 특가 ' : '1건 · ') + price : '유료 공개 준비 중'}</span><h3 id="deepPreviewTitle">이 자리에서 매출이 줄면 얼마나 버틸까요?</h3><p>이 보고서 한 건으로 아래 네 가지를 함께 확인하세요. 같은 보고서는 다시 결제할 필요가 없습니다.</p></div>
      <div class="consult-locked-grid">${deepReportContents.map((item, i) => `<section class="consult-locked-card"><div class="consult-locked-label"><span>${String(i + 1).padStart(2, '0')} · ${e(item.label)}</span><span>${item.key === 'competition' && c.status !== 'available' ? '자료 미확인' : '심층 항목'}</span></div><h4>${e(item.title)}</h4><p>${e(item.detail)}</p>
        <div class="consult-blur-illustration" aria-hidden="true"><div class="consult-blur-bars"><i></i><i></i><i></i></div><div class="consult-blur-lines"><i></i><i></i><i></i></div></div>
        <button type="button" class="consult-locked-caption" ${trigger} aria-label="${e(item.label)} 포함 심층 보고서 안내"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg><span>${ready ? '구매 조건 보기' : '보고서 구성 보기'}</span></button>
      </section>`).join('')}</div>
      <div class="consult-upgrade-panel"><div><strong>${e(report.industry)} · 심층 보고서 1건</strong><p>${e(report.address)} · 반경 ${report.radiusM}m</p></div>
        <button type="button" class="consult-deep-cta" ${trigger}>${ready ? price + '에 전체 보기' : '심층 보고서 구성 보기'} <span aria-hidden="true">↗</span></button>
        <small>${ready ? '한 번만 결제 · 마이페이지에서 무료 재열람' : '현재 이 보고서는 무료 요약만 제공됩니다.'} <span class="sample-note">그래프는 구성 예시입니다.</span></small></div>
    </section>
  </article>`;
}
