import { categoryName } from "@/lib/categories";
import { placeLabelFromGeo, scopeFromGeoLevel, type GeoLevel } from "@/lib/geo";
import type { ArticleProposal } from "./article-review";

type SourceRef = { url?: string; title?: string };

/** News reviews never publish. Callers cannot flip that by passing a status. */
export function draftIssueRow(input: { proposal: ArticleProposal; slug: string; sources: SourceRef[]; note: string; key: string }) {
  const sourceUrls = httpsUrls([input.proposal.sourceUrl, ...input.sources.map((source) => source.url)]);
  if (!sourceUrls.length) throw new Error("A source link is required before a draft can be saved.");
  const geoLevel = input.proposal.geoLevel;
  const scope = scopeFromGeoLevel(geoLevel);
  return {
    slug: input.slug,
    status: "draft" as const,
    scope,
    site_scope: scope,
    geo_level: geoLevel,
    city: geoLevel === "city" ? input.proposal.city : null,
    state: geoLevel === "city" || geoLevel === "state" ? input.proposal.state : null,
    country: geoLevel === "global" ? null : input.proposal.country,
    title: input.proposal.title.trim(),
    question: input.proposal.question.trim(),
    category: categoryName(input.proposal.category),
    summary: input.proposal.summary.trim(),
    why_now: input.proposal.whyNow.trim() || null,
    root_causes: input.proposal.rootCauses.trim() || null,
    source_urls: sourceUrls,
    background_url: sourceUrls[0],
    place_label: placeLabelFromGeo({ geoLevel, city: input.proposal.city, state: input.proposal.state, country: input.proposal.country }),
    curation_notes: input.note.slice(0, 2000),
    last_reviewed: new Date().toISOString().slice(0, 10),
    illustrative: false,
    metadata: { author: "SHP AI", automation_key: input.key, articleReview: true },
  };
}

export function httpsUrls(values: (string | null | undefined)[]) {
  return [...new Set(values.filter((value): value is string => typeof value === "string" && value.startsWith("https://")))].slice(0, 12);
}

export function mergedSourceUrls(existing: string[] | null | undefined, add: string[]) {
  return [...new Set([...(existing ?? []), ...httpsUrls(add)])].slice(0, 30);
}

export function mergedNotes(existing: string | null | undefined, note: string) {
  const next = note.trim();
  if (!next) return existing?.trim() || null;
  if (existing?.includes(next)) return existing;
  return [existing?.trim(), next].filter(Boolean).join("\n\n").slice(0, 4000);
}

export function draftSlug(title: string, key: string) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "problem";
  return `${base}-${key.replace(/[^a-z0-9]+/gi, "").slice(0, 10)}`;
}

type QueryResult<T> = { data: T; error: { message: string; code?: string } | null };
type DraftDb = { from: (table: string) => any };

export function newsDraftCommit(kind: string, payload: Record<string, unknown>) {
  return payload.draft === true && (kind === "problem" || kind === "research_update");
}

