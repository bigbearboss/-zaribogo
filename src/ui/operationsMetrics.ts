import { escapeReportText as escape } from './reportFormat';

type Step = 'visit'|'start'|'signed'|'summary'|'offer';
type Signal = {day:string;channel:string;step:Step;n:number};
type Api = {api:string;calls:number;failures:number;ms:number;measured:number;usd:number;inputs:number;outputs:number};
export interface Operations {
  funnel?:Signal[];
  events?:Record<'summary'|'offer'|'full'|'pdf',number>;
  apis?:Api[];
  demand?:{sector:string|null;region:string|null;n:number}[];
  reports:number;
  sales:{price:number}|null;
  days:number;
}
const fmt=(n:number)=>n.toLocaleString('ko-KR');
const pct=(n:number,d:number)=>d>0&&n>=0&&n<=d?(100*n/d).toFixed(1)+'%':'—';
const usd=(n:number)=>'$'+n.toLocaleString('en-US',{maximumFractionDigits:7});
const row=(name:string,value:string)=>'<div><dt>'+escape(name)+'</dt><dd>'+escape(value)+'</dd></div>';
const steps:Step[]=['visit','start','signed','summary','offer'];
const labels=['방문','분석 화면 진입','로그인 상태 확인','무료 요약 완료','심층 안내 열람'];
const channels:Record<string,string>={direct:'UTM 없음',naver:'네이버',google:'Google',threads:'Threads',social:'소셜',other:'기타'};
const names:Record<string,string>={stores:'경쟁점',census:'인구',question:'무료 질문',advice:'심층 조언'};
const count=(rows:Signal[],step:Step)=>rows.reduce((sum,r)=>sum+(r.step===step?r.n:0),0);

function funnel(rows:Signal[]) {
  const organic=rows.filter(r=>r.channel!=='qa');
  const qa=rows.filter(r=>r.channel==='qa');
  const total=count(organic,'visit'), completed=count(organic,'summary');
  function breakdown(key:'channel'|'day') {
    const keys=[...new Set(organic.map(r=>r[key]))].sort().reverse();
    return keys.map(k=>{
      const subset=organic.filter(r=>r[key]===k);
      const v=count(subset,'visit'), c=count(subset,'summary');
      return '<tr><th>'+escape(key==='day'?k:channels[k]??'기타')+'</th><td>'+fmt(v)+'</td><td>'+fmt(c)+'</td><td>'+pct(c,v)+'</td></tr>';
    }).join('');
  }
  return `<article><h2>방문 → 무료 요약</h2>
    <p>한국 날짜와 탭별로 한 번 집계합니다. 로그인한 채 진입한 경우도 포함합니다.</p>
    <strong class="conversion">${pct(completed,total)}</strong>
    <p>${total?fmt(total)+'회 방문 중 '+fmt(completed)+'회 완료':'집계된 일반 방문이 없습니다.'}</p>
    <div class="scroll"><table><thead><tr><th>단계</th><th>도달</th><th>직전 대비</th><th>이탈</th></tr></thead><tbody>
    ${steps.map((s,i)=>{
      const n=count(organic,s), prev=count(organic,steps[i-1]);
      return '<tr><th>'+labels[i]+'</th><td>'+fmt(n)+'</td><td>'+pct(n,prev)+'</td><td>'+pct(prev-n,prev)+'</td></tr>';
    }).join('')}</tbody></table></div>
    <p>내부 테스트 제외 · 방문 ${fmt(count(qa,'visit'))}회 / 완료 ${fmt(count(qa,'summary'))}회</p>
    </article><article><h2>유입 경로와 일별 전환</h2>
    ${(['channel','day'] as const).map(key=>`<div class="scroll"><table><thead><tr><th>${key==='channel'?'첫 유입':'날짜'}</th><th>방문</th><th>완료</th><th>완료율</th></tr></thead>
    <tbody>${breakdown(key)||'<tr><td colspan="4">집계 전</td></tr>'}</tbody></table></div>`).join('')}
    <p>브라우저 신호 유실이나 중복으로 순서가 맞지 않으면 비율을 생략합니다. 실제 결제는 주문 기록으로만 집계합니다.</p></article>`;
}

