"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import type { automationDashboard, AutomationItem } from "@/lib/automation/service";
import styles from "./desk.module.css";

type Dashboard = Awaited<ReturnType<typeof automationDashboard>>;
const channels = ["x", "reddit", "linkedin", "instagram", "nextdoor"];
const when = (value: string) => new Date(value).toLocaleString();

export function AutomationDesk({ initial, scheduleConfigured = false, onUpdated }: { initial: Dashboard; scheduleConfigured?: boolean; onUpdated?: (next: Dashboard) => void }) {
  const [data, setData] = useState(initial);
  const [enabled, setEnabled] = useState(initial.settings.enabled);
  const [limit, setLimit] = useState(initial.settings.daily_limit);
  const [social, setSocial] = useState(initial.settings.social_enabled);
  const [platforms, setPlatforms] = useState(initial.settings.platforms);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  async function act(body: unknown, message: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await fetch("/api/admin/automation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const payload = await result.json();
      if (!result.ok) throw new Error(payload.error || "The action failed.");
      setNotice(payload.skipped ? payload.reason : message);
      const refreshed = await fetch("/api/admin/automation", { cache: "no-store" });
      const next = await refreshed.json();
      if (!refreshed.ok) throw new Error(next.error || "Could not refresh SHP AI.");
      setData(next);
      setEnabled(next.settings.enabled); setLimit(next.settings.daily_limit); setSocial(next.settings.social_enabled); setPlatforms(next.settings.platforms);
      onUpdated?.(next);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not complete that action."); }
    finally { setBusy(false); }
  }
  const proposals = data.proposals;
  return <section className={styles.desk} aria-busy={busy}>
    <div className={styles.heading}><div><h2>Limits, meetings and promotion</h2><p className="lede">Set the allowance, arrange proposed meetings and inspect SHP AI contributions.</p></div><span className={styles.state}>{data.settings.enabled ? "Publishing allowed" : "Publishing paused"}</span></div>
    <div className={styles.metrics}><div><b>{data.todayCount} / {data.settings.daily_limit}</b><span>New items today · UTC</span></div><div><b>{data.targets.filter(t => t.count < t.min_problems).length}</b><span>Places needing coverage</span></div><div><b>{proposals.length}</b><span>Meeting proposals to arrange</span></div></div>
    <p className={styles.explainer}>{scheduleConfigured ? "The daily scheduling credential is configured. Check run history to confirm execution." : "Automatic daily runs need connection setup above. You can run a manual review when publishing is allowed."} A coverage sweep researches gaps in places and topics, and may also review queued changes. Private meeting proposals need confirmed logistics before they become public.</p>
    {error ? <p className="authNote" role="alert">{error}</p> : null}{notice ? <p role="status">{notice}</p> : null}
    <div className={styles.columns}>
      <form className={styles.panel} onSubmit={e => { e.preventDefault(); void act({ action: "settings", value: { enabled, dailyLimit: limit, socialEnabled: social, platforms } }, "Settings saved."); }}>
        <h2>Publishing controls</h2>
        <label className={styles.check}><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /> Allow AI publishing from manual and automatic runs</label>
        <label className="field">Daily limit<input type="number" min={1} max={10} value={limit} onChange={e => setLimit(Number(e.target.value))} /><small>Includes new content, meeting proposals and on-site meeting announcements. Retries do not reset the allowance.</small></label>
        <label className={styles.check}><input type="checkbox" checked={social} onChange={e => setSocial(e.target.checked)} /> Promote confirmed meetings on connected social accounts</label>
        <fieldset><legend>Channels handled by your publishing connection</legend>{channels.map(p => <label className={styles.check} key={p}><input type="checkbox" checked={platforms.includes(p)} onChange={e => setPlatforms(e.target.checked ? [...platforms, p] : platforms.filter(v => v !== p))} />{p === "x" ? "X" : p[0].toUpperCase() + p.slice(1)}</label>)}</fieldset>
        <p className="hint">{data.connection.ready ? `Signed publishing connection configured at ${data.connection.host}. Select only channels that receiver can publish to.` : "Social delivery needs PROMO_WEBHOOK_URL and PROMO_WEBHOOK_SECRET. Selecting a channel alone does not connect an account."}</p>
        <div className={styles.actions}><button className="primary" disabled={busy}>Save settings</button><button type="button" className="outline" disabled={busy || !data.settings.enabled} onClick={() => void act({ action: "run" }, "Coverage sweep finished. Results appear below.")}>{busy ? "Working…" : "Run coverage sweep"}</button></div>
      </form>
      <div className={styles.panel}><h2>Next work</h2><p className="hint">Preview of the gaps the next run will consider. Requested places receive extra priority.</p>{data.tasks.length ? <ol className={styles.work}>{data.tasks.map((task, index) => <li key={index}><span>{task.kind}</span><strong>{task.label}</strong></li>)}</ol> : <p>No eligible gaps right now.</p>}<Link href="/coverage">Request a place →</Link></div>
    </div>
    <section className={styles.panel}><h2>Meetings to arrange</h2><p>These are private proposals. Confirm a real host and logistics to put one on the public calendar.</p>{proposals.length ? proposals.map(item => <Proposal key={item.id} item={item} disabled={busy} act={act} />) : <p className="hint">No proposals waiting.</p>}</section>
    <div className={styles.columns}><section className={styles.panel}><h2>Recent content</h2>{data.items.map(item => <article className={styles.record} key={item.id}><div><strong>{String(item.payload.title || item.payload.shortTitle || item.payload.body || item.kind).slice(0, 160)}</strong><small>{item.kind.replaceAll("_", " ")} · {item.status} · {when(item.created_at)} · SHP AI</small></div>{item.issue_id ? <Link href={`/problems/${item.issue_id}`}>Problem →</Link> : null}{item.event_id ? <Link href={`/meetings?event=${item.event_id}`}>Meeting →</Link> : null}{item.sources.length ? <details><summary>Sources checked</summary>{item.sources.map(s => <p key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title || s.url}</a><small>{when(s.checkedAt)}</small></p>)}</details> : null}</article>)}</section>
      <section className={styles.panel}><h2>Social delivery</h2><p className="hint">Published means the connection returned an external post ID and URL. Unknown or interrupted sends require reconciliation before another attempt.</p>{data.deliveries.map(delivery => <article className={styles.record} key={delivery.id}><strong>{delivery.platform} · {delivery.status}</strong><p>{delivery.body}</p>{delivery.external_url ? <a href={delivery.external_url} target="_blank" rel="noreferrer">View published post →</a> : null}{delivery.error ? <small>{delivery.error}</small> : null}{["unknown", "failed"].includes(delivery.status) ? <form onSubmit={e => { e.preventDefault(); void act({ action: "reconcile", value: { id: delivery.id, verifiedNotPublished: true } }, "Delivery requeued. It will be considered on the next run."); }}><label className={styles.check}><input type="checkbox" required /> I checked the account and receiver logs. This was not published.</label><button className="outline" disabled={busy}>Queue another attempt</button></form> : null}{delivery.status === "sending" ? <small>A send without a recorded receipt stays held. Check receiver logs before resolving it.</small> : null}</article>)}</section></div>
    <section className={styles.panel}><h2>Coverage</h2><div className={styles.coverage}>{data.targets.map(target => <div key={target.id}><span>{[target.city, target.state, target.country].filter(Boolean).join(", ")}{target.requested ? " · Requested" : ""}</span><strong>{target.count} / {target.min_problems}</strong></div>)}</div></section>
    <section className={styles.panel}><h2>Run history</h2>{data.runs.map(run => <details className={styles.record} key={run.id}><summary>{when(run.started_at)} · {run.status} · {run.created_count} new items</summary>{run.error ? <p>{run.error}</p> : null}<ul>{(Array.isArray(run.notes) ? run.notes : []).map((note: string, index: number) => <li key={index}>{note}</li>)}</ul></details>)}</section>
  </section>;
}

