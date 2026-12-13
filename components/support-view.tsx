"use client";

import { FormEvent, useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, CalendarDays, ClipboardCheck, Languages, Mail, Plus, Share2, Unlock } from "lucide-react";
import { upcomingEvents } from "@/lib/model";
import { useCommunity } from "@/lib/store";
import type { Issue } from "@/lib/types";
import styles from "./support-view.module.css";

const LEVELS = [
  { value: 5, label: "Helps cover a source check" },
  { value: 15, label: "Helps cover a research note" },
  { value: 30, label: "Helps cover a meeting" },
                { value: 75, label: "Helps cover a short report" },
] as const;

const USES = [
  {
    icon: BookOpen,
    title: "Research and sourcing",
    body: "Time to read the source, check a local number, and write the tradeoff in plain language.",
  },
  {
    icon: Languages,
    title: "Meeting space and interpretation",
    body: "A room, a video link, or interpretation so people on different shifts can join the same conversation.",
  },
  {
    icon: Unlock,
    title: "Keeping it free and ad-free",
    body: "Hosting and upkeep so the problems stay free to read, without ads.",
  },
  {
    icon: ClipboardCheck,
    title: "Follow-through reporting",
    body: "A short note after a pilot on what changed, and what did not.",
  },
] as const;

const SUBSCRIBED_KEY = "shp-newsletter-subscribed";

type EmailState = "idle" | "pending" | "saved" | "error";

function isPublished(issue: Issue) {
  const status = issue.status?.trim() ?? "";
  return status === "" || status === "published";
}

/** Distinct cities and states named on published problems. Country and global scopes are not places. */
function placesCovered(issues: Issue[]) {
  const cities = new Set<string>();
  const states = new Set<string>();
  for (const issue of issues) {
    if (issue.geoLevel === "city" && issue.city?.trim()) cities.add(issue.city.trim().toLowerCase());
    if (issue.state?.trim() && (issue.geoLevel === "city" || issue.geoLevel === "state")) {
      states.add(issue.state.trim().toLowerCase());
    }
  }
  return cities.size + states.size;
}

function formatMoney(amount: number) {
  const rounded = Math.round(amount * 100) / 100;
  return Number.isInteger(rounded) ? `$${rounded}` : `$${rounded.toFixed(2)}`;
}

function emailLooksOk(value: string) {
  return value.length >= 3 && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function postSubscriber(email: string, source: "support" | "support-pledge", trap: string) {
  try {
    const response = await fetch("/api/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, shp_hp: trap, source, pagePath: "/support" }),
    });
    const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!response.ok || !payload?.ok) return payload?.error || "Signup isn't available right now.";
    return null;
  } catch {
    return "Signup isn't available right now.";
  }
}

