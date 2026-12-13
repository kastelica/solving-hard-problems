"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell, Menu, Search, X } from "lucide-react";
import type { Viewer } from "@/lib/member";
import { useCommunity } from "@/lib/store";
import { formatWhen } from "@/lib/model";
import { AccountMenu } from "./account-menu";
import { Dialogs } from "./dialogs";

const NAV = [
  ["/", "Home"],
  ["/map", "SHP Map"],
  ["/problems", "Problems"],
  ["/ideas", "Ideas"],
  ["/meetings", "Meetings"],
  ["/chat", "Chat"],
];

export function Shell({ children, viewer }: { children: React.ReactNode; viewer: Viewer | null }) {
  const path = usePathname();
  const { user, open } = useCommunity();
  const [menu, setMenu] = useState(false);
  const today = formatWhen(new Date(), { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  useEffect(() => setMenu(false), [path]);
  useEffect(() => {
    if (!menu) return;
    const previous = document.body.style.overflow;
    document.body.classList.add("navOpen");
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenu(false);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove("navOpen");
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [menu]);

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
            <button type="button" aria-expanded={menu} aria-controls="mobile-menu" onClick={() => setMenu((value) => !value)}>
              {menu ? <X aria-hidden /> : <Menu aria-hidden />}
              <span>{menu ? "Close" : "Menu"}</span>
            </button>
          </div>
        </div>
        {menu ? (
          <div id="mobile-menu" className="mobileDrawer" role="dialog" aria-modal="true" aria-label="Menu">
            <div className="mobileDrawerBar">
              <p className="mobileDrawerTitle">Menu</p>
              <button type="button" className="mobileClose" onClick={() => setMenu(false)}>
                <X aria-hidden /> Close
              </button>
            </div>
            <nav className="mobileNav" aria-label="Primary">
              {NAV.map(([href, label]) => (
                <Link key={href} href={href} className={path === href || (href !== "/" && path.startsWith(href)) ? "active" : ""}>
                  {label}
                </Link>
              ))}
              <span className="menuBrowse">Browse</span>
              <Link href="/topics" className={path.startsWith("/topics") ? "active" : ""}>
                Topics
              </Link>
              <Link href="/places" className={path.startsWith("/places") ? "active" : ""}>
                Places
              </Link>
              <Link href="/support" className={path.startsWith("/support") ? "active" : ""}>
                Help Us Out $
              </Link>
              <button type="button" onClick={() => open({ type: "updates" })}>
                Updates
              </button>
            </nav>
            <div className="mobileDrawerAccount">
              <AccountMenu viewer={viewer} />
            </div>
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
              <AccountMenu viewer={viewer} />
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
      <footer>
        Solving Hard Problems · San Diego community desk
        <span className="footerBrowse">
          {" · Browse "}
          <Link href="/topics">Topics</Link>
          {" · "}
          <Link href="/places">Places</Link>
        </span>
      </footer>
      <Dialogs />
    </>
  );
}
