import { reconcile, type PaymentSettings, type ReportRpc } from './payment.ts';
import { isReportId, parseReportRequest, localEvidence, nearbyStores, prepareReportSnapshot } from './engine.generated.js';

export interface ReportDependencies {
  authenticate: (authorization: string) => Promise<string | null>;
  rpc: ReportRpc;
  payment?: PaymentSettings;
  request?: typeof fetch;
  stores?: (input: ReturnType<typeof parseReportRequest>) => ReturnType<typeof nearbyStores>;
  census: (input: ReturnType<typeof parseReportRequest>, authorization: string) => Promise<unknown>;
  enrich?: ReportRpc;
  advice?: (sector: string, report: any) => Promise<unknown>;
  question?: (facts: {sector: string; decision: string; population: string; competition: string}) => Promise<string | undefined>;
  now?: () => string;
}
const statusFor = (code: string) => ({ NOT_FOUND: 404, EXPIRED: 410, PAYMENT_UNVERIFIED: 503,
  NOT_READY: 409, SALES_DISABLED: 409, IDEMPOTENCY_CONFLICT: 409, ACCOUNT_INACTIVE: 403, RATE_LIMITED: 429, INVALID_INPUT: 400 }[code] ?? 500);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' };

export function createReportHandler(deps: ReportDependencies) {
  return async (req: Request): Promise<Response> => {
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return reply({ ok: false, code: 'METHOD_NOT_ALLOWED' }, 405);
    const authorization = req.headers.get('authorization') ?? '';
    if (!/^Bearer \S+$/i.test(authorization)) return reply({ ok: false, code: 'UNAUTHORIZED' }, 401);
    try {
      const userId = await deps.authenticate(authorization);
      if (!userId || !isReportId(userId)) return reply({ ok: false, code: 'UNAUTHORIZED' }, 401);
      // A bounded reader also limits chunked bodies without a Content-Length header.
      const reader = req.body?.getReader();
      if (!reader) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
      let size = 0, raw = ''; const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > 16_384) { await reader.cancel(); return reply({ ok: false, code: 'BODY_TOO_LARGE' }, 413); }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
      let body: any;
      try { body = JSON.parse(raw); } catch { return reply({ ok: false, code: 'INVALID_INPUT' }, 400); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
      let result: any;
      if (body.action === 'preview') {
        if (Object.keys(body).some(k => !['action', 'input'].includes(k))) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
        const input = parseReportRequest(body.input);
        const fingerprint = JSON.stringify({ ...input, requestId: undefined });
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fingerprint));
        const hash = [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, '0')).join('');
        const existing = await deps.rpc({ p_user_id: userId, p_action: 'resume', p_payload: { request_id: input.requestId, input_hash: hash } });
        if (existing.code !== 'NOT_FOUND') result = existing;
        else {
          const [census, stores] = await Promise.all([
            deps.census(input, authorization).catch(() => null),
            deps.stores?.(input).catch((error: unknown) => {
              // Never log the provider URL or exception; it may contain a key.
              console.warn(error instanceof Error && error.message === 'STORE_INVALID_PARAMETER'
                ? 'STORE_INVALID_PARAMETER' : 'STORE_LOOKUP_UNAVAILABLE');
              return undefined;
            }),
          ]);
          const snapshot = prepareReportSnapshot(input, census, deps.now?.() ?? new Date().toISOString(),
            localEvidence(census, input.radiusM, stores));
          result = await deps.rpc({ p_user_id: userId, p_action: 'stage', p_payload: {
            request_id: input.requestId, input_hash: hash, title: `[${input.industryName}] ${input.location.address}`,
            industry_code: input.industryCode, report: snapshot.report, preview: snapshot.preview,
            purchasable: snapshot.purchasable, blockers: snapshot.blockers,
          } });
        }
      } else if (body.action === 'get' || body.action === 'checkout') {
        if (!isReportId(body.reportId) || Object.keys(body).some(k => !['action', 'reportId'].includes(k))) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
        const target = { p_user_id: userId, p_report_id: body.reportId };
        if (body.action === 'checkout' && !deps.payment) return reply({ ok: false, code: 'SALES_DISABLED' }, 409);
        let pending = false;
        if (deps.payment) {
          const order = await deps.rpc({ ...target, p_action: 'verify' });
          if (!order.ok) return reply(order, statusFor(order.code));
          if (order.status === 'pending') {
            try {
              pending = await reconcile(deps.payment, deps.rpc, userId, body.reportId, order, deps.request) === 'pending';
            } catch { pending = true; }
          }
        }
        if (body.action === 'checkout' && pending) return reply({ ok: false, code: 'PAYMENT_UNVERIFIED' }, 503);
        result = await deps.rpc({ ...target, p_action: body.action });
        if (result.ok && body.action === 'checkout' && deps.payment) {
          return reply({ ...result, storeId: deps.payment.storeId, channelKey: deps.payment.channelKey });
        }
        if (pending && result.offer && !result.offer.purchased) {
          result.offer.available = false;
          result.offer.blockers = ['결제 확인 중입니다. 다시 결제하지 말고 잠시 후 열람 상태를 확인해 주세요.'];
        }
      } else if (body.action === 'orders' && Object.keys(body).length === 1) {
        result = await deps.rpc({ p_user_id: userId, p_action: 'orders' });
      } else if (body.action === 'list') {
        if (Object.keys(body).some(k => !['action', 'offset', 'limit'].includes(k))) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
        const offset = body.offset ?? 0, limit = body.limit ?? 100;
        if (!Number.isInteger(offset) || offset < 0 || offset > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 100) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
        result = await deps.rpc({ p_user_id: userId, p_action: 'list', p_payload: { offset, limit } });
      } else return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
      const paid = body.action === 'get' && result.report && result.offer?.orderStatus === 'paid' && !result.report.advice;
      const free = body.action === 'preview' && !result.preview?.aiQuestion;
      if (result.ok && result.preview && deps.enrich && ((free && deps.question) || (paid && deps.advice))) {
        const args = { p_user_id: userId, p_report_id: result.id, p_action: paid ? 'advice' : 'question' };
        try {
          if ((await deps.enrich(args)).claimed) {
            const preview = result.preview;
            const sector = ['베이커리','카페','치킨','미용','음식점','편의점','학원','세탁','약국','분식','한식','헬스'].find(s => String(preview.industry).includes(s)) ?? '일반 점포';
            const value = paid ? await deps.advice!(sector, result.report) : await deps.question!({
              sector, decision: preview.decision, population: preview.population.status, competition: preview.competition.status });
            if (value) result = await deps.enrich({...args, p_payload:value});
          }
        } catch { console.warn('Report enrichment unavailable'); }
        // Recheck ownership after waiting for the model, including cancellation during generation.
        if (paid) result = await deps.rpc({...args, p_action:'get'});
      }
      if (result.offer && !deps.payment && result.offer.available) {
        result.offer.available = false;
        result.offer.blockers = ['현재 결제 준비 중입니다.'];
      }
      return reply(result, result.ok ? 200 : statusFor(result.code));
    } catch (error) {
      return reply({ ok: false, code: error instanceof Error && error.message === 'INVALID_INPUT' ? 'INVALID_INPUT' : 'SERVICE_UNAVAILABLE' }, error instanceof Error && error.message === 'INVALID_INPUT' ? 400 : 503);
    }
  };
}
