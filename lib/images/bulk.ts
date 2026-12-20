import type { ImageCandidate } from "./candidate";
import { ImageRequestError } from "./client";

export type PhotoProposal = { id: string; candidates: ImageCandidate[]; queries: string[]; notes: string[]; status: "ready" | "no_match" | "error" };
export function normalizeProposal(id: string, raw?: Partial<PhotoProposal>): PhotoProposal {
  const candidates = Array.isArray(raw?.candidates) ? raw.candidates.filter(c => typeof c?.url === "string").slice(0, 8) : [];
  return { id, candidates, queries: Array.isArray(raw?.queries) ? raw.queries : [], notes: Array.isArray(raw?.notes) ? raw.notes : ["No result was returned for this problem. Retry it individually."],
    status: candidates.length ? "ready" : raw?.status === "no_match" ? "no_match" : "error" };
}

export function keepPriorSuggestions(result: PhotoProposal, previous?: Pick<PhotoProposal, "candidates">): PhotoProposal {
  return !result.candidates.length && previous?.candidates.length ? { ...result, candidates: previous.candidates, status: "ready", notes: [...result.notes, "Earlier suggestions are kept; this retry returned no new usable options."] } : result;
}

/** One small request at a time, covering the whole queue. A failed problem cannot erase earlier results. */
export async function runPhotoQueue<T extends { id: number | string }>(items: T[], input: {
  signal: AbortSignal; search: (batch: T[]) => Promise<{ proposals: PhotoProposal[] }>;
  onStart: (batch: T[]) => void; onResult: (item: T, result: PhotoProposal) => void;
  onCancel: (batch: T[]) => void;
}) {
  let checked = 0, failures = 0;
  for (let offset = 0; offset < items.length; offset += 2) {
    if (input.signal.aborted) return { checked, stopped: "Stopped. Results are kept; search the remaining problems when ready." };
    const batch = items.slice(offset, offset + 2); input.onStart(batch);
    try {
      const result = await input.search(batch);
      if (input.signal.aborted) { input.onCancel(batch); return { checked, stopped: "Stopped. Results are kept." }; }
      const proposals = batch.map(item => normalizeProposal(String(item.id), result.proposals?.find(p => p.id === String(item.id))));
      batch.forEach((item, index) => input.onResult(item, proposals[index]));
      checked += batch.length; failures = proposals.every(proposal => proposal.status === "error") ? failures + 1 : 0;
      if (failures >= 3) return { checked, stopped: "Photo sources repeatedly failed to return usable results. Search paused; earlier results are kept. Retry unavailable sources later or search the remaining problems." };
    } catch (error) {
      if (input.signal.aborted) { input.onCancel(batch); return { checked, stopped: "Stopped. Results are kept; search the remaining problems when ready." }; }
      const message = error instanceof Error ? error.message : "Search could not finish. Retry this problem.";
      for (const item of batch) input.onResult(item, { id: String(item.id), candidates: [], queries: [], notes: [message], status: "error" });
      checked += batch.length; failures++;
      if ((error instanceof ImageRequestError && [401, 403].includes(error.status)) || failures >= 3) return { checked, stopped: `${message} Search stopped to avoid repeating failed requests. Earlier results are kept.` };
    }
  }
  return { checked, stopped: null };
}
