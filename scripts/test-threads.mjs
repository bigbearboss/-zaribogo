import assert from 'node:assert/strict';
import {createFunnel} from '../src/services/funnel.ts';

const state=new Map();
Object.defineProperty(globalThis,'sessionStorage',{value:{
  getItem:key=>state.get(key),setItem:(key,value)=>state.set(key,value)
},configurable:true});
const events=[];
let now=Date.parse('2026-12-31T14:59:59Z');
const flow=query=>createFunnel(async (name,args)=>events.push({name,...args}),new URLSearchParams(query),()=>now);
const cases=[
  ['','direct'],['naver','naver'],['google','google'],['instagram','social'],['facebook','social'],
  ['kakao','social'],['youtube','social'],['unknown','other'],['threads.net','other'],
  ['internal_qa','qa'],['threads&utm_medium=test','qa'],['threads&utm_medium=TEST','qa'],
  ['threads','threads'],['ThReAdS','threads']
];
for(const [source,channel] of cases){
  state.clear();
  events.length=0;
  flow('utm_source='+source+'&utm_campaign=private').start(false);
  const back=flow('');
  back.login();
  back.complete('fixture');
  back.complete('fixture');
  back.offer('fixture');
  await Promise.resolve();
  const steps=events.filter(x=>x.name==='funnel_step_v1');
  assert.deepEqual(steps.map(x=>x.p_step),['visit','start','signed','summary','offer']);
  assert.ok(steps.every(x=>x.p_channel===channel),source);
  assert.ok(!JSON.stringify([events,...state]).includes('private'));
  if(channel==='qa') assert.equal(events.length,5);
}
events.length=0;
flow('utm_source=google').visit();
await Promise.resolve();
assert.equal(events.length,0);
now+=1000;
flow('utm_source=google').visit();
await Promise.resolve();
assert.equal(events[0].p_channel,'google');
console.log(cases.length,'source cases, login return, deduplication, privacy and KST rollover passed');
