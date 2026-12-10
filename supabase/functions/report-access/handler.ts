import { isReportId, parseReportRequest, prepareReportSnapshot } from './engine.generated.js';

export interface ReportDependencies {
  authenticate: (authorization: string) => Promise<string | null>;
  rpc: (args: { p_user_id: string; p_action: string; p_report_id?: string; p_payload?: unknown }) => Promise<any>;
  census: (input: ReturnType<typeof parseReportRequest>, authorization: string) => Promise<unknown>;
  now?: () => string;
}
const statusFor = (code: string) => ({ NOT_FOUND: 404, EXPIRED: 410, INSUFFICIENT_CREDITS: 402,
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
          let census: unknown = null;
          try { census = await deps.census(input, authorization); } catch { /* Missing is explicitly shown; no fallback population. */ }
          const snapshot = prepareReportSnapshot(input, census, deps.now?.() ?? new Date().toISOString());
          result = await deps.rpc({ p_user_id: userId, p_action: 'stage', p_payload: {
            request_id: input.requestId, input_hash: hash, title: `[${input.industryName}] ${input.location.address}`,
            industry_code: input.industryCode, report: snapshot.report, preview: snapshot.preview,
            purchasable: snapshot.purchasable, blockers: snapshot.blockers,
          } });
        }
      } else if (body.action === 'get' || body.action === 'unlock') {
        if (!isReportId(body.reportId) || Object.keys(body).some(k => !['action', 'reportId'].includes(k))) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
        result = await deps.rpc({ p_user_id: userId, p_action: body.action, p_report_id: body.reportId });
      } else if (body.action === 'list') {
        if (Object.keys(body).some(k => !['action', 'offset', 'limit'].includes(k))) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
        const offset = body.offset ?? 0, limit = body.limit ?? 100;
        if (!Number.isInteger(offset) || offset < 0 || offset > 100000 || !Number.isInteger(limit) || limit < 1 || limit > 100) return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
        result = await deps.rpc({ p_user_id: userId, p_action: 'list', p_payload: { offset, limit } });
      } else return reply({ ok: false, code: 'INVALID_INPUT' }, 400);
      return reply(result, result.ok ? 200 : statusFor(result.code));
    } catch (error) {
      return reply({ ok: false, code: error instanceof Error && error.message === 'INVALID_INPUT' ? 'INVALID_INPUT' : 'SERVICE_UNAVAILABLE' }, error instanceof Error && error.message === 'INVALID_INPUT' ? 400 : 503);
    }
  };
}
