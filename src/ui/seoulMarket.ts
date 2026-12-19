import { compareOutlet,monthlyReference } from '../engine/outletComparison';
export { monthlyReference } from '../engine/outletComparison';
import { escapeReportText as e } from './reportFormat';
import type { ConsultingAnalysis } from '../engine/consultingAnalysis';

type Quarter={area:string;quarter:number;now:number[];prior:number[]};
export function quarterSummary(data:Quarter,area:string){
  if(!area||data?.area!==area||!/^20\d{2}[1-4]$/.test(String(data.quarter))||
     ![data.now,data.prior].every(v=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isSafeInteger(n)&&n>=0))) return '';
  const [opened,closed,sales]=data.now;
  const [oldOpened,oldClosed,oldSales]=data.prior;
  const change=oldSales>0?((sales/oldSales-1)*100).toFixed(1)+'%':'증감률 미산출';
  return `서울시 상권분석서비스 · ${area} ${Math.floor(data.quarter/10)}년 ${data.quarter%10}분기, 전년 동기 대비 개업 ${oldOpened}→${opened}곳, 폐업 ${oldClosed}→${closed}곳, 업종 추정매출 ${change}. 행정동 전체의 추정치이며 개별 점포 매출과 다릅니다.`;
}

function compareFloor(r:ConsultingAnalysis){
  const q=r.districtMarket!;
  const current=monthlyReference(q.now[2],q.stores);
  if(current===null)return '';
  const comparison=compareOutlet(q,r.economics);
  const prior=monthlyReference(q.prior[2],q.priorStores);
  const fmt=(value:number)=>value<10000?Math.round(value).toLocaleString('ko-KR')+'원':Math.round(value/10000).toLocaleString('ko-KR')+'만원';
  const f=r.economics;
  const floor=f&&!f.missing.length?f.cashBreakEven:null;
  let note='비용을 모두 입력하면 현금 손익분기 매출과 비교할 수 있습니다.';
  if(floor!==null){
    const gap=floor-current;
    const pct=Math.abs(gap/current*100);
    note=pct<0.1?'현금 손익분기 매출이 참고값과 비슷합니다.':
      '월 현금 손익분기 매출 '+fmt(floor)+'은 참고값보다 약 '+fmt(Math.abs(gap))+'('+pct.toFixed(1)+'%) '+(gap>0?'높습니다. 추가 주문을 확보할 경로나 고정비 절감 폭을 확인하세요.':'낮습니다. 후보지의 실제 매출 전표로 달성 가능성을 확인하세요.');
  }
  return `<h4>손익분기 매출을 내려면 얼마나 팔아야 할까요?</h4>
    <p>점포당 월매출 참고값 · <strong>${fmt(current)}</strong>${prior===null?'':' (전년 동기 '+fmt(prior)+')'}</p>
    <p>${note}</p>
    ${comparison?.extraOrders?`<p>입력한 객단가와 영업일을 적용하면 참고값보다 하루 평균 <strong>약 ${comparison.extraOrders}건</strong> 더 받아야 합니다. 피크 시간대에 이 주문을 추가로 받을 수 있는지 확인하세요.</p>`:''}
    ${comparison&&comparison.cashAtReference!==null?`<p>월매출이 참고값과 같다면 대표 생활비와 입력한 상환액을 반영한 뒤 월 <strong>${fmt(Math.abs(comparison.cashAtReference))} ${comparison.cashAtReference<0?'부족':'잔여'}</strong></p>`:''}
    ${comparison?.rentLimit!=null&&comparison.cashAtReference!<0?`<p>${comparison.rentLimit<0?'월세가 없어도 매달 '+fmt(-comparison.rentLimit)+'이 부족합니다. 인건비와 원가를 함께 확인하세요.':'이 매출 수준에서 월세만 조정한다면 월 '+comparison.rentLimit.toLocaleString('ko-KR')+'원 이하가 현금 손익분기 조건입니다.'}</p>`:''}
    <small>분기 추정매출을 해당 업종 전체 ${q.stores}곳(프랜차이즈 포함)과 3개월로 나눈 값입니다. 영업일·규모·세금 기준이 다를 수 있어 실제 평균이나 예상 매출을 보장하지 않습니다.</small>`;
}

export function marketSection(r:ConsultingAnalysis){
  const q=r.districtMarket;
  if(!q) return /^11\d{6}$/.test(r.population.areaCode)?
    '<p>서울시 행정동과 업종에 일치하는 전년 동기 자료를 확인하지 못했습니다.</p>':'';
  if(!quarterSummary(q,q.area)) return '';
  const [opened,closed,sales]=q.now;
  const [priorOpen,priorClose,oldSales]=q.prior;
  const year=Math.floor(q.quarter/10);
  const delta=oldSales?((sales-oldSales)*100/oldSales):null;
  const movement=delta===null?'증감률 계산 보류':delta===0?'변화 없음':Math.abs(delta).toFixed(1)+'% '+(delta>0?'증가':'감소');
  const action=sales<oldSales && closed>opened?
    '업종 전체의 추정매출이 줄고 폐업이 개업보다 많았습니다. 매장을 인수한다면 같은 분기의 매출 전표와 재방문 기록부터 요청하세요.':
    sales>oldSales && closed>opened?
    '업종 전체의 추정매출이 늘었지만 폐업이 개업보다 많았습니다. 가까운 점포의 교체 이력과 공실 기간을 확인하세요.':
    '동 전체의 변화가 후보지 앞에서도 나타나는지 인근 매장의 시간대별 주문 건수로 확인하세요.';
  const amount=(n:number)=>n.toLocaleString('ko-KR')+'원';
  return `<section class="consult-section"><h3>${e(q.area)} · ${e(q.sector)}</h3>
  <p>${year}년 ${q.quarter%10}분기 업종 추정매출 · 전년 동기 대비 <strong>${movement}</strong></p>
  <dl class="lease-facts">${[[year-1,priorOpen,priorClose,oldSales],[year,opened,closed,sales]].map(([y,o,c,v])=>
    `<div><dt>${y}년 ${q.quarter%10}분기</dt><dd>개업 ${o}곳 · 폐업 ${c}곳<br>${amount(v)}</dd></div>`).join('')}</dl>
  ${compareFloor(r)}
  <p>${action}</p><small>서울시 상권분석서비스 · <a href="https://data.seoul.go.kr/dataList/OA-22172/S/1/datasetView.do" target="_blank" rel="noopener">점포</a> · <a href="https://data.seoul.go.kr/dataList/OA-22175/S/1/datasetView.do" target="_blank" rel="noopener">추정매출</a> · 행정동 전체의 과거 통계입니다. 개별 점포의 예상 매출이나 반경 내 폐업률로 해석할 수 없습니다.</small></section>`;
}
