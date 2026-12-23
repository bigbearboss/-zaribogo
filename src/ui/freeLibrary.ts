import {supabase} from '../services/supabase';
import {escapeReportText as esc} from './reportFormat';
import './freeLibrary.css';

type Item = {
  id:string; created_at:string; expires_at:string;
  summary:{address:string;industry:string;radius:number;daily:number|null;monthly:number|null;
    incomplete:boolean;competitors:number|null;month:string|null};
};
const amount=(value:number|null,unit:string)=>typeof value==='number' && Number.isFinite(value)
  ? value.toLocaleString('ko-KR')+unit : '미확인';
const date=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const when=(s:string)=>date.format(new Date(s));
const name=(r:Item)=>esc(r.summary.address || '선택한 위치');
const detail=(r:Item)=>esc(r.summary.industry || '업종 미확인')+' · '+amount(r.summary.radius,'m');
function comparison(pair:Item[]){
  if(pair.length!==2)return '';
  const row=(title:string,format:(r:Item)=>string)=>
    '<tr><th scope="row">'+title+'</th>'+pair.map(r=>'<td>'+format(r)+'</td>').join('')+'</tr>';
  return '<table><caption>후보지 비교</caption><thead><tr><th>구분</th>'+
    pair.map(r=>'<th scope="col">'+name(r)+'</th>').join('')+'</tr></thead><tbody>'+
    row('분석 시각',r=>when(r.created_at))+row('업종·반경',detail)+
    row('하루 필요 주문',r=>amount(r.summary.daily,'건'))+
    row('월 손익분기 매출',r=>amount(r.summary.monthly,'원'))+
    row('입력 비용',r=>r.summary.incomplete===false?'입력 완료':'일부 미입력')+
    row('경쟁점',r=>amount(r.summary.competitors,'곳'))+
    row('기준월',r=>r.summary.competitors==null?'미확인':esc(r.summary.month || '미확인'))+
    '</tbody></table><p>비용이 빠지면 필요한 매출이 낮게 나올 수 있어요. 업종·반경·기준월이 다르면 경쟁점 수를 직접 비교하기 어렵습니다.</p>';
}

let version=0;
let expiry:number|undefined;
export function clearLibrary(){
  version++;
  window.clearTimeout(expiry);
  document.getElementById('freeLibrary')?.replaceChildren();
}
export async function loadLibrary(){
  const root=document.getElementById('freeLibrary');
  if(!root)return;
  clearLibrary();
  const ticket=version;
  root.innerHTML='<h3>무료 요약 보관함</h3><p role="status">목록을 불러오고 있어요.</p>';
  try{
    const {data,error}=await supabase.rpc('free_library_v1');
    if(ticket!==version)return;
    if(error||!Array.isArray(data))throw Error();
    const items:Item[]=data.filter(r=>Date.parse(r.expires_at)>Date.now());
    if(!items.length){
      root.innerHTML='<h3>무료 요약 보관함</h3><p>열람 가능한 무료 요약이 없어요. 분석 후 24시간 동안 다시 볼 수 있습니다.</p>';
      return;
    }
    root.innerHTML='<h3>무료 요약 보관함</h3><p>분석 후 24시간 · 최근 50건 · 한국 시간</p>'+
      '<p role="status" data-count>비교할 후보지 두 곳을 선택하세요.</p><div data-comparison></div>'+
      items.map((r,i)=>'<div class="free-item"><a href="/?report='+encodeURIComponent(r.id)+'"><strong>'+name(r)+
        '</strong><span>'+detail(r)+' · '+when(r.created_at)+'</span><span>하루 필요 주문 '+amount(r.summary.daily,'건')+
        (r.summary.incomplete?' · 비용 일부 미입력':'')+'</span><span>'+when(r.expires_at)+' 만료</span><b>요약 열기 →</b></a>'+
        '<button type="button" aria-label="'+name(r)+' '+when(r.created_at)+' 비교" aria-pressed="false" data-pick="'+i+'">비교</button></div>').join('');
    const selected=new Set<number>();
    const buttons=root.querySelectorAll<HTMLButtonElement>('[data-pick]');
    buttons.forEach((btn,i)=>btn.onclick=()=>{
      if(items.some(r=>Date.parse(r.expires_at)<=Date.now())){void loadLibrary();return;}
      if(selected.has(i))selected.delete(i);
      else if(selected.size<2)selected.add(i);
      buttons.forEach((b,j)=>{
        b.disabled=selected.size===2&&!selected.has(j);
        b.setAttribute('aria-pressed',String(selected.has(j)));
        b.textContent=selected.has(j)?'비교 해제':'비교';
      });
      root.querySelector('[data-count]')!.textContent=['비교할 후보지 두 곳을 선택하세요.','한 곳을 더 선택하세요.','다른 곳을 보려면 비교를 해제하세요.'][selected.size];
      const result=root.querySelector<HTMLElement>('[data-comparison]')!;
      result.innerHTML=comparison(Array.from(selected,j=>items[j]));
      if(selected.size===2){
        result.tabIndex=-1;
        result.focus({preventScroll:true});
        result.scrollIntoView({block:'start'});
      }
    });
    expiry=window.setTimeout(loadLibrary,Math.min(...items.map(r=>Date.parse(r.expires_at)))-Date.now()+100);
  }catch{
    if(ticket!==version)return;
    root.innerHTML='<h3>무료 요약 보관함</h3><p role="status">무료 요약을 불러오지 못했어요.</p><button type="button">다시 시도</button>';
    root.querySelector('button')!.onclick=()=>void loadLibrary();
  }
}
