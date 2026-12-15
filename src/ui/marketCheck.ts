import { escapeReportText as e } from './reportFormat';
import type { FreeReportPreview } from '../engine/reportPreview';

const fmt = (n:number) => n.toLocaleString('ko-KR');
const percent = (a:number,b:number) => (a*100/b).toLocaleString('ko-KR',{maximumFractionDigits:2})+'%';

export function officeTarget(monthly:number, weekdays:number, otherOrders:number) {
  return Math.ceil(Math.max(0, monthly-otherOrders)/weekdays);
}
export function flowTarget(daily:number, other:number, conversion:number) {
  return Math.ceil(Math.max(0,daily-other)*10000/Math.round(conversion*100));
}
export function mixGap(daily:number, lunch:number, evening:number, other:number) {
  return daily-lunch-evening-other;
}

const prompts = {
  home: ['주거','몇 가구가 꾸준히 주문해야 할까요?',''],
  office: ['오피스','주말이 한산하면 평일에 몇 건을 팔아야 할까요?',
    '이전 점주에게 평일과 주말을 나눈 한 달 결제 내역을 요청하세요. 평일 점심에 주문이 몰리면 같은 시간에 처리할 수 있는 건수도 확인하세요.'],
  station: ['역세권','가게 앞을 몇 명이 지나야 할까요?',
    '역 전체 승하차 인원은 제외하세요. 실제 점포 쪽 보행로에서 출근·점심·퇴근 시간을 나눠 통행량과 주문 건수를 같은 시간에 세어 보세요.'],
  mixed: ['복합','점심과 저녁 주문을 합치면 충분할까요?',
    '같은 영업일의 결제 내역을 시간대별로 나누세요. 배달도 결제 시각에 한 번만 포함하고 평일과 주말을 각각 비교하세요.'],
};
type Mode = keyof typeof prompts;
const field = (label:string, value:number | null, max=1000000, min=0, step=1) =>
  `<label>${label}<input type="number" inputmode="${step===1?'numeric':'decimal'}" min="${min}" max="${max}" step="${step}" value="${value??''}" placeholder="선택 입력"></label>`;

export function workplaceHtml(report:FreeReportPreview) {
  const w=report.workplace;
  return w ? `<p class="workplace"><b>${e(w.areaName)} 종사자 ${fmt(w.workers)}명</b><br><small>SGIS 전국사업체조사 · ${Number(w.year)}년 행정동 전체 기준입니다. 반경 안에서 일하거나 매일 출근하는 인원은 별도 확인이 필요해요.</small></p>` : '<p>행정동 종사자 수 미확인 · 인근 건물의 실제 입주 업체와 출근 규모를 확인하세요.</p>';
}

export function marketHtml(report:FreeReportPreview, residential:string) {
  const month=report.monthlyBreakEvenOrders!;
  const day=report.dailyBreakEvenOrders;
  const count=report.competition.status==='available'? report.competition.count:null;
  const homes=report.population.status==='estimated'?report.population.households:null;
  const tests:Record<Exclude<Mode,'home'>,string>={
    office:field('월 평일 영업일',21,31,1)+field('주말·공휴일 월 주문 합계',0)+field('평일 하루 주문 실적',null)+field('점심 2시간 주문 비중 (%)',50,100),
    station:field('하루 배달 등 비보행 주문',0)+field('통행 100회당 주문 수',3,100,0.01,0.01)+field('하루 점포 앞 통행 횟수',null),
    mixed:field('11~14시 주문',40)+field('17~20시 주문',35)+field('나머지 시간 주문',20)
  };
  const modes=Object.keys(prompts) as Mode[];
  const start:Mode=homes!=null && month>4*homes?'office':'home';
  return `<section class="consult-section market-check" data-month="${Number(month)}" data-day="${Number(day)||0}">
    <h3>어디서 주문을 확보할 수 있을까요?</h3>
    ${workplaceHtml(report)}
    <p>월 ${fmt(month)}건${day?' · 하루 평균 '+fmt(day)+'건':''}이 손익분기 기준입니다.</p>
    ${homes!=null&&month>4*homes?`<p class="market-gap">반경 내 추정 ${fmt(homes)}가구가 모두 월 4회씩 주문해도 <b>월 ${fmt(month-4*homes)}건</b>이 더 필요해요. 직장인과 방문객 수요를 따로 확인하세요.</p>`:''}
    ${count!=null&&count>0?`<p>등록 경쟁점 후보 ${fmt(count)}곳 중 같은 동선에 있는 ${Math.min(3,count)}곳을 골라 주력 상품 가격과 시간대별 결제 건수를 비교해 보세요.</p>`:''}
    <small>비교할 상권을 직접 선택하세요. 아래 초기값은 가정이며 현장에서 확인한 수치로 바꿀 수 있어요. 변경값은 저장되지 않아요.</small>
    <div class="market-options" role="group" aria-label="상권별 주문 검토">${modes.map(k=>`<button type="button" data-mode="${k}" aria-pressed="${k===start}">${prompts[k][0]}</button>`).join('')}</div>
    ${modes.map(k=>`<div data-view="${k}" ${k===start?'':'hidden'}>${k==='home'?residential:`<h4>${prompts[k][1]}</h4>
      ${k!=='office'&&!day?'<p>월 영업일을 입력해 다시 분석하면 하루 기준을 확인할 수 있어요.</p>':`<div class="demand-fields">${tests[k]}</div><output aria-live="polite"></output>`}
      <p>${prompts[k][2]}</p>`}</div>`).join('')}
  </section>`;
}

