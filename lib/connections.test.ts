import test from "node:test";
import assert from "node:assert/strict";
import { connectionComponent, connectionLayers, connectionPath, startingProblem } from "./connections";
import type { Issue, Edge } from "./types";
const issue = (id: number, geoLevel: Issue["geoLevel"] = "city") => ({ id, title: `Problem ${id}`, geoLevel }) as Issue;
const edge = (from: number, to: number): Edge => ({ from, to, reason: "Possible relationship" });
test("complete component includes distant branches and cycles, excluding dangling and duplicate edges", () => {
  const issues = [issue(1), issue(2), issue(3,"country"), issue(4), issue(5)];
  const edges = [edge(1,2), edge(2,3), edge(3,1), edge(3,4), edge(4,3), edge(4,99), edge(2,2)];
  const component = connectionComponent(issues, edges, 1);
  assert.deepEqual(component.issues.map(i => i.id), [1,2,3,4]);
  assert.equal(component.edges.length, 4);
  assert.equal(startingProblem(component.issues, component.edges)?.id, 3);
  assert.deepEqual(connectionLayers(component.issues, component.edges, 3).map(layer => layer.map(i => i.id)), [[3],[1,2,4]]);
});
test("selecting another card preserves the same overview; explicit reroot reorganizes every node once", () => {
  const issues = [issue(1,"state"),issue(2),issue(3),issue(4)], edges = [edge(1,2),edge(2,3),edge(3,4)];
  const a = connectionComponent(issues,edges,2), b = connectionComponent(issues,edges,4);
  assert.equal(startingProblem(a.issues,a.edges)?.id, startingProblem(b.issues,b.edges)?.id);
  assert.deepEqual(connectionLayers(b.issues,b.edges,4).map(layer => layer[0].id),[4,3,2,1]);
  assert.deepEqual(connectionLayers([issue(9)],[],9).flat().map(i=>i.id),[9]);
});
test("connector endpoints follow actual card boxes and update after title/width changes", () => {
  const from = { x:20,y:10,width:240,height:170 }, to = {x:80,y:300,width:200,height:90};
  assert.match(connectionPath(from,to), /^M 140 180 .*180 300$/);
  assert.match(connectionPath({...from,height:240},to), /^M 140 250 /);
  assert.equal(connectionPath(from,to),connectionPath(to,from));
});

test("long connectors route through gutters rather than under intermediate cards",()=>{
  const a={x:100,y:20,width:200,height:80}, middle={x:100,y:160,width:200,height:120}, b={x:100,y:340,width:200,height:90};
  const path=connectionPath(a,b,[a,middle,b],500);
  assert.match(path,/M 200 100 L 200 112 L 90 112 L 90 328 L 200 328 L 200 340/);
});
