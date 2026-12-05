import assert from "node:assert/strict";
import { test } from "node:test";
import type { SchedulableBucket } from "../domain/design";
import {
  advance,
  muscleChoices,
  recoveryBlocked,
  retreat,
  showForward,
  type SchedulePicks,
  type ScheduleStep,
} from "./schedule-flow";

const UPPER: readonly SchedulableBucket[] = [
  "lats",
  "mid_back",
  "chest",
  "side_delts",
  "rear_delts",
  "triceps",
  "biceps",
];
const LOWER: readonly SchedulableBucket[] = ["quads", "hamstrings", "calves", "glute_med"];
const ALL: readonly SchedulableBucket[] = [...UPPER, ...LOWER];

test("priority splits into upper then lower, and empty later steps are skipped both ways", () => {
  const picks: SchedulePicks = { dayCount: 4, recovery: "ordinary", priority: ALL, maintain: [], off: [] };
  const upper: ScheduleStep = { kind: "priority_upper", dayCount: 4, recovery: "ordinary" };
  const lower = advance(upper, picks);
  assert.deepEqual(lower, { kind: "priority_lower", dayCount: 4, recovery: "ordinary" });
  assert.equal(muscleChoices(upper).length, UPPER.length);
  assert.ok(lower);
  assert.equal(muscleChoices(lower).length, LOWER.length);

  const review = advance(lower, picks);
  assert.ok(review);
  assert.equal(review.kind, "review");
  if (review.kind !== "review") return;
  assert.equal(review.week.dayCount, 4);
  assert.deepEqual(review.brief.priority, ALL);

  assert.deepEqual(retreat(review), lower);
  assert.deepEqual(retreat(lower), upper);
});

test("a half with no remaining muscles is skipped, and the other half still shows", () => {
  const picks: SchedulePicks = { dayCount: 4, recovery: "ordinary", priority: UPPER, maintain: ["calves"], off: [] };
  const lower: ScheduleStep = { kind: "priority_lower", dayCount: 4, recovery: "ordinary" };
  const next = advance(lower, picks);
  assert.ok(next);
  assert.equal(next.kind, "maintain_lower");
  if (next.kind !== "maintain_lower") return;
  assert.deepEqual(
    muscleChoices(next).map((item) => item.bucket),
    LOWER,
  );
  assert.deepEqual(retreat(next), lower);

  const offLower = advance(next, picks);
  assert.ok(offLower);
  assert.equal(offLower.kind, "off_lower");
  if (offLower.kind !== "off_lower") return;
  assert.deepEqual(
    muscleChoices(offLower).map((item) => item.bucket),
    ["quads", "hamstrings", "glute_med"],
  );

  const review = advance(offLower, picks);
  assert.ok(review);
  assert.equal(review.kind, "review");
  if (review.kind !== "review") return;
  assert.deepEqual(review.brief.priority, UPPER);
  assert.equal(review.brief.emphasis.calves, "maintain");
  assert.equal(review.brief.emphasis.lats, "priority");
  assert.equal(review.brief.emphasis.mid_back, "priority");
  assert.equal(review.brief.emphasis.quads, "default");
  assert.deepEqual(retreat(review), offLower);
});

test("ordinary recovery on a five day week does not advance", () => {
  const step: ScheduleStep = { kind: "recovery", dayCount: 5 };
  const picks: SchedulePicks = { dayCount: 5, recovery: "ordinary", priority: [], maintain: [], off: [] };
  assert.equal(recoveryBlocked(step, picks), true);
  assert.equal(showForward(step, picks), false);
  assert.equal(advance(step, picks), null);
  assert.deepEqual(retreat(step), { kind: "days" });
});

test("days advance only after a count is chosen", () => {
  const days: ScheduleStep = { kind: "days" };
  assert.equal(retreat(days), null);
  assert.equal(showForward(days, { dayCount: null, recovery: null, priority: [], maintain: [], off: [] }), false);
  assert.equal(advance(days, { dayCount: null, recovery: null, priority: [], maintain: [], off: [] }), null);
  assert.deepEqual(advance(days, { dayCount: 3, recovery: null, priority: [], maintain: [], off: [] }), {
    kind: "recovery",
    dayCount: 3,
  });
});
