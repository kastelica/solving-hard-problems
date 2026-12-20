import test from "node:test";
import assert from "node:assert/strict";
import { attentionScore, cooledProblemIds, pickProblems, repeatsExisting } from "./problem-work";

const row = { id: 1, published: true, goals: 0, ideas: 0, upcomingMeetings: 0, recentActivity: false, pendingDraft: false };

test("problems with nothing moving are chosen before ones that already have a draft", () => {
  const quiet = { ...row, id: 8 };
  const busy = { ...row, id: 2, goals: 1, ideas: 1, upcomingMeetings: 1, recentActivity: true };
  const waiting = { ...row, id: 3, pendingDraft: true };
  assert.equal(attentionScore(busy), 0);
  assert.deepEqual(pickProblems([busy, waiting, quiet], 1).map((item) => item.id), [8]);
  assert.deepEqual(pickProblems([{ ...quiet, id: 9 }, quiet], 2).map((item) => item.id), [8, 9]);
});

test("the least recently touched problem is chosen, and a problem worked this week is cooled off", () => {
  const older = { ...row, id: 4, lastTouched: 1_000 };
  const newer = { ...row, id: 5, lastTouched: 9_000 };
  assert.deepEqual(pickProblems([newer, older], 1).map((item) => item.id), [4]);
  const cooled = cooledProblemIds([{ problemId: 4, at: 8_000 }, { href: "/problems/6", at: 9_000 }, { href: "/problems/7", at: 1 }], 10_000, 5_000);
  assert.deepEqual([...cooled], [4, 6]);
});

test("a contribution that repeats an existing title is not saved", () => {
  assert.equal(repeatsExisting("Weekend bus frequency pilot for late routes", ["Weekend bus frequency pilot"]), true);
  assert.equal(repeatsExisting("A shelter staffing goal", ["Water rates and shutoffs"]), false);
});
