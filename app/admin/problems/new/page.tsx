import { problemFormOptions } from "@/lib/desk";
import { ProblemForm } from "../problem-form";

export const dynamic = "force-dynamic";

export default async function NewProblemPage() {
  const options = await problemFormOptions();
  return (
    <section>
      <p className="eyebrow">Problems</p>
      <h1>Add a problem</h1>
      <p className="lede">Write a problem by hand. Saving uses the same checks as AI sourcing and writes straight to shp.issues.</p>
      <ProblemForm options={options} />
    </section>
  );
}
