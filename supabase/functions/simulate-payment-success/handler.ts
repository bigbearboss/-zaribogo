/** Production must never mint credits from a caller-supplied mock payment. */
export function retiredPaymentSimulation(req: Request): Response {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  return new Response(JSON.stringify({ success: false, code: 'PAYMENT_SIMULATION_DISABLED',
    error: '운영 환경에서는 모의 결제로 크레딧을 지급할 수 없습니다.' }), { status: 410, headers });
}
