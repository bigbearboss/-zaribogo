import { aggregate,loadIndex,parsePairs } from './lookup.ts';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Cache-Control':'no-store'};
import {fillCache,readCache} from './cache.ts';
async function rpc(name:string,payload:Record<string,unknown>){
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const response=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/'+name,{
    method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(name==='reb_read'?2500:20000)});
  if(!response.ok)throw Error('CACHE_UNAVAILABLE');
  return response.json();
}
let cache:ReturnType<typeof loadIndex>|undefined;
Deno.serve(async req=>{
  if(req.method==='OPTIONS') return new Response('ok',{headers});
  const reply=(body:unknown,status=200)=>Response.json(body,{headers,status});
  if(req.method!=='POST'||Number(req.headers.get('content-length'))>8192)return reply({},400);
  let pairs:string[][];
  try{
    const raw=await req.text();
    if(raw.length>8192)return reply({},400);
    pairs=parsePairs(JSON.parse(raw));
  }catch{return reply({},400);}
  try{
    if(!cache){
      const hits=await readCache([...new Set(pairs.flat())],rpc).catch(()=>null);
      if(hits)return reply(aggregate(hits,pairs));
      cache??=loadIndex().then(index=>{
        EdgeRuntime.waitUntil(fillCache(index,rpc).catch(()=>console.warn('REB_CACHE_WRITE_FAILED')));
        return index;
      }).catch(err=>{cache=undefined;throw err;});
    }
    return reply(aggregate(await cache,pairs));
  }catch{return reply({error:'HOUSEHOLDS_UNAVAILABLE'},503);}
});
