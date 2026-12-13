import { fieldQuestion } from './question.ts';
import { serverRpc, paymentSettings } from './payment.ts';
import { createReportHandler } from './handler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';
const url = env('SUPABASE_URL');
const anon = env('SUPABASE_ANON_KEY');

Deno.serve(createReportHandler({
  async authenticate(authorization) {
    const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: authorization }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const user = await res.json();
    return user.is_anonymous === true ? null : user.id ?? null;
  },
  rpc: serverRpc(env),
  question: env('REPORT_AI_ENABLED') === 'true' && env('OPENAI_API_KEY')
    ? facts => fieldQuestion(env('OPENAI_API_KEY'), facts) : undefined,
  payment: paymentSettings(env),
  async census(input, authorization) {
    const query = new URLSearchParams({ lat: String(input.location.lat), lng: String(input.location.lng), radius: String(input.radiusM) });
    const res = await fetch(`${url}/functions/v1/sgis-context-v2?${query}`, { headers: { apikey: anon, Authorization: authorization }, signal: AbortSignal.timeout(45000) });
    if (!res.ok) throw new Error('POPULATION_UNAVAILABLE');
    return res.json();
  },
}));
