"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { initials, type Viewer } from "@/lib/member";

export function AccountMenu({ viewer }: { viewer: Viewer | null }) {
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

  if (!viewer) {
    return (
      <div className="accountLinks">
        <Link href="/login">Sign in</Link>
        <Link href="/register">Join</Link>
      </div>
    );
  }

  return (
    <div className="accountMenu" ref={ref}>
      <button type="button" className="accountButton" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
        <span className="avatar" aria-hidden>
          {initials(viewer.displayName, viewer.email)}
        </span>
        <span className="accountName">{viewer.displayName}</span>
      </button>
      {open ? (
        <div className="accountDrop" role="menu">
          <Link href="/profile" role="menuitem" onClick={() => setOpen(false)}>
            My profile
          </Link>
          {viewer.role === "admin" ? (
            <Link href="/admin" role="menuitem" onClick={() => setOpen(false)}>
              Admin
            </Link>
          ) : null}
          <form action="/auth/signout" method="post">
            <button type="submit" role="menuitem">
              Log out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
