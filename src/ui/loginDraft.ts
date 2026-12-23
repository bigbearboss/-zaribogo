// Keep the financial inputs in the current tab, never in a redirect URL.
const key='zb.login-draft.v1';
type Draft={
  location:{lat:number;lng:number;placeName:string;address:string}|null;
  radius:number;sector:string;label:string;
};
const fields=()=>document.querySelectorAll<HTMLInputElement>('#analysisInputs input[type=number][id],#kakaoSearchInput,#sectorSearchInput');
const details=()=>document.querySelectorAll<HTMLDetailsElement>('#analysisInputs details');
export function clearDraft(){
  try { sessionStorage.removeItem(key); } catch { /* browser policy */ }
}
export function saveDraft(input:Draft){
  const values:Record<string,string>={},opened:boolean[]=[];
  fields().forEach(el=>values[el.id]=el.value);
  details().forEach(el=>opened.push(el.open));
  try{
    sessionStorage.setItem(key,JSON.stringify({...input,values,opened,time:Date.now()}));
    return true;
  }catch{return false;}
}
export function takeDraft():Draft|undefined{
  try{
    const raw=sessionStorage.getItem(key);
    if(!raw)return;
    clearDraft();
    const d=JSON.parse(raw),age=Date.now()-d.time,p=d.location;
    if(!(age>=0 && age<1200000)||!d.values||!Array.isArray(d.opened)||
      typeof d.label!=='string'||typeof d.sector!=='string'||!Number.isFinite(d.radius))return;
    if(p&&(!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||Math.abs(p.lat)>90||
      Math.abs(p.lng)>180||typeof p.address!=='string'||typeof p.placeName!=='string'))return;
    fields().forEach(el=>{if(typeof d.values[el.id]==='string')el.value=d.values[el.id];});
    details().forEach((el,i)=>el.open=d.opened[i]===true);
    return d;
  }catch{return;}
}
