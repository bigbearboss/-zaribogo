import type { CompetitionEvidence } from '../engine/analysisEvidence';
import { escapeReportText as escape } from './reportFormat';

export function competitionBands(c:CompetitionEvidence){
  if(c.status!=='available'||!c.stores.length) return '';
  const stores=[...c.stores].sort((a,b)=>a.distanceM-b.distanceM);
  const edges=[100,300].filter(n=>n<c.radiusM).concat(c.radiusM);
  const rows=edges.map((end,i)=>{
    const start=edges[i-1]??-1;
    const group=stores.filter(s=>s.distanceM>start && s.distanceM<=end);
    const matches=group.filter(s=>s.match==='category').length;
    return `<div><dt>${i?start+'m 초과 · ':''}${end}m 이내</dt>
      <dd>분류 일치 ${matches}곳 · 키워드 ${group.length-matches}곳</dd></div>`;
  });
  const nearest=stores.find(s=>s.match==='category');
  const check=stores.find(s=>s.match==='keyword');
  return `<h3>어디부터 둘러볼까요?</h3>
    <p>표시된 ${stores.length}곳 기준 · 직선거리입니다. ${c.count===stores.length?'':'목록에 없는 점포는 제외돼 구간별 실제 수는 더 많을 수 있습니다.'}</p>
    <dl class="lease-facts">${rows.join('')}</dl>
    ${nearest?`<p><strong>${escape(nearest.name)} (${nearest.distanceM}m)</strong>부터 살펴보세요. 같은 시간대에 주력 상품 가격과 대기 줄을 확인하고, 후보지와 같은 보행 동선인지 걸어보세요.</p>`:''}
    ${check?`<p><strong>${escape(check.name)} (${check.distanceM}m)</strong>은 키워드로 찾은 후보입니다. 메뉴와 주 고객층이 겹치는지 먼저 확인하세요.</p>`:''}
    <p>한 시점의 점포 수만으로 상권의 성장이나 쇠퇴를 판단하기 어렵습니다.</p>`;
}
