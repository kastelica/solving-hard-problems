import type { Metadata } from "next";
import { DM_Sans, Source_Serif_4 } from "next/font/google";
import { getViewer } from "@/lib/auth";
import { Providers } from "@/lib/store";
import { ViewerProvider } from "@/lib/viewer";
import { Shell } from "@/components/shell";
import "./globals.css";
import "./editorial.css";
import "./mobile.css";
import "./account.css";

const sans = DM_Sans({ subsets: ["latin"], display: "swap", variable: "--font-sans" });
const serif = Source_Serif_4({ subsets: ["latin"], display: "swap", style: ["normal", "italic"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: "Solving Hard Problems",
  description: "A community desk for hard problems in San Diego and beyond.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body className={sans.className}>
        <ViewerProvider viewer={viewer}>
          <Providers>
            <Shell viewer={viewer}>{children}</Shell>
          </Providers>
        </ViewerProvider>
      </body>
    </html>
  );
}
