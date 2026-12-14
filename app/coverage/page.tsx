import Link from "next/link";
import { getViewer } from "@/lib/auth";
import { CoverageForm } from "./request-form";

export const metadata = { title: "Request local coverage", description: "Help SHP prioritize the places you care about." };
export const dynamic = "force-dynamic";
export default async function CoveragePage() {
  const viewer = await getViewer();
  return <section className="wrap" style={{ maxWidth: 720, paddingBlock: "3rem" }}><h1>Bring your place into the conversation.</h1><p className="lede">Request coverage for a city or state you care about. It helps SHP AI prioritize source-supported problems and public meetings for that area.</p><p>Research runs daily. We publish when reliable sources support it, so a request is not a promise of immediate coverage. Every automated chat contribution is attributed to SHP AI.</p>{viewer ? <CoverageForm /> : <p><Link className="primary" href="/login?next=/coverage">Sign in to request a place</Link></p>}<p><Link href="/map">See what is already on the map →</Link></p></section>;
}
