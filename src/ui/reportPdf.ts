import {operationsView} from './operations';
import {takeaways,sourceNote} from './reportTakeaways';
import {buildFreeReportPreview} from '../engine/reportPreview';
import {PDFDocument,StandardFonts,rgb,type PDFPage} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import type {ConsultingAnalysis as Report} from '../engine/consultingAnalysis';
import {contractPlan} from './contractReview';
import {quarterSummary} from './seoulMarket';
import {compareOutlet} from '../engine/outletComparison';

const ink=rgb(.14,.115,.14),muted=rgb(.37,.33,.36),pink=rgb(.80,0,.34),line=rgb(.89,.86,.88);
const number=(n:number|null|undefined,u='원')=>n==null?'미확인':n.toLocaleString('ko-KR')+u;
const balance=(n:number|null)=>n===null?'미확인':n===0?'손익분기':number(Math.abs(n))+(n<0?' 부족':' 남음');

export async function createReportPdf(r:Report,root:HTMLElement){
  const [res,heavy]=await Promise.all(['Regular','Bold'].map(weight=>fetch('/fonts/NanumGothic-'+weight+'.ttf')));
  if(!res.ok||!heavy.ok)throw Error('FONT');
  const doc=await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font=await doc.embedFont(await res.arrayBuffer(),{subset:true});
  // Subsetting this bold face drops Korean outlines in some PDF readers.
  const bold=await doc.embedFont(await heavy.arrayBuffer(),{subset:false});
  const brand=await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle('자리보고 | 계약 전 상권·손익 보고서');
  doc.setAuthor('ZARIBOGO');
  const glyphs=new Set(font.getCharacterSet());
  const clean=(s:string)=>Array.from(s.normalize('NFC').replace(/[−–—]/g,'-').replace(/[\t\r]/g,' ').replace(/[\uFE0F]/g,'')).map(c=>glyphs.has(c.codePointAt(0)!)?c:' ').join('').trim();
  const date=new Date(r.createdAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'});
  let page:PDFPage,y=0,section='';
  function start(name:string){
    section=name;
    page=doc.addPage([595,842]);
    page.drawText('Z A R I B O G O',{x:44,y:794,font:brand,size:13,color:ink});
    page.drawText('상권·손익 보고서    /    '+date,{x:390,y:794,font,size:10,color:muted});
    page.drawText(name.slice(0,2),{x:44,y:735,font:brand,size:28,color:pink});
    page.drawText(name.slice(5),{x:93,y:737,font:bold,size:23,color:ink});
    y=698;
  }
  const pale=rgb(1,.944,.97),fog=rgb(.96,.953,.96);
  function rect(x:number,top:number,width:number,height:number,color=ink){
    if(width>0)page.drawRectangle({x,y:top-height,width,height,color});
  }
  function label(text:string,x:number,at:number,size=11,color=ink,face=font,max=507,right=false){
    const value=clean(text);
    const scale=Math.min(size,max/Math.max(.01,face.widthOfTextAtSize(value,1)));
    page.drawText(value,{x:right?x-face.widthOfTextAtSize(value,scale):x,y:at,size:scale,font:face,color});
  }
  function ensure(space:number){if(y-space<65)start(section.replace(/ · 계속$/,'')+' · 계속');}
  function wrap(text:string,size:number,width:number,face=font){
    const lines:string[]=[];
    for(const part of text.split('\n')){
      let row='',w=0;
      for(const word of clean(part).split(/( +)/)){
        const tw=face.widthOfTextAtSize(word,size);
        if(w+tw>width&&row){lines.push(row.trim());row='';w=0;}
        if(!row&&!word.trim())continue;
        if(tw<=width){row+=word;w+=tw;continue;}
        for(const c of word){
          const cw=face.widthOfTextAtSize(c,size);
          if(w+cw>width){lines.push(row);row='';w=0;}
          row+=c;w+=cw;
        }
      }
      lines.push(row.trim());
    }
    return lines;
  }
  function paragraph(s:string,size=11,color=ink,x=44,width=507){
    const face=size>=12?bold:font;
    const lines=wrap(s,size,width,face);
    if(lines.length*size*1.55<590)ensure(lines.length*size*1.55);
    for(const row of lines){ensure(size*1.55);page.drawText(row,{x,y,size,font:face,color});y-=size*1.55;}
    y-=7;
  }
  function sub(s:string){ensure(84);y-=12;paragraph(s,15,ink);}
  function fact(label:string,val:string){
    const lines=wrap(val,11,300);
    ensure(18+lines.length*17);
    page.drawLine({start:{x:44,y:y+8},end:{x:551,y:y+8},color:line,thickness:.6});
    y-=10;page.drawText(label,{x:44,y,size:11,font,color:muted});
    for(const l of lines){page.drawText(l,{x:551-font.widthOfTextAtSize(l,11),y,size:11,font,color:ink});y-=17;}
    y-=5;
  }
  const f=r.economics,i=f.input,p=r.population,c=r.competition,plan=contractPlan(r);
  start('01   계약 전 판단');
  paragraph(r.address+'  /  '+r.industry+'  /  반경 '+r.radiusM+'m',11,muted);
  y-=10;
  const ops=operationsView(r.industry,f);
  paragraph(ops.constrained?'예시 운영 가정상 손익분기 도달 불가':r.decision,21,pink);
  ensure(118);
  const floor=f.missing.length?'비용 확인 필요':number(f.cashBreakEven);
  label('월 손익분기 매출',44,y-9,11,muted,bold);
  label('하루 최소 주문 수',347,y-9,11,muted,bold);
  label(floor,44,y-49,32,ink,bold,277);
  label(number(plan.orders,'건'),347,y-49,32,pink,bold,200);
  y-=88;
  const key=takeaways(r,ops.constrained);
  paragraph(sourceNote(buildFreeReportPreview(r)),10,muted);
  if(ops.constrained)paragraph('예시 운영 가정 · '+ops.verdict,11,ink);
  paragraph(key.action,12,ink);
  for(const [name,value] of key.rows)if(name!=='하루 손익분기 주문')fact(name,value);
  if(key.basis)paragraph(key.basis,10,muted);
  if(!ops.constrained)paragraph(r.summary.replace('목표 잉여금 ','생활비 외에 ').replace('까지 남기려면','을 더 남기려면'),11,muted);
  sub('먼저 확인할 위험');
  plan.risks.forEach((risk,k)=>{
    ensure(70);
    y-=6;
    page.drawCircle({x:57,y:y+3,size:13,color:pale});
    label(String(k+1),57-3.5,y-1,13,pink,brand);
    paragraph(risk.title,13,ink,85,466);
    paragraph(risk.detail,11,muted,85,466);
    y-=13;
  });
  const height=wrap(plan.offer,12,471,bold).length*18.6+66;
  ensure(height+45);
  rect(44,y+5,507,height,pale);
  label('월세 협상',62,y-18,12,pink,bold);
  y-=42;
  paragraph(plan.offer,12,ink,62,471);
  y-=25;
  paragraph(plan.basis,10,muted);
  start('02   매달 얼마나 남을까요?');
  paragraph('저장한 분석 조건 기준입니다. 화면에서 임시로 바꾼 모의 계산은 포함하지 않았습니다.',10,muted);
  fact('예상 월매출',number(i.expectedRevenue));
  fact('객단가 / 월 영업일',number(i.ticketPrice)+' / '+number(i.operatingDays,'일'));
  fact('월세 / 관리비',number(i.rent)+' / '+number(i.maintenance));
  fact('인건비 / 기타 고정비',number(i.labor)+' / '+number(i.otherFixed));
  fact('보험료 / 대표 생활비',number(i.insurance)+' / '+number(i.ownerPay));
  fact('대출 이자 / 원금 상환액',number(f.monthlyInterest)+' / '+number(i.loanAmount===0?0:i.loanPrincipal));
  fact('월 고정 지출 합계',number(f.fixedCashCosts));
  fact('매출 대비 변동비',i.variableCostRate==null?'미확인':number(i.variableCostRate*100,'%'));
  fact('운영 예비자금 / 권리금',number(i.availableCash)+' / '+number(i.premium));
  if(f.missing.length)paragraph('추가로 확인할 항목 · '+f.missing.join(', '));
  else{
    const cases=f.scenarios.map(s=>({label:s.label.replace('입력 매출','예상 매출').replace('−20%','20% 감소').replace('+20%','20% 증가'),sales:s.revenue,cash:s.cashAfterOwner}));
    if(f.variableCostUp5Cash!==null&&i.expectedRevenue!==null)
      cases.push({label:'변동비율 5%p 상승',sales:i.expectedRevenue,cash:f.variableCostUp5Cash});
    if(cases.length){
      ensure(93+cases.length*31);
      sub('매출과 원가가 달라질 때의 월 잔액');
      const scale=Math.max(1,...cases.map(item=>Math.abs(item.cash)));
      label('조건',44,y,10,muted);label('월매출',248,y,10,muted,font,95,true);
      label('0원',344,y,9,muted);label('지출 후 잔액',551,y,10,muted,font,95,true);
      y-=24;
      const zero=350;
      rect(zero-.4,y+15,.8,cases.length*31,line);
      for(const item of cases){
        const len=85*Math.abs(item.cash)/scale;
        const color=item.cash<0?pink:ink;
        label(item.label,44,y,10,ink,font,109);
        label(number(item.sales),248,y,10,ink,font,89,true);
        rect(item.cash<0?zero-len:zero,y+9,len,10,color);
        label(balance(item.cash),551,y,10,color,bold,108,true);
        y-=31;
      }
    }
    fact('목표 달성에 필요한 매출',number(f.targetRevenue)+' / 하루 '+number(f.dailyTargetOrders,'건'));
  }
  if(f.premiumPaybackMonths!==null&&i.premium>0)fact('권리금 회수 예상 기간',Math.ceil(f.premiumPaybackMonths)+'개월');
  y-=8;
  paragraph('대표 생활비와 대출 원금 상환을 포함한 현금 기준입니다. 회계상 영업이익과 다르며 세금과 초기 투자금 회수는 별도로 확인하세요.',10,muted);
  start('03   수요와 경쟁');
  fact('반경 내 추정 거주인구',p.radius?.status==='estimated'?number(p.radius.population,'명'):'추정 보류');
  fact('반경 내 추정 가구',p.radius?.status==='estimated'?number(p.radius.households,'가구'):'추정 보류');
  paragraph(p.source+' · '+number(p.referenceYear,'년')+' / 집계구 경계 '+number(p.radius?.boundaryYear,'년')+' · 실제 고객 수와 다릅니다.',10,muted);
  if(p.workplace)paragraph(p.workplace.areaName+' 전체 종사자 '+number(p.workplace.workers,'명')+' · '+p.workplace.year+'년');
  for(const v of p.changes??[])paragraph('행정동 '+v.metric+' · '+v.from+'년 '+number(v.before,'')+' → '+v.to+'년 '+number(v.after,''),10);
  const q=r.districtMarket;
  if(q){
    sub(q.sector+' 매출과 개폐업');
    const summary=quarterSummary(q,q.area);
    if(summary){
      ensure(114);
      const year=Math.floor(q.quarter/10);
      label(q.area+' · 서울시 상권분석서비스',44,y,10,muted);
      y-=25;
      const cols=[145,211,279,421,550];
      ['같은 분기 비교','개업','폐업','업종 추정매출','전년 동기 대비'].forEach((title,k)=>
        label(title,cols[k],y,10,muted,bold,k===3?130:96,true));
      y-=24;
      const change=q.prior[2]?(q.now[2]/q.prior[2]-1)*100:null;
      const rate=change===null?'산출 보류':change===0?'동일':Math.abs(change).toFixed(1)+'% '+(change>0?'증가':'감소');
      for(const [idx,row] of [q.prior,q.now].entries()){
        if(idx)rect(44,y+16,507,25,fog);
        [(year-1+idx)+'년 '+q.quarter%10+'분기',row[0]+'곳',row[1]+'곳',number(row[2]),idx?rate:'비교 기준'].forEach((v,k)=>
          label(v,cols[k],y,11,idx&&k===4?pink:ink,idx?bold:font,k===3?130:90,true));
        y-=26;
      }
      y-=4;
    }
    const comp=compareOutlet(q,f);
    if(comp){
      const rows:[string,number][]=[['점포당 월매출 참고값',comp.monthlyReference],['손익분기 월매출',f.cashBreakEven!]];
      if(i.expectedRevenue!==null)rows.push(['예상 월매출',i.expectedRevenue]);
      ensure(105+rows.length*28);
      const max=Math.max(1,...rows.map(row=>row[1]));
      label('월매출 비교',44,y,12,ink,bold);
      y-=26;
      for(const [idx,[name,n]] of rows.entries()){
        const color=idx===1?pink:ink;
        label(name,44,y,11,color,bold,122);
        rect(175,y+9,252,10,fog);
        rect(175,y+9,252*n/max,10,idx===0?muted:color);
        label(number(n),551,y,11,color,bold,115,true);
        y-=28;
      }
      if(comp.cashFloorGap!==0)paragraph('손익분기 매출이 참고값보다 '+number(Math.abs(comp.cashFloorGap))+(comp.cashFloorGap>0?' 높습니다.':' 낮습니다.'),12,pink);
      fact('참고값 수준의 월 잔액',balance(comp.cashAtReference));
      if(comp.extraOrders)paragraph('손익분기까지 참고값보다 하루 약 '+comp.extraOrders+'건이 더 필요합니다.');
      paragraph('분기 추정매출을 '+q.stores+'개 점포와 3개월로 나눈 값입니다. 개별 매장의 매출을 예측한 결과가 아닙니다.',10,muted);
    }
  }
  sub('주변 경쟁점 후보');
  paragraph(c.status==='available'?'반경 내 후보 '+number(c.count,'곳')+' · 거리순 최대 5곳을 표시합니다.':'경쟁점 수를 확인하지 못했습니다. 현장에서 직접 확인하세요.');
  for(const s of c.stores.slice(0,5))paragraph(s.distanceM+'m · '+s.name+' / '+s.category+' · '+(s.match==='category'?'업종 일치':'키워드 일치'),10);
  paragraph((c.datasets.join(', ')||'자료 출처 미확인')+' · 기준 시점 '+(c.referenceDate||c.referenceMonth||'미확인')+' · 직선거리 기준이며 실제 영업 여부는 확인이 필요합니다.',10,muted);
  if(r.advice){
    start('04   AI 계약 검토 메모');
    for(const [title,value] of [['우선 확인할 위험',r.advice.priority],['수요와 경쟁',r.advice.demand],['협상 조건',r.advice.negotiation],['계약 보류 기준',r.advice.stop]]){sub(title);paragraph(value,12);}
  }
  start((r.advice?'05':'04')+'   현장 확인 기록');
  const labels=[...root.querySelectorAll<HTMLLabelElement>('[data-contract-guide] label')];
  const done=labels.filter(l=>l.querySelector('input')?.checked).length;
  label('확인 완료   '+done+' / '+labels.length,44,y,13,pink,bold);
  if(labels.length)for(let k=0;k<labels.length;k++){
    const step=365/labels.length;
    rect(186+k*step,y+8,step-3,7,labels[k].querySelector('input')?.checked?pink:line);
  }
  y-=45;
  for(const item of labels){
    const checked=item.querySelector('input')?.checked;
    const task=item.querySelector('span')?.textContent||'';
    ensure(wrap(task,11,451).length*17.05+21);
    rect(44,y+14,43,21,checked?pink:fog);
    label(checked?'확인':'미확인',checked?56:51,y,10,checked?rgb(1,1,1):muted,bold);
    paragraph(task,11,ink,100,451);y-=13;
  }
  const measured=root.querySelector<HTMLInputElement>('[data-observed]');
  if(measured?.value&&measured.validity.valid)paragraph('현장 확인 · 하루 평균 주문 '+measured.valueAsNumber.toLocaleString('ko-KR')+'건');
  sub('현장 메모');
  paragraph(root.querySelector<HTMLTextAreaElement>('[data-contract-guide] textarea')?.value.trim()||'기록한 메모가 없습니다.');
  if(y>160){
    for(let h=y-8;h>152;h-=27)rect(44,h,507,.55,line);
    y=124;
  }
  paragraph('이 보고서는 입력 조건과 확인된 자료를 바탕으로 작성했습니다. 계약 전 실제 매출 전표, 관리비 명세와 계약서를 대조하세요.',10,muted);
  const pages=doc.getPages();
  pages.forEach((p,n)=>{
    p.drawText('ZARIBOGO.COM',{x:44,y:31,font:brand,size:9,color:muted});
    p.drawText(String(n+1).padStart(2,'0')+'   /   '+String(pages.length).padStart(2,'0'),{x:508,y:31,font:brand,size:10,color:pink});
  });
  return doc.save();
}
