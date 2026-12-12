import { Webhook } from 'npm:@portone/server-sdk@0.20.4';
import { paymentSettings, reconcile, serverRpc } from '../report-access/payment.ts';

const env = (key: string) => Deno.env.get(key) ?? '';
const settings = paymentSettings(env);
const rpc = serverRpc(env);
Deno.serve(async req => {
  const respond = (status: number) => new Response(null, { status });
  if (req.method !== 'POST') return respond(405);
  if (!settings) return respond(503);
  let event;
  try {
    event = await Webhook.verify(settings.webhookSecret, await req.text(), Object.fromEntries(req.headers));
  } catch { return respond(401); }
  if (!('data' in event) || !event.data || !('paymentId' in event.data)) return respond(204);
  const paymentId = event.data.paymentId;
  if (typeof paymentId !== 'string' || !/^[0-9a-f]{32}$/.test(paymentId)) return respond(204);
  try {
    const order = await rpc({ p_user_id: null, p_action: 'lookup', p_payload: { paymentId } });
    if (!order.ok) return respond(order.code === 'NOT_FOUND' ? 204 : 503);
    const state = await reconcile(settings, rpc, order.userId, order.id, order);
    return respond(state === 'missing' || state === 'pending' ? 503 : 204);
  } catch { return respond(503); }
});
