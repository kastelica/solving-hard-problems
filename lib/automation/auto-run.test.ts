import test from "node:test";
import assert from "node:assert/strict";
import { AUTO_ARTICLE_CAP, coverageDraft, executeAuto } from "./auto-run";

test("auto reviews articles one at a time and stops before backfill when the model is busy", async () => {
  const order: string[] = [];
  const counts = await executeAuto({
    found: 4,
    articles: [{ id: 1 }, { id: 2 }, { id: 3 }],
    review: async (id) => {
      order.push(`article ${id}`);
      if (id === 2) throw new Error("SHP AI is busy. Try again in a minute.");
      return id === 1 ? "draft" : "skip";
    },
    problems: [{ id: 9 }],
    backfill: async () => { order.push("backfill"); return "filled"; },
    pace: async () => { order.push("pace"); },
  });
  assert.deepEqual(order, ["article 1", "pace", "article 2"]);
  assert.equal(counts.found, 4);
  assert.equal(counts.drafted, 1);
  assert.equal(counts.backfilled, 0);
  assert.equal(counts.stopped, true);
  assert.match(counts.error || "", /busy/);
  assert.equal(AUTO_ARTICLE_CAP, 2);
});

test("a duplicate is a skip, and one problem contribution is drafted before backfill", async () => {
  const counts = await executeAuto({
    found: 1,
    articles: [{ id: 1 }, { id: 2 }],
    review: async (id) => id === 1 ? "skip" : "draft",
    workProblems: [{ id: 7 }, { id: 8 }],
    work: async (id) => id === 7 ? "worked" : "none",
    problems: [{ id: 4 }, { id: 5 }],
    backfill: async (id) => id === 4 ? "filled" : "none",
    pace: async () => {},
  });
  assert.equal(counts.attached, 0);
  assert.equal(counts.skipped, 1);
  assert.equal(counts.drafted, 1);
  assert.equal(counts.worked, 1);
  assert.equal(counts.backfilled, 1);
  assert.equal(counts.stopped, false);
  assert.equal(coverageDraft({ title: "Buses are late" }, true).draft, true);
  assert.equal("draft" in coverageDraft({ title: "Buses are late" }, false), false);
});
