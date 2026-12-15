export type Apartment = [lot: string, road: string, homes: number];
export type Place = { id:string; address_name:string; road_address_name:string; place_name:string; category_name:string; distance:string; x:string; y:string };

const regions = '서울 부산 대구 인천 광주 대전 울산 세종 경기 충북 충남 전남 경북 경남 제주 강원 전북'.split(' ');
export function province(address: string) {
  const token = address.trim().split(/\s+/)[0];
  const code = /^(경상|충청|전라)[남북]/.test(token) ? token[0]+token[2] : token.slice(0,2);
  return regions.includes(code) ? code : null;
}
const key = (s:string) => s.trim().replace(/\s+/g,' ');
const withoutRegion = (s:string) => key(s).split(' ').slice(1).join(' ');

async function lookupKey(address:string){
  const normalized=withoutRegion(address||'');
  if(!normalized) return '';
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(hash,0,12),n=>n.toString(16).padStart(2,'0')).join('');
}

export async function matchApartments(places:Place[], rows:Apartment[]) {
  const index = new Map<string,Apartment|null>();
  for (const row of rows) {
    for (const address of new Set(row.slice(0,2) as string[])) {
      if (!address) continue;
      const k=key(address);
      index.set(k,index.has(k) ? null : row);
    }
  }
  const matches = new Map<Apartment,{name:string;homes:number;distance:number}>();
  const pairs=await Promise.all(places.map(async p=>Promise.all([lookupKey(p.address_name),lookupKey(p.road_address_name)])));
  places.forEach((place,i)=>{
    const [a,b]=pairs[i];
    const lot=index.get(a),road=index.get(b);
    if(lot && road && lot!==road) return;
    const row=lot || road;
    if(row && !matches.has(row)) matches.set(row,{name:place.place_name||'주변 단지',homes:row[2],distance:Number(place.distance)});
  });
  return [...matches.values()];
}
