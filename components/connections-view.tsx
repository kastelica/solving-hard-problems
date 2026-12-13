"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCommunity } from "@/lib/store";
import { issueLinks } from "@/lib/model";
import { PageFrame } from "./filters-panel";

export function ConnectionsView() {
  const params = useSearchParams();
  const { data, open } = useCommunity();
  const [area, setArea] = useState("Everywhere");
  const [focus, setFocus] = useState(Number(params.get("focus") ?? data.issues[0]?.id ?? 0));
  const issues = useMemo(() => data.issues.filter((issue) => area === "Everywhere" || (issue.siteScope || issue.scope) === area), [data.issues, area]);
  const current = issues.find((issue) => issue.id === focus) ?? issues[0];
  const links = current ? issueLinks(data.edges, current.id) : [];
  if (!current) return null;
  return (
    <section className="wrap atlas">
      <PageFrame
        title="Connections"
        activeCount={area === "Everywhere" ? 0 : 1}
        action={<button type="button" className="primary" onClick={() => open({ type: "ideaForm", problemId: current.id })}>+ Share an idea</button>}
        controls={
          <div className="controls">
            <label>
              Area
              <select value={area} onChange={(event) => setArea(event.target.value)}>
                {["Everywhere", "San Diego", "California", "National", "Global", "Local"].map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Focus
              <select value={current.id} onChange={(event) => setFocus(Number(event.target.value))}>
                {issues.map((issue) => (
                  <option key={issue.id} value={issue.id}>{issue.title}</option>
                ))}
              </select>
            </label>
          </div>
        }
      >
        <div className="mapgrid">
          <div className="mapbox">
            <div className="viewport">
              <div style={{ position: "relative", minHeight: 280, padding: 16 }}>
                <button type="button" className="node centerNode" style={{ left: 24, top: 120 }}>{current.title}</button>
                {links.map((link, index) => {
                  const other = data.issues.find((issue) => issue.id === link.other);
                  return (
                    <button key={link.other} type="button" className="node" style={{ left: 16, top: 24 + index * 72 }} onClick={() => setFocus(link.other)}>
                      <small>{other?.scope}</small>
                      {other?.title}
                    </button>
                  );
                })}
              </div>
            </div>
            <p>Select a problem to refocus. Links show possible relationships, not proven causes.</p>
          </div>
          <aside id="inspector">
            <span className="scopeBadge">{current.siteScope || current.scope}</span>
            <h3>{current.title}</h3>
            <p>{current.summary || current.question}</p>
            <a className="primary" href={`/problems/${current.id}`}>Open problem</a>
            <h4>Possible connections</h4>
            {links.map((link) => (
              <p key={link.other}>{data.issues.find((issue) => issue.id === link.other)?.title} — {link.reason}</p>
            ))}
          </aside>
        </div>
      </PageFrame>
    </section>
  );
}
