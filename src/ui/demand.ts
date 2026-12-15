import { bindMarket, marketHtml, workplaceHtml } from './marketCheck';
import type { FreeReportPreview } from '../engine/reportPreview';

export function householdTarget(orders: number, repeat: number, outside: number, homes: number | null) {
  const localOrders = Math.ceil(orders * (100 - outside) / 100);
  const required = Math.ceil(localOrders / repeat);
  return { required, shortage: homes === null ? null : Math.max(0, localOrders - homes * repeat),
    share: homes ? required / homes * 100 : null };
}

export function demandHtml(report: FreeReportPreview) {
  const orders = report.monthlyBreakEvenOrders;
  if (orders === 0 && !report.costsIncomplete) return '<p>입력한 고정 지출이 0원입니다. 누락된 비용이 있는지 확인하세요.</p>';
  if (!orders || report.costsIncomplete) return '<section class="consult-section"><h3>주변 수요 확인</h3>'+workplaceHtml(report)+'<p>월 지출과 변동비율, 객단가를 모두 입력해 새로 분석하면 필요한 단골 가구 수를 계산할 수 있어요.</p></section>';
  const homes = report.population.status === 'estimated' ? report.population.households : null;
  return marketHtml(report, `<div class="demand" data-orders="${Number(orders)}" data-homes="${homes == null ? '' : Number(homes)}">
    <h3>몇 가구가 꾸준히 주문해야 할까요?</h3>
    <p>손익분기점까지 월 <b>${orders.toLocaleString('ko-KR')}건</b>이 필요해요.
    ${homes == null ? '반경 가구 수는 미확인입니다. 아래에 실제 입주 세대수를 입력해 보세요.' :
    '반경 '+Number(report.radiusM)+'m 안에 약 '+homes.toLocaleString('ko-KR')+'가구가 있습니다. ('+(report.population.referenceYear ? Number(report.population.referenceYear)+'년' : '기준연도 미확인')+' 집계구 면적 비례 추정)'}</p>
    <div class="demand-fields">
      <label>한 가구당 월 주문 수<input data-repeat type="number" min="1" max="100" value="4" inputmode="numeric"></label>
      <label>외부 주문 비중 (%)<input data-outside type="number" min="0" max="100" value="30" inputmode="numeric"></label>
    </div>
    <details><summary>아파트 입주 세대수로 따로 계산하기</summary>
      <p>걸어서 올 수 있는 단지의 실제 입주 세대수를 한 번씩 입력하세요. 입력한 합계로 반경 추정치를 대체합니다. 이 값은 저장되지 않습니다.</p>
      <div class="demand-fields">${[1,2,3].map(n=>`<label>단지 ${n} (세대)<input data-apt type="number" min="0" max="100000" inputmode="numeric" placeholder="미입력"></label>`).join('')}</div>
    </details>
    <output aria-live="polite"></output>
    <small>월 4회와 외부 주문 30%는 계산 예시입니다. 방문객·직장인 등 비교 대상 가구 밖에서 발생하는 주문을 외부 주문으로 봅니다. 실제 고객 확보율이나 매출 예측은 아닙니다.</small>
  </div>`);
}

export function bindDemand(panel: HTMLElement) {
  bindMarket(panel);
  const section = panel.querySelector<HTMLElement>('.demand');
  if (!section) return;
  const output = section.querySelector('output')!;
  const update = (event?:Event) => {
    if ((event?.target as HTMLElement | undefined)?.matches('[data-apt]')) delete section.dataset.autoHomes;
    const inputs = [...section.querySelectorAll('input')];
    const [repeat, outside, ...apts] = inputs;
    if (inputs.some(i => !i.validity.valid) || !repeat.value || !outside.value) {
      output.textContent = '월 주문 수는 1~100회, 외부 주문은 0~100%, 단지별 세대수는 0~10만 사이 정수로 입력하세요.';
      return;
    }
    const manual = apts.some(i => i.value !== '');
    const automatic = Number(section.dataset.autoHomes);
    const homes = automatic || (manual ? apts.reduce((s,i)=>s+Number(i.value),0)
      : section.dataset.homes ? Number(section.dataset.homes) : null);
    const {required, shortage, share} = householdTarget(Number(section.dataset.orders),Number(repeat.value),Number(outside.value),homes);
    const fmt = (n:number) => n.toLocaleString('ko-KR');
    const source = automatic ? '선택 단지 총세대수' : manual ? '입력 단지' : '반경 추정';
    const message = [`매월 ${fmt(required)}가구의 주문이 필요해요.`];
    if (automatic) message.push('모두 입주한 것으로 가정한 계산입니다.');
    if (homes !== null) message.push(`${source} ${fmt(homes)}가구 기준` + (share === null ? '.' : ` 약 ${share.toLocaleString('ko-KR',{maximumFractionDigits:2})}%예요.`));
    if (shortage) message.push(`모든 가구가 주문해도 월 ${fmt(shortage)}건이 부족해요. 추가 주문을 확보할 경로나 고정비를 재검토하세요.`);
    else if (required) message.push('이전 점주의 최근 한 달 재주문 기록과 비교해 보세요.');
    else message.push('전체 주문을 외부에서 확보해야 하는 조건이에요.');
    output.textContent = message.join(' ');
  };
  section.addEventListener('input',update);
  update();
}
