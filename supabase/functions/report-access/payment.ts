export interface PaymentSettings {
  storeId: string;
  channelKey: string;
  secret: string;
  mode: string;
  webhookSecret: string;
}

export function paymentSettings(env: (key: string) => string): PaymentSettings | undefined {
  const settings = { storeId: env('REPORT_PORTONE_STORE_ID'), channelKey: env('REPORT_PORTONE_CHANNEL_KEY'),
    secret: env('REPORT_PORTONE_API_SECRET'), mode: env('REPORT_PORTONE_MODE'), webhookSecret: env('REPORT_PORTONE_WEBHOOK_SECRET') };
  if (settings.mode === 'TEST' && (!env('REPORT_TEST_PROJECT_URL') || env('REPORT_TEST_PROJECT_URL') !== env('SUPABASE_URL'))) return;
  if (Object.values(settings).every(Boolean) && ['TEST', 'LIVE'].includes(settings.mode)) return settings;
}

export interface ReportRpc {
  (args: { p_user_id: string | null; p_action: string; p_report_id?: string; p_payload?: unknown }): Promise<any>;
}
export function serverRpc(env: (key: string) => string, enrichment = false): ReportRpc {
  const service = env('SUPABASE_SERVICE_ROLE_KEY');
  return async args => {
    const res = await fetch(env('SUPABASE_URL') + '/rest/v1/rpc/' + (enrichment ? 'report_enrichment_v1' : 'report_access_v1'), { method: 'POST',
      headers: { apikey: service, Authorization: 'Bearer ' + service, 'Content-Type': 'application/json' },
      body: JSON.stringify(args), signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error('REPORT_DATABASE_UNAVAILABLE');
    return res.json();
  };
}

export async function reconcile(settings: PaymentSettings, rpc: ReportRpc, userId: string, reportId: string,
  order: { paymentId: string; amount: number }, request = fetch) {
  const url = new URL('https://api.portone.io/payments/' + encodeURIComponent(order.paymentId));
  url.searchParams.set('storeId', settings.storeId);
  const res = await request(url, { headers: { Authorization: 'PortOne ' + settings.secret }, signal: AbortSignal.timeout(10000) });
  if (res.status === 404) return 'missing';
  if (!res.ok) throw new Error('PAYMENT_UNVERIFIED');
  const payment = await res.json();
  if (payment.id !== order.paymentId || payment.storeId !== settings.storeId ||
      payment.channel?.key !== settings.channelKey || payment.channel?.type !== settings.mode ||
      payment.currency !== 'KRW' || payment.amount?.total !== order.amount) throw new Error('PAYMENT_UNVERIFIED');
  if (payment.status === 'FAILED' || payment.status === 'READY') return 'retry';
  const status = payment.status === 'PAID' && payment.amount.cancelled === 0 ? 'paid'
    : payment.status === 'CANCELLED' ? 'cancelled' : payment.status === 'PARTIAL_CANCELLED' ? 'partial' : null;
  if (!status) return 'pending';
  const result = await rpc({ p_user_id: userId, p_report_id: reportId, p_action: 'settle',
    p_payload: { paymentId: order.paymentId, amount: order.amount, status } });
  if (!result.ok) throw new Error('PAYMENT_UNVERIFIED');
  return result.status;
}
