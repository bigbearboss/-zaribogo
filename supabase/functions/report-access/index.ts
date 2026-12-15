import { nearbyStores } from './engine.generated.js';
import { consult } from './advice.ts';
import { fieldQuestion } from './question.ts';
import { serverRpc, paymentSettings } from './payment.ts';
import { createReportHandler } from './handler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';
const url = env('SUPABASE_URL');
const anon = env('SUPABASE_ANON_KEY');

const key = env('REPORT_AI_ENABLED') === 'false' ? '' : env('OPENAI_API_KEY');
Deno.serve(createReportHandler({
  async authenticate(authorization) {
    const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: authorization }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const user = await res.json();
    return user.is_anonymous === true ? null : user.id ?? null;
  },
  rpc: serverRpc(env),
  enrich: serverRpc(env, true),
  advice: key ? (sector, report) => consult(key, sector, report) : undefined,
  question: key
    ? facts => fieldQuestion(env('OPENAI_API_KEY'), facts) : undefined,
  payment: paymentSettings(env),
  stores: env('SEMAS_SERVICE_KEY') ? input => nearbyStores(input, env('SEMAS_SERVICE_KEY'), env('SEMAS_REFERENCE_DATE')) : undefined,
  async census(input, authorization) {
    const query = new URLSearchParams({ lat: String(input.location.lat), lng: String(input.location.lng), radius: String(input.radiusM) });
    const res = await fetch(`${url}/functions/v1/sgis-context-v2?${query}`, { headers: { apikey: anon, Authorization: authorization }, signal: AbortSignal.timeout(45000) });
    if (!res.ok) throw new Error('POPULATION_UNAVAILABLE');
    return res.json();
  },
}));
