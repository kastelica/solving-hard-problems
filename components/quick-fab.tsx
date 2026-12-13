"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, Home, Library, Lightbulb, LogIn, Mail, Map, MapPin, MessageCircle, Plus, User, X } from "lucide-react";
import { useViewer } from "@/lib/viewer";
import { useCommunity } from "@/lib/store";
import { useSignup } from "./signup-card";
import styles from "./site-chrome.module.css";

const LINKS = [
  ["/", "Home", Home],
  ["/problems", "Problems", Library],
  ["/map", "SHP Map", Map],
  ["/ideas", "Ideas", Lightbulb],
  ["/meetings", "Meetings", CalendarDays],
  ["/chat", "Chat", MessageCircle],
] as const;

export function QuickFab() {
  const path = usePathname();
  const viewer = useViewer();
  const { open } = useCommunity();
  const { openSignup } = useSignup();
  const [menu, setMenu] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const actionsId = useId();
  const linksId = useId();
  const hidden = path.startsWith("/admin") || path === "/map" || path.startsWith("/map/");
  const onChat = path === "/chat" || path.startsWith("/chat/");

  useEffect(() => {
    setMenu(false);
  }, [path]);

  useEffect(() => {
    if (!onChat) {
      document.documentElement.style.removeProperty("--shp-chat-lift");
      return;
    }
    let timer = 0;
    function place() {
      const narrow = window.matchMedia("(max-width: 767px)").matches;
      const form = document.getElementById("compose");
      if (!narrow || !form) {
        document.documentElement.style.removeProperty("--shp-chat-lift");
        return;
      }
      const rect = form.getBoundingClientRect();
      const inView = rect.width > 8 && rect.height > 8 && rect.bottom > 80 && rect.top < window.innerHeight - 8;
      if (!inView) {
        document.documentElement.style.removeProperty("--shp-chat-lift");
        return;
      }
      const lift = Math.min(window.innerHeight - 88, Math.max(16, window.innerHeight - rect.top + 12));
      document.documentElement.style.setProperty("--shp-chat-lift", `${Math.round(lift)}px`);
    }
    function schedule() {
      place();
      window.clearTimeout(timer);
      timer = window.setTimeout(place, 80);
    }
    schedule();
    const poll = window.setInterval(place, 400);
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("click", schedule);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(poll);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("click", schedule);
      document.documentElement.style.removeProperty("--shp-chat-lift");
    };
  }, [onChat]);

  useEffect(() => {
    if (!menu) return;
    const root = rootRef.current;
    const dialog = root?.querySelector<HTMLElement>("[role=dialog]");
    dialog?.querySelector<HTMLElement>("a[href], button:not([disabled])")?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenu(false);
        toggleRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !root) return;
      const items = [...root.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === dialog || !root.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    function onPointer(event: PointerEvent) {
      if (!root?.contains(event.target as Node)) setMenu(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menu]);

  if (hidden) return null;

  function close() {
    setMenu(false);
  }

  return (
    <div className={styles.root} data-page={onChat ? "chat" : undefined} ref={rootRef}>
      {menu ? (
        <div role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={styles.panel} id="quick-links">
          <h2 id={titleId} className="sr">
            Quick links
          </h2>
          <Link href="/support" className={styles.support} onClick={close}>
            <span className={styles.supportKicker}>Support SHP</span>
            <strong>Help us out</strong>
            <span className={styles.supportLine}>Help neighbors turn a clear problem into a small, testable next step.</span>
          </Link>
          <div role="group" aria-labelledby={actionsId}>
            <p id={actionsId} className={styles.group}>
              Quick actions
            </p>
            <button
              type="button"
              className={styles.item}
              onClick={() => {
                close();
                open({ type: "pick", intent: "idea" });
              }}
            >
              <Lightbulb aria-hidden /> Share an idea
            </button>
            <Link href="/chat" className={styles.item} onClick={close}>
              <MessageCircle aria-hidden /> Start or join a chat
            </Link>
            <Link href="/meetings" className={styles.item} onClick={close}>
              <CalendarDays aria-hidden /> Find a meeting
            </Link>
            <Link href="/map?drop=1" className={styles.item} onClick={close}>
              <MapPin aria-hidden /> Drop a pin on the map
            </Link>
            {viewer?.role === "admin" ? (
              <Link href="/admin/problems/new" className={styles.item} onClick={close}>
                <Plus aria-hidden /> Add a problem
              </Link>
            ) : null}
            <button
              type="button"
              className={styles.item}
              onClick={() => {
                close();
                openSignup();
              }}
            >
              <Mail aria-hidden /> Keep me posted
            </button>
          </div>
          <div role="group" aria-labelledby={linksId}>
            <p id={linksId} className={styles.group}>
              Quick links
            </p>
            {LINKS.map(([href, label, Icon]) => (
              <Link key={href} href={href} className={styles.item} onClick={close}>
                <Icon aria-hidden /> {label}
              </Link>
            ))}
            {viewer ? (
              <Link href="/profile" className={styles.item} onClick={close}>
                <User aria-hidden /> Profile
              </Link>
            ) : (
              <Link href="/login" className={styles.item} onClick={close}>
                <LogIn aria-hidden /> Sign in
              </Link>
            )}
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className={styles.toggle}
        ref={toggleRef}
        aria-expanded={menu}
        aria-controls={menu ? "quick-links" : undefined}
        aria-haspopup="dialog"
        aria-label={menu ? "Close quick links" : "Quick links"}
        onClick={() => setMenu((value) => !value)}
      >
        {menu ? <X aria-hidden /> : <Plus aria-hidden />}
      </button>
    </div>
  );
}
