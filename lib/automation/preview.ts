import type { ArticleProposal, ArticleReview } from "./article-review";
import { handleNews, type BrainEvent } from "./brain";
import { automationDb, loadAutomation } from "./service";
import { contributionLabel } from "./console";

type PreviewOutput = { kind: string; label: string; title: string; body: string | null; issueId: number | null; sources: { url: string; title: string }[]; draft: boolean };
export type NewsPreview = { action: string; reason: string; output: PreviewOutput | null; checkedAt: string; writes: 0; checks?: string[]; review?: ArticleReview | null; proposal?: ArticleProposal | null };

/** Uses the real evidence and duplicate checks, with a capture-only commit.
 * No queue status, ledger, settings or public content is written. */
export async function previewNewsArticle(articleId: string, dependencies = { db: automationDb, load: loadAutomation, review: handleNews }): Promise<NewsPreview> {
  const db = dependencies.db();
  const snapshot = await dependencies.load(db);
  let output: PreviewOutput | null = null;
  const checks: string[] = [];
  const decision = await dependencies.review({ id: -1, entity_table: "news_articles", entity_id: articleId, issue_id: null, event_type: "preview", status: "pending", attempts: 0 } as BrainEvent,
    snapshot, db, AbortSignal.timeout(210_000), async (kind, _key, payload, sources) => {
      output = { kind, label: contributionLabel(kind), title: String(payload.title || payload.shortTitle || contributionLabel(kind)),
        body: typeof payload.summary === "string" ? payload.summary : typeof payload.body === "string" ? payload.body : null,
        issueId: typeof payload.issueId === "number" ? payload.issueId : null,
        sources: (sources as { url: string; title: string }[]).map(s => ({ url: s.url, title: s.title })),
        draft: payload.draft === true };
      return "preview-only";
    }, () => dependencies.load(db), undefined, async step => { checks.push(step); });
  return { action: decision.action, reason: decision.reason, output, checkedAt: new Date().toISOString(), writes: 0 as const, checks, review: "review" in decision ? decision.review ?? null : null, proposal: "proposal" in decision ? decision.proposal ?? null : null };
}
