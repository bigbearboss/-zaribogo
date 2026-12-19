import { DataSource } from './dataMergeRules';
import type { PublicDataResult } from './types';

export interface RadiusPopulationEvidence {
  status: 'estimated' | 'partial' | 'unavailable';
  population: number | null;
  households: number | null;
  knownPopulationEstimate: number | null;
  knownHouseholdEstimate: number | null;
  cellCount: number;
  knownPopulationCells: number;
  boundaryCoverage: number | null;
  populationAreaCoverage: number | null;
  boundaryYear: number | null;
  spatialBounds: { minimum: number; maximum: number } | null;
  note: string;
}

export interface Workplace { year:number; areaName:string; workers:number }
function verifiedWorkplace(response:any):Workplace|undefined {
  const w=response?.workplace;
  const workers=censusNumber(w?.workers);
  if(!w || !w.admCode || w.admCode!==response?.regionMeta?.adm_cd ||
    typeof w.areaName!=='string'||!w.areaName.trim()||!Number.isInteger(w.year)||w.year<2015||
    w.year>new Date().getUTCFullYear()||workers===null||!Number.isSafeInteger(workers)) return;
  return {areaName:w.areaName,year:w.year,workers};
}
export interface Change {
  metric:'인구'|'가구'|'종사자'; from:number; to:number; before:number; after:number;
}
function districtChanges(response:any):Change[] {
  const changes:Change[]=[];
  const code=response?.regionMeta?.adm_cd;
  if(!code) return changes;
  function add(metric:Change['metric'],from:number,to:number,a:unknown,b:unknown){
    const before=censusNumber(a),after=censusNumber(b);
    if(before===null||after===null||!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||
       !Number.isInteger(from)||from<2015||!Number.isInteger(to)||to>new Date().getUTCFullYear()||
       ![1,3].includes(to-from)||changes.some(v=>v.metric===metric&&v.from===from)) return;
    changes.push({metric,from,to,before,after});
  }
  const p=response.population;
  if(p?.adm_cd===code && p.year===response.referenceYear && p.adm_nm && Array.isArray(response.history)){
    for(const h of response.history){
      if(h?.adm_cd!==code || h.adm_nm!==p.adm_nm) continue;
      add('인구',h.year,p.year,h.tot_ppltn,p.tot_ppltn);
      add('가구',h.year,p.year,h.tot_family,p.tot_family);
    }
  }
  const w=verifiedWorkplace(response),past=response.pastWorkers;
  if(w&&past?.admCode===code&&past.areaName===w.areaName&&w.year-past.year===3)
    add('종사자',past.year,w.year,past.workers,w.workers);
  return changes;
}
export interface PopulationEvidence {
  changes?:Change[];
  workplace?:Workplace;
  status: 'available' | 'unavailable';
  population: number | null;
  households: number | null;
  areaName: string;
  areaCode: string;
  geography: 'administrative_dong';
  referenceYear: number | null;
  source: string;
  note: string;
  radius?: RadiusPopulationEvidence;
}

export interface CompetitorStore {
  id: string;
  name: string;
  category: string;
  address: string;
  distanceM: number;
  match: 'category' | 'keyword';
}

export interface CompetitionEvidence {
  status: 'available' | 'unavailable' | 'unsupported';
  count: number | null;
  totalStores: number | null;
  stores: CompetitorStore[];
  radiusM: number;
  datasets: string[];
  referenceMonth?: string | null;
  referenceDate: string | null;
  limitations: string[];
}

