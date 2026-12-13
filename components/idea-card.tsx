"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { ListChecks, Scale, Target, ThumbsUp } from "lucide-react";
import { formatPhotoCredit } from "@/lib/images/credit";
import type { IdeaCardModel } from "@/lib/idea-card";
import { useCommunity } from "@/lib/store";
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
            <FactTip label="Measure" text={idea.metric}>
              <Target aria-hidden />
            </FactTip>
          ) : null}
          {idea.risk ? (
            <FactTip label="Tradeoff" text={idea.risk}>
              <Scale aria-hidden />
            </FactTip>
          ) : null}
        </span>
        <span className="ideaActions">
          <ActionTip
            label={choice ? `Vote, your choice ${choice}` : "Vote, 0"}
            tip={choice ? `Your vote · ${choice}` : "Vote"}
            pressed={Boolean(choice)}
            onClick={() => open({ type: "idea", id: idea.id })}
          >
            <ThumbsUp aria-hidden />
            <span className="ideaCount">{voteCount}</span>
          </ActionTip>
          <ActionTip label="Update progress" tip="Update progress" onClick={() => open({ type: "progress", id: idea.id })}>
            <ListChecks aria-hidden />
          </ActionTip>
        </span>
      </div>
    </article>
  );
}

function FactTip({ label, text, children }: { label: string; text: string; children: ReactNode }) {
  const tipId = useId();
  const [pinned, setPinned] = useState(false);
  return (
    <span className={pinned ? "ideaTip isOpen" : "ideaTip"}>
      <button
        type="button"
        className="ideaIcon"
        aria-label={label}
        aria-expanded={pinned}
        aria-describedby={tipId}
        onClick={(event) => {
          event.stopPropagation();
          setPinned((open) => !open);
        }}
        onBlur={() => setPinned(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setPinned(false);
        }}
      >
        {children}
      </button>
      <span role="tooltip" id={tipId} className="ideaTipText">
        {text}
      </span>
    </span>
  );
}

function ActionTip({
  label,
  tip,
  pressed,
  onClick,
  children,
}: {
  label: string;
  tip: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const tipId = useId();
  return (
    <span className="ideaTip">
      <button
        type="button"
        className={pressed ? "ideaIcon marked" : "ideaIcon"}
        aria-label={label}
        aria-pressed={pressed}
        aria-describedby={tipId}
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
      >
        {children}
      </button>
      <span role="tooltip" id={tipId} className="ideaTipText">
        {tip}
      </span>
    </span>
  );
}
