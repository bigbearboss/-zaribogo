import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec('create schema report_private;create role anon;create role authenticated;create role service_role;');
await db.exec(readFileSync('supabase/migrations/20261216000100_reb_cache.sql','utf8'));
const hash='a'.repeat(64);
const read=async()=> (await db.query('select public.reb_read($1,$2) as v',[hash,['aa0','bb1']])).rows[0].v;
assert.equal(await read(),null);
for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 await assert.rejects(read(),/permission denied/);
 await assert.rejects(db.query("select public.reb_fill($1,'{}')",[hash]),/permission denied/);
 await db.exec('reset role');
}
await db.exec('set role service_role');
const fill=async x=>db.query('select public.reb_fill($1,$2)',[hash,JSON.stringify(x)]);
await assert.rejects(fill({}),/Incomplete/);
const shards=Object.fromEntries(Array.from({length:256},(_,i)=>[i.toString(16).padStart(2,'0'),{}]));
shards.aa.aa0=[1,100];
await fill(shards);
shards.aa.aa0=[1,999];
await fill(shards);
assert.deepEqual(await read(),{aa0:[1,100],bb1:null});
console.log('cache access, completeness, immutable release and misses PASS');
await db.close();