export function SupportView() {
  const { data, ready, user, setPledge, clearPledge } = useCommunity();
  const [monthly, setMonthly] = useState(user.pledge?.monthly ?? false);
  const [amount, setAmount] = useState(String(user.pledge?.amount ?? 15));
  const [email, setEmail] = useState("");
  const [trap, setTrap] = useState("");
  const [editing, setEditing] = useState(false);
  const [formError, setFormError] = useState("");
  const [emailState, setEmailState] = useState<EmailState>("idle");
  const [emailError, setEmailError] = useState("");
  const [updatesEmail, setUpdatesEmail] = useState("");
  const [updatesTrap, setUpdatesTrap] = useState("");
  const [updatesError, setUpdatesError] = useState("");
  const [updatesPending, setUpdatesPending] = useState(false);
  const [updatesSaved, setUpdatesSaved] = useState(false);

  const metrics = useMemo(() => {
    if (!ready) return [];
    const issues = data.issues.filter(isPublished);
    const places = placesCovered(issues);
    const ideas = data.posts.filter((post) => post.kind === 3).length;
    const meetings = upcomingEvents(data).length;
    return [
      {
        href: "/problems",
        value: issues.length,
        label: issues.length === 1 ? "Published problem" : "Published problems",
        hint: "On the desk",
      },
      {
        href: "/map",
        value: places,
        label: places === 1 ? "Place covered" : "Places covered",
        hint: "Cities and states",
      },
      {
        href: "/ideas",
        value: ideas,
        label: ideas === 1 ? "Idea" : "Ideas",
        hint: "Proposed next steps",
      },
      {
        href: "/meetings",
        value: meetings,
        label: meetings === 1 ? "Upcoming meeting" : "Upcoming meetings",
        hint: "On the calendar",
      },
    ].filter((item) => item.value > 0);
  }, [data, ready]);

  const showingPledge = Boolean(user.pledge) && !editing;
  const selected = Number(amount);

  async function save(event: FormEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 1 || value > 100000) {
      setFormError("Enter an amount from $1 to $100,000.");
      return;
    }
    const trimmed = email.trim();
    if (trimmed && !emailLooksOk(trimmed)) {
      setFormError("Enter a valid email, or leave it blank.");
      return;
    }
    setFormError("");
    setPledge(Math.round(value * 100) / 100, monthly);
    setEditing(false);
    setEmailState("idle");
    setEmailError("");
    if (!trimmed || trap.trim()) {
      setEmail("");
      return;
    }
    setEmailState("pending");
    const error = await postSubscriber(trimmed, "support-pledge", trap);
    if (error) {
      setEmailState("error");
      setEmailError("The pledge is saved. The email could not be stored just now.");
      return;
    }
    try {
      window.localStorage.setItem(SUBSCRIBED_KEY, "1");
    } catch {
      /* The pledge still stands if storage is blocked. */
    }
    setEmail("");
    setEmailState("saved");
  }

  function editPledge() {
    if (user.pledge) {
      setAmount(String(user.pledge.amount));
      setMonthly(user.pledge.monthly);
    }
    setFormError("");
    setEditing(true);
  }

  function removePledge() {
    clearPledge();
    setEditing(false);
    setFormError("");
    setEmailState("idle");
    setEmailError("");
  }

  async function saveUpdates(event: FormEvent) {
    event.preventDefault();
    const trimmed = updatesEmail.trim();
    if (!emailLooksOk(trimmed)) {
      setUpdatesError("Enter a valid email.");
      return;
    }
    setUpdatesError("");
    if (updatesTrap.trim()) {
      setUpdatesSaved(true);
      setUpdatesEmail("");
      return;
    }
    setUpdatesPending(true);
    const error = await postSubscriber(trimmed, "support", updatesTrap);
    setUpdatesPending(false);
    if (error) {
      setUpdatesError(error);
      return;
    }
    try {
      window.localStorage.setItem(SUBSCRIBED_KEY, "1");
    } catch {
      /* Saved on the server either way. */
    }
    setUpdatesEmail("");
    setUpdatesSaved(true);
  }

  return (
    <article className={styles.page}>
      <div className={styles.hero}>
        <div className={styles.story}>
          <div className={styles.copy}>
            <p className="kicker">Support</p>
            <h1>Keep the fixes coming.</h1>
            <p className={styles.mission}>
              Solving Hard Problems is an independent, ad-free place to find real local and national problems, compare ideas, and organize what works.
            </p>
          </div>
          {metrics.length ? (
            <nav className={styles.impact} data-count={metrics.length} aria-label="What's on the desk">
              {metrics.map((metric) => (
                <Link key={metric.href} href={metric.href}>
                  <span className={styles.impactValue}>{metric.value}</span>
                  <span className={styles.impactLabel}>{metric.label}</span>
                  <span className={styles.impactHint}>{metric.hint}</span>
                </Link>
              ))}
            </nav>
          ) : null}
        </div>

        <aside className={styles.pledge} aria-label="Your pledge">
          {showingPledge && user.pledge ? (
            <div className={styles.confirm} role="status">
              <p className="kicker">Pledge saved</p>
              <p className={styles.confirmAmount}>{formatMoney(user.pledge.amount)}</p>
              <p className={styles.confirmMeta}>{user.pledge.monthly ? "Monthly" : "One time"} · on this device</p>
              <p>Thank you. We&apos;re not taking payments yet, so nothing was collected.</p>
              {emailState === "pending" ? <p>Saving your email…</p> : null}
              {emailState === "saved" ? <p>We&apos;ll email you when support opens.</p> : null}
              {emailState === "error" ? (
                <p className={styles.alert} role="alert">
                  {emailError}
                </p>
              ) : null}
              <div className={styles.confirmActions}>
                <button type="button" className="outline" onClick={editPledge}>
                  Change pledge
                </button>
                <button type="button" className="textLink" onClick={removePledge}>
                  Remove pledge
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={save}>
              <h2>Your pledge</h2>
              <p className={styles.honest}>We&apos;re not taking payments yet. Pledge what you&apos;d give and we&apos;ll let you know when support opens.</p>
              <fieldset className={styles.group}>
                <legend className="sr">How often</legend>
                <div className={styles.period}>
                  {(
                    [
                      [false, "One time"],
                      [true, "Monthly"],
                    ] as const
                  ).map(([value, label]) => (
                    <button key={label} type="button" aria-pressed={monthly === value} onClick={() => setMonthly(value)}>
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className={styles.group}>
                <legend>Amount</legend>
                <div className={styles.amounts}>
                  {LEVELS.map((level) => (
                    <button
                      key={level.value}
                      type="button"
                      className={styles.chip}
                      aria-pressed={selected === level.value}
                      onClick={() => setAmount(String(level.value))}
                    >
                      <strong>${level.value}</strong>
                      <span>{level.label}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
              <label>
                Custom amount
                <span className={styles.money}>
                  <span aria-hidden="true">$</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={100000}
                    step="0.01"
                    name="amount"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                  />
                </span>
              </label>
              <label>
                Email me when support opens <span className={styles.optional}>(optional)</span>
                <input
                  type="email"
                  name="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  placeholder="you@example.com"
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <div className={styles.trap} aria-hidden="true">
                <label>
                  Leave this blank
                  <input tabIndex={-1} autoComplete="off" name="shp_hp" value={trap} onChange={(event) => setTrap(event.target.value)} />
                </label>
              </div>
              {formError ? (
                <p className={styles.alert} role="alert">
                  {formError}
                </p>
              ) : null}
              <button className={`primary ${styles.submit}`} type="submit">
                {user.pledge ? "Update pledge" : "Save pledge"}
              </button>
              <p className={styles.hint}>Saved on this device. Nothing is collected.</p>
              {user.pledge ? (
                <button type="button" className={`textLink ${styles.remove}`} onClick={removePledge}>
                  Remove pledge
                </button>
              ) : null}
            </form>
          )}
        </aside>
      </div>

      <section className={styles.section} aria-labelledby="uses-heading">
        <p className="kicker">Where support goes</p>
        <h2 id="uses-heading">What a pledge is for</h2>
        <p className={styles.lead}>When payments open, this is the work a pledge is meant to help with. Nothing is collected today.</p>
        <div className={styles.uses}>
          {USES.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.title} className={styles.use}>
                <span className={styles.mark} aria-hidden="true">
                  <Icon />
                </span>
                <h3>{item.title}</h3>
                <p>{item.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className={styles.section} aria-labelledby="ways-heading">
        <p className="kicker">Other ways to help</p>
        <h2 id="ways-heading">Open now, no pledge required</h2>
        <p className={styles.lead}>A pledge is optional. These are available today.</p>
        <ul className={styles.ways}>
          <li>
            <Link href="/problems" className={styles.wayLink}>
              <Share2 aria-hidden="true" />
              <span>
                <strong>Share a problem</strong>
                <span>Open a problem and send the page to someone who lives with it.</span>
              </span>
            </Link>
          </li>
          <li>
            <div className={styles.way}>
              <Plus aria-hidden="true" />
              <div>
                <h3>Add a problem or an idea</h3>
                <p>
                  <Link href="/problems">Add a problem</Link>
                  {" on the desk, or "}
                  <Link href="/ideas">add an idea</Link>
                  {" for one that is already listed."}
                </p>
              </div>
            </div>
          </li>
          <li>
            <Link href="/meetings" className={styles.wayLink}>
              <CalendarDays aria-hidden="true" />
              <span>
                <strong>Host or join a meeting</strong>
                <span>See what is scheduled, or add a meeting of your own.</span>
              </span>
            </Link>
          </li>
          <li>
            <div className={styles.way}>
              <Mail aria-hidden="true" />
              <div>
                <h3>Subscribe for updates</h3>
                <p>A short note when there is something new to read. Separate from a pledge.</p>
                {updatesSaved ? (
                  <p className={styles.savedNote} role="status">
                    You&apos;re on the list.
                  </p>
                ) : (
                  <form className={styles.updates} onSubmit={saveUpdates}>
                    <label className="sr" htmlFor="support-updates-email">
                      Email for updates
                    </label>
                    <input
                      id="support-updates-email"
                      type="email"
                      name="email"
                      inputMode="email"
                      autoComplete="email"
                      maxLength={254}
                      placeholder="you@example.com"
                      value={updatesEmail}
                      onChange={(event) => setUpdatesEmail(event.target.value)}
                    />
                    <div className={styles.trap} aria-hidden="true">
                      <label>
                        Leave this blank
                        <input tabIndex={-1} autoComplete="off" name="shp_hp" value={updatesTrap} onChange={(event) => setUpdatesTrap(event.target.value)} />
                      </label>
                    </div>
                    <button className="primary" type="submit" disabled={updatesPending}>
                      {updatesPending ? "Saving…" : "Email me updates"}
                    </button>
                    {updatesError ? (
                      <p className={styles.alert} role="alert">
                        {updatesError}
                      </p>
                    ) : null}
                  </form>
                )}
              </div>
            </div>
          </li>
        </ul>
      </section>

      <section className={styles.section} aria-labelledby="faq-heading">
        <p className="kicker">Plain answers</p>
        <h2 id="faq-heading">A few questions</h2>
        <dl className={styles.faq}>
          <div>
            <dt>Is this a nonprofit?</dt>
            <dd>Solving Hard Problems is an independent project. This page does not describe it as a registered nonprofit, and a pledge is not a tax-deductible gift.</dd>
          </div>
          <div>
            <dt>Where does money go?</dt>
            <dd>
              When support opens, it is meant for research and sourcing, meeting space and interpretation, keeping the site free of ads, and short reports on what a pilot changed. There is no published budget, and no money is collected now.
            </dd>
          </div>
          <div>
            <dt>When will payments open?</dt>
            <dd>There isn&apos;t a date yet. We&apos;re not taking payments yet. A pledge is saved on this device, and if you leave an email we&apos;ll let you know when support opens.</dd>
          </div>
          <div>
            <dt>Can I cancel a monthly pledge?</dt>
            <dd>Yes. A monthly choice is a reminder on this device, not a charge. Change the amount or remove the pledge on this page. Nothing is billed.</dd>
          </div>
        </dl>
      </section>

      <p className={styles.close}>The desk stays open either way. Read a problem, leave an idea, or come to a meeting when you have the time.</p>
    </article>
  );
}
