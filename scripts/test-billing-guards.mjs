import ts from 'typescript';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const out = mkdtempSync(join(tmpdir(), 'zaribogo-billing-guards-'));
let passed = 0;
async function test(name, run) { await run(); passed++; console.log(`PASS ${name}`); }
try {
  for (const [name, source] of [['usage', 'request-refund-review/usage'], ['simulation', 'simulate-payment-success/handler']]) {
    writeFileSync(join(out, `${name}.mjs`), ts.transpileModule(readFileSync(new URL(`../supabase/functions/${source}.ts`, import.meta.url), 'utf8'),
      { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText);
  }
  const { readRefundUsage } = await import(pathToFileURL(join(out, 'usage.mjs')));
  const { retiredPaymentSimulation } = await import(pathToFileURL(join(out, 'simulation.mjs')));
  const counts = (legacy, credits) => readRefundUsage(async source => ({ count: source === 'analysis_results' ? legacy : credits, error: null }));
  await test('Confirmed zero legacy and ledger usage is eligible for screening only', async () => {
    assert.deepEqual(await counts(0, 0), { analysisCountAfterPayment: 0, creditUsageCountAfterPayment: 0, autoRefundEligible: true });
  });
  await test('A purchased deep report blocks unused-credit eligibility even without an old analysis row', async () => {
    const result = await counts(0, 1); assert.equal(result.autoRefundEligible, false); assert.equal(result.creditUsageCountAfterPayment, 1);
  });
  await test('Older analysis usage remains part of conservative refund screening', async () => {
    assert.equal((await counts(1, 0)).autoRefundEligible, false);
    assert.equal((await counts(2, 3)).autoRefundEligible, false);
  });
  await test('Missing or malformed counts never become zero-use approval', async () => {
    for (const count of [null, undefined, -1, 0.5, NaN, Infinity, '0']) {
      await assert.rejects(counts(0, count), /REFUND_USAGE_UNAVAILABLE/);
      await assert.rejects(counts(count, 0), /REFUND_USAGE_UNAVAILABLE/);
    }
  });
  await test('Failure of either usage source stops approval', async () => {
    for (const failed of ['analysis_results', 'credit_transactions']) {
      await assert.rejects(readRefundUsage(async source => ({ count: 0, error: source === failed ? new Error('Database unavailable') : null })), /REFUND_USAGE_UNAVAILABLE/);
    }
  });
  await test('Retired simulator never confirms a payment, with or without a token', async () => {
    for (const token of ['', 'Bearer test-token']) {
      const result = retiredPaymentSimulation(new Request('https://test.invalid/simulate-payment-success', { method: 'POST',
        headers: { Authorization: token }, body: JSON.stringify({ order_id: 'untrusted-order', amount: 1 }) }));
      assert.equal(result.status, 410);
      assert.deepEqual(await result.json(), { success: false, code: 'PAYMENT_SIMULATION_DISABLED', error: '운영 환경에서는 모의 결제로 크레딧을 지급할 수 없습니다.' });
      assert.equal(result.headers.get('Cache-Control'), 'no-store');
    }
  });
  await test('Simulator preflight is harmless and malformed requests stay disabled', async () => {
    assert.equal(retiredPaymentSimulation(new Request('https://test.invalid', { method: 'OPTIONS' })).status, 204);
    assert.equal(retiredPaymentSimulation(new Request('https://test.invalid', { method: 'POST', body: 'invalid json' })).status, 410);
    assert.equal(retiredPaymentSimulation(new Request('https://test.invalid')).status, 410);
  });
  console.log(`${passed} billing guard checks passed. No provider payment or refund was executed.`);
} finally { rmSync(out, { recursive: true, force: true }); }
