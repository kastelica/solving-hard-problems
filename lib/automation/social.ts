import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sourceUrl } from "./web";
import { recheckPublicMeeting } from "./research";

export function promotionConnection() {
  const url = process.env.PROMO_WEBHOOK_URL?.trim();
  let host: string | null = null;
  try { if (url) host = sourceUrl(url).host; } catch { /* invalid configuration */ }
  const signed = Boolean(process.env.PROMO_WEBHOOK_SECRET?.trim());
  return { ready: Boolean(host && signed), host, signed };
}

/** No automatic resend after a transport failure or ambiguous acknowledgement.
 * The receiver must deduplicate Idempotency-Key before publishing externally. */
export async function deliverPromotions(db: ReturnType<SupabaseClient["schema"]>, runId: string, allowed: string[], signal: AbortSignal, notes: string[]) {
  if (!promotionConnection().ready || !allowed.length) { notes.push("Social publishing awaits a signed promotion webhook and selected channels."); return; }
  const result = await db.from("automation_deliveries").select("id,item_id,platform,body,idempotency_key").eq("status", "queued").in("platform", allowed).order("created_at").limit(10);
  if (result.error) throw new Error("Could not load promotion deliveries.");
  for (const delivery of result.data ?? []) {
    signal.throwIfAborted();
    const item = await db.from("automation_items").select("event_id,issue_id").eq("id", delivery.item_id).single();
    const event = item.data?.event_id ? await db.from("events").select("starts_at,source_url,title,organizer_name,source_kind").eq("id", item.data.event_id).single() : null;
    if (item.error || event?.error || !event?.data || Date.parse(event.data.starts_at) < Date.now() + 3_600_000) {
      await db.from("automation_deliveries").update({ status: "failed", error: "Meeting is missing or too close to its start time." }).eq("id", delivery.id);
      continue;
    }
    if (event.data.source_kind === "public") {
      try { if (!(await recheckPublicMeeting(event.data, signal))) { notes.push(`Delivery ${delivery.id} held because the public event could not be reverified.`); continue; } }
      catch { notes.push(`Delivery ${delivery.id} held because its organizer source is unavailable.`); continue; }
    }
    const claim = await db.rpc("automation_claim_delivery", { p_id: delivery.id, p_run_id: runId });
    if (claim.error || claim.data !== true) continue;
    const body = JSON.stringify({ source: "solving-hard-problems", author: "SHP AI", kind: "meeting-promotion", idempotencyKey: delivery.idempotency_key,
      platform: delivery.platform, body: delivery.body, event: { id: item.data!.event_id, ...event.data },
      url: `https://solvinghardproblems.online/meetings?event=${item.data!.event_id}` });
    let update: Record<string, unknown> = { status: "unknown", error: "No definitive publishing receipt. Reconcile before sending again." };
    try {
      const signature = createHmac("sha256", process.env.PROMO_WEBHOOK_SECRET!).update(body).digest("hex");
      const response = await fetch(process.env.PROMO_WEBHOOK_URL!, { method: "POST", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
        headers: { "content-type": "application/json", "idempotency-key": delivery.idempotency_key, "x-shp-signature": `sha256=${signature}` }, body });
      const receipt = await response.json().catch(() => null) as { status?: string; externalId?: string; url?: string } | null;
      if (response.ok && receipt?.status === "published" && typeof receipt.externalId === "string" && receipt.externalId.length > 0 && receipt.externalId.length < 300 && typeof receipt.url === "string") {
        const url = sourceUrl(receipt.url).href;
        update = { status: "published", external_id: receipt.externalId, external_url: url, error: null };
      }
      // A gateway/receiver may have published before returning an error. All other
      // responses remain unknown. Do not infer that it is safe to retry.
    } catch { /* preserve unknown state for manual reconciliation */ }
    const saved = await db.from("automation_deliveries").update(update).eq("id", delivery.id).eq("status", "sending");
    if (saved.error) notes.push(`Delivery ${delivery.id} needs reconciliation. Publishing result could not be recorded.`);
  }
}