export function bindMarket(panel:HTMLElement) {
  const root=panel.querySelector<HTMLElement>('.market-check');
  if(!root) return;
  const month=Number(root.dataset.month), day=Number(root.dataset.day);
  const buttons=root.querySelectorAll<HTMLButtonElement>('[data-mode]');
  const views=root.querySelectorAll<HTMLElement>('[data-view]');
  const select=(mode:string)=>{
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
    views.forEach(v=>v.hidden=v.dataset.view!==mode);
  };
  buttons.forEach(b=>b.onclick=()=>select(b.dataset.mode!));
  root.addEventListener('show-homes',()=>select('home'));
  views.forEach(view=>{
    if(view.dataset.view==='home') return;
    const output=view.querySelector('output');
    if(!output) return;
    const fields=[...view.querySelectorAll('input')];
    const update=()=>{
      const mode=view.dataset.view;
      if(fields.some((i,n)=>!i.validity.valid||(!i.value&&(n!==2||mode==='mixed')))){
        output.textContent='입력 범위를 확인하세요. 주문과 통행 횟수는 0 이상 정수, 평일은 1~31일, 점심 비중은 0~100%, 통행 100회당 주문은 0.01~100입니다.';
        return;
      }
      const [a,b,c]=fields.map(i=>Number(i.value));
      const observed=fields[2].value!=='';
      if(mode==='office'){
        const need=officeTarget(month,a,b);
        const gap=month-b-a*c;
        const peak=Math.ceil(need*Number(fields[3].value)/100);
        output.textContent=`평일 하루 평균 ${fmt(need)}건이 필요해요. 점심 2시간에 ${fmt(peak)}건, 15분당 평균 ${fmt(Math.ceil(peak/8))}건을 처리할 수 있는지 확인하세요.`+(observed?(gap>0?` 입력 실적대로라면 월 ${fmt(gap)}건 부족해요.`:' 입력 실적으로는 월 주문 기준을 충족해요.'):'');
      } else if(mode==='station'){
        const pass=flowTarget(day,a,b);
        output.textContent=`하루 점포 앞 통행이 최소 ${fmt(pass)}회 필요해요.`+(observed&&pass?(c?` 입력한 통행량에서 필요한 주문 전환율은 ${percent(day-a,c)}입니다.`:' 통행이 없으면 보행 주문을 확보할 수 없어요.'):'');
      } else {
        const gap=mixGap(day,a,b,c);
        output.textContent=`하루 합계 ${fmt(a+b+c)}건 · `+(gap>0?`${fmt(gap)}건 부족해요. 점심과 저녁이 같다면 나머지 시간에 총 ${fmt(day-a-b)}건이 필요해요.`:gap===0?'필요 주문 수와 같아요.':`필요 주문보다 ${fmt(-gap)}건 많아요.`);
      }
    };
    view.addEventListener('input',update);
    update();
  });
}
