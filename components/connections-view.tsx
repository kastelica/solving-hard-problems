"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCommunity } from "@/lib/store";
import { issueLinks } from "@/lib/model";
import { geoBadge, matchesGeo, type GeoLevel } from "@/lib/geo";
import { GeoLevelPills, GeoPlaceSelect } from "./geo-filters";
import { PageFrame } from "./filters-panel";

type Box = { x: number; y: number; w: number; h: number; side: "left" | "right" };

export function ConnectionsView() {
  const params = useSearchParams();
  const { data, open } = useCommunity();
  const [level, setLevel] = useState<"all" | GeoLevel>("all");
  const [place, setPlace] = useState("");
  const [focus, setFocus] = useState(() => Number(params.get("focus") || 0));
  const observer = useRef<ResizeObserver | null>(null);
  const [width, setWidth] = useState(0);
  const setStage = useCallback((node: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!node) return;
    const measure = () => setWidth(node.clientWidth);
    measure();
    const next = new ResizeObserver(measure);
    next.observe(node);
    observer.current = next;
  }, []);

  const issues = useMemo(() => data.issues.filter((issue) => matchesGeo(issue, level, place)), [data.issues, level, place]);
  const current = issues.find((issue) => issue.id === focus) ?? issues[0];
  const links = useMemo(() => {
    if (!current) return [];
    const seen = new Set(issues.map((issue) => issue.id));
    return issueLinks(data.edges, current.id).filter((link) => seen.has(link.other) || data.issues.some((issue) => issue.id === link.other));
  }, [current, data.edges, data.issues, issues]);

  useEffect(() => {
    if (!issues.length) return;
    if (!issues.some((issue) => issue.id === focus)) setFocus(issues[0].id);
  }, [issues, focus]);

  const layout = useMemo(() => arrange(width, links.length), [width, links.length]);

  if (!current) return <p className="wrap">Loading connections…</p>;

  return (
    <section className="wrap atlas">
      <PageFrame
        title="Connections"
        activeCount={Number(level !== "all") + Number(Boolean(place))}
        action={
          <button type="button" className="primary" onClick={() => open({ type: "ideaForm", problemId: current.id })}>
            + Share an idea
          </button>
        }
        controls={
          <div className="controls geoControls">
            <GeoLevelPills
              level={level}
              onLevel={(value) => {
                setLevel(value);
                setPlace("");
              }}
            />
            <GeoPlaceSelect issues={data.issues} level={level} place={place} onPlace={setPlace} />
            <label>
              Focus
              <select value={current.id} onChange={(event) => setFocus(Number(event.target.value))}>
                {issues.map((issue) => (
                  <option key={issue.id} value={issue.id}>
                    {issue.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
        }
      >
        <div className="mapgrid">
          <div className="mapbox">
            <div className="viewport">
              <div ref={setStage}>
              {layout.mode === "stack" ? (
                <div className="graphStack">
                  <button type="button" className="graphCard center">
                    {current.title}
                  </button>
                  {links.map((link) => {
                    const other = data.issues.find((issue) => issue.id === link.other);
                    return (
                      <button key={link.other} type="button" className="graphCard" onClick={() => setFocus(link.other)}>
                        <small>{other ? geoBadge(other) : ""}</small>
                        {other?.title ?? "Missing problem"}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="graphStage" style={{ height: layout.height }}>
                  <svg className="graphSvg" viewBox={`0 0 ${layout.width} ${layout.height}`} width={layout.width} height={layout.height} aria-hidden>
                    {layout.items.map((box, index) => (
                      <path key={links[index]?.other ?? index} d={curve(layout.center, box)} />
                    ))}
                  </svg>
                  <button type="button" className="graphCard center" style={{ left: layout.center.x, top: layout.center.y, width: layout.center.w }}>
                    {current.title}
                  </button>
                  {layout.items.map((box, index) => {
                    const link = links[index];
                    const other = data.issues.find((issue) => issue.id === link.other);
                    return (
                      <button key={link.other} type="button" className="graphCard" style={{ left: box.x, top: box.y, width: box.w }} onClick={() => setFocus(link.other)}>
                        <small>{other ? geoBadge(other) : ""}</small>
                        {other?.title ?? "Missing problem"}
                      </button>
                    );
                  })}
                </div>
              )}
              </div>
            </div>
            <p>Select a problem to refocus. Links show possible relationships, not proven causes.</p>
          </div>
          <aside id="inspector">
            <span className="scopeBadge">{geoBadge(current)}</span>
            <h3>{current.title}</h3>
            <p>{current.summary || current.question}</p>
            <a className="primary" href={`/problems/${current.id}`}>
              Open problem
            </a>
            <h4>Possible connections</h4>
            {links.length ? (
              links.map((link) => (
                <p key={link.other}>
                  <button type="button" className="textLink" onClick={() => setFocus(link.other)}>
                    {data.issues.find((issue) => issue.id === link.other)?.title}
                  </button>
                  {link.reason ? ` — ${link.reason}` : ""}
                </p>
              ))
            ) : (
              <p>No connections yet.</p>
            )}
          </aside>
        </div>
      </PageFrame>
    </section>
  );
}

function arrange(width: number, count: number) {
  const cardH = 92;
  const gap = 18;
  const pad = 24;
  const cardW = Math.min(210, Math.max(156, Math.floor((width - pad * 2) * 0.28)));
  const centerW = Math.min(236, cardW + 20);
  const leftCount = Math.ceil(count / 2);
  const rightCount = count - leftCount;
  const rows = Math.max(leftCount, rightCount, 1);
  const height = Math.max(260, pad * 2 + rows * cardH + Math.max(0, rows - 1) * gap);
  const center = { x: Math.max(pad, (width - centerW) / 2), y: (height - cardH) / 2, w: centerW, h: cardH };
  const rightX = width - cardW - pad;
  const fits = width >= 720 && count > 0 && rightX > center.x + center.w + 28 && center.x > cardW + pad;
  if (!width || !fits) {
    return { mode: "stack" as const, height: 0, width, center, items: [] as Box[] };
  }
  const column = (n: number, x: number, side: Box["side"]) => {
    if (!n) return [] as Box[];
    const total = n * cardH + (n - 1) * gap;
    let y = (height - total) / 2;
    return Array.from({ length: n }, () => {
      const box = { x, y, w: cardW, h: cardH, side };
      y += cardH + gap;
      return box;
    });
  };
  const left = column(leftCount, pad, "left");
  const right = column(rightCount, rightX, "right");
  const items: Box[] = [];
  for (let index = 0; index < count; index += 1) {
    items.push(index % 2 === 0 ? left[index / 2] : right[(index - 1) / 2]);
  }
  if (count === 1 && items[0]) {
    items[0] = { ...items[0], side: "right", x: rightX };
    center.x = pad + 12;
  }
  return { mode: "spread" as const, height, width, center, items };
}

function curve(center: { x: number; y: number; w: number; h: number }, box: Box) {
  const y1 = center.y + center.h / 2;
  const y2 = box.y + box.h / 2;
  const x1 = box.side === "left" ? center.x : center.x + center.w;
  const x2 = box.side === "left" ? box.x + box.w : box.x;
  const mid = (x1 + x2) / 2;
  return `M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`;
}
