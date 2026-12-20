"use client";
import { useEffect, useState } from "react";
import type { ImageCandidate } from "@/lib/images/candidate";
import styles from "./image-tools.module.css";

export function CandidatePhoto({ candidate, onUnavailable }: { candidate: ImageCandidate; onUnavailable?: () => void }) {
  const [state, setState] = useState<"thumb" | "full" | "failed">("thumb");
  useEffect(() => setState("thumb"), [candidate.url, candidate.thumb]);
  if (state === "failed") return <span className={styles.unavailable}>Photo could not load.<br />Choose another option or retry.</span>;
  return <img className={styles.photo} src={state === "thumb" ? candidate.thumb || candidate.url : candidate.url} alt={candidate.caption || candidate.title || candidate.alt || "Photo suggestion"} loading="lazy" decoding="async" onError={() => {
    if (state === "thumb" && candidate.thumb && candidate.thumb !== candidate.url) setState("full");
    else { setState("failed"); onUnavailable?.(); }
  }} />;
}
