import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <section className="wrap">
      <h1>We couldn't find that page.</h1>
      <p>The link may be wrong, or the problem is still a draft.</p>
      <p>
        <Link href="/problems">Browse problems</Link>
      </p>
    </section>
  );
}
