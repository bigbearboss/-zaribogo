import { queryPois, type PoiRecord } from './poiQuery';
import type { CompetitionEvidence } from './analysisEvidence';
import type { ReportRequest } from './serverReport';

function parseStore(row: Record<string, unknown>): PoiRecord {
  const field = (key: string) => String(row[key] ?? '').trim();
  const lat = Number(field('lat')), lng = Number(field('lon'));
  if (!(lat >= 33 && lat <= 39.5 && lng >= 124 && lng <= 132) ||
      !field('bizesId') || !field('bizesNm') || !/^[A-Z]\d{5}$/.test(field('indsSclsCd'))) {
    throw new Error('INVALID_STORE_ROW');
  }
  const subCode = field('indsSclsCd');
  return { id: field('bizesId'), lat, lng, shopName: [field('bizesNm'),field('brchNm')].filter(Boolean).join(' '),
    address: field('rdnmAdr') || field('lnoAdr'), majorCode: subCode.slice(0,2), middleCode: subCode.slice(0,4),
    majorName: field('indsLclsNm'), middleName: field('indsMclsNm'), subCode, subName: field('indsSclsNm') };
}

async function fetchPage(url:URL,signal:AbortSignal,request:typeof fetch){
  for(let attempt=0;attempt<2;attempt++){
    try{
      const response=await request(url,{signal,redirect:'error'});
      if(response.ok) return await response.json();
      if(![408,502,503,504].includes(response.status)) break;
      await response.body?.cancel();
    }catch{
      if(signal.aborted) throw new Error('STORE_TIMEOUT');
    }
    if(!attempt) await new Promise(resolve=>setTimeout(resolve,300));
  }
  throw new Error('STORE_SERVICE_ERROR');
}

// Korea uses UTC+9 throughout the year. Compare calendar months, including across January.
function koreaMonthIndex(timestamp: number) {
  const local = new Date(timestamp + 9 * 60 * 60 * 1000);
  return local.getUTCFullYear() * 12 + local.getUTCMonth();
}

function monthIndex(month: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return NaN;
  return Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1;
}

export function recentStoreMonth(month: string | null | undefined, createdAt: string) {
  if (!month) return false;
  const age = koreaMonthIndex(Date.parse(createdAt)) - monthIndex(month);
  return age >= 0 && age <= 3;
}

// Fetch only coordinates. Partial pages, duplicates or malformed rows cannot establish a market count.
export async function nearbyStores(input: ReportRequest, key: string, asOf: string, request = fetch): Promise<CompetitionEvidence> {
  const {location: {lat,lng}, radiusM, industryCode} = input;
  const signal = AbortSignal.timeout(12000);
  const rows = new Map<string,PoiRecord>();
  const currentMonth=koreaMonthIndex(Date.now());
  let referenceMonth:string|null|undefined;
  let total: number | undefined;
  for (let page=1; page<=12; page++) {
    const url = new URL('https://apis.data.go.kr/B553077/api/open/sdsc2/storeListInRadius');
    url.search = new URLSearchParams({serviceKey:key, cx:String(lng), cy:String(lat), radius:String(radiusM),
      pageNo:String(page),numOfRows:'500',type:'json'}).toString();
    const data = await fetchPage(url,signal,request);
    const {header, body} = data?.response ?? data ?? {};
    const fault = data?.OpenAPI_ServiceResponse?.cmmMsgHeader;
    const code = String(fault?.returnReasonCode ?? header?.resultCode);
    if (code === '10') throw new Error('STORE_INVALID_PARAMETER');
    if (fault) throw new Error('STORE_GATEWAY_ERROR');
    const count = String(body?.totalCount);
    const raw = body?.items?.item ?? body?.items;
    const items = count==='0' && (raw===null||raw==='') ? [] : raw;
    if (!['00','0','0000'].includes(String(header?.resultCode)) || !/^\d+$/.test(count)
        || !Array.isArray(items) || (total !== undefined && Number(count)!==total)
        || (body.pageNo != null && Number(body.pageNo)!==page)) throw new Error('INVALID_STORE_PAGE');
    const months=new Set<string>();
    for(const rawMonth of [header?.stdrYm,body.stdrYm,...items.map((item:any)=>item?.stdrYm)]){
      if(rawMonth==null) continue;
      if(typeof rawMonth !== 'string' && typeof rawMonth !== 'number') throw Error('INVALID_STORE_MONTH');
      if(String(rawMonth).trim()==='') continue;
      const month=String(rawMonth).trim().replace(/^(\d{4})[-.]?(\d{2})$/,'$1-$2');
      if(!(monthIndex(month) <= currentMonth)) throw Error('INVALID_STORE_MONTH');
      months.add(month);
    }
    const pageMonth=months.values().next().value??null;
    // A month on one store cannot date other rows without a page-wide declaration.
    if (pageMonth && ![header?.stdrYm, body.stdrYm].some(v => String(v ?? '').trim())
      && items.some((item: any) => !String(item?.stdrYm ?? '').trim())) throw Error('INCOMPLETE_STORE_MONTH');
    if(months.size>1 || (referenceMonth!==undefined && pageMonth!==referenceMonth)) throw Error('MIXED_STORE_MONTHS');
    referenceMonth=pageMonth;
    total = Number(count);
    for (const item of items) {
      const row = parseStore(item);
      if (rows.has(row.id)) throw new Error('DUPLICATE_STORE_PAGE');
      rows.set(row.id,row);
    }
    if (rows.size===total) break;
    if (!items.length || rows.size>total) throw new Error('INCOMPLETE_STORES');
  }
  if (rows.size!==total) throw new Error('INCOMPLETE_STORES');
  const result = queryPois([...rows.values()],lat,lng,radiusM,industryCode);
  if (total && !result.poiTotalCount) throw new Error('STORE_SCOPE_MISMATCH');
  // The API retrieval timestamp is not the survey date.
  const referenceDate = /^\d{4}-\d\d-\d\d$/.test(asOf) && Number.isFinite(Date.parse(asOf))
    && new Date(asOf).toISOString().startsWith(asOf) && Date.parse(asOf)<=Date.now() ? asOf : null;
  if(referenceDate && referenceMonth && !referenceDate.startsWith(referenceMonth)) throw Error('MIXED_STORE_MONTHS');
  return {referenceMonth,status:result.supported?'available':'unsupported', radiusM, totalStores:result.poiTotalCount,
    count:result.supported?result.competitorsCount:null, stores:result.stores,
    datasets:['소상공인시장진흥공단 상가(상권)정보'], referenceDate,
    limitations:['직선거리 기준 업종·상호 일치 후보이며 실제 영업과 매출은 현장 확인이 필요합니다.',
      ...(!referenceDate?[referenceMonth?'공급 기관이 기준월까지만 제공했습니다.':'원자료 기준 시점 미확인']:[])]};
}
