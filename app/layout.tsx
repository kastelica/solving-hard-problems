import type { Metadata } from "next";
import { Suspense } from "react";
import { DM_Sans, Source_Serif_4 } from "next/font/google";
import { getViewer } from "@/lib/auth";
import { viewerIsSubscribed } from "@/lib/subscribers";
import { GoalProvider } from "@/lib/goals-client";
import { Providers } from "@/lib/store";
import { ViewerProvider } from "@/lib/viewer";
import { Shell } from "@/components/shell";
import { SiteChrome } from "@/components/site-chrome";
import { Analytics } from "@/components/analytics";
import { JsonLd } from "@/components/json-ld";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL, siteJsonLd } from "@/lib/seo";
import "./globals.css";
import "./editorial.css";
import "./mobile.css";
import "./account.css";

const sans = DM_Sans({ subsets: ["latin"], display: "swap", variable: "--font-sans" });
const serif = Source_Serif_4({ subsets: ["latin"], display: "swap", style: ["normal", "italic"], variable: "--font-serif" });

const googleVerification = process.env.GOOGLE_SITE_VERIFICATION?.trim();

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Less outrage. More fixes." }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
    images: ["/opengraph-image"],
  },
  ...(googleVerification ? { verification: { google: googleVerification } } : {}),
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const subscribed = viewer ? await viewerIsSubscribed(viewer) : false;
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body className={sans.className}>
        <ViewerProvider viewer={viewer}>
          <Providers><GoalProvider>
            <JsonLd data={siteJsonLd()} />
            <Shell viewer={viewer}>{children}</Shell>
            <SiteChrome subscribed={subscribed} />
            <Suspense fallback={null}>
              <Analytics />
            </Suspense>
          </GoalProvider></Providers>
        </ViewerProvider>
      </body>
    </html>
  );
}
