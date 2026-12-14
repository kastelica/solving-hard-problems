import { automationDb } from "./service";

/** Best-effort continuation. The queue and daily fallback survive a missed wake-up. */
export async function wakePendingSignals() {
  const secret = process.env.SHP_REACTION_SECRET?.trim();
  if (!secret || process.env.VERCEL_ENV !== "production") return;
  const work = await automationDb().rpc("brain_should_wake");
  if (work.error || work.data !== true) return;
  try {
    await fetch("https://solvinghardproblems.online/api/ai/react", { method: "POST", redirect: "error", signal: AbortSignal.timeout(8000), headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: "{}" });
  } catch { /* Durable pending work is also considered by the daily sweep. */ }
}
