import { Suspense, use } from "react";
import { BriefView } from "@/components/brief-view";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense fallback={<p className="wrap">Loading brief…</p>}>
      <BriefView id={Number(id)} />
    </Suspense>
  );
}
