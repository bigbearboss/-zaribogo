// Public REB release 15106861. No address list is shipped with the app.
import { createHash } from 'node:crypto';
const source='https://www.data.go.kr/cmm/cmm/fileDownload.do?atchFileId=FILE_000000007644006&fileDetailSn=1';
export const expected='87272863d9c2edcd69d1a5319eb5755c288f13e8d0525dafb92c10a54c3cb00d';
const bytes=40085190;
type Site={id:number;homes:number};
export type Index=Map<string,Site|null>;
const key=(address:string)=>createHash('sha256').update(address.trim().replace(/\s+/g,' ')).digest('hex');
function add(line:string,index:Index,id:number){
  const row=line.includes('"')?line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(s=>s.replace(/^"|"$/g,'').replace(/""/g,'"')):line.split(',');
  if(row.length!==11 || row[6]!=='1'||!/^\d+$/.test(row[8])||Number(row[8])<=0)return false;
  const [region,...parts]=row[2].trim().split(/\s+/);
  if(parts.length<2)return false;
  const province=/^(경상|충청|전라)[남북]/.test(region)?region[0]+region[2]:region.slice(0,2);
  const area=province==='세종'?[]:parts.slice(0,parts[0].endsWith('시')&&parts[1].endsWith('구')?2:1);
  const site={id,homes:Number(row[8])};
  const addresses=[parts.join(' ')];
  if(row[10].trim()) addresses.push([...area,row[10].trim()].join(' '));
  for(const address of new Set(addresses)){
    if(address.includes('�'))continue;
    const hash=key(province+' '+address);
    index.set(hash,index.has(hash)?null:site);
  }
  return true;
}
export async function loadIndex(request=fetch){
  const res=await request(source,{signal:AbortSignal.timeout(35000),redirect:'error'});
  if(!res.ok||!res.body) throw Error('SOURCE_UNAVAILABLE');
  const reader=res.body.getReader(), decoder=new TextDecoder('euc-kr');
  const hash=createHash('sha256'),index:Index=new Map();
  let size=0,rest='',count=0;
  while(true){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>bytes){await reader.cancel();throw Error('SOURCE_SIZE');}
    hash.update(value);
    const lines=(rest+decoder.decode(value,{stream:true})).split(/\r?\n/);
    rest=lines.pop()!;
    for(const line of lines) if(add(line,index,count))count++;
  }
  if(add(rest+decoder.decode(),index,count))count++;
  if(size!==bytes||hash.digest('hex')!==expected||count!==46385)throw Error('SOURCE_MISMATCH');
  return index;
}

export function parsePairs(input:unknown):string[][]{
  if(!Array.isArray(input)||!input.length||input.length>45||
    !input.every(row=>Array.isArray(row)&&row.length>0&&row.length<=2&&row.every(k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k))))
    throw Error('INVALID_REQUEST');
  return input;
}
export function aggregate(index:Index,pairs:string[][]){
  const seen=new Set<number>();
  let total=0;
  for(const pair of pairs){
    const [a,b]=pair.map(k=>index.get(k));
    if(a&&b&&a.id!==b.id)continue;
    const site=a||b;
    if(!site||seen.has(site.id))continue;
    seen.add(site.id);
    total+=site.homes;
  }
  return {matched:seen.size,total:seen.size?total:null,asOf:'2026-08-31'};
}
