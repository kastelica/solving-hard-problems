import { ideaDetail, ideaHeadline } from "./idea-title";
import { STAGES } from "./model";
import { placeChoiceFromGeo, problemHref } from "./places";
import type { Issue, Plan, Post } from "./types";

export type IdeaCardModel = {
  id: number;
  headline: string;
  detail: string;
  kicker: string;
  problemTitle: string;
  problemHref: string;
  metric: string | null;
  risk: string | null;
  imageUrl: string | null;
  imageAlt: string | null;
  imageCredit: string | null;
  imageLicense: string | null;
  imageSourceUrl: string | null;
  imageProvider: string | null;
};

export function ideaCardModel(post: Post, issues: Issue[], plan: Plan | undefined): IdeaCardModel {
  const targets = plan?.targets?.length ? plan.targets : [post.issueId];
  const issue = issues.find((item) => item.id === targets[0]);
  const place = issue ? placeChoiceFromGeo(issue)?.label : undefined;
  return {
    id: post.id,
    headline: ideaHeadline(post),
    detail: ideaDetail(post),
    kicker: [STAGES[plan?.stage ?? 0] ?? "Idea", place].filter(Boolean).join(" · "),
    problemTitle: issue?.title ?? "",
    problemHref: issue ? problemHref(issue) : `/problems/${targets[0]}`,
    metric: plan?.metric?.trim() || null,
    risk: plan?.risk?.trim() || null,
    imageUrl: post.imageUrl ?? null,
    imageAlt: post.imageAlt ?? null,
    imageCredit: post.imageCredit ?? null,
    imageLicense: post.imageLicense ?? null,
    imageSourceUrl: post.imageSourceUrl ?? null,
    imageProvider: post.imageProvider ?? null,
  };
}
