"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { initials, type Viewer } from "@/lib/member";

export function AccountMenu({ viewer, variant = "header" }: { viewer: Viewer | null; variant?: "header" | "drawer" }) {
  const path = usePathname();
  const next = path.startsWith("/login") || path.startsWith("/register") ? "/profile" : path || "/";
  const href = `/login?next=${encodeURIComponent(next)}`;

  if (!viewer) {
    if (variant === "drawer") {
      return (
        <Link href={href} className="drawerSignIn">
          Sign in
        </Link>
      );
    }
    return (
      <Link href={href} className="signInPill">
        Sign in
      </Link>
    );
  }

  if (variant === "drawer") {
    return (
      <div className="drawerAccount">
        <Link href="/profile" className="accountIdentity">
          <strong>{viewer.displayName}</strong>
          <span>{viewer.email}</span>
        </Link>
        <AccountLinks viewer={viewer} />
      </div>
    );
  }

  return <AccountDropdown viewer={viewer} />;
}

function AccountDropdown({ viewer }: { viewer: Viewer }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="accountMenu" ref={ref}>
      <button type="button" className="accountButton" aria-label="Account" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
        <span className="avatar" aria-hidden>
          {initials(viewer.displayName, viewer.email)}
        </span>
      </button>
      {open ? (
        <div className="accountDrop" role="menu">
          <Link href="/profile" className="accountIdentity" role="menuitem" onClick={() => setOpen(false)}>
            <strong>{viewer.displayName}</strong>
            <span>{viewer.email}</span>
          </Link>
          <AccountLinks viewer={viewer} menu onNavigate={() => setOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}

function AccountLinks({ viewer, menu = false, onNavigate }: { viewer: Viewer; menu?: boolean; onNavigate?: () => void }) {
  const item = menu ? ("menuitem" as const) : undefined;
  return (
    <>
      <Link href="/problems?scope=Saved" role={item} onClick={onNavigate}>
        Saved
      </Link>
      {viewer.role === "admin" ? (
        <Link href="/admin" role={item} onClick={onNavigate}>
          Admin
        </Link>
      ) : null}
      <form className="accountSignOut" action="/auth/signout" method="post">
        <button type="submit" role={item}>
          Sign out
        </button>
      </form>
    </>
  );
}
