"use client";

import Link from "next/link";
import type { ArticleProposal, ArticleReview, CheckTone, MatchRelation } from "@/lib/automation/article-review";
import styles from "./view.module.css";

const OUTCOME: Record<ArticleReview["outcome"], string> = {
  new: "Recommendation: save a new draft",
  attach: "Recommendation: add this article to an existing problem",
  skip: "Recommendation: skip this article",
};

const TONE: Record<CheckTone, string> = { pass: "Passed.", fail: "Did not pass.", match: "Match found.", skipped: "Not run." };
const RELATION: Record<MatchRelation, string> = { same: "Same problem", related: "Related", different: "Different place or problem" };

export function reviewFromDecision(decision: unknown): ArticleReview | null {
  if (!decision || typeof decision !== "object" || !("review" in decision)) return null;
  const review = (decision as { review?: unknown }).review;
  if (!review || typeof review !== "object") return null;
  const row = review as ArticleReview;
  if (!Array.isArray(row.checks) || (row.outcome !== "new" && row.outcome !== "attach" && row.outcome !== "skip")) return null;
  return row;
}

export function proposalFromDecision(decision: unknown): ArticleProposal | null {
  if (!decision || typeof decision !== "object" || !("proposal" in decision)) return null;
  const proposal = (decision as { proposal?: ArticleProposal | null }).proposal;
  if (!proposal || typeof proposal.title !== "string") return null;
  return proposal;
}

export function ArticleReviewCard({ review, proposal, savedIssueId, busy, onChoose }: {
  review: ArticleReview;
  proposal: ArticleProposal | null;
  savedIssueId?: number | null;
  busy: boolean;
  onChoose: (choice: { outcome: "new" | "attach" | "skip"; issueId: number | null }) => void;
}) {
  return <div className={styles.reviewCard}>
    <h3>{OUTCOME[review.outcome]}</h3>
    <p>{review.reason}</p>
    <ol className={styles.checks}>{review.checks.map((item) => <li key={item.id} data-tone={item.tone}><h4>{item.title}</h4><p>{item.explanation}</p><p><strong>{TONE[item.tone]}</strong> {item.detail}</p></li>)}</ol>
    {review.matches.length ? <div className={styles.matches}><h4>Existing problems this was compared with</h4>{review.matches.map((match) => <article key={match.issueId}><h5>{match.title}</h5><p>{[match.place, match.status === "draft" ? "Draft, hidden from the public site" : "Published", RELATION[match.relation] || "Related"].filter(Boolean).join(" · ")}</p><p>{match.reason}</p><div className={styles.inlineActions}><Link href={match.status === "draft" ? `/admin/problems/${match.issueId}/edit` : `/problems/${match.issueId}`}>Open this problem</Link><button type="button" className="textLink" disabled={busy} onClick={() => onChoose({ outcome: "attach", issueId: match.issueId })}>Attach this article here</button></div></article>)}</div> : <p className={styles.small}>No existing problem shares this place and topic.</p>}
    <div className={styles.override}>
      <p>You can choose a different outcome. A new problem is saved as a draft. Attaching adds the article link to the problem you pick. Skipping leaves the public site unchanged.</p>
      <div className={styles.inlineActions}>
        <button type="button" className="primary" disabled={busy || !proposal} onClick={() => onChoose({ outcome: "new", issueId: null })}>Save a new draft</button>
        <button type="button" className="textLink" disabled={busy} onClick={() => onChoose({ outcome: "skip", issueId: null })}>Skip this article</button>
        {savedIssueId ? <Link href={`/admin/problems/${savedIssueId}/edit`}>Open the saved draft</Link> : null}
      </div>
      {!proposal ? <p className={styles.small}>A new draft is not available for this article. You can still attach it to one of the problems above, or skip it.</p> : null}
    </div>
  </div>;
}
