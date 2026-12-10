import { createReportHandler } from './handler.ts';

const env = (name: string) => Deno.env.get(name) ?? '';
const url = env('SUPABASE_URL');
const anon = env('SUPABASE_ANON_KEY');
const service = env('SUPABASE_SERVICE_ROLE_KEY');

Deno.serve(createReportHandler({
  async authenticate(authorization) {
    const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: authorization }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const user = await res.json();
    return user.is_anonymous === true ? null : user.id ?? null;
  },
  async rpc(args) {
    const res = await fetch(`${url}/rest/v1/rpc/report_access_v1`, { method: 'POST',
      headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args), signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('REPORT_DATABASE_UNAVAILABLE');
    return res.json();
  },
  async census(input, authorization) {
    const query = new URLSearchParams({ lat: String(input.location.lat), lng: String(input.location.lng), radius: String(input.radiusM) });
    const res = await fetch(`${url}/functions/v1/sgis-context-v2?${query}`, { headers: { apikey: anon, Authorization: authorization }, signal: AbortSignal.timeout(45000) });
    if (!res.ok) throw new Error('POPULATION_UNAVAILABLE');
    return res.json();
  },
}));
