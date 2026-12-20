export const RUN_ACTIONS = ["drafted", "skipped", "worked", "backfilled", "failed", "retry"] as const;
export type RunAction = (typeof RUN_ACTIONS)[number];

export type RunItem = {
  action: RunAction;
  title: string;
  href: string | null;
  reason: string | null;
  fields: string[];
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

/** Headlines brought in, versus headlines that received a decision. */
export function headlineLine(checked: number, reviewed: number) {
  if (checked > reviewed) return `Checked ${checked} headlines. Reviewed ${reviewed}.`;
  return `Reviewed ${reviewed} headlines.`;
}

export function actionLabel(action: RunAction) {
  if (action === "drafted") return "New problem";
  if (action === "skipped") return "Skipped";
  if (action === "worked") return "Drafted";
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
