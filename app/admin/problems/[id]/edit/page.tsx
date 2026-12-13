import { notFound } from "next/navigation";
import { loadProblemEditor, problemFormOptions } from "@/lib/desk";
import { ProblemForm } from "../../problem-form";

export const dynamic = "force-dynamic";

export default async function EditProblemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; notice?: string }>;
}) {
  const { id: raw } = await params;
  const id = Number(raw);
  if (!Number.isInteger(id)) notFound();
  const [problem, options, query] = await Promise.all([loadProblemEditor(id), problemFormOptions(), searchParams]);
  if (!problem) notFound();
  return (
    <section>
      <p className="eyebrow">Problems</p>
      <h1>Edit problem</h1>
      <p className="lede">Update this problem by hand. Manual and AI-sourced problems use the same form.</p>
      <ProblemForm options={options} problem={problem} justCreated={query.created === "1"} notice={query.notice ?? null} />
    </section>
  );
}
