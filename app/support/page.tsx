import { SupportView } from "@/components/support-view";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({
  title: "Support",
  description: "Pledge what you'd give to keep this independent, ad-free desk going. Payments aren't open yet, and a pledge collects no money.",
  path: "/support",
});

export default function Page() {
  return <SupportView />;
}
