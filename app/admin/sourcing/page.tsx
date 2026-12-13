import { gatewayConfigured, gatewayGenerateEnabled, gatewayModel, gatewaySetupMessage, onVercelDeployment, sourcingModels } from "@/lib/ai/source";
import { listIssues } from "@/lib/desk";
import { SourcingStudio } from "./studio";

export const dynamic = "force-dynamic";

export default async function SourcingPage() {
  const [issues, ready, configured] = await Promise.all([listIssues(), gatewayGenerateEnabled(), gatewayConfigured()]);
  const setup = configured
    ? ""
    : onVercelDeployment()
      ? `Available on this deployment. The gateway token is read on each request. Model ${gatewayModel()}.`
      : gatewaySetupMessage();
  const models = sourcingModels();
  return <SourcingStudio issues={issues} gatewayReady={ready} model={models.current} models={models.options} setup={setup} connected={configured || onVercelDeployment()} />;
}
