import test from "node:test";
import assert from "node:assert/strict";
import { AUTO_ARTICLE_CAP, AUTO_WORK_CAP, coverageDraft, executeAuto } from "./auto-run";

test("problem work runs first and a busy model does not go on to a headline", async () => {
  const order: string[] = [];
  const counts = await executeAuto({
    found: 4,
    articles: [{ id: 1 }, { id: 2 }, { id: 3 }],
    review: async (id) => { order.push(`article ${id}`); return "draft"; },
    workProblems: [{ id: 9 }, { id: 10 }],
    work: async (id) => {
      order.push(`work ${id}`);
      if (id === 10) throw new Error("SHP AI is busy. Try again in a minute.");
      return "worked";
    },
    problems: [],
    backfill: async (id) => { order.push(`fill ${id}`); return "filled"; },
    pace: async () => { order.push("pace"); },
  });
  assert.deepEqual(order, ["work 9", "pace", "fill 9", "pace", "work 10"]);
  assert.equal(counts.worked, 1);
  assert.equal(counts.backfilled, 1);
  assert.equal(counts.drafted, 0);
  assert.equal(counts.stopped, true);
  assert.match(counts.error || "", /busy/);
  assert.equal(AUTO_ARTICLE_CAP, 1);
  assert.equal(AUTO_WORK_CAP, 3);
});

test("each picked problem is worked and filled before one headline is checked", async () => {
  const seen: number[] = [];
  const counts = await executeAuto({
    found: 1,
    articles: [{ id: 1 }, { id: 2 }],
    review: async (id) => { seen.push(id); return id === 1 ? "skip" : "draft"; },
    workProblems: [{ id: 7 }, { id: 8 }, { id: 11 }, { id: 12 }],
    work: async (id) => id === 7 || id === 8 ? "worked" : "none",
    problems: [{ id: 4 }],
    backfill: async (id) => id === 7 ? "filled" : "none",
    pace: async () => {},
  });
  assert.deepEqual(seen, [1]);
  assert.equal(counts.attached, 0);
  assert.equal(counts.skipped, 1);
  assert.equal(counts.drafted, 0);
  assert.equal(counts.worked, 2);
  assert.equal(counts.backfilled, 1);
  assert.equal(counts.stopped, false);
  assert.equal(coverageDraft({ title: "Buses are late" }, true).draft, true);
  assert.equal("draft" in coverageDraft({ title: "Buses are late" }, false), false);
});
