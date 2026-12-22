import { supabase } from './services/supabase';
import { escapeReportText as escape } from './ui/reportFormat';

import { operationsHtml, bindProjection, type Operations } from './ui/operationsMetrics';
interface Overview extends Operations {
  asOf: string; days: number; members: number; joined: number; users: number;
  reports: number; ready: number; ordered: number; converted: number;
  sales: { enabled: boolean; price: number } | null;
  payments: { paid: number; amount: number; pending: number; partial: number; cancelled: number };
  attempts: number; answers: number; refundQueue: number;
  daily: { date: string; total: number; ready: number }[];
  issues: { label: string; value: number }[];
}

const gate = document.querySelector<HTMLElement>('#gate')!;
const panel = document.querySelector<HTMLElement>('#panel')!;
const output = document.querySelector<HTMLElement>('#data')!;
const period = document.querySelector<HTMLSelectElement>('#period')!;
const stamp = document.querySelector<HTMLElement>('#stamp')!;
const format = (n: number) => n.toLocaleString('ko-KR');
const rate = (n: number, total: number) => total ? (100*n/total).toFixed(1)+'%' : '—';
const row = (label: string, value: number, unit = '건') =>
  `<div><dt>${escape(label)}</dt><dd>${format(value)}${unit}</dd></div>`;
const metric = (label: string, value: string, caption: string) =>
  `<div><span>${label}</span><strong>${value}</strong><small>${caption}</small></div>`;

function trend(days: Overview['daily']) {
  const max = Math.max(1,...days.map(d => d.total));
  const date = (s: string) => escape(s.slice(5).replace('-', '/'));
  return `<h2>일별 분석 추이</h2>
    <p class="legend">전체 분석 <b>제공 기준 충족</b></p>
    <div class="plot" aria-hidden="true">${days.map(d =>
      `<div title="${date(d.date)} · 전체 ${d.total}건 · 충족 ${d.ready}건"><i style="height:${100*d.total/max}%"></i><i style="height:${100*d.ready/max}%"></i></div>`).join('')}</div>
    <div class="axis"><span>${date(days[0].date)}</span>${days.length>1?date(days.at(-1)!.date):''}</div>
    <details><summary>날짜별 수치 보기</summary><div class="scroll"><table>
      <thead><tr><th>날짜</th><th>전체</th><th>충족</th></tr></thead>
      <tbody>${[...days].reverse().map(d=>`<tr><th>${escape(d.date)}</th><td>${d.total}</td><td>${d.ready}</td></tr>`).join('')}</tbody>
    </table></div></details>`;
}

