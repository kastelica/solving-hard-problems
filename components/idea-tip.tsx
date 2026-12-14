"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Reason = "hover" | "pin" | "focus";
type Snapshot = { id: string; reason: Reason } | null;

let snapshot: Snapshot = null;
const listeners = new Set<() => void>();
let lastNonMouseAt = 0;
let suppressScrollUntil = 0;
let listening = false;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return snapshot;
}

function getServerSnapshot(): Snapshot {
  return null;
}

function openTip(id: string, reason: Reason) {
  if (snapshot?.id === id && snapshot.reason === reason) return;
  snapshot = { id, reason };
  suppressScrollUntil = performance.now() + 350;
  emit();
}

function closeTip(id?: string, reason?: Reason) {
  if (!snapshot) return;
  if (id && snapshot.id !== id) return;
  if (reason && snapshot.reason !== reason) return;
  snapshot = null;
  emit();
}

function ensureListeners() {
  if (listening || typeof document === "undefined") return;
  listening = true;
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.pointerType !== "mouse") lastNonMouseAt = Date.now();
      const target = event.target;
      if (!(target instanceof Element)) {
        closeTip();
        return;
      }
      if (target.closest("[data-idea-tip]") || target.closest(".ideaTipText")) return;
      closeTip();
    },
    true,
  );
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeTip();
  });
  window.addEventListener(
    "scroll",
    () => {
      if (performance.now() < suppressScrollUntil) return;
      closeTip();
    },
    true,
  );
  window.addEventListener("wheel", () => closeTip(), { capture: true, passive: true });
  let touchY = 0;
  document.addEventListener(
    "touchstart",
    (event) => {
      touchY = event.touches[0]?.clientY ?? 0;
    },
    { capture: true, passive: true },
  );
  document.addEventListener(
    "touchmove",
    (event) => {
      const y = event.touches[0]?.clientY ?? 0;
      if (Math.abs(y - touchY) > 8) closeTip();
    },
    { capture: true, passive: true },
  );
}

function placeTip(anchor: HTMLElement, tip: HTMLElement) {
  const margin = 12;
  const viewW = window.innerWidth;
  const viewH = window.innerHeight;
  const maxWidth = Math.min(260, Math.max(0, viewW - margin * 2));
  tip.style.maxWidth = `${maxWidth}px`;
  tip.style.left = "0px";
  tip.style.top = "0px";
  const anchorRect = anchor.getBoundingClientRect();
  const tipRect = tip.getBoundingClientRect();
  let left = anchorRect.left;
  if (left + tipRect.width > viewW - margin) left = viewW - margin - tipRect.width;
  if (left < margin) left = margin;
  let top = anchorRect.bottom + 6;
  if (top + tipRect.height > viewH - margin && anchorRect.top - tipRect.height - 6 >= margin) {
    top = anchorRect.top - tipRect.height - 6;
  }
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

export function IdeaTip({
  label,
  text,
  pressed,
  onClick,
  children,
}: {
  label: string;
  text: string;
  pressed?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const current = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const open = current?.id === id;
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    ensureListeners();
    setMounted(true);
    return () => closeTip(id);
  }, [id]);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    const root = anchorRef.current;
    if (!open || !tip || !root) return;
    const place = () => placeTip(root, tip);
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, text, mounted]);

  function onPointerEnter(event: React.PointerEvent<HTMLSpanElement>) {
    if (event.pointerType !== "mouse") return;
    if (Date.now() - lastNonMouseAt < 800) return;
    const live = getSnapshot();
    if (live?.id === id && live.reason === "pin") return;
    openTip(id, "hover");
  }

  function onPointerLeave(event: React.PointerEvent<HTMLSpanElement>) {
    if (event.pointerType !== "mouse") return;
    if (Date.now() - lastNonMouseAt < 800) return;
    closeTip(id, "hover");
  }

  function onFocus(event: React.FocusEvent<HTMLButtonElement>) {
    if (Date.now() - lastNonMouseAt < 800) return;
    if (!event.currentTarget.matches(":focus-visible")) return;
    const live = getSnapshot();
    if (live?.id === id && live.reason === "pin") return;
    openTip(id, "focus");
  }

  const tooltip = (
    <span role="tooltip" id={id} ref={tipRef} className="ideaTipText" data-open={open ? "true" : "false"}>
      {text}
    </span>
  );

  return (
    <span
      ref={anchorRef}
      data-idea-tip=""
      className={open ? "ideaTip isOpen" : "ideaTip"}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <button
        type="button"
        className={pressed ? "ideaIcon marked" : "ideaIcon"}
        aria-label={label}
        aria-expanded={open}
        aria-describedby={id}
        aria-pressed={pressed}
        onClick={(event) => {
          event.stopPropagation();
          if (onClick) {
            closeTip();
            onClick();
            return;
          }
          const tapped = Date.now() - lastNonMouseAt < 800;
          const live = getSnapshot();
          const same = live?.id === id;
          if (tapped) {
            if (same && live?.reason === "pin") closeTip(id);
            else openTip(id, "pin");
            return;
          }
          if (same) closeTip(id);
          else openTip(id, "pin");
        }}
        onFocus={onFocus}
        onBlur={() => closeTip(id, "focus")}
        onPointerDown={(event) => {
          if (event.pointerType !== "mouse") lastNonMouseAt = Date.now();
        }}
      >
        {children}
      </button>
      {mounted ? createPortal(tooltip, document.body) : tooltip}
    </span>
  );
}
