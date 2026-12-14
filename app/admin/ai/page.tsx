import { brainDashboard } from "@/lib/automation/brain-admin";
import { automationDashboard } from "@/lib/automation/service";
import { BrainView } from "./view";

export const dynamic = "force-dynamic";
export default async function BrainPage() {
  try {
    const [brain, automation] = await Promise.all([brainDashboard(), automationDashboard()]);
    return <BrainView initial={brain} automation={automation} />;
  } catch (error) {
    return <section><h1>SHP AI</h1><p className="lede">One place to understand what the AI notices, researches and contributes.</p><p className="authNote">{error instanceof Error ? error.message : "The AI system is not configured."}</p><p>Apply the new database migrations, then open this page to connect news sources, inspect signals and enable the worker. Setup is documented in docs/content-automation.md.</p></section>;
  }
}