function render(a: Overview) {
  const p = a.payments;
  const blocked = a.reports-a.ready;
  const sales = a.sales ? (a.sales.enabled ? '판매 설정 켜짐' : '판매 준비 중') + ' · 1건 ' + format(a.sales.price) + '원' : '판매 설정 확인 필요';
  stamp.textContent = new Date(a.asOf).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'})+' 기준 · 한국 시간';
  output.innerHTML = `
    <div class="notice"><strong>${sales}</strong>
    <p>${!a.reports ? '이 기간에 생성된 분석이 없습니다.' :
    blocked ? `분석 ${format(a.reports)}건 중 ${format(blocked)}건은 심층 보고서 제공 기준을 충족하지 못했습니다.` :
    '모든 분석이 심층 보고서 제공 기준을 충족했습니다.'}</p></div>
    <div class="numbers">
      ${metric('무료 분석',format(a.reports)+'건','이용자 '+format(a.users)+'명')}
      ${metric('제공 기준 충족률',rate(a.ready,a.reports),format(a.ready)+'건 충족')}
      ${metric('구매 전환율',a.sales?.enabled||a.converted?rate(a.converted,a.reports):'—',a.sales?.enabled||a.converted?'해당 분석 중 결제 유지 '+format(a.converted)+'건':'판매 준비 중')}
      ${metric('결제 유지 금액',format(p.amount)+'원','결제일 기준 '+format(p.paid)+'건')}
    </div>
    <div class="columns">
      <article>${trend(a.daily)}</article>
      <article><h2>제공을 막는 원인</h2><p>한 분석에 여러 사유가 있을 수 있습니다.</p>
        <dl>${a.issues.map(i=>row(i.label,i.value)).join('')}</dl>
        ${a.issues.length?'':'<p>기록된 사유가 없습니다.</p>'}</article>
      <article><h2>회원과 분석</h2><dl>
        ${row('현재 활성 계정',a.members,'명')}${row('기간 내 가입',a.joined,'명')}
        ${row('분석한 회원',a.users,'명')}${row('무료 요약 AI 질문 생성 시도',a.attempts)}
        ${row('AI 질문 저장 완료',a.answers)}</dl></article>
      <article><h2>결제와 취소</h2><dl>
        ${row('기간 내 분석에서 생성된 주문',a.ordered)}
        ${row('결제 미완료',p.pending)}${row('부분 취소',p.partial)}${row('전체 취소',p.cancelled)}
        ${row('기존 크레딧 환불 처리 대기 · 전체',a.refundQueue)}</dl>
        <a href="/admin-billing.html">기존 크레딧 결제 관리 →</a></article>
    </div>
    ${operationsHtml(a)}
    <details class="notes"><summary>집계 기준과 제외 항목</summary>
      <p>오늘을 포함한 한국 날짜 기준입니다. 저장된 분석을 생성일로 집계하며 만료된 분석도 보관 중이면 포함합니다. 제공 기준은 자료와 입력 조건만 평가합니다. 구매 전환율은 기간 내 생성된 분석 중 현재 결제가 유지된 비율이며 판매 준비 기간도 포함합니다. 분모가 없으면 —로 표시합니다.</p>
      <p>결제 유지 금액은 해당 기간에 결제가 확인된 단건 주문 중 현재 결제 완료 상태인 금액입니다. 부분·전체 취소와 기존 크레딧은 제외합니다. 실제 정산액과 다릅니다. 미완료 및 취소 건수는 주문 생성일 기준이며 미완료에는 결제창 이탈도 포함될 수 있습니다. 이메일로 접수한 환불 문의는 집계되지 않습니다.</p>
    </details>`;
  bindProjection(output,a);
}

let revision = 0;
function clear() {
  revision++;
  panel.hidden = true;
  output.replaceChildren();
  stamp.textContent = '';
  gate.hidden = false;
  gate.innerHTML = '<h1>관리자 권한 확인 중</h1>';
}
async function load() {
  clear();
  const request = revision;
  try {
    const args={p_days:Number(period.value)};
    let {data,error} = await supabase.rpc('admin_overview_v3',args);
    // Only fall back when the newer function has not yet been installed.
    if (error?.code==='PGRST202') ({data,error}=await supabase.rpc('admin_overview_v2',args));
    if (error?.code==='PGRST202') ({data,error}=await supabase.rpc('admin_overview_v1',args));
    if (request !== revision) return;
    if (error?.code==='42501'||error?.code==='PGRST301') {
      gate.innerHTML = '<h1>관리자 전용 페이지입니다</h1><p>홈에서 관리자 계정으로 로그인한 뒤 마이페이지에서 다시 열어 주세요.</p><a href="/">홈으로 이동 →</a>';
      return;
    }
    if (error || !data) throw new Error();
    render(data);
    gate.hidden = true;
    panel.hidden = false;
  } catch {
    if (request !== revision) return;
    gate.innerHTML = '<h1>운영 현황을 불러오지 못했습니다</h1><button>다시 시도</button>';
    gate.querySelector('button')!.onclick = load;
  }
}
period.onchange = load;
document.getElementById('reload')!.onclick = load;
supabase.auth.onAuthStateChange(event=>{
  if (event==='SIGNED_OUT'||event==='SIGNED_IN'||event==='INITIAL_SESSION') {
    clear();
    setTimeout(load,0);
  }
});
window.addEventListener('pagehide',clear);
window.addEventListener('pageshow',event=>{ if(event.persisted) void load(); });
document.addEventListener('visibilitychange',()=>document.hidden ? clear() : void load());
