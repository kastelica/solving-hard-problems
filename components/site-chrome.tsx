"use client";

import { QuickFab } from "./quick-fab";
import { SignupCard, SignupProvider } from "./signup-card";

export function SiteChrome({ subscribed }: { subscribed: boolean }) {
  return (
    <SignupProvider subscribed={subscribed}>
      <SignupCard />
      <QuickFab />
    </SignupProvider>
  );
}
