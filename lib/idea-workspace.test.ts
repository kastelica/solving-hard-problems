import assert from "node:assert/strict";
import test from "node:test";
import { agendaFromSteps, cleanStepLabel, combineLocal, meetingTitleForIdea, peopleInLabel, starterSteps, stepsProgress, validateIdeaMeeting } from "./idea-workspace";

test("starter steps are the three generic ones", () => {
  const steps = starterSteps("Estimate cost");
  assert.deepEqual(steps.map((step) => step.label), ["Find a partner organization", "Pick a pilot location", "Estimate cost"]);
  assert.equal(steps[2]?.done, true);
  assert.equal(steps.every((step) => step.suggested), true);
  assert.equal(stepsProgress(1, 3), "1 of 3 done");
  assert.equal(peopleInLabel(0), "No one is in yet");
  assert.equal(peopleInLabel(2), "2 people in");
});

test("step labels are short and required", () => {
  assert.equal(cleanStepLabel("  Find a host  ").ok, true);
  assert.equal(cleanStepLabel("   ").ok, false);
  assert.equal(cleanStepLabel("a".repeat(141)).ok, false);
});

test("meeting names and agendas come from the idea", () => {
  assert.equal(meetingTitleForIdea("Plant shade trees"), "Talk through: Plant shade trees");
  const long = meetingTitleForIdea("word ".repeat(40));
  assert.ok(long.startsWith("Talk through: "));
  assert.ok([...long].length <= 140);
  assert.equal(agendaFromSteps(["Find a partner organization", "Estimate cost"]), "• Find a partner organization\n• Estimate cost");
});

test("meetings have to be in the future", () => {
  const now = Date.parse("2026-06-01T12:00:00.000Z");
  const past = validateIdeaMeeting({ title: "Talk", startsAt: "2026-06-01T11:00:00.000Z", online: false, joinUrl: "", agenda: "" }, now);
  assert.equal(past.ok, false);
  const future = validateIdeaMeeting(
    { title: "Talk through: shade", startsAt: "2026-06-02T15:00:00.000Z", online: true, joinUrl: "https://example.com/room", agenda: "• Estimate cost" },
    now,
  );
  assert.equal(future.ok, true);
  if (future.ok) assert.equal(future.meeting.joinUrl, "https://example.com/room");
  const bad = validateIdeaMeeting({ title: "Talk", startsAt: "2026-06-02T15:00:00.000Z", online: true, joinUrl: "javascript:alert(1)", agenda: "" }, now);
  assert.equal(bad.ok, false);
});

test("local date and time combine without shifting the clock", () => {
  const when = combineLocal("2026-07-04", "18:30");
  assert.ok(when);
  assert.equal(when?.getFullYear(), 2026);
  assert.equal(when?.getMonth(), 6);
  assert.equal(when?.getDate(), 4);
  assert.equal(when?.getHours(), 18);
  assert.equal(when?.getMinutes(), 30);
  assert.equal(combineLocal("2026-02-31", "10:00"), null);
});
