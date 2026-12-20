"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import type { brainDashboard } from "@/lib/automation/brain-admin";
import type { automationDashboard } from "@/lib/automation/service";
import type { NewsPreview } from "@/lib/automation/preview";
import { activityFilters, activityLabels, consoleState, waitingReason, type ActivityFilter } from "@/lib/automation/console";
import { AutomationDesk } from "../automation/desk";
import { newsPresets } from "@/lib/automation/news-catalog";
import { AutoPanel } from "./auto-panel";
import { ArticleReviewCard, proposalFromDecision, reviewFromDecision } from "./review-panel";
import styles from "./view.module.css";

type Brain = Awaited<ReturnType<typeof brainDashboard>>;
type Automation = Awaited<ReturnType<typeof automationDashboard>>;
type Tab = "overview" | "sources" | "activity" | "controls";
const tabs: { id: Tab; label: string }[] = [{ id: "overview", label: "Start here" }, { id: "sources", label: "News sources" }, { id: "activity", label: "Review queue" }, { id: "controls", label: "Publishing & setup" }];
const date = (s: string | null) => s ? new Date(s).toLocaleString("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "short" }) : "Not yet";
type Act = (body: unknown, message: string, endpoint?: string) => Promise<void>;

export function BrainView({ initial, automation }: { initial: Brain; automation: Automation }) {
  const [brain, setBrain] = useState(initial);
  const [automationData, setAutomationData] = useState(automation);
  const [tab, setTab] = useState<Tab>("overview");
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [offline, setOffline] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [selection, setSelection] = useState(initial.articles[0]?.id || "");
  const [preview, setPreview] = useState<{ title: string; result: NewsPreview } | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [previewTitle, setPreviewTitle] = useState("");
  const [focusPreview, setFocusPreview] = useState(false);
  const version = useRef(0);
  const refresh = useCallback(async () => {
    const requestVersion = ++version.current;
    const response = await fetch(`/api/admin/brain?status=${filter}`, { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not refresh SHP AI.");
    if (requestVersion === version.current) { setBrain(result); setOffline(false); }
  }, [filter]);
  useEffect(() => {
    let live = true;
    const check = () => { void refresh().catch(() => { if (live) setOffline(true); }); };
    check(); const interval = setInterval(check, 15_000);
    return () => { live = false; clearInterval(interval); };
  }, [refresh]);
  useEffect(() => {
    if (tab !== "controls") return;
    let live = true;
    void fetch("/api/admin/automation", { cache: "no-store" }).then(async r => { const next = await r.json(); if (!r.ok) throw new Error(next.error); if (live) setAutomationData(next); }).catch(() => { if (live) setError("Publishing details could not refresh. Showing the last loaded settings."); });
    return () => { live = false; };
  }, [tab]);
  useEffect(() => {
    if (!focusPreview || tab !== "overview") return;
    document.getElementById("article-preview")?.focus(); setFocusPreview(false);
  }, [focusPreview, tab]);
  async function act(body: unknown, message: string, endpoint = "/api/admin/brain") {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not complete that action.");
      setNotice(result.skipped ? result.reason : result.message || (result.notes?.length ? result.notes.join(" ") : message));
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not complete that action."); }
    finally { setBusy(false); }
  }
  async function previewArticle(articleId: string, title?: string) {
    if (!articleId || previewing) return;
    setSelection(articleId);
    setPreviewing(true); setPreviewError(""); setPreview(null); setPreviewTitle(title || brain.articles.find(a => a.id === articleId)?.title || "Selected article");
    setTab("overview"); setFocusPreview(true);
    try {
      const response = await fetch("/api/admin/brain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "preview", articleId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The article preview could not finish.");
      setPreview({ title: title || brain.articles.find(a => a.id === articleId)?.title || "Selected article", result: result.preview });
    } catch (e) { setPreviewError(e instanceof Error ? e.message : "The preview could not finish."); }
    finally { setPreviewing(false); }
  }
  const working = Boolean(brain.settings.lock_until && Date.parse(brain.settings.lock_until) > Date.now());
  const remaining = Math.max(0, brain.settings.daily_limit - brain.counts.today);
  const state = consoleState({ enabled: brain.settings.enabled, lockUntil: brain.settings.lock_until, pending: brain.counts.pending, eligiblePending: brain.counts.eligiblePending, inspectionRemaining: Math.max(0, 40 - brain.counts.inspectedToday), remaining, lastRunStatus: brain.runs[0]?.status, news: brain.settings.news_enabled, community: brain.settings.reactive_enabled, now: Date.now() });
  const activeSources = brain.sources.filter(s => s.enabled).length;
  const disabled = busy || previewing;
  const reviewStarted = useRef<number | null>(null);
  const review = () => { reviewStarted.current = Date.now(); void act({ action: "react" }, "Review started. Each article is listed below when it finishes. New drafts are edited from Drafts."); };
  useEffect(() => {
    if (!reviewStarted.current || working) return;
    const done = brain.recentNews.some((event) => event.finished_at && Date.parse(event.finished_at) >= (reviewStarted.current || 0));
    if (!done) return;
    document.getElementById("latest-review")?.scrollIntoView({ block: "start" });
    reviewStarted.current = null;
  }, [working, brain.recentNews]);
  const showPreview = () => { setTab("overview"); setFocusPreview(true); };
  const latestFinished = brain.runs.find(r => r.finished_at);
  const activeEvent = brain.active.find(e => e.decision?.action === "reviewing") || brain.active[0];
  return <section className={styles.brain}>
    <header className={styles.header}>
      <div><h1>SHP <em>AI</em></h1><p>Find real problems. Build on existing work. Help people take the next step.</p></div>
      <div className={styles.health}><span data-working={working && brain.settings.enabled} />{brain.settings.enabled ? working ? "Review in progress" : "Publishing allowed" : "Publishing paused"}<small>{brain.counts.today} / {brain.settings.daily_limit} new items used today · UTC</small></div>
    </header>
    <section className={styles.operating} data-mode={state.mode} aria-label="Current AI status">
      <div><h2>{state.title}</h2><p>{state.description}</p><small>{offline ? "Status could not refresh. " : "Status refreshes every 15 seconds. "}Last checked {date(brain.refreshedAt)}.</small></div>
      <div className={styles.operatingActions}>{brain.settings.enabled ? <><button className="primary" disabled={disabled || !state.canReview} onClick={review}>{working ? "Review in progress…" : "Review next 5"}</button><button className="textLink" disabled={disabled} onClick={() => void act({ action: "publishing", enabled: false }, "Publishing paused. Queued work is saved; a current review may finish its checks, but new writes are blocked.")}>Pause publishing</button></> : <><button className="primary" disabled={disabled || !brain.articles.length} onClick={showPreview}>Try an article preview</button><button className="textLink" onClick={() => setTab("controls")}>Set up publishing →</button></>}</div>
    </section>
    <nav className={styles.tabs} aria-label="SHP AI views">{tabs.map(t => <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}{t.id === "activity" && brain.counts.pending ? <small>{brain.counts.pending} waiting</small> : null}</button>)}</nav>
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}{notice ? <p role="status" className={styles.notice}>{notice}</p> : null}
    {offline ? <p role="status" className={styles.error}>The live status connection failed. The page may be out of date. <button className="textLink" onClick={() => void refresh().catch(() => setOffline(true))}>Reconnect</button></p> : null}
    {working ? <section className={styles.liveReview} role="status"><span className={styles.liveDot} /><div><h3>{activeEvent?.subject.title || "Worker is active"}</h3><p>{activeEvent?.decision?.reason || "Checking news, queued changes or coverage gaps. A worker can also be finishing a meeting or promotion check."}</p><small>{brain.counts.processing} items in the current batch · Last run started {date(brain.runs[0]?.started_at || null)}. Finished articles are listed below.</small></div></section> : null}
    <AutoPanel enabled={brain.auto.enabled} ready={brain.auto.ready} runs={brain.auto.runs} busy={disabled} onToggle={(enabled) => void act({ action: "auto", enabled }, enabled ? "Auto is on. It runs every 6 hours." : "Auto is off.")} onRun={() => void act({ action: "autoRun" }, "Auto run started. This list updates when it finishes.")} />
    <LatestReview brain={brain} />

    {tab === "overview" ? <>
      <section className={styles.intro}><p><Link href="/admin/goals">Review goal proposals →</Link> · New ideas follow approved goals; newly suggested goals wait for admin review.</p><h2>From a headline to something people can work on.</h2><p>SHP AI reads approved news and changes inside SHP. For each article it checks whether there is a real problem, then compares published problems and drafts. It recommends a new draft, a source on an existing problem, or a skip. You can override that recommendation. News never publishes a problem on its own. AI contributions are always named <strong>SHP AI</strong>.</p></section>
      <ol className={styles.steps}>
        <li><span>1</span><div><h3>Bring in real leads</h3><p>{activeSources ? `${activeSources} sources are enabled. Fetching adds dated headlines to the queue, even while publishing is paused.` : "Connect a source for a city, state or country, then fetch its latest headlines."}</p><button className="textLink" disabled={disabled || !brain.settings.news_enabled || !activeSources} onClick={() => void act({ action: "fetch" }, "Headlines fetched. They are queued leads, not published problems.")}>Fetch latest headlines →</button><button className="textLink" onClick={() => setTab("sources")}>Manage sources</button></div></li>
        <li><span>2</span><div><h3>Try a private preview</h3><p>Choose one article below. See each check, any matching problems, and the recommended outcome. A preview does not publish anything. Saving a draft is a separate step.</p><button className="textLink" disabled={disabled || !brain.articles.length} onClick={showPreview}>Choose an article →</button></div></li>
        <li><span>3</span><div><h3>Review the queue</h3><p>Review five queued items at a time. A new problem is saved as a draft. Open it from the list above, or from <Link href="/admin/problems?view=drafts">Drafts</Link>, then publish it when it should be public. The shared limit is {brain.settings.daily_limit} new items per day.</p><button className="textLink" onClick={() => setTab("controls")}>Publishing & automatic runs →</button></div></li>
      </ol>
      <section className={styles.preview} id="article-preview" tabIndex={-1} aria-busy={previewing}>
        <div className={styles.sectionHead}><div><h2>Article preview</h2><p>See whether an article should become a new draft, be added to an existing problem, or be skipped. Previews do not publish.</p></div><span className={styles.previewLabel}>Private review</span></div>
        <details className={styles.small}><summary>What does the review check?</summary><p>Each article is checked in plain language: whether it is a problem people can work on, whether the place is clear, whether it is too vague or too narrow, whether it is still unresolved, whether it is recent, and whether a published problem or draft already covers it. A close match is recommended as a source on that problem. Anything you save from here stays a draft until you publish it.</p></details>
        {brain.articles.length ? <div className={styles.previewForm}><label className="field">Article to preview<select value={selection || brain.articles[0].id} onChange={e => setSelection(e.target.value)}>{selection && !brain.articles.some(a => a.id === selection) ? <option value={selection}>{previewTitle || "Selected queued article"}</option> : null}{brain.articles.map(a => <option key={a.id} value={a.id}>{a.title}</option>)}</select></label><button className="primary" disabled={disabled} onClick={() => void previewArticle(selection || brain.articles[0].id)}>{previewing ? "Reading & checking…" : "Preview this article"}</button></div> : <p>Connect a source and fetch headlines first. No article is available to preview yet.</p>}
        {previewing ? <div role="status" className={styles.previewResult}><h3>Reviewing: {previewTitle}</h3><p>Opening the original article, checking its evidence and comparing existing problems. This can take a few minutes. This preview cannot publish.</p></div> : null}
        {previewError ? <p role="alert" className={styles.error}>{previewError} The queue is unchanged. You can try a different article.</p> : null}
        {preview ? <div role="status" className={styles.previewResult}><small>Checked {date(preview.result.checkedAt)} · Nothing published by this preview</small>{preview.result.review ? <ArticleReviewCard review={preview.result.review} proposal={preview.result.proposal ?? null} busy={disabled} onChoose={(choice) => void act({ action: "apply", articleId: selection || brain.articles[0]?.id, outcome: choice.outcome, issueId: choice.issueId, reason: preview.result.review?.reason, proposal: choice.outcome === "new" ? preview.result.proposal ?? null : null }, "Choice saved.")} /> : <><h3>{preview.result.output ? `Would save: ${preview.result.output.label.toLowerCase()}` : "Would skip this article"}</h3><p>{preview.result.reason}</p></>}{preview.result.output?.body && !preview.result.review ? <p className={styles.pre}>{preview.result.output.body}</p> : null}{preview.result.output?.sources.map(source => <p key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.title || "Original source"} ↗</a></p>)}<p className={styles.small}>This is a private test of “{preview.title}”. A later queue review checks the evidence and the database again.</p></div> : null}
      </section>
      <section className={styles.section}><div className={styles.sectionHead}><div><h2>Is it working?</h2><p>Collection, review and contribution are separate steps. These are real database totals.</p></div><button className="textLink" onClick={() => setTab("activity")}>Inspect the queue →</button></div><div className={styles.metrics}><div><b>{brain.counts.pending}</b><span>Waiting for review</span></div><div><b>{brain.counts.reviewedToday}</b><span>Decisions finished today</span></div><div><b>{brain.counts.today}</b><span>New items today, including private proposals</span></div></div><p className={styles.small}>{latestFinished ? `Last run finished ${date(latestFinished.finished_at)}: ${latestFinished.status}, ${latestFinished.created_count} new items.` : "No worker run has finished yet. Imported headlines alone do not mean the AI has reviewed them."}</p></section>
      <Contributions brain={brain} />
    </> : null}

    {tab === "sources" ? <>
      <div className={styles.sectionHead}><div><h2>News sources</h2><p>Each source watches one city, state or country. Fetching imports headlines; a separate review decides whether they deserve a contribution.</p></div><button className="outline" disabled={disabled || !brain.settings.news_enabled} onClick={() => void act({ action: "fetch" }, "Recent headlines imported. Open Review queue to inspect them.")}>{busy ? "Fetching…" : "Fetch latest headlines"}</button></div>
      {!brain.settings.news_enabled ? <p className={styles.error}>News collection is paused. Enable news research in Publishing & setup before fetching.</p> : null}
      <details className={styles.feedChoices}><summary>Connect another public feed</summary><p className={styles.small}>CNN uses Google News for discovery; the AI still needs the original CNN article. These presets watch US reporting.</p><div className={styles.feedOptions}>{newsPresets.map(source => <article key={source.url}><h3>{source.name}</h3><p>{source.description}</p><button className="textLink" disabled={disabled || brain.sources.some(s => s.url === source.url)} onClick={() => void act({ action: "source", value: { name: source.name, url: source.url, geoLevel: "country", city: null, state: null, country: "United States", enabled: true } }, "Source connected. Fetch headlines to populate its queue.")}>{brain.sources.some(s => s.url === source.url) ? "Already connected" : "Connect feed →"}</button></article>)}</div></details>
      <div className={styles.twoColumn}><section><h3>Connected sources · {activeSources} enabled</h3>{brain.sources.length ? brain.sources.map(source => { const target = brain.targets.find(t => t.id === source.target_id); return <article className={styles.source} key={source.id}><h3>{source.name}</h3><p>{target ? [target.city, target.state, target.country].filter(Boolean).join(", ") : "Coverage place unavailable"}</p><small>{source.enabled ? "Enabled" : "Paused"} · {source.last_checked_at ? `Last checked ${date(source.last_checked_at)}` : "Not fetched yet"}</small>{source.last_error ? <p className={styles.error}>{source.last_error}</p> : source.last_checked_at ? <p className={styles.small}>Last feed check succeeded. Headlines still need a separate review.</p> : null}<div className={styles.inlineActions}><a href={source.url} target="_blank" rel="noreferrer">Open feed ↗</a><button className="textLink" disabled={disabled} onClick={() => void act({ action: "sourceToggle", value: { id: source.id, enabled: !source.enabled } }, "Source updated.")}>{source.enabled ? "Pause source" : "Enable source"}</button></div></article>; }) : <p>No sources connected yet.</p>}</section><SourceForm busy={disabled} act={act} /></div>
      <section className={styles.section}><h2>Latest imported headlines</h2><p className={styles.small}>Showing the latest {brain.articles.length} imported leads. A headline is not a published SHP problem.</p>{brain.articles.map(article => <article className={styles.headline} key={article.id}><time>{new Date(article.published_at).toLocaleDateString("en-US", { timeZone: "America/Los_Angeles" })}</time><div><a href={article.url} target="_blank" rel="noreferrer"><strong>{article.title}</strong></a><p>{brain.sources.find(s => s.id === article.source_id)?.name}</p><button className="textLink" disabled={disabled} onClick={() => void previewArticle(article.id, article.title)}>Preview this article</button></div></article>)}</section>
      <p className={styles.small}>Each fetch checks up to five sources, rotating the least recently checked first. Fetch again to check the next group. A source error is shown next to that source.</p>
    </> : null}

    {tab === "activity" ? <>
      <div className={styles.sectionHead}><div><h2>What’s waiting. What happened.</h2><p>Every headline or community change gets a decision. “Waiting” means the AI has not completed a review; “Skipped” is a completed decision to leave it alone.</p></div><button className="outline" disabled={disabled} onClick={() => void refresh().catch(e => setError(e.message))}>Refresh status</button></div>
      <div className={styles.filters} aria-label="Filter review queue">{activityFilters.map(value => { const count = value === "pending" ? brain.counts.pending : value === "processing" ? brain.counts.processing : value === "completed" ? brain.counts.completed : value === "ignored" ? brain.counts.skipped : value === "failed" ? brain.counts.failed : null; return <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{activityLabels[value]}{count !== null ? <small>{count}</small> : null}</button>; })}</div>
      {brain.activityFilter !== filter ? <p role="status">Loading {activityLabels[filter].toLowerCase()}…</p> : <><p className={styles.small}>Showing {brain.events.length} of {brain.eventTotal} {filter === "all" ? "activity records" : activityLabels[filter].toLowerCase()} · newest first. Status refreshes every 15 seconds.</p><Activity brain={brain} busy={disabled} act={act} previewArticle={previewArticle} /></>}
      <RunHistory brain={brain} />
    </> : null}

    {tab === "controls" ? <>
      <section className={styles.publishing}><h2>Allow the AI to contribute</h2><p>Publishing permits manual reviews and configured automatic jobs to create SHP content. They share a limit of <strong>{brain.settings.daily_limit} new items per UTC day</strong>. A news article is never published on its own: a passing article is saved as a draft, or held so you can attach it to an existing problem. All AI messages are attributed to SHP AI. Private previews remain available while this is off.</p><div className={styles.actions}><button className={brain.settings.enabled ? "outline" : "primary"} disabled={disabled} onClick={() => void act({ action: "publishing", enabled: !brain.settings.enabled }, brain.settings.enabled ? "Publishing paused. Queued work is saved." : "Publishing enabled. Review the next five items when ready. This switch does not start a job or configure automatic connections.")}>{brain.settings.enabled ? "Pause AI publishing" : "Enable AI publishing"}</button><button className="outline" disabled={disabled || !state.canReview} onClick={review}>Review next 5</button></div><p className={styles.small}>A review can add a problem, propose an idea, contribute to chat, find a public meeting or draft a private meeting proposal. Meeting proposals need a confirmed host and logistics before they can appear on the calendar.</p></section>
      <section className={styles.section}><h2>Automatic runs: what is connected?</h2><p>Manual reviews work separately from these connections. A configured credential is not proof that a scheduled job or webhook has run.</p><div className={styles.connections}><article><h3>Daily coverage sweep</h3><strong>{brain.cronReady ? "Credential configured" : "Setup needed — daily runs are not ready"}</strong><p>The app declares a daily sweep at 15:00 UTC. {brain.cronReady ? "Check Vercel Cron logs and the run history below to confirm delivery." : "A server-only scheduling credential must be configured before the protected job can accept requests."}</p></article><article><h3>Auto mode</h3><strong>{brain.auto.ready ? brain.auto.enabled ? "On" : "Off" : "Migration needed"}</strong><p>A separate job at minute 0 every 6 hours reviews a small batch and fills empty fields. New problems stay drafts. It uses the same scheduling credential as the daily sweep.</p></article><article><h3>React to new activity</h3><strong>{brain.reactionEndpointReady ? brain.settings.last_reaction_at ? "A wake-up request has been received" : "Credential configured; no wake-up received yet" : "Setup needed — automatic wake-ups are not ready"}</strong><p>{brain.settings.last_reaction_at ? `Last request received ${date(brain.settings.last_reaction_at)}. Check the review outcomes to confirm work completed.` : "The database saves changes to the queue. A connected webhook must wake the worker; the queue alone does not prove the AI is running."}</p></article></div><details className={styles.setupHelp}><summary>Connection setup and how to verify it</summary><ol><li>In the Vercel project, configure CRON_SECRET for the declared daily job. Never enter credentials in a news source or chat.</li><li>Configure SHP_REACTION_SECRET in Vercel and the matching authorization header on a Supabase INSERT webhook for shp.brain_events, pointing to /api/ai/react.</li><li>Enable publishing, then confirm a completed run and its actual decisions below. Credential presence alone is not a delivery test.</li></ol><p>These are infrastructure settings. Enabling a review input below does not create the connections. The worker also has a separate limit of 40 queued checks per UTC day, including skips.</p></details></section>
      <section className={styles.observerControls}><h2>Choose what enters reviews</h2><label><input type="checkbox" checked={brain.settings.reactive_enabled} disabled={disabled} onChange={e => void act({ action: "settings", value: { reactive: e.target.checked, news: brain.settings.news_enabled } }, "Community reviews updated.")} /> Review community changes</label><p className={styles.small}>Human messages, problem edits, idea steps, votes, meetings and coverage requests can prompt a useful next step. The AI can also decide to stay quiet.</p><label><input type="checkbox" checked={brain.settings.news_enabled} disabled={disabled} onChange={e => void act({ action: "settings", value: { reactive: brain.settings.reactive_enabled, news: e.target.checked } }, "News research updated.")} /> Collect and review news</label><p className={styles.small}>Read original articles, verify a continuing civic problem, and check the database before adding anything.</p></section>
      <AutomationDesk key={`${brain.settings.enabled}-${brain.settings.daily_limit}`} initial={{ ...automationData, settings: { ...automationData.settings, enabled: brain.settings.enabled, daily_limit: brain.settings.daily_limit } }} scheduleConfigured={brain.cronReady} onUpdated={next => { setAutomationData(next); void refresh().catch(() => setOffline(true)); }} />
    </> : null}
  </section>;
}

