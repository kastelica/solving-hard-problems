"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Bell, Heart, Menu, Search, X } from "lucide-react";
import type { Viewer } from "@/lib/member";
import { useCommunity } from "@/lib/store";
import { unreadUpdateCount } from "@/lib/updates";
import { AccountMenu } from "./account-menu";
import { UpdatesPanel } from "./updates-panel";

export function HeaderActions({
  viewer,
  compact = false,
  menuOpen = false,
  onMenu,
}: {
  viewer: Viewer | null;
  compact?: boolean;
  menuOpen?: boolean;
  onMenu?: () => void;
}) {
  const path = usePathname();
  const { data, user, open } = useCommunity();
  const [updates, setUpdates] = useState(false);
  const closeUpdates = useCallback(() => setUpdates(false), []);
  useEffect(() => setUpdates(false), [path]);
  const count = unreadUpdateCount(data, user);
  const updatesLabel = count === 1 ? "Updates, 1 unread" : count ? `Updates, ${count} unread` : "Updates";

  return (
    <>
      <button
        type="button"
        className="iconHit"
        aria-label="Search"
        data-tooltip="Search"
        onClick={() => {
          closeUpdates();
          open({ type: "search" });
        }}
      >
        <Search aria-hidden />
      </button>
      <div className="updatesAnchor">
        <button
          type="button"
          className="iconHit"
          aria-label={updatesLabel}
          aria-expanded={updates}
          aria-haspopup="dialog"
          data-tooltip="Updates"
          onClick={() => setUpdates((value) => !value)}
        >
          <Bell aria-hidden />
          {count > 0 ? <span className="bellBadge">{count > 99 ? "99+" : count}</span> : null}
        </button>
        {updates ? (
          <>
            <div className="updatesBackdrop" onMouseDown={closeUpdates} />
            <UpdatesPanel onClose={closeUpdates} />
          </>
        ) : null}
      </div>
      {compact ? (
        <button
          type="button"
          className="iconHit menuHit"
          aria-label={menuOpen ? "Close menu" : "Menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => {
            closeUpdates();
            onMenu?.();
          }}
        >
          {menuOpen ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
      ) : (
        <>
          <Link href="/support" className={path.startsWith("/support") ? "supportPill here" : "supportPill"} aria-current={path.startsWith("/support") ? "page" : undefined}>
            <Heart aria-hidden />
            Support
          </Link>
          <AccountMenu viewer={viewer} />
        </>
      )}
    </>
  );
}
