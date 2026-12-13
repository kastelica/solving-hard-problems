"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { useCommunity } from "@/lib/store";
import styles from "./site-chrome.module.css";

const DISMISS_KEY = "shp-newsletter-dismissed";
const SUB_KEY = "shp-newsletter-subscribed";
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000;
const DWELL_MS = 50_000;

type Phase = "closed" | "form" | "thanks";
type Origin = "popup" | "fab";
type Stored = "loading" | "clear" | "dismissed" | "subscribed";

type SignupApi = {
  phase: Phase;
  origin: Origin;
  email: string;
  setEmail: (value: string) => void;
  company: string;
  setCompany: (value: string) => void;
  error: string;
  pending: boolean;
  openSignup: () => void;
  dismiss: () => void;
  close: () => void;
  submit: () => void;
  covered: boolean;
  openedPath: string | null;
};

const Ctx = createContext<SignupApi | null>(null);

function autoBlocked(path: string) {
  return path.startsWith("/admin") || path === "/login" || path === "/register" || path === "/support" || path === "/map" || path.startsWith("/map/");
}

function composerBlocking() {
  const form = document.getElementById("compose");
  if (!form) return false;
  const active = document.activeElement;
  if (active && form.contains(active)) return true;
  const rect = form.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return false;
  return rect.top < window.innerHeight - 8 && rect.bottom > window.innerHeight - 180;
}

