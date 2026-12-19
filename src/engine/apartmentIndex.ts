export type Place = { id:string; address_name:string; road_address_name:string; place_name:string; category_name:string; distance:string; x:string; y:string };

const regions = '서울 부산 대구 인천 광주 대전 울산 세종 경기 충북 충남 전남 경북 경남 제주 강원 전북'.split(' ');
export function province(address: string) {
  const token = address.trim().split(/\s+/)[0];
  const code = /^(경상|충청|전라)[남북]/.test(token) ? token[0]+token[2] : token.slice(0,2);
  return regions.includes(code) ? code : null;
}
const key = (s:string) => s.trim().replace(/\s+/g,' ');
const withoutRegion = (s:string) => key(s).split(' ').slice(1).join(' ');


export async function apartmentKeys(places:Place[]){
  return Promise.all(places.map(async place=>{
    const addresses=[place.address_name,place.road_address_name].filter(Boolean);
    const keys=await Promise.all(addresses.map(async address=>{
      const code=province(address);
      if(!code||!withoutRegion(address))return '';
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code+' '+withoutRegion(address)));
      return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    }));
    return keys.filter(Boolean);
  })).then(rows=>rows.filter(row=>row.length));
}

type Totals={matched:number;total:number|null;asOf:string};
export function recentTotals(fetcher:(keys:string[][])=>Promise<Totals>){
  // One recent request only. Neither keys nor results go to persistent browser storage.
  let last:{key:string;expires:number;task:Promise<Totals>}|undefined;
  return (keys:string[][])=>{
    const key=JSON.stringify(keys.map(pair=>[...pair].sort().join(':')).sort());
    if(last?.key===key && last.expires>Date.now())return last.task;
    const task=fetcher(keys).catch(error=>{
      if(last?.task===task)last=undefined;
      throw error;
    });
    last={key,expires:Date.now()+300000,task};
    return task;
  };
}
