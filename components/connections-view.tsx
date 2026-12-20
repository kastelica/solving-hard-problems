"use client";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useCommunity } from "@/lib/store";
import { issueLinks } from "@/lib/model";
import { geoBadge } from "@/lib/geo";
import { problemHref } from "@/lib/places";
import { connectionComponent, connectionLayers, connectionPath, startingProblem, type ConnectionBox } from "@/lib/connections";
import type { Issue } from "@/lib/types";
import { GeoLabel } from "./geo-label";
import styles from "./connections.module.css";

export function ConnectionsBoard({ issues, focusId, onFocus, backHref }: { issues: Issue[]; focusId: number | null; onFocus: (id: number) => void; backHref?: string }) {
  const { data, open } = useCommunity();
  const current = data.issues.find(issue => issue.id === focusId) ?? issues[0];
  const [rootId, setRootId] = useState<number | null>(null);
  const [compact, setCompact] = useState(false);
  const [paths, setPaths] = useState<{ key: string; d: string; active: boolean }[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef(new Map<number, HTMLButtonElement>());
  const component = useMemo(() => connectionComponent(data.issues, data.edges, current?.id ?? -1), [data.issues, data.edges, current?.id]);
  const root = component.issues.find(issue => issue.id === rootId) ?? startingProblem(component.issues, component.edges);
  const layers = useMemo(() => connectionLayers(component.issues, component.edges, root?.id ?? -1), [component.issues, component.edges, root?.id]);
  const filtered = new Set(issues.map(issue => issue.id));
  const links = current ? issueLinks(component.edges, current.id) : [];

  // Actual boxes after reflow replace the old fixed-height connector assumptions.
  useLayoutEffect(() => {
    const container = stage.current;
    if (!container) return;
    let disposed = false;
    const measure = () => {
      if (disposed) return;
      const origin = container.getBoundingClientRect(), boxes = new Map<number, ConnectionBox>();
      nodeRefs.current.forEach((node, id) => {
        const box = node.getBoundingClientRect();
        boxes.set(id, { x: box.left - origin.left, y: box.top - origin.top, width: box.width, height: box.height });
      });
      setSize({ width: container.clientWidth, height: container.clientHeight });
      setPaths(component.edges.flatMap(edge => {
        const from = boxes.get(edge.from), to = boxes.get(edge.to);
        return from && to ? [{ key: `${edge.from}:${edge.to}`, d: connectionPath(from, to, [...boxes.values()], container.clientWidth), active: edge.from === current?.id || edge.to === current?.id }] : [];
      }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container); nodeRefs.current.forEach(node => observer.observe(node));
    void document.fonts.ready.then(measure);
    return () => { disposed = true; observer.disconnect(); };
  }, [component.edges, layers, current?.id, compact]);

  if (!current || !root) return <p className="mutedEmpty">No problems match these filters.</p>;
  function reveal(id: number) { nodeRefs.current.get(id)?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  return <div className={styles.board}>
    <section className={styles.map} aria-label="Problem connections">
      <div className={styles.toolbar}>
        <div><h2>See the bigger picture</h2><p>{component.issues.length} connected {component.issues.length === 1 ? "problem" : "problems"} · {component.edges.length} relationships · all shown below</p></div>
        <label>Starting problem<select aria-label="Starting problem" value={root.id} onChange={event => setRootId(Number(event.target.value))}>{component.issues.map(issue => <option key={issue.id} value={issue.id}>{issue.title}</option>)}</select></label>
        <div className={styles.actions}><button className="textLink" onClick={() => setCompact(value => !value)}>{compact ? "Full titles" : "Compact overview"}</button><button className="textLink" onClick={() => reveal(current.id)}>Find selected</button><button className="textLink" onClick={() => reveal(root.id)}>Back to top</button></div>
      </div>
      <p className={styles.guide}>Read downward from the starting problem. A broader connected brief starts at the top by default. Lines show possible relationships; their direction does not establish cause.</p>
      {root.rootCauses?.trim() ? <details className={styles.factors} open><summary>Underlying factors in this brief</summary><p>{root.rootCauses}</p><Link href={problemHref(root)}>Read the evidence →</Link></details> : null}
      <div className={styles.viewport} tabIndex={0} role="region" aria-label="All connected problems; scroll down for further layers">
        <div ref={stage} className={styles.stage} data-compact={compact}>
          {size.width > 0 ? <svg className={styles.lines} width={size.width} height={size.height} aria-hidden="true">{paths.map(path => <path key={path.key} d={path.d} data-active={path.active} />)}</svg> : null}
          {layers.map((layer, index) => <section key={index} className={styles.layer} aria-label={index === 0 ? "Starting point" : `Connection layer ${index}`}>
            <p className={styles.layerLabel}>{index === 0 ? "Starting point" : `Layer ${index} · ${layer.length} ${layer.length === 1 ? "problem" : "problems"}`}</p>
            <div className={styles.nodes}>{layer.map(issue => {
              const count = component.edges.filter(edge => edge.from === issue.id || edge.to === issue.id).length;
              return <button ref={node => { if (node) nodeRefs.current.set(issue.id, node); else nodeRefs.current.delete(issue.id); }} key={issue.id} type="button" className={styles.node} aria-pressed={issue.id === current.id} onClick={() => onFocus(issue.id)}><small>{geoBadge(issue)}</small><strong>{issue.title}</strong><span>{count} {count === 1 ? "connection" : "connections"}{!filtered.has(issue.id) ? " · outside filters" : ""}</span></button>;
            })}</div>
          </section>)}
        </div>
      </div>
      <p className={styles.guide}>Select a card to inspect it without moving the map. Use “Starting problem” to rebuild the overview around a different root. All branches fit the width; additional layers continue downward.</p>
    </section>
    <aside className={styles.inspector} aria-label="Selected problem">
      <GeoLabel issue={current} linked /><h3>{current.title}</h3><p>{current.summary || current.question}</p>
      <div className={styles.actions}><Link className="primary" href={problemHref(current)}>Open brief</Link><button type="button" className="outline" onClick={() => setRootId(current.id)}>Start from here</button>{backHref ? <Link href={backHref}>Back to chat</Link> : null}<button className="textLink" onClick={() => open({ type: "ideaForm", problemId: current.id })}>Share an idea</button></div>
      {current.rootCauses?.trim() ? <section><h4>Underlying factors</h4><p>{current.rootCauses}</p></section> : null}
      <section><h4>{links.length} possible connections</h4>{links.map(link => <div className={styles.relationship} key={link.other}><button className="textLink" onClick={() => { onFocus(link.other); reveal(link.other); }}>{data.issues.find(issue => issue.id === link.other)?.title}</button>{link.reason ? <p>{link.reason}</p> : null}</div>)}{!links.length ? <p>No relationships are recorded for this problem yet.</p> : null}</section>
    </aside>
  </div>;
}
