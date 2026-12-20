"use client";

import { useState } from "react";
import Link from "next/link";
import type { AutoLog } from "@/lib/automation/auto";
import { actionLabel, headlineLine, type RunAction } from "@/lib/automation/run-items";
import styles from "./view.module.css";

export function RunSummary({ run, startOpen = false }: { run: AutoLog | null; startOpen?: boolean }) {
  const [open, setOpen] = useState<RunAction | "all" | null>(startOpen ? "all" : null);
  const [hidden, setHidden] = useState(false);
  if (!run || hidden) return null;
  const checked = run.checked || run.found;
  const reviewed = run.reviewed ?? run.drafted + run.skipped;
  const count = (action: RunAction, fallback: number) => run.items.length ? run.items.filter((item) => item.action === action).length : fallback;
  const counts: { action: RunAction; n: number; label: string }[] = [
    { action: "drafted", n: count("drafted", run.drafted), label: "New drafts" },
    { action: "skipped", n: count("skipped", run.skipped), label: "Skipped" },
    { action: "worked", n: count("worked", run.worked || 0), label: "Worked on" },
    { action: "backfilled", n: count("backfilled", run.backfilled), label: "Filled in" },
  ];
  const shown = open === "all" ? run.items : run.items.filter((item) => item.action === open);
  return (
    <section className={styles.runLog} id="last-run" aria-label="Last run">
      <p>Last run · {headlineLine(checked, reviewed)} <button type="button" className="textLink" onClick={() => setOpen(open ? null : "all")}>{open ? "Hide details" : "Show details"}</button> <button type="button" className="textLink" onClick={() => setHidden(true)}>Dismiss</button></p>
      <p className={styles.runCounts}>{counts.map((item) => <button key={item.action} type="button" onClick={() => setOpen(open === item.action ? null : item.action)}>{item.label} {item.n}</button>)}</p>
      {open ? shown.length ? <ul className={styles.runItems}>{shown.map((item, index) => <li key={`${item.action}-${index}`}><strong>{actionLabel(item.action)}</strong>{item.href ? item.href.startsWith("/") ? <Link href={item.href}>{item.title}</Link> : <a href={item.href}>{item.title}</a> : <span>{item.title}</span>}{item.reason ? <span>{item.reason}</span> : null}</li>)}</ul> : <p className={styles.small}>This run was saved before each item was listed.</p> : null}
    </section>
  );
}
