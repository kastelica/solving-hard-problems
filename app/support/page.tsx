import type { Metadata } from "next";
import { SupportView } from "@/components/support-view";

export const metadata: Metadata = {
  title: "Support · Solving Hard Problems",
  description:
    "Pledge what you'd give to keep this independent, ad-free desk going. Payments aren't open yet, and a pledge collects no money.",
};

export default function Page() {
  return <SupportView />;
}
