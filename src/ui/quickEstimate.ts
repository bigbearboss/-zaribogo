import { calculateUnitEconomics } from '../engine/unitEconomics';

// Illustrative scenarios only, never sent to the report service.
const examples = [
  {code:'cafe', label:'카페', ticket:6000, rate:35, days:26, costs:500},
  {code:'restaurant_korean', label:'한식당', ticket:11000, rate:42, days:26, costs:750},
  {code:'convenience', label:'편의점', ticket:5500, rate:72, days:30, costs:550},
  {code:'retail', label:'일반 소매점', ticket:20000, rate:55, days:26, costs:400}
];
const number=(v:number)=>v.toLocaleString('ko-KR');

export function bindQuickEstimate(onApply:()=>void) {
  const modal=document.querySelector<HTMLDialogElement>('#quickEstimate')!;
  const picker=modal.querySelector('select')!;
  const field=(id:string)=>modal.querySelector<HTMLInputElement>('#quick-'+id)!;
  const keys=['ticket','rate','days','costs'] as const;
  const answer=modal.querySelector('output')!;
  const transfer=modal.querySelector<HTMLButtonElement>('[data-transfer]')!;
  const origin=modal.querySelector<HTMLElement>('[data-origin]')!;
  const reset=modal.querySelector<HTMLButtonElement>('[data-reset-example]')!;
  modal.querySelector<HTMLButtonElement>('[data-close]')!.onclick=()=>modal.close();
  modal.querySelector('form')!.onsubmit=event=>event.preventDefault();
  const dirty=new Set<string>();
  const formRent=document.querySelector<HTMLInputElement>('#rent')!;
  examples.forEach(x=>picker.add(new Option(x.label,x.code)));
  function render(){
    const scenario=examples.find(x=>x.code===picker.value);
    const assumptions=keys.filter(k=>!dirty.has(k)&&scenario).map(k=>field(k).labels![0].firstChild!.textContent);
    origin.textContent=assumptions.length?'가상 예시값 · '+assumptions.join(', ')+' · 업종 평균이 아닙니다.':'직접 입력 모드 · 빈칸은 계산에서 제외됩니다.';
    transfer.disabled=true;
    const read=(key:string)=>{
      const el=field(key);
      if(!el.validity.valid)throw Error(el.labels![0].firstChild!.textContent+' 입력 범위를 확인하세요.');
      return el.value===''?null:el.valueAsNumber;
    };
    try{
      const rent=read('rent'), ticket=read('ticket'), rate=read('rate'), days=read('days'), costs=read('costs');
      if(rent===null||rate===null){
        answer.textContent='월세와 변동비율을 입력하면 필요한 월매출이 나옵니다.';
        return;
      }
      const f=calculateUnitEconomics({
        rent:Math.round(rent*10000),maintenance:0,labor:0,otherFixed:costs===null?null:Math.round(costs*10000),
        ownerPay:0,insurance:0,variableCostRate:rate/100,operatingDays:days,ticketPrice:ticket,
        loanAmount:0,annualInterestRate:null,loanPrincipal:null,expectedRevenue:null,
        availableCash:null,premium:0,targetProfit:null
      });
      const sales=f.cashBreakEven!;
      const orders=f.dailyTargetOrders;
      answer.innerHTML='<span>'+(assumptions.length?'예시 포함 · ':'')+(costs===null?'월세만 반영한 하한':'입력한 월 지출 기준')+'</span>'+
        '<strong>월 '+number(sales)+'원 필요</strong>'+
        (orders===null?'객단가와 영업일을 입력하면 하루 주문 수도 나옵니다.':'하루 최소 '+number(orders)+'건 · 월 '+number(days!)+'일 영업')+
        (costs===null?'<br>월세 외 지출을 더하면 필요 매출이 늘어납니다.':'');
      transfer.disabled=false;
    }catch(error){answer.textContent=error instanceof Error?error.message:'입력을 확인하세요.';}
  }
  function preset(){
    const selected=examples.find(x=>x.code===picker.value);
    reset.disabled=!selected;
    for(const k of keys)if(!dirty.has(k)) field(k).value=selected?String(selected[k]):'';
    render();
  }
  picker.onchange=preset;
  modal.querySelectorAll('input').forEach(el=>el.oninput=()=>{
    dirty.add(el.id.slice(6));render();
  });
  reset.onclick=()=>{
    dirty.clear();preset();
  };
  document.querySelector<HTMLButtonElement>('#openQuick')!.onclick=()=>{
    if(!modal.dataset.started){
      const sector=document.querySelector<HTMLInputElement>('#businessType')!.value;
      picker.value=examples.find(x=>x.code===sector)?.code??'';
      preset();
      modal.dataset.started='1';
    }
    modal.showModal();
  };
  transfer.onclick=()=>{
    render();
    if(transfer.disabled)return;
    const rent=Math.round(field('rent').valueAsNumber*10000);
    if(formRent.value!==''&&Number(formRent.value)!==rent&&!confirm('상세 분석의 월세를 '+number(rent)+'원으로 바꿀까요? 나머지 입력값은 유지됩니다.'))return;
    formRent.value=String(rent);
    modal.close();
    onApply();
    formRent.focus({preventScroll:true});
    formRent.scrollIntoView({block:'center'});
  };
}
