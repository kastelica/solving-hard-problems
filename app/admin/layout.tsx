import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { countDraftProblems } from "@/lib/draft-problems";
import { AdminNav, AdminNavLinks } from "./nav";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const draftCount = viewer?.role === "admin" ? await countDraftProblems() : null;
  if (!viewer) redirect("/login?next=/admin");
  if (viewer.role !== "admin") {
    return (
      <section className="authCard">
        <p className="eyebrow">403</p>
        <h1>This area is for admins</h1>
        <p className="lede">You are signed in as {viewer.email}, and that address is not on the admin list.</p>
        <p className="hint">Ask a maintainer to add your email to the server-side ADMIN_EMAILS list.</p>
        <p>
          <Link className="textLink" href="/">
            Back to the site
          </Link>
        </p>
      </section>
    );
  }
  return (
    <div className="adminShell">
      <aside className="adminNav" aria-label="Admin">
        <p className="eyebrow">Admin</p>
        <Link href="/admin">Overview</Link>
        <Link href="/admin/subscribers">Subscribers</Link>
        <Link href="/admin/problems">Problems</Link>
        <Link href="/admin/problems?view=drafts">Drafts{draftCount ? ` (${draftCount})` : ""}</Link>
        <Link href="/admin/goals">Goal proposals</Link>
        <Link href="/admin/sourcing">AI Sourcing</Link>
        <Link href="/admin/ai">SHP AI</Link>
        <p className="adminGroup">Promote</p>
        <Link className="sub" href="/admin/promote">
          Outreach
        </Link>
        <Link className="sub" href="/admin/promote?tab=social">
          Social & Integrations
        </Link>
      </aside>
      <div className="adminMain">{children}</div>
    </div>
  );
}
