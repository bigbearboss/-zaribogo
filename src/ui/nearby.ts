import { transitHtml, visitPlan } from './transit';
import { recentTotals, apartmentKeys, type Place } from '../engine/apartmentIndex';
import { distanceMeters } from '../engine/poiQuery';

const lookupTotals=recentTotals(async keys=>{
  const {supabase}=await import('../services/supabase');
  const {data,error}=await supabase.functions.invoke('household-totals',{body:keys,signal:AbortSignal.timeout(40000)});
  if(error||!Number.isSafeInteger(data?.matched)||data.matched<0||data.matched>keys.length)throw Error();
  if(data.asOf!=='2026-08-31'||(data.matched>0&&(!Number.isSafeInteger(data.total)||data.total<=0)))throw Error();
  return data;
});

type Site = {lat:number;lng:number;radius:number;industryCode:string;industryName:string};

async function search(site:Site, keyword:string, category?:string) {
  const maps=window.kakao.maps;
  const places=new maps.services.Places();
  const options={location:new maps.LatLng(site.lat,site.lng),radius:site.radius,sort:maps.services.SortBy.DISTANCE,size:15};
  const found=new Map<string,Place>();
  for(let page=1;page<=3;page++) {
    const more=await new Promise<boolean>((resolve,reject)=>{
      const timer=setTimeout(()=>reject(new Error('MAP_TIMEOUT')),6000);
      const done=(rows:Place[],status:string,pagination:{hasNextPage:boolean})=>{
        clearTimeout(timer);
        if(status===maps.services.Status.ZERO_RESULT) return resolve(false);
        if(status!==maps.services.Status.OK) return reject(new Error('MAP_UNAVAILABLE'));
        for(const p of rows){
          const distance=distanceMeters(site.lat,site.lng,Number(p.y),Number(p.x));
          if(distance<=site.radius && p.id) found.set(p.id,{...p,distance:String(Math.round(distance))});
        }
        resolve(Boolean(pagination?.hasNextPage));
      };
      if(category) places.categorySearch(category,done,{...options,page});
      else places.keywordSearch(keyword,done,{...options,page});
    });
    if(!more) break;
  }
  return [...found.values()];
}

function line(parent:HTMLElement,tag:string,value:string) {
  const el=document.createElement(tag);
  el.textContent=value;
  parent.append(el);
  return el;
}

