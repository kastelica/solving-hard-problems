export type NewsOutcomeKind = "draft" | "attach" | "skip" | "other";

export type NewsOutcome = {
  kind: NewsOutcomeKind;
  label: string;
  detail: string;
};

/** Plain result for one reviewed article. Drafts stay off the public site until an admin publishes them. */
export function newsDecisionSummary(input: {
  action: string | null;
  reason: string | null;
  issueTitle: string | null;
  attached?: boolean;
}): NewsOutcome {
  const action = input.action || "";
  const detail = (input.reason || "").trim();
  const title = input.issueTitle?.trim() || "";
  if (action === "new_problem" || action === "problem") {
    return { kind: "draft", label: "New draft created", detail: detail || "Saved as a draft. It stays hidden until you publish it." };
  }
  if (action === "attach" || input.attached) {
    return { kind: "attach", label: title ? `Attached to ${title}` : "Attached to an existing problem", detail };
  }
  if (action === "ignore" || action === "skip") {
    return { kind: "skip", label: "Skipped", detail: detail || "Left unchanged." };
  }
  if (action === "failed") return { kind: "other", label: "Needs attention", detail: detail || "The review did not finish." };
  if (!action && !detail) return { kind: "other", label: "Reviewed", detail: "" };
  return { kind: "other", label: "Reviewed", detail };
}