function Proposal({ item, disabled, act }: { item: AutomationItem; disabled: boolean; act: (body: unknown, message: string) => Promise<void> }) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const fields = new FormData(e.currentTarget);
    const starts = String(fields.get("starts"));
    const offset = String(fields.get("offset"));
    void act({ action: "confirm", value: { id: item.id, host: fields.get("host"), hostConfirmed: fields.get("consent") === "on", venue: fields.get("venue"),
      startsAt: `${starts.length === 16 ? starts + ":00" : starts}${offset}`, online: fields.get("online") === "on", joinUrl: fields.get("joinUrl") || null, sourceUrl: fields.get("sourceUrl") } }, "Meeting confirmed and published. Promotion becomes eligible on the next run.");
  }
  return <details className={styles.record}><summary><strong>{String(item.payload.title)}</strong></summary><p className={styles.pre}>{String(item.payload.agenda)}</p><p>Suggested audience · {String(item.payload.audience)}</p><p>Intended outcome · {String(item.payload.outcome)}</p><form onSubmit={submit} className={styles.confirm}>
    <label className="field">Confirmed host<input name="host" required maxLength={160} /></label>
    <label className="field">Start time<input type="datetime-local" name="starts" required /></label>
    <label className="field">UTC offset at the meeting time<input name="offset" required pattern="[+-][0-9]{2}:[0-9]{2}" placeholder="-08:00" /><small>Use the event date’s offset, including daylight saving time.</small></label>
    <label className="field">Venue or online room name<input name="venue" required /></label>
    <label className={styles.check}><input type="checkbox" name="online" /> Online meeting</label>
    <label className="field">Online meeting link<input name="joinUrl" type="url" placeholder="https://…" /></label>
    <label className="field">Public registration or host information link<input name="sourceUrl" type="url" required placeholder="https://…" /></label>
    <label className={styles.check}><input type="checkbox" name="consent" required /> The host has agreed, and I have confirmed this time, venue and registration information.</label>
    <div className={styles.actions}><button className="primary" disabled={disabled}>Confirm and publish meeting</button><button type="button" className="outline" disabled={disabled} onClick={() => void act({ action: "reject", id: item.id }, "Proposal dismissed.")}>Dismiss proposal</button></div>
  </form></details>;
}
