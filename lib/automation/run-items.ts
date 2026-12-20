export const RUN_ACTIONS = ["drafted", "skipped", "worked", "backfilled", "failed", "retry"] as const;
export type RunAction = (typeof RUN_ACTIONS)[number];

export type RunItem = {
  action: RunAction;
  title: string;
  href: string | null;
  reason: string | null;
  fields: string[];
  problemId?: number | null;
};

export const RETRY_REASON = "Will retry next run";

export function fieldNames(keys: string[]) {
  const names = new Set<string>();
  for (const key of keys) {
    if (key === "latitude" || key === "longitude") names.add("place");
    else if (key === "summary") names.add("summary");
    else if (key === "question") names.add("question");
    else if (key === "category") names.add("topic");
    else if (key === "image_url" || key.startsWith("image_")) names.add("photo");
  }
  return [...names];
}

/** One plain line. Problem work comes first. Counts are the run's own totals. */
export function runSummaryLine(input: { worked: number; reviewed: number }) {
  const problems = input.worked === 1 ? "1 problem" : `${input.worked} problems`;
  const headlines = input.reviewed === 1 ? "1 headline" : `${input.reviewed} headlines`;
  return `Last run: worked on ${problems}, checked ${headlines}.`;
}

export function actionLabel(action: RunAction) {
  if (action === "drafted") return "Drafted";
  if (action === "skipped") return "Skipped";
  if (action === "worked") return "Worked on";
  if (action === "backfilled") return "Filled in";
  if (action === "retry") return "Will retry";
  return "Failed";
}

export function countItems(items: RunItem[]) {
  const count = (action: RunAction) => items.filter((item) => item.action === action).length;
  return {
    drafted: count("drafted"),
    skipped: count("skipped"),
    worked: count("worked"),
    backfilled: count("backfilled"),
    failed: count("failed"),
    retry: count("retry"),
    reviewed: count("drafted") + count("skipped") + count("failed"),
  };
}
