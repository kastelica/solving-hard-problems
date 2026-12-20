"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

const LINKS = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/problems", label: "Problems" },
  { href: "/admin/problems?view=drafts", label: "Drafts" },
  { href: "/admin/goals", label: "Goal proposals" },
  { href: "/admin/problems/new", label: "Add problem", sub: true },
  { href: "/admin/sourcing", label: "AI Sourcing" },
  { href: "/admin/ai", label: "SHP AI" },
] as const;

export function AdminNavLinks({
  here,
}: {
  here?: { main?: string; outreach?: boolean; social?: boolean };
}) {
  return (
    <aside className="adminNav" aria-label="Admin">
      <p className="eyebrow">Admin</p>
      {LINKS.map((link) => (
        <Link key={link.href} href={link.href} className={"sub" in link && link.sub ? "sub" : undefined} aria-current={here?.main === link.href ? "page" : undefined}>
          {link.label}
        </Link>
      ))}
      <p className="adminGroup">Promote</p>
      <Link className="sub" href="/admin/promote" aria-current={here?.outreach ? "page" : undefined}>
        Outreach
      </Link>
      <Link className="sub" href="/admin/promote?tab=social" aria-current={here?.social ? "page" : undefined}>
        Social & Integrations
      </Link>
    </aside>
  );
}

export function AdminNav() {
  const pathname = usePathname();
  const params = useSearchParams();
  const social = pathname.startsWith("/admin/promote") && params.get("tab") === "social";
  const drafts = pathname.startsWith("/admin/problems") && params.get("view") === "drafts";
  const main = drafts ? "/admin/problems?view=drafts" : LINKS.find((link) => current(pathname, link.href))?.href;
  return <AdminNavLinks here={{ main, outreach: pathname.startsWith("/admin/promote") && !social, social }} />;
}

function current(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  if (href === "/admin/problems/new") return pathname === "/admin/problems/new";
  if (href === "/admin/problems?view=drafts") return false;
  if (href === "/admin/problems") return pathname === "/admin/problems" || /^\/admin\/problems\/\d+\/edit$/.test(pathname);
  if (href === "/admin/goals") return pathname.startsWith("/admin/goals");
  if (href === "/admin/sourcing") return pathname.startsWith("/admin/sourcing");
  if (href === "/admin/ai") return pathname.startsWith("/admin/ai") || pathname.startsWith("/admin/automation");
  return false;
}
