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
  <p>${action}</p><small>서울시 상권분석서비스 · <a href="https://data.seoul.go.kr/dataList/OA-22172/S/1/datasetView.do" target="_blank" rel="noopener">점포</a> · <a href="https://data.seoul.go.kr/dataList/OA-22175/S/1/datasetView.do" target="_blank" rel="noopener">추정매출</a> · 행정동 전체의 과거 통계입니다. 개별 점포의 예상 매출이나 반경 내 폐업률로 해석할 수 없습니다.</small></section>`;
}