export async function recordNewsDraft(db: DraftDb, input: {
  runId: string;
  kind: "problem" | "research_update";
  key: string;
  payload: Record<string, unknown>;
  sources: SourceRef[];
  targetId: string | null;
  enforceLimit?: boolean;
}) {
  const existing = await db.from("automation_items").select("id").eq("content_key", input.key).maybeSingle();
  if (existing.error) throw new Error("Could not check whether this article was already saved.");
  if (existing.data?.id) return { id: String(existing.data.id), created: false };

  if (input.enforceLimit) {
    const settings = await db.from("automation_settings").select("daily_limit").eq("id", true).single();
    if (settings.error) throw new Error("Could not read the daily review limit.");
    const start = `${new Date().toISOString().slice(0, 10)}T00:00:00Z`;
    const used = await db.from("automation_items").select("id", { count: "exact", head: true }).neq("kind", "meeting_search").gte("created_at", start) as QueryResult<unknown> & { count?: number | null };
    if (used.error) throw new Error("Could not read today’s review count.");
    if (Number(used.count ?? 0) >= Number(settings.data.daily_limit ?? 0)) throw new Error("Daily content limit reached");
  }
  if (input.kind === "research_update" && input.payload.attach !== true) throw new Error("A source attachment is missing its problem.");

  let issueId = numberOrNull(input.payload.issueId);
  if (input.kind === "problem") {
    const proposal = proposalFromPayload(input.payload);
    const supplied = typeof input.payload.curationNote === "string" ? input.payload.curationNote.trim() : "";
    const note = supplied || "Drafted by SHP AI from a news article. Hidden from the public site until an admin publishes it.";
    const row = draftIssueRow({ proposal, slug: String(input.payload.slug || draftSlug(proposal.title, input.key)), sources: input.sources, note, key: input.key });
    const saved = await db.from("issues").insert(row).select("id").single();
    if (saved.error || !saved.data?.id) throw new Error("Could not save the draft problem.");
    issueId = Number(saved.data.id);
  } else if (input.payload.attach === true && issueId && input.payload.applySource === true) {
    const current = await db.from("issues").select("id,status,source_urls,curation_notes,illustrative").eq("id", issueId).maybeSingle();
    if (current.error || !current.data || current.data.illustrative === true) throw new Error("The problem to update could not be found.");
    const note = String(input.payload.note || input.payload.body || "").trim();
    const updated = await db.from("issues").update({
      source_urls: mergedSourceUrls(arrayOfStrings(current.data.source_urls), httpsUrls([stringOrEmpty(input.payload.sourceUrl), ...input.sources.map((source) => source.url)])),
      curation_notes: mergedNotes(typeof current.data.curation_notes === "string" ? current.data.curation_notes : null, note),
    }).eq("id", issueId);
    if (updated.error) throw new Error("Could not attach this article to the existing problem.");
  }

  const item = await db.from("automation_items").insert({
    run_id: input.runId,
    content_key: input.key,
    kind: input.kind,
    status: "draft",
    issue_id: issueId,
    target_id: input.targetId,
    payload: { ...input.payload, draft: true, issueId },
    sources: input.sources,
  }).select("id").single();
  if (item.error || !item.data?.id) throw new Error(item.error?.message || "Could not record the draft.");
  return { id: String(item.data.id), created: true };
}

function proposalFromPayload(payload: Record<string, unknown>): ArticleProposal {
  const geoLevel = payload.geoLevel;
  if (geoLevel !== "city" && geoLevel !== "state" && geoLevel !== "country" && geoLevel !== "global") throw new Error("The draft is missing a place.");
  return {
    title: String(payload.title || ""),
    question: String(payload.question || ""),
    summary: String(payload.summary || ""),
    category: String(payload.category || "Society"),
    whyNow: String(payload.whyNow || ""),
    rootCauses: String(payload.rootCauses || ""),
    geoLevel: geoLevel as GeoLevel,
    city: stringOrNull(payload.city),
    state: stringOrNull(payload.state),
    country: stringOrNull(payload.country),
    sourceUrl: stringOrEmpty(payload.sourceUrl),
    sourceTitle: String(payload.sourceTitle || payload.title || "Source"),
  };
}

