/**
 * Tiny in-process token bucket used by every provider adapter.
 * Self-hosted single-user traffic never comes close to these limits,
 * but bursts (imports, refreshes) do, so we pace them explicitly.
 */
interface Bucket {
  tokens: number;
  last: number;
}

const buckets = new Map<string, Bucket>();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function acquireToken(key: string, ratePerSecond: number, burst = ratePerSecond): Promise<void> {
  const capacity = Math.max(1, burst);
  const rate = Math.max(0.01, ratePerSecond);
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { tokens: capacity, last: Date.now() };
    buckets.set(key, bucket);
  }

  for (;;) {
    const now = Date.now();
    const elapsed = (now - bucket.last) / 1000;
    bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * rate);
    bucket.last = now;
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return;
    }
    await sleep(Math.min(2000, Math.ceil(((1 - bucket.tokens) / rate) * 1000)));
  }
}