function Activity({ brain, busy, act, previewArticle }: { brain: Brain; busy: boolean; act: Act; previewArticle: (id: string, title?: string) => Promise<void> }) {
  if (!brain.events.length) return <p className={styles.empty}>{brain.activityFilter === "all" ? "No changes have entered the queue yet. Connect a news source and fetch headlines to begin." : `No ${activityLabels[brain.activityFilter].toLowerCase()} items in this view.`}</p>;
  return <div className={styles.timeline}>{brain.events.map(event => {
    const stale = event.status === "processing" && (!brain.settings.lock_until || Date.parse(brain.settings.lock_until) <= Date.now());
    const status = stale ? "Awaiting recovery" : activityLabels[event.status as ActivityFilter] || event.status;
    const pending = event.status === "pending";
    const reason = pending ? waitingReason({ enabled: brain.settings.enabled, news: brain.settings.news_enabled, community: brain.settings.reactive_enabled, table: event.entity_table, error: event.error }) : event.status === "processing" ? (!brain.settings.lock_until || Date.parse(brain.settings.lock_until) <= Date.now()) ? "The previous worker is no longer active. Run a coverage sweep in Publishing & setup to recover this saved item." : event.decision?.reason || "Reserved in the current batch. Waiting for its review step to begin." : event.decision?.reason || event.error || "No outcome was recorded.";
    const review = reviewFromDecision(event.decision);
    const proposal = proposalFromDecision(event.decision);
    return <article className={styles.event} key={event.id} data-status={event.status}><time>{date(event.last_seen_at)}</time><div><div className={styles.eventTitle}><small>{[event.subject.input, event.subject.sourceName, event.subject.place].filter(Boolean).join(" · ")}</small><strong>{status}</strong></div><h3>{event.subject.title}</h3><p>{event.outcome && event.entity_table === "news_articles" && !pending ? `${event.outcome.label}. ${event.outcome.detail}` : reason}</p>{event.outcome?.editHref ? <p className={styles.inlineActions}><Link href={event.outcome.editHref}>Review and edit this draft</Link>{event.outcome.previewHref ? <Link href={event.outcome.previewHref}>Preview</Link> : null}</p> : null}{event.outcome?.problemHref ? <p><Link href={event.outcome.problemHref}>Open the problem</Link></p> : null}{event.result ? <div className={styles.outcome}><strong>{event.result.label}{event.result.status === "draft" ? " · not public" : ""}</strong><p>{event.result.title}</p>{event.result.href ? <Link href={event.result.href}>View contribution →</Link> : null}</div> : null}{review ? <ArticleReviewCard review={review} proposal={proposal} savedIssueId={event.result?.status === "draft" && event.result.href?.startsWith("/problems/") ? Number(event.result.href.split("/").pop()) : null} busy={busy} onChoose={(choice) => void act({ action: "apply", articleId: event.entity_id, outcome: choice.outcome, issueId: choice.issueId, reason: review.reason, proposal: choice.outcome === "new" ? proposal : null }, "Choice saved.")} /> : null}<div className={styles.inlineActions}>{event.subject.url ? <a href={event.subject.url} target="_blank" rel="noreferrer">Read original article ↗</a> : null}{event.entity_table === "news_articles" ? <button className="textLink" disabled={busy} onClick={() => void previewArticle(event.entity_id, event.subject.title)}>Preview without publishing</button> : null}{event.issue_id && !event.result?.href ? <Link href={`/problems/${event.issue_id}`}>Open problem →</Link> : null}{event.status === "failed" ? <button className="textLink" disabled={busy} onClick={() => void act({ action: "retry", id: event.id }, "Another attempt is queued. Start a review when publishing is enabled.")}>Queue another attempt</button> : null}</div><details className={styles.technical}><summary>Review details</summary><p>Received {date(event.created_at)} · Attempts {event.attempts} / 3</p>{event.claimed_at ? <p>Last picked up {date(event.claimed_at)}</p> : <p>Not picked up by a worker yet.</p>}{event.finished_at ? <p>Decision finished {date(event.finished_at)}</p> : null}<small>Record {event.id} · {event.entity_table} · {event.event_type}</small></details></div></article>;
  })}</div>;
}

