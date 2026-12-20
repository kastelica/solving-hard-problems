import { APICallError } from "ai";

export const RATE_LIMIT_MESSAGE = "SHP AI is busy. Try again in a minute.";
export const QUOTA_MESSAGE = "SHP AI has no remaining credit with the provider. Check the gateway billing before trying again.";
export const AUTH_MESSAGE = "SHP AI could not sign in to the model provider. Check the gateway connection.";
export const BAD_REQUEST_MESSAGE = "The model rejected this review request, so nothing was saved.";
export const UNAVAILABLE_MESSAGE = "The model provider had a temporary error. This article stays queued.";

export const RETRY_CAP_MS = 15_000;
export const MODEL_ATTEMPTS = 3;

export type ModelFailure = "rate_limit" | "quota" | "auth" | "bad_request" | "unavailable" | "other";

export class ModelRequestError extends Error {
  readonly failure: ModelFailure;
  constructor(failure: ModelFailure, message: string) {
    super(message);
    this.name = "ModelRequestError";
    this.failure = failure;
  }
}

export function modelFailure(error: unknown): ModelFailure {
  if (error instanceof ModelRequestError) return error.failure;
  const status = statusCode(error);
  const text = errorText(error);
  if (status === 429 || /\b429\b|rate.?limit|too many requests/i.test(text)) return "rate_limit";
  if (status === 402 || /insufficient[_\s-]?quota|credit balance|billing|payment required|exceeded your current quota/i.test(text)) return "quota";
  if (status === 400 || (/\b400\b/.test(text) && /schema|invalid request|bad request/i.test(text))) return "bad_request";
  if (status === 401 || status === 403 || /\b401\b|\b403\b|unauthori[sz]ed|forbidden|api.?key|oidc|credential/i.test(text)) return "auth";
  if ((status != null && status >= 500) || /\b50[0234]\b|bad gateway|service unavailable/i.test(text)) return "unavailable";
  return "other";
}

export function modelFailureMessage(failure: ModelFailure) {
  if (failure === "rate_limit") return RATE_LIMIT_MESSAGE;
  if (failure === "quota") return QUOTA_MESSAGE;
  if (failure === "auth") return AUTH_MESSAGE;
  if (failure === "bad_request") return BAD_REQUEST_MESSAGE;
  if (failure === "unavailable") return UNAVAILABLE_MESSAGE;
  return "The evidence or AI response could not be verified. Try another review and inspect the original source; nothing unverified was published.";
}

/** Rate limits and provider outages stop the batch and stay queued. Auth, billing, and rejected requests do not. */
export function batchDisposition(failure: ModelFailure): "requeue-batch" | "fail-item" | "count-attempt" {
  if (failure === "rate_limit" || failure === "unavailable") return "requeue-batch";
  if (failure === "quota" || failure === "auth" || failure === "bad_request") return "fail-item";
  return "count-attempt";
}

export function retryAfterMs(error: unknown, now = Date.now()) {
  const headers = APICallError.isInstance(error) ? error.responseHeaders : undefined;
  if (!headers) return null;
  const raw = headers["retry-after"] ?? headers["Retry-After"];
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const when = Date.parse(raw);
  if (Number.isFinite(when)) return Math.max(0, when - now);
  return null;
}

/** Null means the provider asked us to wait longer than this run should block, so stop instead of retrying. */
export function backoffDelayMs(attempt: number, retryAfter: number | null, random: () => number = Math.random) {
  if (retryAfter != null && retryAfter > RETRY_CAP_MS) return null;
  const exponential = Math.min(RETRY_CAP_MS, 1000 * 2 ** attempt);
  const jitter = Math.floor(random() * 300);
  if (retryAfter != null) return Math.min(RETRY_CAP_MS, retryAfter + jitter);
  return Math.min(RETRY_CAP_MS, exponential + jitter);
}

export async function withModelRetry<T>(run: () => Promise<T>, signal: AbortSignal, options?: { sleep?: (ms: number) => Promise<void>; random?: () => number }) {
  const sleep = options?.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  let last: unknown;
  for (let attempt = 0; attempt < MODEL_ATTEMPTS; attempt++) {
    try {
      return await run();
    } catch (error) {
      last = error;
      const failure = modelFailure(error);
      const retry = failure === "rate_limit" || failure === "unavailable";
      const wait = retry && attempt < MODEL_ATTEMPTS - 1 ? backoffDelayMs(attempt, retryAfterMs(error), options?.random ?? Math.random) : null;
      if (wait == null) throw toModelError(error);
      if (signal.aborted) throw toModelError(error);
      await sleep(wait);
    }
  }
  throw toModelError(last);
}

function toModelError(error: unknown) {
  if (error instanceof ModelRequestError) return error;
  const failure = modelFailure(error);
  if (failure === "other") return error instanceof Error ? error : new Error("The model request failed.");
  return new ModelRequestError(failure, modelFailureMessage(failure));
}

function statusCode(error: unknown) {
  if (APICallError.isInstance(error) && error.statusCode) return error.statusCode;
  if (error && typeof error === "object" && "statusCode" in error && typeof error.statusCode === "number") return error.statusCode;
  if (error && typeof error === "object" && "status" in error && typeof error.status === "number") return error.status;
  return null;
}

function errorText(error: unknown) {
  const parts = [error instanceof Error ? error.message : "", APICallError.isInstance(error) ? error.responseBody || "" : ""];
  return parts.join(" ");
}
