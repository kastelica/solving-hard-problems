"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, Menu, Search, X } from "lucide-react";
import { useCommunity } from "@/lib/store";
import { formatWhen } from "@/lib/model";
import { Dialogs } from "./dialogs";

const NAV = [
  ["/", "Home"],
  ["/map", "Local Map"],
  ["/problems", "Problems"],
  ["/ideas", "Ideas"],
  ["/meetings", "Meetings"],
  ["/chat", "Chat"],
];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { user, open } = useCommunity();
  const [menu, setMenu] = useState(false);
  const today = formatWhen(new Date(), { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  useEffect(() => setMenu(false), [path]);

  return (
    <>
      <header>
        <div className="mobileBar">
          <Link href="/" className="nameplate compactWord">
            Solving Hard Problems<span>.</span>
          </Link>
          <div className="mobileActions">
            <button type="button" aria-label="Search" onClick={() => open({ type: "search" })}>
              <Search aria-hidden />
            </button>
            <button type="button" aria-expanded={menu} aria-controls="mobile-menu" onClick={() => setMenu((open) => !open)}>
              {menu ? <X aria-hidden /> : <Menu aria-hidden />}
              <span>{menu ? "Close" : "Menu"}</span>
            </button>
          </div>
        </div>
        {menu ? (
          <div id="mobile-menu" className="mobileDrawer">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} className={path === href ? "active" : ""}>
                {label}
              </Link>
            ))}
            <Link href="/support">Help Us Out $</Link>
            <button type="button" onClick={() => open({ type: "updates" })}>
              Updates
            </button>
            <button type="button" onClick={() => open({ type: "profile" })}>
              Profile · {user.name}
            </button>
          </div>
        ) : null}
        <div className="desktopChrome">
          <div className="mast wrap">
            <div className="edition">
              <img src="/illustrations/mark.svg" width={58} height={48} alt="" />
              <span suppressHydrationWarning>
                San Diego, California
                <br />
                {today}
              </span>
            </div>
            <Link href="/" className="nameplate">
              Solving Hard Problems<span>.</span>
            </Link>
            <div className="utilities">
              <Link href="/support" className="supportLink">
                Help Us Out $
              </Link>
              <button type="button" onClick={() => open({ type: "search" })}>
                <Search aria-hidden /> Search
              </button>
              <button type="button" className={user.read ? "" : "unread"} onClick={() => open({ type: "updates" })}>
                <Bell aria-hidden /> Updates
              </button>
              <button type="button" onClick={() => open({ type: "profile" })}>
                {user.name}
              </button>
            </div>
          </div>
          <nav className="wrap" aria-label="Primary">
            {NAV.map(([href, label]) => (
              <Link key={href} href={href} className={path === href || (href !== "/" && path.startsWith(href)) ? "active" : ""}>
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main>{children}</main>
      <footer>Solving Hard Problems · San Diego community desk</footer>
      <Dialogs />
    </>
  );
}