export function operationsHtml(a:Operations) {
  const apis=a.apis??[];
  const ai=apis.filter(x=>['question','advice'].includes(x.api));
  const measured=ai.reduce((s,x)=>s+x.measured,0);
  const calls=ai.reduce((s,x)=>s+x.calls,0);
  const amount=ai.reduce((s,x)=>s+x.usd,0);
  const events=a.events;
  return `<section class="columns operations">
    ${a.funnel?funnel(a.funnel):'<article><h2>방문 전환 집계 준비 중</h2><p>운영 통계 업데이트가 필요합니다.</p></article>'}
    ${events?`<article><h2>보고서별 이용</h2><p>기간 내 생성된 보고서별로 각 동작을 한 번만 셉니다.</p><dl>
      ${row('무료 요약 완료',fmt(events.summary))}${row('심층 안내 열람',fmt(events.offer))}
      ${row('구매 후 열람',fmt(events.full))}${row('PDF 생성',fmt(events.pdf))}</dl></article>`:''}
    ${a.demand?`<article><h2>분석 수요</h2><p>전체 저장 분석 기준 · 내부 테스트 포함</p>
      ${(['sector','region'] as const).map(key=>'<details><summary>'+(key==='sector'?'업종별':'시도별')+'</summary><dl>'+
        (a.demand!.filter(x=>x[key]).map(x=>row(x[key]!,fmt(x.n)+'건')).join('')||'기록 없음')+'</dl></details>').join('')}</article>`:''}
    <article><h2>API 처리 현황</h2><p>기간 내 서버 작업 기준 · 재시도와 페이지 요청은 한 작업에 포함됩니다.</p>
      <div class="scroll"><table><thead><tr><th>작업</th><th>호출</th><th>실패</th><th>성공률</th><th>평균 ms</th></tr></thead><tbody>
      ${apis.map(x=>'<tr><th>'+escape(names[x.api]??'기타')+'</th><td>'+fmt(x.calls)+'</td><td>'+fmt(x.failures)+'</td><td>'+pct(x.calls-x.failures,x.calls)+'</td><td>'+fmt(x.ms)+'</td></tr>').join('')||'<tr><td colspan="5">호출 기록 없음</td></tr>'}</tbody></table></div></article>
    <article><h2>AI 사용료 추정</h2><p>사용량 확인 ${fmt(measured)} / ${fmt(calls)}회 · 운영 단가 기준, 실제 청구액과 차이가 있을 수 있습니다.</p>
      <dl>${row('측정분 합계',measured?usd(amount):'미측정')}
      ${['question','advice'].map(key=>{
        const x=ai.find(v=>v.api===key);
        return row(names[key]+' · 측정 호출당',x?.measured?usd(x.usd/x.measured):'미측정')+
          (x?.measured?row('입력 / 출력 토큰',fmt(x.inputs)+' / '+fmt(x.outputs)):'');
      }).join('')}
      ${row('30일 환산 · AI만',measured&&measured===calls?usd(amount*30/a.days):'산출 보류')}</dl>
      <p>측정 누락분과 인구·경쟁점 API, 서버 비용은 합계에서 제외합니다. 30일 환산은 조회 기간의 일평균 기준입니다.</p></article>
    <article><h2>판매 시나리오</h2><p>선택 입력한 AI 단가는 측정 평균보다 우선합니다. 가정값은 저장하지 않으며 판매가와 결제 설정은 바뀌지 않습니다.</p>
      <div class="assumptions">${['환율 (원/USD)','결제 수수료 (%)','무료 1건 기타 비용 (원)','유료 1건 추가 비용 (원)','월 무료 분석 (건)','월 구매 (건)','월 고정비 (원)','무료 AI 가정 (USD/회, 선택)','심층 AI 가정 (USD/회, 선택)'].map((l,i)=>'<label>'+l+'<input type="number" min="0" step="any" data-assumption="'+i+'"></label>').join('')}</div>
      <output id="projection" aria-live="polite"></output></article>
    <article><h2>계산 기준</h2><p>무료 1건은 무료 질문 1회, 구매 1건은 심층 조언 1회를 추가한다고 가정합니다. 기타 비용에 공공 API 등 직접 비용을 입력하세요. 비용이 없으면 0을 입력하세요.</p><p>월 예상 잔액은 판매액에서 수수료, 전체 무료 분석 비용, 유료 추가 비용과 고정비를 뺀 금액입니다. 세금과 환불은 제외합니다. 관측값이 불완전하고 가정값도 없으면 해당 비용 계산을 보류합니다.</p></article>
    </section>`;
}

export function bindProjection(root:HTMLElement,a:Operations) {
  const out=root.querySelector<HTMLElement>('#projection')!;
  const fields=Array.from(root.querySelectorAll<HTMLInputElement>('[data-assumption]'));
  const update=()=>{
    const values=fields.map(f=>f.valueAsNumber);
    const [fx,fee,base,extra,free,paid,fixed]=values;
    if (!a.sales?.price || values.some((v,i)=>fields[i].validity.badInput || v<0 || (i<7 && !Number.isFinite(v))) || !fx || fee>100 || !Number.isSafeInteger(free) || !Number.isSafeInteger(paid) || paid>free) {
      out.textContent='판매가와 모든 가정값이 필요합니다. 구매 건수는 무료 분석 건수 이하여야 합니다.';return;
    }
    const unit=(key:string)=>{
      const assumption=values[key==='question'?7:8];
      if (Number.isFinite(assumption)) return fx*assumption;
      const x=a.apis?.find(v=>v.api===key);
      return x?.measured && x.measured===x.calls ? fx*x.usd/x.measured : NaN;
    };
    const f=base+unit('question'), p=extra+unit('advice'), net=a.sales.price*(1-fee/100);
    const expenses=fixed+(free?free*f:0)+(paid?paid*(p+a.sales.price*fee/100):0);
    const krw=(n:number)=>Number.isFinite(n)?fmt(Math.round(n))+'원':'측정 부족';
    out.innerHTML='<dl>'+row('AI 단가 기준',values.slice(7).some(Number.isFinite)?'가정값 포함':'측정 평균')+row('무료 1건',krw(f))+row('유료 추가 1건 · 수수료 제외',krw(p))+
      row('구매 1건 잔액 · 무료 포함',krw(net-f-p))+row('월 예상 비용',krw(expenses))+
      row('월 예상 잔액',krw(paid*a.sales.price-expenses))+'</dl>';
  };
  fields.forEach(f=>f.oninput=update);
  update();
}