function LatestReview({ brain }: { brain: Brain }) {
  return <section className={styles.section} id="latest-review">
    <div className={styles.sectionHead}><div><h2>What the last review did</h2><p>A new problem is a draft until you publish it. Skipped articles stay off the site.</p></div><Link href="/admin/problems?view=drafts">Drafts{brain.draftCount ? ` (${brain.draftCount})` : ""}</Link></div>
    {brain.recentNews.length ? <div className={styles.timeline}>{brain.recentNews.map((event) => <article className={styles.event} key={event.id}><time>{date(event.finished_at)}</time><div><h3>{event.subject.title}</h3><p><strong>{event.outcome?.label || "Reviewed"}.</strong> {event.outcome?.detail}</p><div className={styles.inlineActions}>{event.outcome?.editHref ? <Link href={event.outcome.editHref}>Review and edit</Link> : null}{event.outcome?.kind === "draft" && event.outcome.previewHref ? <Link href={event.outcome.previewHref}>Preview</Link> : null}{event.outcome?.problemHref ? <Link href={event.outcome.problemHref}>Open the problem</Link> : null}{event.subject.url ? <a href={event.subject.url} target="_blank" rel="noreferrer">Read the article</a> : null}</div></div></article>)}</div> : <p className={styles.empty}>No article has finished a review yet.</p>}
    {brain.drafts.length ? <div className={styles.outputs}>{brain.drafts.map((draft) => <article key={draft.id}><small>Draft · hidden until you publish it</small><h3>{draft.title}</h3><p>{draft.place}</p><div className={styles.inlineActions}><Link href={draft.editHref}>Review and edit</Link><Link href={draft.previewHref}>Preview</Link></div></article>)}</div> : null}
  </section>;
}

