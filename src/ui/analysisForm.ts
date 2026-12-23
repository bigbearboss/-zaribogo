import {rentGuide} from '../engine/lease';
import { calculateUnitEconomics, type EconomicsInput } from '../engine/unitEconomics';

export function readEconomicsInput(): EconomicsInput {
  const optional = (id: string): number | null => {
    const text = (document.getElementById(id) as HTMLInputElement | null)?.value.trim();
    if (!text) return null;
    const value = Number(text);
    if (!Number.isFinite(value) || value < 0) throw new Error('금액과 비율은 0 이상의 숫자로 입력해 주세요.');
    return value;
  };
  const variable = optional('variableCostRate');
  const required = (id: string, label: string) => {
    const value = optional(id);
    if (value === null) throw new Error(`${label}를 입력해 주세요. 비용이 없으면 0을 입력하세요.`);
    return value;
  };
  return {
    rent: required('rent', '월세'), maintenance: required('maintenanceFee', '월 관리비'),
    labor: required('laborCost', '월 인건비'), otherFixed: optional('otherFixedCosts'), insurance: 0,
    variableCostRate: variable === null ? null : variable / 100,
    ownerPay: optional('ownerPay'), loanAmount: optional('loanAmount') ?? 0,
    annualInterestRate: optional('interestRate'), loanPrincipal: optional('loanPrincipal'),
    operatingDays: optional('operatingDays'), ticketPrice: optional('ticketPrice'),
    expectedRevenue: optional('expectedRevenue'), targetProfit: optional('targetProfit'),
    availableCash: optional('availableCash'), premium: optional('premium') ?? 0,
  };
}

const won = (amount: number) => amount.toLocaleString('ko-KR') + '원';

export function estimateSummary(input: EconomicsInput) {
  const f = calculateUnitEconomics(input);
  const sales = f.cashBreakEven;
  const orders = sales !== null && input.ticketPrice && input.operatingDays
    ? Math.ceil(sales / input.operatingDays / input.ticketPrice) : null;
  const floor = f.missing.length ? '최소 ' : '';
  const summary = { f, sales, orders, floor };
  const hint = (next: string) => ({ ...summary, next });
  if (sales === null) return hint(input.variableCostRate === 1
    ? '변동비가 매출 전액을 차지합니다. 판매가와 원가를 확인하세요.'
    : '변동비율을 입력하면 필요한 매출이 표시됩니다.');
  if (f.missing.length) return hint('아직 빠진 항목이 있어요. ' + f.missing.join(', '));
  if (orders === null) return hint('객단가와 영업일을 입력하면 하루 주문 수까지 확인할 수 있어요.');
  if (input.expectedRevenue === null) return hint('예상 월매출을 입력하면 손익분기점과 비교할 수 있어요.');
  const gap = input.expectedRevenue - sales;
  if (!gap) return hint('입력한 월매출은 손익분기점과 일치합니다.');
  return hint('입력한 월매출은 손익분기점보다 ' + won(Math.abs(gap)) + (gap < 0 ? ' 낮습니다.' : ' 높습니다.'));
}

// The preview shares the report engine, but never creates a server snapshot.
export function updateEstimate() {
  const show = (id: string, value: string) => {
    const node = document.getElementById(id);
    if (node && node.textContent !== value) node.textContent = value;
  };
  const sector = document.getElementById('businessType') as HTMLInputElement;
  const label = sector.value ? document.getElementById('selectedSectorLabel')?.textContent : '업종 선택 전';
  const radius = document.querySelector('#radiusToggle .active')?.textContent;
  show('estimateContext', [label, radius, '입력 중 미리보기'].join(' · '));
  try {
    const input = readEconomicsInput();
    const { f, sales, orders, floor, next } = estimateSummary(input);
    show('estimateRent', won(input.rent + input.maintenance));
    show('estimateLabor', won(input.labor + (input.otherFixed ?? 0)));
    show('estimateOwner', won((input.ownerPay ?? 0) + f.monthlyInterest + (input.loanPrincipal ?? 0)));
    show('estimateFixed', floor + won(f.fixedCashCosts));
    show('estimateSales', sales === null ? '계산 대기' : floor + won(sales));
    show('estimateOrders', orders === null ? '계산 대기' : floor + orders.toLocaleString('ko-KR') + '건');
    show('estimateNext', next);
    const guide=rentGuide(f);
    const target=input.targetProfit===null?'목표 미입력으로 0원 적용':('목표 '+won(input.targetProfit));
    show('rentCap',!guide?'계산 대기':guide.ceiling<0?'월세 조정만으로 부족':won(guide.ceiling));
    show('rentGap',!guide ? (f.missing.length||input.variableCostRate===1?next:'예상 월매출을 입력해 주세요.') :
      target+' · '+(guide.ceiling<0?'월세가 0원이어도 매달 '+won(-guide.ceiling)+' 부족합니다.':
        guide.requiredCut?'현재 월세에서 '+won(guide.requiredCut)+' 인하가 필요합니다.':
        guide.residual===0?'현재 월세가 상한과 같습니다.':'현재 월세 기준 '+won(guide.residual)+' 여유가 있습니다.'));
    show('compactEstimate', sales === null ? next : floor + '월 ' + won(sales) + (orders === null ? '' : ' · 하루 ' + orders + '건'));
  } catch (error) {
    for (const key of ['Rent','Labor','Owner','Fixed','Sales','Orders']) show('estimate'+key,'—');
    const message = error instanceof Error ? error.message : '입력값을 확인해 주세요.';
    show('rentCap','계산 대기');
    show('rentGap',message);
    show('compactEstimate',message);
    show('estimateNext',message);
  }
}
