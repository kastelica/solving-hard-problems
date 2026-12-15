import type { Edge, Issue } from "./types";

/** Breadth-first layers organize relationships without inventing causal direction. */
export function connectionComponent(issues: Issue[], edges: Edge[], focusId: number) {
  const known = new Set(issues.map(issue => issue.id));
  const pairs = new Map<string, Edge>();
  for (const edge of edges) {
    if (edge.from === edge.to || !known.has(edge.from) || !known.has(edge.to)) continue;
    const key = [edge.from, edge.to].sort((a, b) => a - b).join(":");
    if (!pairs.has(key)) pairs.set(key, edge);
  }
  const links = [...pairs.values()], seen = new Set<number>(known.has(focusId) ? [focusId] : []), queue = [...seen];
  for (const id of queue) for (const edge of links) {
    const other = edge.from === id ? edge.to : edge.to === id ? edge.from : null;
    if (other !== null && !seen.has(other)) { seen.add(other); queue.push(other); }
  }
  return { issues: issues.filter(issue => seen.has(issue.id)), edges: links.filter(edge => seen.has(edge.from) && seen.has(edge.to)) };
}
export function startingProblem(issues: Issue[], edges: Edge[]) {
  const breadth = { global: 0, country: 1, state: 2, city: 3 };
  const degree = (id: number) => edges.filter(edge => edge.from === id || edge.to === id).length;
  return [...issues].sort((a, b) => breadth[a.geoLevel] - breadth[b.geoLevel] || degree(b.id) - degree(a.id) || a.id - b.id)[0];
}
export function connectionLayers(issues: Issue[], edges: Edge[], rootId: number) {
  const known = new Set(issues.map(issue => issue.id));
  if (!known.has(rootId)) return [];
  const depth = new Map([[rootId, 0]]), queue = [rootId];
  for (const id of queue) for (const edge of edges) {
    const other = edge.from === id ? edge.to : edge.to === id ? edge.from : null;
    if (other !== null && known.has(other) && !depth.has(other)) { depth.set(other, depth.get(id)! + 1); queue.push(other); }
  }
  return Array.from({ length: Math.max(...depth.values()) + 1 }, (_, index) => issues.filter(issue => depth.get(issue.id) === index).sort((a, b) => a.title.localeCompare(b.title)));
}
export type ConnectionBox = { x: number; y: number; width: number; height: number };
export function connectionPath(from: ConnectionBox, to: ConnectionBox, obstacles: ConnectionBox[] = [], width?: number) {
  const a = from.y <= to.y ? from : to, b = a === from ? to : from;
  if (obstacles.length && width) {
    const rowBottom = (box: ConnectionBox) => Math.max(...obstacles.filter(other => Math.abs(other.y - box.y) < 4).map(other => other.y + other.height), box.y + box.height);
    const x1 = a.x + a.width / 2, x2 = b.x + b.width / 2, y1 = a.y + a.height, y2 = b.y;
    const exit = rowBottom(a) + 12;
    if (Math.abs(a.y - b.y) < 4) {
      const bottom = Math.max(exit, rowBottom(b) + 12);
      return `M ${x1} ${y1} L ${x1} ${bottom} L ${x2} ${bottom} L ${x2} ${b.y + b.height}`;
    }
    // A vertical lane must lie outside every card. Outer lanes always exist
    // because the stage reserves side padding, including on a one-column phone.
    const lanes = [7, width - 7, ...obstacles.flatMap(box => [box.x - 10, box.x + box.width + 10])]
      .filter(x => x > 3 && x < width - 3 && obstacles.every(box => x < box.x - 3 || x > box.x + box.width + 3));
    const lane = lanes.sort((x, y) => (Math.abs(x - x1) + Math.abs(x - x2)) - (Math.abs(y - x1) + Math.abs(y - x2)))[0] ?? 7;
    const enter = b.y - 12;
    return `M ${x1} ${y1} L ${x1} ${exit} L ${lane} ${exit} L ${lane} ${enter} L ${x2} ${enter} L ${x2} ${y2}`;
  }
  if (Math.abs(a.y - b.y) < 4) {
    const x1 = a.x + a.width / 2, x2 = b.x + b.width / 2, y = Math.max(a.y + a.height, b.y + b.height) + 18;
    return `M ${x1} ${a.y + a.height} C ${x1} ${y}, ${x2} ${y}, ${x2} ${b.y + b.height}`;
  }
  const x1 = a.x + a.width / 2, y1 = a.y + a.height, x2 = b.x + b.width / 2, y2 = b.y, middle = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${middle}, ${x2} ${middle}, ${x2} ${y2}`;
}
