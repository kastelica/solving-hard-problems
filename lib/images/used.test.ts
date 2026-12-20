import test from "node:test";
import assert from "node:assert/strict";
import { sharedCoverReport } from "./shared-covers";

test("shared covers count problems that use one photo, including an idea or meeting", () => {
  const problems = [
    { id: 1, title: "Food access", imageUrl: "https://upload.wikimedia.org/a.jpg" },
    { id: 2, title: "Utility help", imageUrl: "https://upload.wikimedia.org/a.jpg" },
    { id: 3, title: "A unique problem", imageUrl: "https://upload.wikimedia.org/b.jpg" },
    { id: 4, title: "No photo", imageUrl: null },
    { id: 5, title: "Used on a meeting", imageUrl: "https://live.staticflickr.com/65535/51555412505_4bdd3805e4_b.jpg" },
  ];
  const report = sharedCoverReport(problems, ["https://live.staticflickr.com/65535/51555412505_4bdd3805e4_z.jpg"]);
  assert.equal(report.problemsWithImage, 4);
  assert.equal(report.problemsSharing, 2);
  assert.equal(report.sharedImageCount, 1);
  assert.equal(report.problemsSharingAny, 3);
  assert.equal(report.groups.length, 2);
  assert.deepEqual(report.groups.find((group) => group.owners.length === 2)?.owners.map((owner) => owner.id), [1, 2]);
});
