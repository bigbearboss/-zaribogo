/** Refund screening is provider-independent. It is not authorization to issue money. */
export type UsageSource = 'analysis_results' | 'credit_transactions';
export interface UsageCount { count: number | null; error: unknown }

export async function readRefundUsage(read: (source: UsageSource) => PromiseLike<UsageCount>) {
  const [legacy, credits] = await Promise.all([read('analysis_results'), read('credit_transactions')]);
  for (const result of [legacy, credits]) {
    if (result.error || !Number.isSafeInteger(result.count) || result.count === null || result.count < 0) {
      throw new Error('REFUND_USAGE_UNAVAILABLE');
    }
  }
  return {
    analysisCountAfterPayment: legacy.count!,
    creditUsageCountAfterPayment: credits.count!,
    autoRefundEligible: legacy.count === 0 && credits.count === 0,
  };
}
