import { expected, type Index } from './lookup.ts';

type Rpc=(name:string,payload:Record<string,unknown>)=>Promise<unknown>;
export async function readCache(keys:string[],rpc:Rpc):Promise<Index|null>{
  const obj=await rpc('reb_read',{p_release:expected,p_keys:keys});
  if(!obj||typeof obj!=='object')return null;
  const index:Index=new Map();
  for(const key of keys){
    if(!Object.hasOwn(obj,key))return null;
    const row=(obj as Record<string,unknown>)[key];
    if(row===null)continue;
    if(!Array.isArray(row)||row.length!==2||!Number.isSafeInteger(row[0])||row[0]<0||
       !Number.isSafeInteger(row[1])||row[1]<=0)return null;
    index.set(key,{id:row[0],homes:row[1]});
  }
  return index;
}
export async function fillCache(index:Index,rpc:Rpc){
  const shards:Record<string,Record<string,number[]>>={};
  for(const [key,value] of index){
    if(value) (shards[key.slice(0,2)]??={})[key]=[value.id,value.homes];
  }
  if(await rpc('reb_fill',{p_release:expected,p_shards:shards})!==true)throw Error('CACHE_WRITE');
}