/** Suppressed, empty and malformed census values are unknown, never zero. */
export function censusNumber(value: unknown): number | null {
  if (value == null || String(value).trim() === '') return null;
  const text = String(value).trim().replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function populationEvidence(response: any, expectedRadiusM?: number): PopulationEvidence {
  const row = response?.population;
  const population = censusNumber(row?.tot_ppltn);
  // SGIS tot_family = households; tot_house = dwellings, not households.
  const households = censusNumber(row?.tot_family);
  const suppliedYear = censusNumber(row?.year ?? response?.referenceYear);
  return {
    changes: districtChanges(response),
    workplace: verifiedWorkplace(response),
    status: population !== null || households !== null ? 'available' : 'unavailable',
    population, households,
    areaName: row?.adm_nm || [response?.regionMeta?.sgg_nm, response?.regionMeta?.emdong_nm].filter(Boolean).join(' ') || '행정동 미확인',
    areaCode: row?.adm_cd || response?.regionMeta?.adm_cd || response?.regionMeta?.adm_cd_7 || '',
    geography: 'administrative_dong',
    // The deployed legacy sgis-regiontotal endpoint explicitly requests 2020.
    referenceYear: suppliedYear ?? (row && response?.schemaVersion !== 2 ? 2020 : null),
    source: 'SGIS 인구주택총조사',
    note: '행정동 전체 통계입니다. 선택 반경의 거주인구·가구 수가 아니며, 이후 입주한 아파트와 현재 유동·소비 수요를 보여주지 않습니다.',
    radius: radiusPopulationEvidence(response?.radiusPopulation, expectedRadiusM),
  };
}

function radiusPopulationEvidence(value: any, expectedRadiusM?: number): RadiusPopulationEvidence {
  const validScope = value && (expectedRadiusM === undefined || value.radiusM === expectedRadiusM);
  const cellCount = censusNumber(value?.cellCount) ?? 0, known = censusNumber(value?.knownPopulationCells) ?? 0;
  const boundaryCoverage = censusNumber(value?.boundaryCoverage);
  const complete = validScope && value?.status === 'estimated' && cellCount > 0 && known === cellCount && boundaryCoverage !== null && boundaryCoverage >= 0.99;
  const population = complete ? censusNumber(value?.population) : null;
  const status = population !== null ? 'estimated' : validScope && value?.status === 'partial' ? 'partial' : 'unavailable';
  const minimum = censusNumber(value?.spatialBounds?.minimum), maximum = censusNumber(value?.spatialBounds?.maximum);
  return {
    status, population, households: complete ? censusNumber(value?.households) : null,
    knownPopulationEstimate: validScope ? censusNumber(value?.knownPopulationEstimate) : null,
    knownHouseholdEstimate: validScope ? censusNumber(value?.knownHouseholdEstimate) : null,
    cellCount: validScope ? cellCount : 0, knownPopulationCells: validScope ? known : 0,
    boundaryCoverage: validScope ? boundaryCoverage : null, populationAreaCoverage: validScope ? censusNumber(value?.populationAreaCoverage) : null,
    boundaryYear: validScope ? censusNumber(value?.boundaryYear) : null,
    spatialBounds: complete && minimum !== null && maximum !== null ? { minimum, maximum } : null,
    note: validScope && value.note ? String(value.note) : '선택 반경과 일치하는 집계구 인구 자료를 확보하지 못했습니다.',
  };
}

export function emptyPublicData(radiusM: number): PublicDataResult {
  return {
    radiusM, competitorsCount: 0, poiTotalCount: 0, diversityIndex: 0,
    households: 0, population: 0, ageShare20_39: 0, volatilityProxy: 0,
    _sources: Object.fromEntries(['competitorsCount', 'poiTotalCount', 'diversityIndex', 'households', 'population', 'ageShare20_39', 'volatilityProxy', 'districtPoiCount'].map(key => [key, DataSource.UNAVAILABLE])),
    populationEvidence: populationEvidence(null),
    competitionEvidence: {
      status: 'unavailable', count: null, totalStores: null, stores: [], radiusM,
      datasets: [], referenceDate: null,
      limitations: ['경쟁점 자료를 불러오지 못했습니다. 미확인은 경쟁점 0개를 뜻하지 않습니다.'],
    },
  };
}
