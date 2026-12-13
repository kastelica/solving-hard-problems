import { gatewayConfigured, gatewayModel, gatewaySetupMessage } from "@/lib/ai/source";
import { listIssues } from "@/lib/desk";
import { SourcingStudio } from "./studio";

export const dynamic = "force-dynamic";

export default async function SourcingPage() {
  const issues = await listIssues();
  return <SourcingStudio issues={issues} gatewayReady={gatewayConfigured()} model={gatewayModel()} setup={gatewaySetupMessage()} />;
}