function Contributions({ brain }: { brain: Brain }) {
  return <section className={styles.section}><h2>What the AI has contributed</h2>{brain.outputs.length ? <div className={styles.outputs}>{brain.outputs.map(item => <article key={item.id}><small>{item.label} · {item.status === "draft" ? "Private proposal" : item.status === "published" ? "Published" : item.status} · {date(item.created_at)}</small><h3>{item.title}</h3>{item.event_id ? <Link href={`/meetings?event=${item.event_id}`}>View meeting →</Link> : item.issue_id ? <Link href={item.status === "draft" && item.kind === "problem" ? `/admin/problems/${item.issue_id}/edit` : `/problems/${item.issue_id}`}>{item.status === "draft" && item.kind === "problem" ? "Review and edit this draft" : "View in its problem →"}</Link> : null}</article>)}</div> : <div className={styles.empty}><h3>No AI contributions yet</h3><p>Headlines have to pass a review before anything appears here. Start with a private preview above; enable publishing and run a review when you want real contributions.</p></div>}</section>;
}
function RunHistory({ brain }: { brain: Brain }) {
  return <section className={styles.section}><h2>Worker runs</h2><p className={styles.small}>A completed run proves the worker finished, even if it found nothing worth publishing. Skipped articles and private previews do not count as new content.</p>{brain.runs.length ? brain.runs.map(run => <details key={run.id} className={styles.run}><summary>{date(run.started_at)} · {run.status} · {run.created_count} new items</summary><p>{run.finished_at ? `Finished ${date(run.finished_at)}` : "No finish recorded yet. A run can take several minutes; an expired lease is recovered by the next worker."}</p>{run.error ? <p className={styles.error}>{run.error}</p> : null}<ul>{(Array.isArray(run.notes) ? run.notes : []).map((note: string, i: number) => <li key={i}>{note}</li>)}</ul></details>) : <p className={styles.empty}>No worker has run yet. Fetching headlines fills the queue, and a private preview tests one article. Neither starts a publishing run.</p>}</section>;
}

