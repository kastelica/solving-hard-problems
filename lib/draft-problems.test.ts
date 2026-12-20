import test from "node:test";
import assert from "node:assert/strict";
import { discardDraftProblem, draftLinks, publishDraftProblem } from "./draft-problems";

test("draft links go to the editor and the private preview", () => {
  assert.deepEqual(draftLinks(42), { editHref: "/admin/problems/42/edit", previewHref: "/problems/42" });
});

test("publishing a draft sets it live and refuses a problem that is already public", async () => {
  const writes: { table: string; row: Record<string, unknown>; filters: unknown[] }[] = [];
  const paths: string[][] = [];
  const db = fakeDb({ id: 7, status: "draft", slug: "unsafe-water", title: "Unsafe water" }, writes);
  const published = await publishDraftProblem(7, (extra) => paths.push(extra), db);
  assert.equal(published.saved, true);
  assert.equal(writes.find((write) => write.table === "issues")?.row.status, "published");
  assert.deepEqual(paths[0], ["/problems/7", "/problems/unsafe-water"]);
  const live = await publishDraftProblem(7, () => undefined, fakeDb({ id: 7, status: "published", slug: "unsafe-water", title: "Unsafe water" }, []));
  assert.equal(live.saved, false);
  assert.match(live.error || "", /Only a draft/);
});

test("discard deletes a draft and leaves a published problem in place", async () => {
  const writes: { table: string; row: Record<string, unknown>; filters: unknown[] }[] = [];
  const removed = await discardDraftProblem(8, fakeDb({ id: 8, status: "draft", title: "A draft" }, writes));
  assert.equal(removed.saved, true);
  assert.equal(writes.some((write) => write.table === "issues" && write.row.deleted === true), true);
  assert.equal(writes.some((write) => write.table === "automation_items" && write.row.status === "rejected"), true);
  const kept = await discardDraftProblem(8, fakeDb({ id: 8, status: "published", title: "Live" }, []));
  assert.equal(kept.saved, false);
  assert.match(kept.error || "", /not discarded/);
});

function fakeDb(issue: Record<string, unknown>, writes: { table: string; row: Record<string, unknown>; filters: unknown[] }[]) {
  return { from(table: string) {
    const filters: unknown[] = [];
    const query = {
      select: () => query,
      eq: (_column: string, value: unknown) => { filters.push(value); return query; },
      maybeSingle: async () => ({ data: table === "issues" ? issue : null, error: null }),
      update(row: Record<string, unknown>) { writes.push({ table, row, filters: [...filters] }); return query; },
      delete() { writes.push({ table, row: { deleted: true }, filters: [...filters] }); return query; },
      then(resolve: (value: { error: null }) => unknown) { return Promise.resolve(resolve({ error: null })); },
    };
    return query;
  } };
}
