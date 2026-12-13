import { listIssues, listOutreach, listPromo, integrationStatus } from "@/lib/desk";
import { gatewayGenerateEnabled } from "@/lib/ai/source";
import { OutreachDesk } from "./outreach-desk";
import { SocialDesk } from "./social-desk";

export const dynamic = "force-dynamic";

export default async function PromotePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const params = await searchParams;
  const social = params.tab === "social";
  const [issues, targets, posts] = await Promise.all([listIssues(), listOutreach(), listPromo()]);
  return (
    <section>
      <p className="eyebrow">Promote</p>
      <h1>{social ? "Social & Integrations" : "Outreach"}</h1>
      <div className="scopeJump">
        <a href="/admin/promote" aria-current={social ? undefined : "page"}>
          Outreach
        </a>
        <a href="/admin/promote?tab=social" aria-current={social ? "page" : undefined}>
          Social & Integrations
        </a>
      </div>
      {social ? <SocialDesk issues={issues} posts={posts} integrations={integrationStatus()} gatewayReady={await gatewayGenerateEnabled()} /> : <OutreachDesk initial={targets} issues={issues} />}
    </section>
  );
}
