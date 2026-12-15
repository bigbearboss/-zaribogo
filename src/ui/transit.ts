import { exits } from '../engine/transit2025';
import { escapeReportText as e } from './reportFormat';

export function transitHtml(stations:{place_name:string;distance:string}[]) {
  const matched=new Map<string,number>();
  for(const station of stations){
    const name=station.place_name.trim().replace(/\([^()]*\)/g,'').replace(/\s+/g,' ');
    const distance=Number(station.distance);
    if(!/^.+역 [1-8]호선$/.test(name)||!exits[name]||!Number.isFinite(distance)||distance<0) continue;
    matched.set(name,Math.min(distance,matched.get(name)??Infinity));
  }
  if(!matched.size) return '<p>반경 안에서 서울교통공사 자료와 일치하는 역을 찾지 못했어요. 다른 운영사의 역이나 유동인구가 없다는 뜻은 아닙니다.</p>';
  const fmt=(n:number)=>n.toLocaleString('ko-KR');
  return '<h4>어느 시간대에 역에서 나올까요?</h4>'+[...matched].sort((a,b)=>a[1]-b[1]).slice(0,3).map(([name,distance])=>{
    const [wd,am,pm,we,wam,wpm]=exits[name];
    const ratio=wd>0?Math.round((we/wd-1)*100):null;
    const pattern=ratio===null?'':ratio===0?'평일과 주말 하차 규모가 비슷해요.':`주말 하차가 평일보다 약 ${Math.abs(ratio)}% ${ratio<0?'적어요':'많아요'}.`;
    return `<div class="rail-station"><strong>${e(name)} · 직선 ${Math.round(distance)}m</strong>
      <table aria-label="${e(name)} 일평균 하차 횟수"><thead><tr><th>하차(회)</th><th>월~금</th><th>토·일</th></tr></thead>
      <tbody>${[['하루',wd,we],['07~10시',am,wam],['17~20시',pm,wpm]].map(([label,a,b])=>`<tr><th>${label}</th><td>${fmt(Number(a))}</td><td>${fmt(Number(b))}</td></tr>`).join('')}</tbody></table>
      <p>${pattern} 평일 ${am>=pm?'오전 7~10시':'오후 5~8시'}에 점포 쪽 출구에서 몇 명이 매장 앞까지 오는지 확인하세요.</p></div>`;
  }).join('')+`<small><a href="https://www.data.go.kr/data/15048032/fileData.do" target="_blank" rel="noopener">서울교통공사 2025년 일별 하차 자료</a>공휴일도 해당 요일에 포함합니다. 365일 자료가 있는 노선 중 가까운 3개까지 표시해요. 하차는 개찰구 통과 횟수로, 점포 앞 통행량이나 고객 수에 더하지 않습니다.</small>`;
}

// Household capacity, workers and station exits overlap. Never add them as customers.
export function visitPlan(homes:number|null, workers:number|undefined,
  stations:{place_name:string;distance:string}[],orders:number|null){
  const nearby=stations.flatMap(s=>{
    const name=s.place_name.trim().replace(/\([^()]*\)/g,'').replace(/\s+/g,' ');
    const distance=Number(s.distance);
    return exits[name] && s.distance.trim() && Number.isFinite(distance) && distance>=0 ? [{name,distance}]:[];
  }).sort((a,b)=>a.distance-b.distance)[0];
  const checks:string[]=[];
  if(homes) checks.push(`주소가 맞는 단지 ${homes.toLocaleString('ko-KR')}세대 · 저녁에 단지 출입구에서 매장 앞까지 이어지는 동선을 확인하세요.`);
  if(workers) checks.push(`행정동 종사자 ${workers.toLocaleString('ko-KR')}명 · 평일 점심에 인근 사무실에서 나오는 사람과 실제 결제 건수를 구분해 기록하세요.`);
  if(nearby){
    const [wd,am,pm,we,wam,wpm]=exits[nearby.name];
    const peak=we>wd?(wam>wpm?'주말 오전 7~10시':'주말 오후 5~8시'):(am>pm?'평일 오전 7~10시':'평일 오후 5~8시');
    checks.push(`${nearby.name} · ${peak}에 매장 방향 출구에서 횡단보도와 우회로를 확인하세요.`);
  }
  if(!checks.length) return '';
  return `<h4>${orders?'하루 '+orders+'건을 받을 수 있을까요?':'시간대별 현장 점검'}</h4><ul>${checks.map(c=>'<li>'+e(c)+'</li>').join('')}</ul>
    <small>세대·종사자·하차 횟수는 범위와 단위가 달라 합산하지 않습니다. 같은 시간대에 겹친 관찰도 한 번만 세세요.</small>`;
}
