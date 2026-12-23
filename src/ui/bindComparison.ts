import { bindFieldVisit } from './fieldVisit';
import { bindPdf } from './bindPdf';
import type { ConsultingAnalysis } from '../engine/consultingAnalysis';
import {getReportAccess,listPurchasedReports} from '../services/reportService';
import {compareSites} from './siteReview';

export function bindComparison(root:Element, current:ConsultingAnalysis,id:string,onPdf?:()=>void){
  bindPdf(root,current,onPdf);
  bindFieldVisit(root,id);
  const nav=root.querySelector<HTMLElement>('.report-jumps');
  if(nav) {
    const targets:Record<string,string> = {
      visit:'[data-contract-guide] details', lease:'[data-part="lease"]',
      profit:'[data-part="profit"]', market:'[data-part="market"]'
    };
    nav.querySelectorAll<HTMLButtonElement>('button[data-jump]').forEach(button=>{
      const target=root.querySelector<HTMLElement>(targets[button.dataset.jump!]);
      if(!target){button.hidden=true;return;}
      button.onclick=()=>{
        if(target instanceof HTMLDetailsElement) target.open=true;
        const heading=target.querySelector<HTMLElement>('h3,summary')??target;
        heading.tabIndex=-1;
        heading.focus({preventScroll:true});
        target.scrollIntoView({block:'start',behavior:'instant'});
      };
    });
  }
  const panel=root.querySelector('.site-compare');
  if(!panel) return;
  const button=panel.querySelector('button')!;
  const output=panel.querySelector<HTMLElement>('[role=status]')!;
  button.onclick=async()=>{
    button.disabled=true;
    output.textContent='보고서를 불러오는 중입니다.';
    try {
      const options=(await listPurchasedReports(true)).filter(item=>item.id!==id);
      if(!options.length){
        output.textContent='비교할 다른 구매 보고서가 없습니다.';
        return;
      }
      const menu=document.createElement('select');
      menu.setAttribute('aria-label','비교할 후보지');
      menu.add(new Option('후보지 B 선택',''));
      for(const item of options) menu.add(new Option(`${item.location} · ${item.business_type} · ${item.created_at.slice(0,10)}`,item.id));
      menu.onchange=async()=>{
        output.textContent='';
        if(!menu.value) return;
        menu.disabled=true;
        try{
          const access=await getReportAccess(menu.value);
          if(!access.offer.purchased||access.report?.version!==3) throw Error();
          output.innerHTML=compareSites(current,access.report);
        }catch{output.textContent='비교할 보고서의 열람 권한과 형식을 확인해 주세요.';}
        finally{menu.disabled=false;}
      };
      button.replaceWith(menu);
      output.textContent='';
      menu.focus();
    }catch{output.textContent='목록을 불러오지 못했습니다. 다시 시도해 주세요.';}
    finally{button.disabled=false;}
  };
}
