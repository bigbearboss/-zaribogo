import type { ConsultingAnalysis as Report } from '../engine/consultingAnalysis';
import { escapeReportText as e } from './reportFormat';

const fmt=(n:number|null,unit='원')=>n===null?'미확인':n.toLocaleString('ko-KR')+unit;
const fact=(label:string,value:string)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
export function trends(p:Report['population']){
  const values=p.changes??[];
  const rows=values.map(({metric,before,after,from,to})=>{
    const unit=metric==='가구'?'가구':'명';
    const delta=after-before;
    const rate=before?' · '+(delta>0?'+':'')+(100*delta/before).toFixed(1)+'%':'';
    return fact(`${metric} · ${from}→${to}년`,fmt(before,unit)+' → '+fmt(after,unit)+rate);
  });
  const recent=values.filter(v=>v.to-v.from===3);
  const signs=new Set(recent.map(v=>Math.sign(v.after-v.before)));
  const direction=signs.size>1?'지표별 방향이 다릅니다. 주거 고객과 직장인 고객을 나눠 방문 시간을 확인하세요.':
    recent.length>=2&&signs.has(1)?'비교 가능한 3년 지표가 모두 늘었습니다. 신규 수요가 이 점포 앞을 지나는지 확인하세요.':
    recent.length>=2&&signs.has(-1)?'비교 가능한 3년 지표가 모두 줄었습니다. 기존 단골 없이 필요한 주문을 확보할 수 있는지 점검하세요.':
    '여러 지표가 같은 방향으로 움직였는지 판단하기 어렵습니다.';
  return `<section class="consult-section"><h3>동네의 수요 기반은 어떻게 바뀌었나요?</h3>
    <p>${e(p.areaName)} 행정동 전체 · SGIS 인구주택총조사 및 전국사업체조사</p>
    ${rows.length?`<dl class="lease-facts">${rows.join('')}</dl><p>${direction}</p>`:'<p>같은 행정동의 과거 통계가 확인되지 않아 추세 판단을 보류합니다.</p>'}
    <small>행정구역 경계가 바뀌면 수치에 영향을 줄 수 있습니다. 점포 반경의 유동인구나 매출 증감은 별도 확인이 필요합니다.</small></section>`;
}

export function compareSites(a:Report,b:Report){
  const x=a.economics,y=b.economics;
  const same=a.industry===b.industry && a.radiusM===b.radiusM;
  const pop=same && a.population.referenceYear && a.population.referenceYear===b.population.referenceYear &&
    a.population.radius?.status==='estimated' && b.population.radius?.status==='estimated' &&
    a.population.radius.boundaryYear && a.population.radius.boundaryYear===b.population.radius.boundaryYear;
  const ca=a.competition,cb=b.competition;
  const periodA=ca.referenceDate||ca.referenceMonth;
  const periodB=cb.referenceDate||cb.referenceMonth;
  const stores=same&&ca.status==='available'&&cb.status==='available'&&periodA&&periodA===periodB&&
    ca.datasets.length&&[...ca.datasets].sort().join('|')===[...cb.datasets].sort().join('|');
  const row=(label:string,l:number|null,r:number|null,u='원')=>fact(label,'A '+fmt(l,u)+' · B '+fmt(r,u));
  const valid=!x.missing.length&&!y.missing.length&&x.cashBreakEven!==null&&y.cashBreakEven!==null;
  const diff=valid?x.cashBreakEven!-y.cashBreakEven!:null;
  const message=diff===null?'비용 입력이 부족해 손익분기 비교를 보류합니다.':diff===0?'두 후보지의 현금 손익분기 매출이 같습니다.':
    `${diff>0?'B':'A'}의 월 현금 손익분기 매출이 ${fmt(Math.abs(diff))} 낮습니다.`;
  const common=x.input.expectedRevenue!==null&&x.input.expectedRevenue===y.input.expectedRevenue;
  return `<p>A · ${e(a.address)} · ${e(a.industry)} ${a.radiusM}m<br>B · ${e(b.address)} · ${e(b.industry)} ${b.radiusM}m</p>
    <strong>${message}</strong><dl class="lease-facts">
    ${row('월세',x.input.rent,y.input.rent)}${row('가정한 월매출',x.input.expectedRevenue,y.input.expectedRevenue)}
    ${valid?row('현금 손익분기 매출',x.cashBreakEven,y.cashBreakEven):''}
    ${valid&&common?row('매출 20% 감소 시 월 잔액',x.revenueDown20Cash,y.revenueDown20Cash):''}
    ${pop?row('반경 거주인구 추정',a.population.radius!.population,b.population.radius!.population,'명'):''}
    ${stores?row('경쟁 후보',ca.count,cb.count,'곳'):''}</dl>
    <p>${common?'':'예상 매출 조건이 달라 매출 하락 시 잔액 비교를 제외했습니다. '}${pop&&stores?'':'업종·반경·기준 시점 또는 출처가 다르거나 불명확한 상권 지표는 제외했습니다. '}</p>
    <small>각 보고서에 저장된 비용과 매출 가정 기준입니다. 낮은 손익분기 매출만으로 입지 우열을 정할 수 없습니다.</small>`;
}

export const comparePanel='<section class="consult-section site-compare"><h3>다른 후보지와 비교하기</h3><button type="button">구매한 보고서에서 선택</button><div role="status"></div></section>';
