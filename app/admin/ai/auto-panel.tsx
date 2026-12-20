"use client";

import type { AutoLog } from "@/lib/automation/auto";
import styles from "./view.module.css";

export function AutoPanel({ enabled, ready, runs, busy, onToggle, onRun }: {
  enabled: boolean;
  ready: boolean;
  runs: AutoLog[];
  busy: boolean;
  onToggle: (enabled: boolean) => void;
  onRun: () => void;
}) {
  const last = runs[0] ?? null;
  const when = last?.finished_at || last?.started_at;
  return (
    <section className={styles.publishing} aria-label="Auto">
      <h2>Auto</h2>
      <p>When this is on, SHP AI checks new articles on a schedule, skips weak stories, attaches clear duplicates, fills empty fields, and saves new problems as drafts.</p>
      <p className={styles.small}>Schedule: every 6 hours, at 00:00, 06:00, 12:00, and 18:00 UTC.</p>
      {ready ? <label className={styles.switch}><input type="checkbox" checked={enabled} disabled={busy} onChange={(event) => onToggle(event.target.checked)} /> Auto {enabled ? "on" : "off"}</label> : <p className={styles.error}>Apply migration shp_013_auto_mode.sql before using Auto.</p>}
      <div className={styles.actions}><button type="button" className="primary" disabled={!ready || !enabled || busy} onClick={onRun}>{busy ? "Running…" : "Run now"}</button></div>
      {last ? <div className={styles.runLog}>
        <p>Last run {when ? new Date(when).toLocaleString("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "short" }) : "not finished"} · {last.status}</p>
        <ul>
          <li>Found {last.found}</li>
          <li>Drafted {last.drafted}</li>
          <li>Attached {last.attached}</li>
          <li>Skipped {last.skipped}</li>
          <li>Backfilled {last.backfilled}</li>
        </ul>
        {last.error ? <p className={styles.error}>{last.error}</p> : null}
      </div> : <p className={styles.small}>No auto run yet.</p>}
    </section>
  );
}
