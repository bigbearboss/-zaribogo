// Called only after access to this specific full report has been established.
export function bindFieldVisit(container:Element,id:string){
  const guide=container.querySelector<HTMLElement>('[data-report-access="full"] [data-contract-guide]');
  if(!guide||!id)return;
  const key='zb.visit.v1.'+id;
  const checks=Array.from(guide.querySelectorAll<HTMLInputElement>('input[type=checkbox]'));
  const memo=guide.querySelector('textarea')!;
  const orders=guide.querySelector<HTMLInputElement>('[data-observed]')!;
  const status=guide.querySelector<HTMLElement>('[data-visit-status]')!;
  const apply=guide.querySelector<HTMLButtonElement>('[data-apply-orders]');
  const sim=guide.closest('article')?.querySelector<HTMLElement>('.cr-sim[data-base]');
  const checked=()=>checks.filter(c=>c.checked).map(c=>c.closest('label')!.textContent);
  function update(){
    guide!.querySelector('[data-progress]')!.textContent=checked().length+' / '+checks.length;
  }
  try{
    const raw=localStorage.getItem(key);
    if(raw){
      const saved=JSON.parse(raw);
      if(!Array.isArray(saved.tasks)||typeof saved.note!=='string'||typeof saved.orders!=='string')throw Error();
      checks.forEach(c=>c.checked=saved.tasks.includes(c.closest('label')!.textContent));
      memo.value=saved.note.slice(0,3000);
      orders.value=saved.orders;
      update();
      status.textContent='이 브라우저에 저장한 기록을 불러왔어요.';
    }
  }catch{status.textContent='기록을 읽지 못했어요. 파일로 내려받아 보관하세요.';}
  guide.oninput=()=>{status.textContent='변경한 내용은 아직 저장되지 않았어요.';};
  guide.querySelector<HTMLButtonElement>('[data-save-visit]')!.onclick=()=>{
    if(!orders.reportValidity())return;
    try{
      localStorage.setItem(key,JSON.stringify({tasks:checked(),note:memo.value,orders:orders.value}));
      status.textContent='이 브라우저에 저장했어요.';
    }catch{status.textContent='저장하지 못했어요. 아래에서 기록을 내려받으세요.';}
  };
  guide.querySelector<HTMLButtonElement>('[data-clear-visit]')!.onclick=()=>{
    if(!confirm('이 보고서의 현장 기록과 저장본을 지울까요?'))return;
    try{localStorage.removeItem(key);}
    catch{status.textContent='삭제하지 못했어요. 브라우저 저장소 설정을 확인하세요.';return;}
    checks.forEach(c=>c.checked=false);
    orders.value=memo.value='';
    update();
    if(sim?.dataset.orders!==undefined)sim.querySelector<HTMLButtonElement>('[data-reset]')?.click();
    status.textContent='현장 기록을 지웠어요.';
  };
  if(apply&&sim)apply.onclick=()=>{
    if(!orders.value||!orders.checkValidity()){
      status.textContent='하루 주문 수를 0~100,000 사이의 정수로 입력하세요.';
      orders.focus();
      return;
    }
    const base=JSON.parse(sim.dataset.base!);
    const monthly=Math.round(orders.valueAsNumber*base.ticket*base.days);
    sim.dataset.orders=orders.value;
    sim.querySelector('[data-revenue-source]')!.textContent='현장 '+orders.valueAsNumber.toLocaleString('ko-KR')+
      '건 × '+base.ticket.toLocaleString('ko-KR')+'원 × '+base.days+'일 = 월 '+monthly.toLocaleString('ko-KR')+
      '원 가정 · 매출 변화율은 0%로 돌아가며 다른 비용 조건은 유지됩니다.';
    const change=sim.querySelector<HTMLInputElement>('[data-lease=change]')!;
    change.value='0';
    change.dispatchEvent(new Event('input',{bubbles:true}));
    sim.tabIndex=-1;
    sim.focus({preventScroll:true});
    sim.scrollIntoView({block:'start'});
  };
}
