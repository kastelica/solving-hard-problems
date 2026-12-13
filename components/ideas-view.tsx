"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useCommunity } from "@/lib/store";
import { STAGES } from "@/lib/model";
import { matchesGeo, type GeoLevel } from "@/lib/geo";
import { ViewBar } from "./problems-view";
import { GeoLevelPills, GeoPlaceSelect } from "./geo-filters";
import { Plus } from "lucide-react";
import { PageFrame } from "./filters-panel";
import type { Post } from "@/lib/types";

export function IdeasView() {
  const params = useSearchParams();
  const { data, user, open, setLayout, setGroup, moveIdea } = useCommunity();
  const [stage, setStage] = useState("");
  const [level, setLevel] = useState<"all" | GeoLevel>("all");
  const [place, setPlace] = useState("");
  const [query, setQuery] = useState("");
  const layout = user.layouts.ideas;
  useEffect(() => {
    const idea = params.get("idea");
    if (idea) open({ type: "idea", id: Number(idea) });
  }, [params, open]);
  const ideas = useMemo(() => {
    return data.posts.filter((post) => {
      if (post.kind !== 3) return false;
      const plan = data.plans[post.id];
      const targets = plan?.targets ?? [post.issueId];
      const issues = targets.map((id) => data.issues.find((issue) => issue.id === id)).filter((issue) => issue != null);
      if (stage && String(plan?.stage ?? 0) !== stage) return false;
      if ((level !== "all" || place) && !issues.some((issue) => matchesGeo(issue, level, place))) return false;
      const blob = [post.body, ...targets.map((id) => data.issues.find((issue) => issue.id === id)?.title ?? "")].join(" ").toLowerCase();
      return blob.includes(query.trim().toLowerCase());
    });
  }, [data, stage, level, place, query]);

  const activeCount = Number(Boolean(stage)) + Number(level !== "all") + Number(Boolean(place)) + Number(Boolean(query.trim()));
  return (
    <section className="wrap catalogue ideaIndex">
      <PageFrame
        title="Ideas"
        activeCount={activeCount}
        action={
          <button type="button" className="primary" onClick={() => open({ type: "pick", intent: "idea" })}>
            <Plus aria-hidden /> Add
          </button>
        }
        controls={
          <>
          <div className="controls refine">
        <label>
          Progress
          <select id="ideaStage" value={stage} onChange={(event) => setStage(event.target.value)}>
            <option value="">All stages</option>
            {STAGES.map((item, index) => (
              <option key={item} value={index}>{item}</option>
            ))}
          </select>
        </label>
        <div className="geoFilterRow">
          <GeoLevelPills
            level={level}
            onLevel={(value) => {
              setLevel(value);
              setPlace("");
            }}
          />
          <GeoPlaceSelect issues={data.issues} level={level} place={place} onPlace={setPlace} />
        </div>
        <label>
          Find an idea
          <input value={query} placeholder="Topic or keyword" onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>
          <ViewBar count={ideas.length} noun="idea" layout={layout} onLayout={(value) => setLayout("ideas", value)} group={user.layouts.ideasGroup} onGroup={(value) => setGroup("ideas", value)} />
          </>
        }
      >
      {layout === "Board" ? (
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
      </PageFrame>
    </section>
  );
}

function IdeaCard({ idea, layout }: { idea: Post; layout: string }) {
  const { data, user, open } = useCommunity();
  const plan = data.plans[idea.id];
  const targets = plan?.targets ?? [idea.issueId];
  const names = targets.map((id) => data.issues.find((issue) => issue.id === id)?.title).filter(Boolean).join(" · ");
  const place = data.locations[`p${targets[0]}`];
  if (layout === "List") {
    return (
      <article className="compactItem">
        <div>
          <button type="button" className="compactTitle" onClick={() => open({ type: "idea", id: idea.id })}>{idea.body}</button>
          <small>{names}</small>
        </div>
        <div className="byStage">{STAGES[plan?.stage ?? 0]}{place ? ` · ${place.label}` : ""}</div>
        <button type="button" className="textLink" onClick={() => open({ type: "idea", id: idea.id })}>{user.votes[idea.id] || "Review"}</button>
      </article>
    );
  }
  return (
    <article className="workItem" draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", String(idea.id))}>
      <div className="workMeta">{STAGES[plan?.stage ?? 0]}{place ? ` · ${place.label}` : ""}</div>
      <button type="button" className="workName" onClick={() => open({ type: "idea", id: idea.id })}>{idea.body}</button>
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
