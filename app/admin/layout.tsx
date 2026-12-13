import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { AdminNav, AdminNavLinks } from "./nav";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  if (!viewer) redirect("/login?next=/admin");
  if (viewer.role !== "admin") {
    return (
      <section className="authCard">
        <p className="eyebrow">403</p>
        <h1>This desk is for admins</h1>
        <p className="lede">You are signed in as {viewer.email}, and that address is not on the admin list.</p>
        <p className="hint">Ask a maintainer to add your email to the server-side ADMIN_EMAILS list.</p>
        <p>
          <Link className="textLink" href="/">
            Back to the desk
          </Link>
        </p>
      </section>
    );
  }
  return (
    <div className="adminShell">
      <Suspense fallback={<AdminNavLinks />}>
        <AdminNav />
      </Suspense>
      <div className="adminMain">{children}</div>
    </div>
  );
}
