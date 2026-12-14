"use client";

import Link from "next/link";
import { ListChecks, Scale, Target, ThumbsUp } from "lucide-react";
import { formatPhotoCredit } from "@/lib/images/credit";
import type { IdeaCardModel } from "@/lib/idea-card";
import { useCommunity } from "@/lib/store";
import { IdeaTip } from "./idea-tip";
import { RecordPhoto } from "./problem-photo";

export function IdeaCard({
  idea,
  layout = "card",
  draggable = false,
}: {
  idea: IdeaCardModel;
  layout?: "card" | "list" | "browse" | "brief" | "map";
  draggable?: boolean;
}) {
  const { user, open } = useCommunity();
  const choice = user.votes[idea.id];
  const voteCount = choice ? 1 : 0;
  const compact = layout === "list" || layout === "browse" || layout === "map";
  return (
    <article
      className={compact ? `ideaCard ideaCard-${layout}` : "workItem ideaCard"}
      draggable={draggable}
      onDragStart={draggable ? (event) => event.dataTransfer.setData("text/plain", String(idea.id)) : undefined}
    >
      {idea.kicker ? <div className="workMeta">{idea.kicker}</div> : null}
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
            label={choice ? `Vote, your choice ${choice}` : "Vote, 0"}
            text={choice ? `Your vote · ${choice}` : "Vote"}
            pressed={Boolean(choice)}
            onClick={() => open({ type: "idea", id: idea.id })}
          >
            <ThumbsUp aria-hidden />
            <span className="ideaCount">{voteCount}</span>
          </IdeaTip>
          <IdeaTip label="Update progress" text="Update progress" onClick={() => open({ type: "progress", id: idea.id })}>
            <ListChecks aria-hidden />
          </IdeaTip>
        </span>
      </div>
    </article>
  );
}
