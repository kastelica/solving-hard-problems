"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import type { brainDashboard } from "@/lib/automation/brain-admin";
import type { automationDashboard } from "@/lib/automation/service";
import { AutomationDesk } from "../automation/desk";
import { newsPresets } from "@/lib/automation/news-catalog";
import styles from "./view.module.css";

type Brain = Awaited<ReturnType<typeof brainDashboard>>;
type Automation = Awaited<ReturnType<typeof automationDashboard>>;
type Tab = "overview" | "sources" | "activity" | "controls";
const tabs: { id: Tab; label: string }[] = [{ id: "overview", label: "Overview" }, { id: "sources", label: "News sources" }, { id: "activity", label: "Activity" }, { id: "controls", label: "Automation" }];
const date = (s: string | null) => s ? new Date(s).toLocaleString() : "Not yet";

export function BrainView({ initial, automation }: { initial: Brain; automation: Automation }) {
  const [brain, setBrain] = useState(initial);
  const [tab, setTab] = useState<Tab>("overview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [offline, setOffline] = useState(false);
  const refresh = useCallback(async () => {
    const response = await fetch("/api/admin/brain", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not refresh SHP AI.");
    setBrain(result); setOffline(false);
  }, []);
  useEffect(() => {
    const interval = setInterval(() => { void refresh().catch(() => setOffline(true)); }, 15_000);
    return () => clearInterval(interval);
  }, [refresh]);
  async function act(body: unknown, message: string, endpoint = "/api/admin/brain") {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not complete that action.");
      setNotice(result.skipped ? result.reason : result.notes?.length ? result.notes.join(" ") : message);
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not complete that action."); }
    finally { setBusy(false); }
  }
  const working = brain.settings.enabled && brain.settings.lock_until && Date.parse(brain.settings.lock_until) > Date.now();
  const state = !brain.settings.enabled ? "Paused" : working ? "Working" : brain.counts.today >= brain.settings.daily_limit ? "Daily limit reached" : "Ready";
  const activeSources = brain.sources.filter(s => s.enabled).length;
  const remaining = Math.max(0, brain.settings.daily_limit - brain.counts.today);
  return <section className={styles.brain}>
    <header className={styles.header}><div><h1>SHP <em>AI</em></h1><p>A shared understanding. A useful next move.</p></div><div className={styles.health}><span data-working={Boolean(working)} />{state}<small>{remaining} of {brain.settings.daily_limit} new items available today</small></div></header>
    <nav className={styles.tabs} aria-label="SHP AI views">{tabs.map(t => <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}{t.id === "activity" && brain.counts.pending ? <small>{brain.counts.pending}</small> : null}</button>)}</nav>
    {error ? <p role="alert" className={styles.error}>{error}</p> : null}{notice ? <p role="status" className={styles.notice}>{notice}</p> : null}{offline ? <p role="status">Live status could not refresh. Showing the last successful snapshot from {date(brain.refreshedAt)}.</p> : null}
    {tab === "overview" ? <>
      <div className={styles.overview}><div className={styles.statement}><span className={styles.number}>01 — Notice</span><h2>Pay attention.<br />Find a way forward.</h2><p>SHP AI listens for changes in problems, ideas, meetings and chat. It checks the current context, finds relevant evidence and chooses whether a contribution would help.</p><div className={styles.actions}><button className="primary" type="button" aria-describedby="review-help" disabled={busy || !brain.settings.enabled || Boolean(working) || !remaining} onClick={() => void act({ action: "react" }, "Review requested for up to five pending items. Follow the decisions in Activity; nothing is guaranteed to be published.")}>Review pending news & changes</button><button className="outline" type="button" disabled={busy || !brain.settings.enabled} onClick={() => void act({ action: "run" }, "Daily sweep finished.", "/api/admin/automation")}>{busy ? "Working…" : "Run a daily sweep"}</button></div><p className={styles.small} id="review-help">A signal is an imported headline or a change inside SHP. Review checks up to five queued items: verify the evidence, compare existing problems, then create, update or skip. It can publish within your allowance. It does not fetch fresh headlines.{!brain.settings.enabled ? " Publishing is paused; enable it under Automation to run a review." : ""} Every AI comment is named SHP AI.</p></div>
        <aside className={styles.readout}><div><b>{brain.counts.pending}</b><span>Signals waiting</span></div><div><b>{activeSources}</b><span>News sources enabled</span></div><div><b>{brain.counts.today}</b><span>Items created today</span></div><div><b>{automation.proposals.length}</b><span>Meetings needing a host and logistics</span></div></aside></div>
      <div className={styles.twoColumn}><section><h2>Three ways in. One judgment.</h2><ol className={styles.inputs}><li><b>Community activity</b><p>New problems, human messages, idea steps, votes, supporters, meetings and map changes enter the observation queue.</p></li><li><b>Reality outside SHP</b><p>Approved news feeds supply dated leads. The AI opens the actual article before deciding what is relevant to its city, state or country.</p></li><li><b>Gaps in coverage</b><p>US cities, states and member requests guide research into places that need useful problems, ideas and meetings.</p></li></ol></section>
        <section><h2>Observer status</h2><dl className={styles.status}><div><dt>Community reactions</dt><dd>{brain.settings.reactive_enabled ? "Enabled" : "Paused"}</dd></div><div><dt>News research</dt><dd>{brain.settings.news_enabled ? "Enabled" : "Paused"}</dd></div><div><dt>Reaction endpoint</dt><dd>{brain.reactionEndpointReady ? "Secret configured" : "Needs setup"}</dd></div><div><dt>Last webhook wake-up</dt><dd>{date(brain.settings.last_reaction_at)}</dd></div><div><dt>Daily fallback</dt><dd>15:00 UTC</dd></div></dl><p className={styles.small}>Database triggers keep a durable queue. A connected Supabase webhook wakes the worker promptly. The daily sweep catches queued work if a wake-up is missed.</p><button type="button" className="textLink" onClick={() => setTab("controls")}>Manage publishing and connections →</button></section></div>
      <section className={styles.section}><div className={styles.sectionHead}><h2>Recent judgment</h2><button className="textLink" type="button" onClick={() => setTab("activity")}>See the full trail →</button></div><Activity events={brain.events.slice(0, 6)} busy={busy} act={act} /></section>
    </> : null}
    {tab === "sources" ? <>
      <div className={styles.sectionHead}><div><h2>Read the world, locally.</h2><p>Add an outlet’s RSS/Atom feed or website, then tell SHP which place it should cover.</p></div><button className="outline" type="button" disabled={busy || !brain.settings.news_enabled} onClick={() => void act({ action: "fetch" }, "Sources checked. Eligible headlines are queued for analysis.")}>{busy ? "Checking…" : "Fetch news now"}</button></div>
      <section className={styles.section}><h3>Start with a public feed</h3><p className={styles.small}>These watch for US problems. CNN uses Google News for discovery because its legacy RSS feeds are unavailable; the AI must still read the original CNN article. Adding a source does not enable publishing.</p><div className={styles.feedOptions}>{newsPresets.map(source => <article key={source.url}><h3>{source.name}</h3><p>{source.description}</p><button type="button" className="textLink" disabled={busy || brain.sources.some(s => s.url === source.url)} onClick={() => void act({ action: "source", value: { name: source.name, url: source.url, geoLevel: "country", city: null, state: null, country: "United States", enabled: true } }, "Source connected. Fetch news now to queue its latest headlines.")}>{brain.sources.some(s => s.url === source.url) ? "Already connected" : "Connect feed →"}</button></article>)}</div></section>
      <div className={styles.twoColumn}><SourceForm busy={busy} act={act} /><section><h3>Your sources</h3>{brain.sources.length ? brain.sources.map(source => {
        const target = brain.targets.find(t => t.id === source.target_id);
        return <article className={styles.source} key={source.id}><div><h3>{source.name}</h3><span>{target ? [target.city, target.state, target.country].filter(Boolean).join(", ") : "Place unavailable"}</span></div><p><a href={source.url} target="_blank" rel="noreferrer">Open outlet ↗</a>{source.feed_url ? <> · <a href={source.feed_url} target="_blank" rel="noreferrer">Feed ↗</a></> : null}</p><small>Last checked {date(source.last_checked_at)} · {source.enabled ? "Enabled" : "Paused"}</small>{source.last_error ? <p className={styles.error}>{source.last_error}</p> : null}<button type="button" className="textLink" disabled={busy} onClick={() => void act({ action: "sourceToggle", value: { id: source.id, enabled: !source.enabled } }, "Source updated.")}>{source.enabled ? "Pause source" : "Enable source"}</button></article>;
      }) : <p>No outlets connected yet. Add the first source to start a news watchlist.</p>}</section></div>
      <section className={styles.section}><h2>Headlines entering SHP</h2><p className={styles.small}>Headlines are leads, not automatically published problems. The AI fetches the article, checks the place, matches existing work and records its decision.</p>{brain.articles.map(article => <article className={styles.headline} key={article.id}><time>{new Date(article.published_at).toLocaleDateString()}</time><div><a href={article.url} target="_blank" rel="noreferrer"><strong>{article.title}</strong></a><p>{brain.sources.find(s => s.id === article.source_id)?.name}</p>{brain.events.find(e => e.entity_table === "news_articles" && e.entity_id === article.id)?.decision ? <small>{brain.events.find(e => e.entity_table === "news_articles" && e.entity_id === article.id)?.decision?.reason}</small> : null}</div></article>)}</section>
      <p className={styles.small}>The daily sweep checks up to five sources, rotating those least recently checked. Fetch now checks the next sources immediately. For frequent news checks, connect an external scheduler to the protected wake-up endpoints as described in the setup guide.</p>
    </> : null}
    {tab === "activity" ? <><div className={styles.sectionHead}><div><h2>What it noticed. What it did.</h2><p>{brain.counts.processing} processing · {brain.counts.failed} need attention</p></div><button className="outline" type="button" disabled={busy} onClick={() => void refresh().catch(e => setError(e.message))}>Refresh</button></div><Activity events={brain.events} busy={busy} act={act} /></> : null}
    {tab === "controls" ? <><section className={styles.observerControls}><h2>Where SHP AI pays attention</h2><label><input type="checkbox" checked={brain.settings.reactive_enabled} disabled={busy} onChange={e => void act({ action: "settings", value: { reactive: e.target.checked, news: brain.settings.news_enabled } }, "Community observation updated.")} /> React to community changes</label><label><input type="checkbox" checked={brain.settings.news_enabled} disabled={busy} onChange={e => void act({ action: "settings", value: { reactive: brain.settings.reactive_enabled, news: e.target.checked } }, "News research updated.")} /> Research approved news sources</label><p className={styles.small}>The shared publishing switch and daily allowance below govern both inputs. Proposals cannot announce a meeting until a real host and logistics are confirmed.</p></section><AutomationDesk initial={automation} /></> : null}
  </section>;
}

function Activity({ events, busy, act }: { events: Brain["events"]; busy: boolean; act: (body: unknown, message: string) => Promise<void> }) {
  if (!events.length) return <p className={styles.empty}>The observation trail starts with the next community change or imported headline. Existing content is already considered by the daily coverage sweep.</p>;
  return <div className={styles.timeline}>{events.map(event => <article className={styles.event} key={event.id} data-status={event.status}><time>{date(event.last_seen_at)}</time><div><div className={styles.eventTitle}><strong>{event.entity_table.replaceAll("_", " ")} · {event.event_type}</strong><span>{event.status}</span></div><p>{event.decision?.reason || event.error || "Waiting for the AI to inspect the current context."}</p>{event.decision?.action ? <small>Decision · {event.decision.action.replaceAll("_", " ")}</small> : null}{event.issue_id ? <Link href={`/problems/${event.issue_id}`}>Open problem →</Link> : null}{event.status === "failed" ? <button type="button" className="textLink" disabled={busy} onClick={() => void act({ action: "retry", id: event.id }, "Signal queued for another check.")}>Retry analysis</button> : null}</div></article>)}</div>;
}

function SourceForm({ busy, act }: { busy: boolean; act: (body: unknown, message: string) => Promise<void> }) {
  const [level, setLevel] = useState("city");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const fields = new FormData(e.currentTarget);
    void act({ action: "source", value: { name: fields.get("name"), url: fields.get("url"), geoLevel: level, city: level === "city" ? fields.get("city") : null, state: level !== "country" ? fields.get("state") || null : null, country: fields.get("country"), enabled: true } }, "Source added. Fetch news now to inspect its latest headlines.");
  }
  return <form className={styles.sourceForm} onSubmit={submit}><h3>Add a news source</h3><label className="field">Outlet name<input name="name" required maxLength={120} placeholder="A local newsroom or official news feed" /></label><label className="field">Website or RSS/Atom URL<input name="url" type="url" required placeholder="https://…" /><small>We can discover feeds advertised by the website. Public feeds work best.</small></label><label className="field">Coverage level<select value={level} onChange={e => setLevel(e.target.value)}><option value="city">City</option><option value="state">State or region</option><option value="country">Country</option></select></label>{level === "city" ? <label className="field">City<input name="city" required maxLength={120} /></label> : null}{level !== "country" ? <label className="field">State or region<input name="state" required maxLength={120} /></label> : null}<label className="field">Country<input name="country" defaultValue="United States" required maxLength={120} /></label><p className={styles.small}>Only add sources you want SHP AI to research. It can create sourced problems, proposed ideas or research updates within this geography. Reports and allegations retain their attribution.</p><button className="primary" disabled={busy}>Add source</button></form>;
}
