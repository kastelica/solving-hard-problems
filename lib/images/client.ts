export class ImageRequestError extends Error {
  constructor(message: string, public status = 0) { super(message); }
}
export async function imageRequest<T>(body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try { response = await fetch("/api/admin/images/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal }); }
  catch (error) { if (signal?.aborted) { if (signal.reason?.name === "TimeoutError") throw new ImageRequestError("The photo search timed out. Earlier results are kept; retry this problem."); throw error; } throw new ImageRequestError("Could not reach the image finder. Check your connection and retry."); }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new ImageRequestError(response.status === 401 ? "Your session expired. Sign in again before continuing." : payload?.error || `Image search returned HTTP ${response.status}. Retry in a moment.`, response.status);
  if (!payload || typeof payload !== "object") throw new ImageRequestError("The image finder returned an unreadable response. Retry this search.", response.status);
  return payload as T;
}
