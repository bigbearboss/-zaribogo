import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {build} from 'esbuild';

async function load(entry){
  const {outputFiles}=await build({entryPoints:[entry],write:false,platform:'node',format:'esm'});
  return import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
}
const [{aggregate,loadIndex,parsePairs},{apartmentKeys}]=await Promise.all([
  load('supabase/functions/household-totals/lookup.ts'),load('src/engine/apartmentIndex.ts')]);
const a='a'.repeat(64),b='b'.repeat(64);
const index=new Map([[a,{id:1,homes:500}],[b,{id:2,homes:350}]]);
assert.equal(aggregate(index,[[a],[a],[b]]).total,850);
assert.equal(aggregate(index,[[a,b]]).total,null);
assert.equal(aggregate(index,[]).matched,0);
assert.throws(()=>parsePairs([[a,'invalid']]));
assert.throws(()=>parsePairs(Array(46).fill([a])));
await assert.rejects(loadIndex(async()=>new Response('invalid')),/SOURCE_MISMATCH/);
console.log('6 household checks passed');
if(process.argv[2]){
  const data=await loadIndex(async()=>new Response(createReadStream(process.argv[2])));
  const samples=JSON.parse(await import('node:fs/promises').then(fs=>fs.readFile(process.argv[3],'utf8')));
  const pairs=parsePairs(await apartmentKeys(samples));
  console.log(aggregate(data,pairs));
  for(const [i,row] of samples.entries())assert.equal(aggregate(data,[pairs[i]]).total,row.expected);
}