function stringOrNull(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
function stringOrEmpty(value: unknown) {
  return typeof value === "string" ? value : "";
}
function numberOrNull(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}
function arrayOfStrings(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export async function saveAdminArticleChoice(db: DraftDb, input: { articleId: string; outcome: "new" | "attach" | "skip"; issueId: number | null; proposal: ArticleProposal | null; reason: string }) {
  const article = await db.from("news_articles").select("id,title,url,source_id").eq("id", input.articleId).maybeSingle();
  if (article.error || !article.data?.url) throw new Error("That article could not be found.");
  const source = await db.from("news_sources").select("target_id,name").eq("id", article.data.source_id).maybeSingle();
  const targetId = typeof source.data?.target_id === "string" ? source.data.target_id : null;
  const reason = input.reason.trim().slice(0, 500) || "An admin chose this outcome.";
  await assertReviewIdle(db, input.articleId);
  if (input.outcome === "skip") {
    await rememberChoice(db, input.articleId, { action: "ignore", reason, review: { outcome: "skip", reason, issueId: null, applied: false } }, null, null);
    return { outcome: "skip" as const, issueId: null, message: "Skipped. The public site was left unchanged." };
  }
  const run = await db.from("automation_runs").insert({ status: "completed", finished_at: new Date().toISOString(), notes: ["An admin saved this from SHP AI review."], created_count: 1 }).select("id").single();
  if (run.error || !run.data?.id) throw new Error("Could not record this review.");
  if (input.outcome === "attach") {
    if (!input.issueId) throw new Error("Choose a problem to attach this article to.");
    const note = `Source added by an admin from SHP AI review: ${article.data.title}. ${reason}`.slice(0, 700);
    const saved = await recordNewsDraft(db, { runId: String(run.data.id), kind: "research_update", key: `admin-article:${input.articleId}:attach:${input.issueId}`, enforceLimit: false, targetId, sources: [{ url: String(article.data.url), title: String(article.data.title || "") }], payload: { draft: true, attach: true, applySource: true, issueId: input.issueId, sourceUrl: article.data.url, sourceTitle: article.data.title, note, body: note, title: `Source for an existing problem`, newsUrl: article.data.url, newsCanonicalUrl: article.data.url, newsTargetId: targetId, newsArticleId: input.articleId } });
    await rememberChoice(db, input.articleId, { action: "attach", reason, review: { outcome: "attach", reason, issueId: input.issueId, applied: true } }, saved.id, input.issueId);
    return { outcome: "attach" as const, issueId: input.issueId, message: "The article was added as a source on that problem. No new public problem was created." };
  }
  if (!input.proposal) throw new Error("A draft was not available to save.");
  const proposal = { ...input.proposal, sourceUrl: String(article.data.url), sourceTitle: String(article.data.title || input.proposal.sourceTitle || "Source") };
  if (proposal.title.trim().length < 8 || proposal.question.trim().length < 15 || proposal.summary.trim().length < 20) throw new Error("The draft needs a title, a question, and a summary.");
  const saved = await recordNewsDraft(db, { runId: String(run.data.id), kind: "problem", key: `admin-article:${input.articleId}:new`, enforceLimit: false, targetId, sources: [{ url: proposal.sourceUrl, title: proposal.sourceTitle }], payload: { ...proposal, draft: true, slug: draftSlug(proposal.title, input.articleId), newsUrl: article.data.url, newsCanonicalUrl: article.data.url, newsTargetId: targetId, newsArticleId: input.articleId, whyNow: proposal.whyNow, rootCauses: proposal.rootCauses } });
  const item = await db.from("automation_items").select("issue_id").eq("id", saved.id).maybeSingle();
  const issueId = Number(item.data?.issue_id);
  if (!Number.isInteger(issueId)) throw new Error("The draft was saved but could not be opened.");
  await rememberChoice(db, input.articleId, { action: "new_problem", reason, review: { outcome: "new", reason, issueId, applied: true } }, saved.id, issueId);
  return { outcome: "new" as const, issueId, message: "Saved as a draft. It stays off the public site until you publish it." };
}

async function assertReviewIdle(db: DraftDb, articleId: string) {
  const events = await db.from("brain_events").select("id,status").eq("entity_table", "news_articles").eq("entity_id", articleId).eq("status", "processing").limit(1);
  if (events.error) return;
  const rows = Array.isArray(events.data) ? events.data : [];
  if (rows.length) throw new Error("A review is already running for this article. Wait for it to finish.");
}

async function rememberChoice(db: DraftDb, articleId: string, decision: Record<string, unknown>, itemId: string | null, issueId: number | null) {
  const events = await db.from("brain_events").select("id,status").eq("entity_table", "news_articles").eq("entity_id", articleId).order("id", { ascending: false }).limit(5);
  if (events.error) return;
  const rows = Array.isArray(events.data) ? events.data : [];
  const latest = rows.find((row: { status?: string }) => row.status !== "processing");
  if (!latest?.id) return;
  const saved = await db.from("brain_events").update({ status: decision.action === "ignore" ? "ignored" : "completed", decision, item_id: itemId, issue_id: issueId, error: null, finished_at: new Date().toISOString() }).eq("id", latest.id);
  if (saved.error) throw new Error("The choice was saved, but the queue could not be updated.");
}
