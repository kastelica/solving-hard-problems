"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useCommunity } from "@/lib/store";
import { STAGES } from "@/lib/model";
import type { GeoLevel } from "@/lib/geo";
import { findPlace, matchesScope, placeCatalog, placeChoiceFromGeo, type PlaceChoice } from "@/lib/places";
import { Plus } from "lucide-react";
import { CompactToolbar } from "./compact-toolbar";
import { RecordPhoto } from "./problem-photo";
import { formatPhotoCredit } from "@/lib/images/credit";
import { ideaDetail, ideaHeadline } from "@/lib/idea-title";
import type { LayoutMode, Post } from "@/lib/types";

export function IdeasView() {
  const params = useSearchParams();
  const { data, user, open, setLayout, moveIdea } = useCommunity();
  const [stage, setStage] = useState("");
  const [level, setLevel] = useState<"all" | GeoLevel>("all");
  const [placeKey, setPlaceKey] = useState("");
  const [query, setQuery] = useState("");
  const layout = user.layouts.ideas;
  const place = useMemo(() => findPlace(placeCatalog(data.issues), placeKey, level), [data.issues, placeKey, level]);
  useEffect(() => {
    const idea = params.get("idea");
    if (idea) open({ type: "idea", id: Number(idea) });
  }, [params, open]);
  const totalIdeas = useMemo(() => data.posts.filter((post) => post.kind === 3).length, [data.posts]);
  const ideas = useMemo(() => {
    return data.posts.filter((post) => {
      if (post.kind !== 3) return false;
      const plan = data.plans[post.id];
      const targets = plan?.targets?.length ? plan.targets : [post.issueId];
      const issues = targets.map((id) => data.issues.find((issue) => issue.id === id)).filter((issue) => issue != null);
      if (stage && String(plan?.stage ?? 0) !== stage) return false;
      if ((level !== "all" || place) && issues.length && !issues.some((issue) => matchesScope(issue, level, place))) return false;
      const blob = [post.shortTitle, post.body, ...issues.map((issue) => issue.title)].join(" ").toLowerCase();
      return blob.includes(query.trim().toLowerCase());
    });
  }, [data, stage, level, place, query]);

  function chooseLevel(next: "all" | GeoLevel) {
    setLevel(next);
    if (!place || next === "all" || place.level !== next) setPlaceKey("");
  }

  function choosePlace(key: string, choice: PlaceChoice | null) {
    setPlaceKey(key);
    if (choice) setLevel(choice.level);
  }

  return (
    <section className="wrap catalogue ideaIndex">
      <div className="pageHead">
        <div className="pageHeadBar">
          <h1>Ideas</h1>
          <button type="button" className="primary" onClick={() => open({ type: "pick", intent: "idea" })}>
            <Plus aria-hidden /> Add
          </button>
        </div>
      </div>
      <CompactToolbar
        issues={data.issues}
        level={level}
        onLevel={chooseLevel}
        placeKey={place?.key ?? ""}
        onPlace={choosePlace}
        types={[{ value: "", label: "All stages" }, ...STAGES.map((item, index) => ({ value: String(index), label: item }))]}
        typeValue={stage}
        onType={setStage}
        typeLabel="Progress"
        query={query}
        onQuery={setQuery}
        searchLabel="Find an idea"
        countLabel={`${ideas.length} ${ideas.length === 1 ? "idea" : "ideas"}`}
        views={[
          { id: "Cards", label: "Cards" },
          { id: "List", label: "List" },
          { id: "Board", label: "Board" },
        ]}
        view={layout}
        onView={(value) => setLayout("ideas", value as LayoutMode)}
      />
      {!ideas.length ? (
        totalIdeas === 0 ? (
          <div className="emptyState">
            <h2>No ideas yet</h2>
            <p>Ideas are short proposals for a problem already on the desk. Share one and it will show up here.</p>
            <button type="button" className="primary" onClick={() => open({ type: "pick", intent: "idea" })}>
              Share the first idea
            </button>
          </div>
        ) : (
          <p className="mutedEmpty">No ideas match these filters.</p>
        )
      ) : layout === "Board" ? (
        <div className="lanes">
          {STAGES.map((name, index) => (
            <section key={name} className="lane" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { const id = Number(event.dataTransfer.getData("text/plain")); if (id) moveIdea(id, index); }}>
              <h3>{name}</h3>
              {ideas.filter((idea) => (data.plans[idea.id]?.stage ?? 0) === index).map((idea) => (
                <IdeaCard key={idea.id} idea={idea} layout="Board" />
              ))}
            </section>
          ))}
        </div>
      ) : (
        <div className={layout === "List" ? "compactList" : "ideaDeck"}>
          {ideas.map((idea) => (
            <IdeaCard key={idea.id} idea={idea} layout={layout} />
          ))}
        </div>
      )}
    </section>
  );
}

function IdeaCard({ idea, layout }: { idea: Post; layout: string }) {
  const { data, user, open } = useCommunity();
  const plan = data.plans[idea.id];
  const targets = plan?.targets ?? [idea.issueId];
  const names = targets.map((id) => data.issues.find((issue) => issue.id === id)?.title).filter(Boolean).join(" · ");
  const issue = data.issues.find((item) => item.id === targets[0]);
  const placeLabel = issue ? placeChoiceFromGeo(issue)?.label : undefined;
  const headline = ideaHeadline(idea);
  const detail = ideaDetail(idea);
  if (layout === "List") {
    return (
      <article className="compactItem">
        <div>
          <button type="button" className="compactTitle ideaTitle" onClick={() => open({ type: "idea", id: idea.id })}>{headline}</button>
          {detail ? <p className="ideaDetail">{detail}</p> : null}
          <small>{names}</small>
        </div>
        <div className="byStage">{STAGES[plan?.stage ?? 0]}{placeLabel ? ` · ${placeLabel}` : ""}</div>
        <button type="button" className="textLink" onClick={() => open({ type: "idea", id: idea.id })}>{user.votes[idea.id] || "Review"}</button>
      </article>
    );
  }
  return (
    <article className="workItem" draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", String(idea.id))}>
      <div className="workMeta">{STAGES[plan?.stage ?? 0]}{placeLabel ? ` · ${placeLabel}` : ""}</div>
      <RecordPhoto src={idea.imageUrl} alt="" credit={formatPhotoCredit(idea)} sourceUrl={idea.imageSourceUrl} />
      <button type="button" className="workName ideaTitle" onClick={() => open({ type: "idea", id: idea.id })}>{headline}</button>
      {detail ? <p className="ideaDetail">{detail}</p> : null}
      <p className="targets">{names}</p>
      {plan?.metric ? <p className="measure"><strong>Measure</strong> · {plan.metric}</p> : null}
      {plan?.risk ? <p className="measure"><strong>Tradeoff</strong> · {plan.risk}</p> : null}
      <div className="miniTools">
        <button type="button" className="textLink" onClick={() => open({ type: "progress", id: idea.id })}>Update</button>
        <button type="button" className="textLink" onClick={() => open({ type: "idea", id: idea.id })}>{user.votes[idea.id] || "Vote"}</button>
      </div>
    </article>
  );
}