export function showNearby(panel:HTMLElement,site:Site,needShops:boolean,preview:import('../engine/reportPreview').FreeReportPreview) {
  const report=panel.querySelector<HTMLElement>('.consult-report');
  if(!report) return;
  const demand=report.querySelector<HTMLElement>('.demand');
  const section=document.createElement('section');
  section.className='consult-section live-nearby';
  (report.querySelector('.market-check') ?? report.querySelector('header'))?.after(section);
  line(section,'h3',`반경 ${site.radius}m · 지도에서 추가 확인`);
  const plan=line(section,'div','');

  let units:number|null=null;
  let stations:Place[]=[];
  const refresh=()=>{plan.innerHTML=visitPlan(units,preview.workplace?.workers,stations,
    preview.costsIncomplete?null:preview.dailyBreakEvenOrders);};
  refresh();
  const homes=line(section,'div','주변 아파트 확인 중…');
  void search(site,'아파트').then(rows=>{
    const complexes=rows.filter(p=>p.category_name?.split('>').pop()?.trim()==='아파트');
    homes.replaceChildren();
    if(!complexes.length){
      line(homes,'p','지도 검색에서 단지를 확인하지 못했습니다. 주거 수요가 없다는 뜻은 아닙니다.');
      return;
    }
    const details=line(homes,'details','');
    line(details,'summary','주변 아파트 후보 '+complexes.length+'곳 · 직선거리 보기');
    complexes.forEach(p=>line(details,'p',p.place_name+' · '+p.distance+'m'));
    const status=line(homes,'p','공동주택 세대수 확인 중… 기다리는 동안 아래에서 직접 입력할 수 있습니다.');
    void (async()=>{
      const keys=await apartmentKeys(complexes);
      if(!keys.length)throw Error();
      const data=await lookupTotals(keys);
      if(!report.isConnected)return;
      if(!data.matched){
        status.textContent='공동주택 자료와 일치한 단지가 없습니다. 세대수는 미확인입니다.';
        return;
      }
      if(data.total===null)return;
      units=data.total;
      refresh();
      status.textContent='한국부동산원 2026.08.31 기준 · 후보 '+complexes.length+'곳 중 중복을 제외한 '+data.matched+'개 단지, 총 '+data.total.toLocaleString('ko-KR')+'세대. 단지별 전체 세대수이며 실제 입주 가구나 반경 내 전체 가구와 다를 수 있습니다.';
      if(!demand?.querySelector('output'))return;
      const apply=document.createElement('button');
      apply.type='button';
      apply.textContent='확인된 단지 전체가 입주했다고 가정해 계산';
      apply.onclick=()=>{
        const active=!!demand.dataset.autoHomes;
        if(active)delete demand.dataset.autoHomes;
        else demand.dataset.autoHomes=String(data.total);
        demand.dispatchEvent(new Event('input',{bubbles:true}));
        demand.scrollIntoView({block:'center'});
      };
      const label=()=>{apply.textContent=demand.dataset.autoHomes?'단지 합계 적용 해제':'확인된 단지 전체가 입주했다고 가정해 계산';};
      demand.addEventListener('input',label);
      homes.append(apply);
    })().catch(()=>{status.textContent='자동 집계가 어려워 기존 가구 수 기준을 유지합니다.';});
    if(demand?.querySelector('[data-apt]')){
      const button=document.createElement('button');
      button.type='button';
      button.textContent='확인한 입주 세대수로 계산하기';
      button.onclick=()=>{
        const input=demand.querySelector<HTMLInputElement>('[data-apt]')!;
        const form=input.closest('details');
        if(form) form.open=true;
        input.scrollIntoView({block:'center'});
        input.focus({preventScroll:true});
      };
      homes.append(button);
    }
  }).catch(()=>{homes.textContent='지도에서 주변 단지를 확인하지 못했습니다.';});
  const rail=line(section,'div','가까운 역의 시간대별 하차 자료 확인 중…');
  void search(site,'지하철역','SW8').then(rows=>{
    stations=rows; refresh();
    rail.innerHTML=transitHtml(rows);
  }).catch(()=>{rail.textContent='주변 역 검색에 실패해 시간대별 하차 비교를 보류합니다.'});
  if(!needShops) return;
  const shops=line(section,'div','경쟁점 후보 확인 중…');
  const term:Record<string,string>={cafe:'카페',beauty:'미용실',convenience:'편의점',restaurant_korean:'한식',restaurant_western:'양식'};
  const keyword=term[site.industryCode] || site.industryName.replace(/^[^가-힣a-zA-Z0-9]+/,'').split(/[/(]/)[0].trim();
  const category=site.industryCode==='cafe'?'CE7':site.industryCode==='convenience'?'CS2':undefined;
  void search(site,keyword,category).then(rows=>{
    shops.replaceChildren();
    line(shops,'h4',`카카오맵 ‘${keyword}’ 검색 후보 · ${rows.length?rows.length+'곳 확인':'확인 보류'}`);
    for(const p of rows.slice(0,5)) line(shops,'p',p.place_name+' · '+p.distance+'m');
    line(shops,'small','거리순 최대 45건 중 가까운 5곳까지 표시합니다. 등록 경쟁점 전수나 영업 여부를 검증한 자료가 아닙니다.');
  }).catch(()=>{shops.textContent='카카오맵 경쟁점 후보를 확인하지 못했습니다.'});
}
