"use client";

import Link from "next/link";
import { ListChecks, Scale, Target, ThumbsUp } from "lucide-react";
import { formatPhotoCredit } from "@/lib/images/credit";
import type { IdeaCardModel } from "@/lib/idea-card";
import { emptyTally, normalizeVoteChoice, splitTotal, topPickId } from "@/lib/idea-votes";
import { useCommunity } from "@/lib/store";
import { IdeaTip } from "./idea-tip";
import { RecordPhoto } from "./problem-photo";

export function IdeaCard({
  idea,
  layout = "card",
  draggable = false,
  problemId,
}: {
  idea: IdeaCardModel;
  layout?: "card" | "list" | "browse" | "brief" | "map";
  draggable?: boolean;
  problemId?: number;
}) {
  const { data, user, open } = useCommunity();
  const choice = normalizeVoteChoice(user.votes[idea.id] ?? null);
  const tally = data.voteTallies?.[idea.id] ?? emptyTally();
  const split = splitTotal(tally);
  const issueId = problemId ?? data.posts.find((item) => item.id === idea.id)?.issueId;
  const top = issueId != null && topPickId(data.priorities?.[issueId]) === idea.id;
  const compact = layout === "list" || layout === "browse" || layout === "map";
  return (
    <article
      className={compact ? `ideaCard ideaCard-${layout}` : "workItem ideaCard"}
      draggable={draggable}
      onDragStart={draggable ? (event) => event.dataTransfer.setData("text/plain", String(idea.id)) : undefined}
    >
      {idea.kicker || top ? (
        <div className="workMeta ideaKicker">
          {top ? <span className="topPick">Top pick</span> : null}
          {idea.kicker ? <span>{idea.kicker}</span> : null}
        </div>
      ) : null}
      {layout === "card" || layout === "brief" ? (
        <RecordPhoto src={idea.imageUrl} alt={idea.imageAlt || idea.headline} credit={formatPhotoCredit(idea)} sourceUrl={idea.imageSourceUrl} />
      ) : null}
      <button type="button" className={compact ? "compactTitle ideaTitle" : "workName ideaTitle"} onClick={() => open({ type: "idea", id: idea.id })}>
        {idea.headline}
      </button>
      {idea.detail ? <p className="ideaDetail">{idea.detail}</p> : null}
      {idea.problemTitle ? (
        <Link className="ideaProblem" href={idea.problemHref} onClick={(event) => event.stopPropagation()}>
          {idea.problemTitle}
        </Link>
      ) : null}
      <div className="ideaTools">
        <span className="ideaFacts">
          {idea.metric ? (
            <IdeaTip label="Measure" text={idea.metric}>
              <Target aria-hidden />
            </IdeaTip>
          ) : null}
          {idea.risk ? (
            <IdeaTip label="Tradeoff" text={idea.risk}>
              <Scale aria-hidden />
            </IdeaTip>
          ) : null}
        </span>
        <span className="ideaActions">
          <IdeaTip
            label={choice ? `Your vote, ${choice}. ${tally.support} support` : `${tally.support} support`}
            text={choice ? `Your vote · ${choice}` : "Vote"}
            pressed={choice === "Support"}
            onClick={() => open({ type: "idea", id: idea.id })}
          >
            <ThumbsUp aria-hidden />
            <span className="ideaCount">{tally.support}</span>
          </IdeaTip>
          {split > 0 ? (
            <span className="ideaSplit" aria-hidden="true">
              <span className="ideaSplitSupport" style={{ width: `${Math.round((100 * tally.support) / split)}%` }} />
              <span className="ideaSplitLater" style={{ width: `${Math.round((100 * tally.notYet) / split)}%` }} />
            </span>
          ) : null}
          <IdeaTip label="Update progress" text="Update progress" onClick={() => open({ type: "progress", id: idea.id })}>
            <ListChecks aria-hidden />
          </IdeaTip>
        </span>
      </div>
    </article>
  );
}