export function SignupProvider({ subscribed, children }: { subscribed: boolean; children: React.ReactNode }) {
  const path = usePathname();
  const dialog = useCommunity().dialog;
  const [stored, setStored] = useState<Stored>("loading");
  const [scrolled, setScrolled] = useState(false);
  const [secondPage, setSecondPage] = useState(false);
  const [dwelled, setDwelled] = useState(false);
  const [composing, setComposing] = useState(false);
  const [chatHold, setChatHold] = useState(false);
  const [phase, setPhase] = useState<Phase>("closed");
  const [origin, setOrigin] = useState<Origin>("popup");
  const [openedPath, setOpenedPath] = useState<string | null>(null);
  const [holdPath, setHoldPath] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const seen = useRef<string | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    if (subscribed || window.localStorage.getItem(SUB_KEY) === "1") {
      window.localStorage.setItem(SUB_KEY, "1");
      setStored("subscribed");
      return;
    }
    const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY));
    if (Number.isFinite(dismissedAt) && Date.now() - dismissedAt < DISMISS_MS) {
      setStored("dismissed");
      return;
    }
    setStored("clear");
  }, [subscribed]);

  useEffect(() => {
    if (seen.current === null) {
      seen.current = path;
      return;
    }
    if (seen.current !== path) {
      seen.current = path;
      setSecondPage(true);
    }
  }, [path]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDwelled(true), DWELL_MS);
    function onScroll() {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (max > 120 && window.scrollY / max >= 0.5) setScrolled(true);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    function check() {
      const next = composerBlocking();
      setComposing((current) => (current === next ? current : next));
    }
    let timer = 0;
    function schedule() {
      check();
      window.clearTimeout(timer);
      timer = window.setTimeout(check, 80);
    }
    schedule();
    window.addEventListener("focusin", schedule);
    window.addEventListener("focusout", schedule);
    window.addEventListener("click", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focusin", schedule);
      window.removeEventListener("focusout", schedule);
      window.removeEventListener("click", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [path]);

  useEffect(() => {
    if (!path.startsWith("/chat")) setChatHold(false);
    else if (composing) setChatHold(true);
  }, [path, composing]);

  const engaged = scrolled || secondPage || dwelled;
  const canAuto = stored === "clear" && engaged && holdPath !== path && !autoBlocked(path) && !dialog && !(path.startsWith("/chat") && (composing || chatHold));

  useEffect(() => {
    if (phase !== "closed" && ((path.startsWith("/admin") && openedPath !== path) || (openedPath != null && openedPath !== path && autoBlocked(path)))) {
      setPhase("closed");
      return;
    }
    if (phase === "thanks") return;
    if (origin === "fab" && phase === "form") return;
    if (canAuto && phase === "closed") {
      setOpenedPath(path);
      setOrigin("popup");
      setError("");
      setPhase("form");
    } else if (!canAuto && phase === "form" && origin === "popup") {
      setPhase("closed");
    }
  }, [canAuto, openedPath, origin, path, phase]);

  const dismiss = useCallback(() => {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setStored("dismissed");
    setPhase("closed");
    setError("");
  }, []);

  const openSignup = useCallback(() => {
    setOpenedPath(path);
    setOrigin("fab");
    setError("");
    setPhase(window.localStorage.getItem(SUB_KEY) === "1" ? "thanks" : "form");
  }, [path]);

  const close = useCallback(() => {
    setHoldPath(path);
    setPhase("closed");
    setError("");
  }, [path]);

  const submit = useCallback(() => {
    if (sending.current) return;
    sending.current = true;
    setPending(true);
    setError("");
    void fetch("/api/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, shp_hp: company, source: origin, pagePath: path }),
    })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!response.ok || !payload?.ok) {
          setError(payload?.error || "Signup isn't available right now.");
          return;
        }
        window.localStorage.setItem(SUB_KEY, "1");
        setStored("subscribed");
        setEmail("");
        setCompany("");
        setPhase("thanks");
      })
      .catch(() => setError("Signup isn't available right now."))
      .finally(() => {
        sending.current = false;
        setPending(false);
      });
  }, [company, email, origin, path]);

  const value = useMemo(
    () => ({
      phase,
      origin,
      email,
      setEmail,
      company,
      setCompany,
      error,
      pending,
      openSignup,
      dismiss,
      close,
      submit,
      covered: dialog != null,
      openedPath,
    }),
    [close, company, dialog, dismiss, email, error, openedPath, openSignup, origin, pending, phase, submit],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSignup() {
  const value = useContext(Ctx);
  if (!value) throw new Error("Signup provider missing");
  return value;
}

export function SignupCard() {
  const path = usePathname();
  const signup = useSignup();
  const emailRef = useRef<HTMLInputElement>(null);
  const thanksRef = useRef<HTMLHeadingElement>(null);
  const titleId = "shp-signup-title";

  useEffect(() => {
    if (signup.phase === "form" && signup.origin === "fab") emailRef.current?.focus();
    if (signup.phase === "thanks") thanksRef.current?.focus();
  }, [signup.origin, signup.phase]);

  if (path.startsWith("/admin") || signup.phase === "closed" || (signup.covered && signup.origin === "popup")) {
    return <div className="sr" aria-live="polite" />;
  }
  if (autoBlocked(path) && (signup.origin === "popup" || (signup.openedPath != null && signup.openedPath !== path))) {
    return <div className="sr" aria-live="polite" />;
  }

  const announcement = signup.phase === "thanks" ? "You're on the list." : signup.origin === "popup" ? "Want the good fixes in your inbox?" : "";
  const onChat = path === "/chat" || path.startsWith("/chat/");

  return (
    <>
      <div className="sr" aria-live="polite">
        {announcement}
      </div>
      <aside className={styles.card} data-page={onChat ? "chat" : undefined} aria-labelledby={titleId}>
        <button type="button" className={styles.close} aria-label="Close" onClick={signup.phase === "thanks" ? signup.close : signup.dismiss}>
          <X aria-hidden />
        </button>
        {signup.phase === "thanks" ? (
          <>
            <h2 id={titleId} ref={thanksRef} tabIndex={-1}>
              You're on the list.
            </h2>
            <p>A short note when problems near you move forward.</p>
            <p className={styles.quiet}>
              SHP is community-run. If you'd like to help,{" "}
              <Link href="/support" onClick={signup.close}>
                here's how →
              </Link>
            </p>
          </>
        ) : (
          <>
            <h2 id={titleId}>Want the good fixes in your inbox?</h2>
            <p>A short note when problems near you move forward. No spam.</p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                signup.submit();
              }}
            >
              <label>
                Email
                <input
                  ref={emailRef}
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  maxLength={254}
                  value={signup.email}
                  onChange={(event) => signup.setEmail(event.target.value)}
                />
              </label>
              <div className={styles.trap} aria-hidden="true">
                <label>
                  Leave this blank
                  <input tabIndex={-1} autoComplete="off" name="shp_hp" value={signup.company} onChange={(event) => signup.setCompany(event.target.value)} />
                </label>
              </div>
              {signup.error ? (
                <p className={styles.alert} role="alert">
                  {signup.error}
                </p>
              ) : null}
              <button className={`primary ${styles.submit}`} type="submit" disabled={signup.pending}>
                {signup.pending ? "Saving…" : "Keep me posted"}
              </button>
            </form>
            <p className={styles.quiet}>
              SHP is community-run. If you'd like to help,{" "}
              <Link href="/support" onClick={signup.close}>
                here's how →
              </Link>
            </p>
            <button type="button" className={styles.decline} onClick={signup.dismiss}>
              No thanks
            </button>
          </>
        )}
      </aside>
    </>
  );
}
