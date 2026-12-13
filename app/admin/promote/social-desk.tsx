"use client";

import { useState } from "react";
import type { IssueOption, PromoPlatform, PromoPost, PromoStatus } from "@/lib/desk";

const PLATFORMS: { id: PromoPlatform; label: string }[] = [
  { id: "x", label: "X" },
  { id: "reddit", label: "Reddit" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "instagram", label: "Instagram / Threads" },
  { id: "nextdoor", label: "Nextdoor" },
];

export function SocialDesk({
  issues,
  posts,
  integrations,
  gatewayReady,
}: {
  issues: IssueOption[];
  posts: PromoPost[];
  integrations: { x: boolean; reddit: boolean; linkedin: boolean; beehiiv: boolean; webhook: boolean; webhookHost: string | null };
  gatewayReady: boolean;
}) {
  const [issueId, setIssueId] = useState<number | "">("");
  const [platform, setPlatform] = useState<PromoPlatform>("x");
  const [draft, setDraft] = useState("");
  const [queue, setQueue] = useState(posts);
  const [status, setStatus] = useState<PromoStatus>("draft");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/admin/source", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "social", platform: PLATFORMS.find((item) => item.id === platform)?.label, issueId: issueId || undefined }),
    });
    const payload = await response.json();
    setBusy(false);
    if (!response.ok) return setError(payload.error || "Could not draft the post.");
    setDraft(payload.post?.body || "");
  }

  async function save() {
    setError("");
    const link = issueId ? `https://solvinghardproblems.online/problems/${issueId}` : "https://solvinghardproblems.online";
    const response = await fetch("/api/admin/promo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ platform, body: draft, status, issueId: issueId || null, linkUrl: link }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.saved) return setError(payload.error || "Could not save.");
    setQueue((current) => [payload.post, ...current]);
    setNotice("Saved to the promo queue.");
  }

  async function send(id?: number) {
    setNotice("");
    setError("");
    const response = await fetch("/api/admin/webhook", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    const payload = await response.json();
    if (!response.ok || !payload.sent) return setError(payload.error || "Webhook did not accept the post.");
    setNotice(id ? "Dispatched that post to the webhook." : "Sent a test payload to the webhook.");
  }

  return (
    <div className="studio">
      <h2>AI Social Post Studio</h2>
      {!gatewayReady ? <p className="authNote">Social drafts use the same Vercel AI Gateway credentials as sourcing.</p> : null}
      <label className="field">
        Problem
        <select value={issueId} onChange={(event) => setIssueId(event.target.value ? Number(event.target.value) : "")}>
          <option value="">General site launch</option>
          {issues.map((issue) => (
            <option key={issue.id} value={issue.id}>
              {issue.title}
            </option>
          ))}
        </select>
      </label>
      <div className="segmented">
        <span>Platform</span>
        <div>
          {PLATFORMS.map((item) => (
            <button key={item.id} type="button" aria-pressed={platform === item.id} onClick={() => setPlatform(item.id)}>
              {item.label}
            </button>
          ))}
        </div>
      </div>
      <button className="primary" type="button" disabled={!gatewayReady || busy} onClick={generate}>
        {busy ? "Writing…" : "Generate post"}
      </button>
      <label className="field">
        Copy
        <textarea rows={6} value={draft} onChange={(event) => setDraft(event.target.value)} />
      </label>
      <div className="row">
        <label className="field">
          Queue status
          <select value={status} onChange={(event) => setStatus(event.target.value as PromoStatus)}>
            <option value="draft">draft</option>
            <option value="scheduled">scheduled</option>
            <option value="published">published</option>
          </select>
        </label>
        <button className="outline" type="button" disabled={!draft} onClick={() => navigator.clipboard.writeText(draft)}>
          Copy
        </button>
        <button className="primary" type="button" disabled={!draft} onClick={save}>
          Save to promo queue
        </button>
      </div>
      {error ? <p className="authNote">{error}</p> : null}
      {notice ? <p className="statusOk">{notice}</p> : null}
      <h2>Promo queue</h2>
      <div className="reviewList">
        {queue.map((post) => (
          <article key={post.id} className="reviewCard">
            <p>
              <b>{post.platform}</b> · {post.status}
            </p>
            <pre className="copyBlock">{post.body}</pre>
            <button className="outline" type="button" disabled={!integrations.webhook} onClick={() => send(post.id)}>
              Dispatch to webhook
            </button>
          </article>
        ))}
        {!queue.length ? <p className="hint">The queue is empty.</p> : null}
      </div>
      <h2>Integrations</h2>
      <div className="statusGrid">
        <Status name="X" on={integrations.x} hint="Set X_ACCESS_TOKEN or X_API_KEY." />
        <Status name="Reddit" on={integrations.reddit} hint="Set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET." />
        <Status name="LinkedIn" on={integrations.linkedin} hint="Set LINKEDIN_ACCESS_TOKEN." />
        <Status name="Beehiiv / Newsletter" on={integrations.beehiiv} hint="Set BEEHIIV_API_KEY." />
        <Status name="Outbound webhook" on={integrations.webhook} hint={integrations.webhookHost ? `Sending to ${integrations.webhookHost}.` : "Set PROMO_WEBHOOK_URL for Zapier, n8n, or Make."} />
      </div>
      <button className="outline" type="button" disabled={!integrations.webhook} onClick={() => send()}>
        Send test to webhook
      </button>
    </div>
  );
}

function Status({ name, on, hint }: { name: string; on: boolean; hint: string }) {
  return (
    <article className="reviewCard">
      <h3>{name}</h3>
      <p className={on ? "statusOk" : "hint"}>{on ? "Configured" : "Not configured"}</p>
      <p>{hint}</p>
    </article>
  );
}
