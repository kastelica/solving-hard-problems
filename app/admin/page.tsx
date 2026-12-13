import { gatewayConfigured, gatewayGenerateEnabled, gatewayModel, gatewaySetupMessage, onVercelDeployment } from "@/lib/ai/source";
import { integrationStatus, overviewCounts } from "@/lib/desk";

export const dynamic = "force-dynamic";

export default async function AdminHome() {
  const [counts, integrations] = await Promise.all([overviewCounts(), Promise.resolve(integrationStatus())]);
  const [ai, configured] = await Promise.all([gatewayGenerateEnabled(), gatewayConfigured()]);
  const onVercel = onVercelDeployment();
  return (
    <section>
      <p className="eyebrow">Admin</p>
      <h1>Overview</h1>
      <p className="lede">Live counts from the shp schema, and whether the tools behind Promote are connected.</p>
      {!counts.configured ? <p className="authNote">Supabase service role is not configured, so these counts are empty.</p> : null}
      <dl className="statGrid">
        <Stat label="City" value={counts.problems.city} />
        <Stat label="State" value={counts.problems.state} />
        <Stat label="Country" value={counts.problems.country} />
        <Stat label="Global" value={counts.problems.global} />
        <Stat label="All problems" value={counts.problems.total} />
        <Stat label="Locations" value={counts.locations} />
        <Stat label="Connections" value={counts.edges} />
        <Stat label="Profiles" value={counts.profiles} />
        <Stat label="Outreach" value={counts.outreach} />
        <Stat label="Promo posts" value={counts.promo} />
      </dl>
      <h2>Vercel AI Gateway</h2>
      <p className={ai ? "statusOk" : "authNote"}>
        {configured ? `Connected. Model ${gatewayModel()}.` : onVercel ? `Available on this deployment. The gateway token is read on each request. Model ${gatewayModel()}.` : gatewaySetupMessage()}
      </p>
      <h2>Integrations</h2>
      <ul className="statusList">
        <li>
          <b>X</b> {integrations.x ? "Configured" : "Not configured"}
        </li>
        <li>
          <b>Reddit</b> {integrations.reddit ? "Configured" : "Not configured"}
        </li>
        <li>
          <b>LinkedIn</b> {integrations.linkedin ? "Configured" : "Not configured"}
        </li>
        <li>
          <b>Beehiiv / Newsletter</b> {integrations.beehiiv ? "Configured" : "Not configured"}
        </li>
        <li>
          <b>Outbound webhook</b> {integrations.webhook ? `Configured (${integrations.webhookHost})` : "Not configured"}
        </li>
      </ul>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