function SourceForm({ busy, act }: { busy: boolean; act: (body: unknown, message: string) => Promise<void> }) {
  const [level, setLevel] = useState("city");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const fields = new FormData(e.currentTarget);
    void act({ action: "source", value: { name: fields.get("name"), url: fields.get("url"), geoLevel: level, city: level === "city" ? fields.get("city") : null, state: level !== "country" ? fields.get("state") || null : null, country: fields.get("country"), enabled: true } }, "Source added. Fetch news now to inspect its latest headlines.");
  }
  return <form className={styles.sourceForm} onSubmit={submit}><h3>Add a news source</h3><label className="field">Outlet name<input name="name" required maxLength={120} placeholder="A local newsroom or official news feed" /></label><label className="field">Website or RSS/Atom URL<input name="url" type="url" required placeholder="https://…" /><small>We can discover feeds advertised by the website. Public feeds work best.</small></label><label className="field">Coverage level<select value={level} onChange={e => setLevel(e.target.value)}><option value="city">City</option><option value="state">State or region</option><option value="country">Country</option></select></label>{level === "city" ? <label className="field">City<input name="city" required maxLength={120} /></label> : null}{level !== "country" ? <label className="field">State or region<input name="state" required maxLength={120} /></label> : null}<label className="field">Country<input name="country" defaultValue="United States" required maxLength={120} /></label><p className={styles.small}>Only add sources you want SHP AI to research. It can create sourced problems, proposed ideas or research updates within this geography. Reports and allegations retain their attribution.</p><button className="primary" disabled={busy}>Add source</button></form>;
}
