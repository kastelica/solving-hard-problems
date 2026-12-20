import test from "node:test";
import assert from "node:assert/strict";
import { APICallError } from "ai";
import { backoffDelayMs, batchDisposition, modelFailure, modelFailureMessage, RATE_LIMIT_MESSAGE, retryAfterMs, withModelRetry } from "./model-retry";

test("429 is a rate limit, not a billing problem, and 403 and 400 stay distinct", () => {
  assert.equal(modelFailure(new Error("429 Too Many Requests")), "rate_limit");
  assert.equal(modelFailureMessage("rate_limit"), RATE_LIMIT_MESSAGE);
  assert.doesNotMatch(RATE_LIMIT_MESSAGE, /allowance|credit|billing/i);
  assert.equal(modelFailure(apiError(402, "insufficient_quota")), "quota");
  assert.match(modelFailureMessage("quota"), /credit/);
  assert.equal(modelFailure(apiError(403, "Forbidden")), "auth");
  assert.match(modelFailureMessage("auth"), /sign in/);
  assert.equal(modelFailure(apiError(400, "Invalid schema")), "bad_request");
  assert.equal(modelFailure(apiError(503, "unavailable")), "unavailable");
  assert.equal(batchDisposition("rate_limit"), "requeue-batch");
  assert.equal(batchDisposition("unavailable"), "requeue-batch");
  assert.equal(batchDisposition("auth"), "fail-item");
  assert.equal(batchDisposition("quota"), "fail-item");
  assert.equal(batchDisposition("bad_request"), "fail-item");
});

test("backoff honors Retry-After, adds jitter, and refuses a wait longer than the cap", () => {
  assert.equal(backoffDelayMs(0, null, () => 0), 1000);
  assert.equal(backoffDelayMs(1, null, () => 0), 2000);
  assert.equal(backoffDelayMs(0, 500, () => 0), 500);
  const later = new Date(Date.now() + 2500).toUTCString();
  const waited = retryAfterMs(apiError(429, "slow", { "retry-after": later }));
  assert.ok(waited != null && waited >= 1500 && waited <= 3500);
  assert.equal(backoffDelayMs(0, 60_000, () => 0), null);
});

test("retries a 429 twice and then stops with the busy message", async () => {
  let calls = 0;
  const waits: number[] = [];
  await assert.rejects(withModelRetry(async () => { calls++; throw apiError(429, "rate limit", { "retry-after": "1" }); }, AbortSignal.timeout(5000), { sleep: async (ms) => { waits.push(ms); }, random: () => 0 }), /busy/);
  assert.equal(calls, 3);
  assert.deepEqual(waits, [1000, 1000]);
});

function apiError(statusCode: number, message: string, headers: Record<string, string> = {}) {
  return new APICallError({ message, url: "https://ai-gateway.vercel.sh", requestBodyValues: {}, statusCode, responseHeaders: headers, responseBody: message, isRetryable: statusCode === 429 });
}
