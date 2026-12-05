import assert from "node:assert/strict";
import { test } from "node:test";
import { designProgram, makeBrief, type SchedulableBucket } from "../domain/design";
import type { DayCount, Week } from "../domain/program";
import {
  advance,
  maintainSelection,
  muscleChoices,
  prioritySelection,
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
    ["quads", "hamstrings", "calves"],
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

const DAY_COUNTS = [3, 4, 5, 6] as const satisfies readonly DayCount[];

function recoveryFor(dayCount: DayCount): "ordinary" | "good" {
  return dayCount === 5 || dayCount === 6 ? "good" : "ordinary";
}

function blockKey(week: Week): string {
  return week.days
    .map((day) => day.blocks.map((block) => `${block.slotId}:${block.sets}`).join(","))
    .join("|");
}

function designedWeek(
  dayCount: DayCount,
  priority: readonly SchedulableBucket[],
  maintain: readonly SchedulableBucket[],
  off: readonly SchedulableBucket[] = [],
): Week {
  const made = makeBrief({
    dayCount,
    recovery: recoveryFor(dayCount),
    priority,
    maintain,
    off,
  });
  assert.equal(made.ok, true);
  if (!made.ok) throw new Error("brief");
  const result = designProgram(made.brief);
  assert.equal(result.ok, true);
  if (!result.ok) throw new Error("design");
  return result.week;
}

function changesWeek(
  dayCount: DayCount,
  mode: "priority" | "maintain" | "off",
  bucket: SchedulableBucket,
): boolean {
  const base = blockKey(designedWeek(dayCount, [], []));
  const next = blockKey(
    designedWeek(
      dayCount,
      mode === "priority" ? [bucket] : [],
      mode === "maintain" ? [bucket] : [],
      mode === "off" ? [bucket] : [],
    ),
  );
  return base !== next;
}

function choicesFor(
  dayCount: DayCount,
  mode: "priority" | "maintain" | "off",
): readonly SchedulableBucket[] {
  const recovery = recoveryFor(dayCount);
  const upper: ScheduleStep =
    mode === "priority"
      ? { kind: "priority_upper", dayCount, recovery }
      : mode === "maintain"
        ? { kind: "maintain_upper", dayCount, recovery, priority: [] }
        : { kind: "off_upper", dayCount, recovery, priority: [], maintain: [] };
  const lower: ScheduleStep =
    mode === "priority"
      ? { kind: "priority_lower", dayCount, recovery }
      : mode === "maintain"
        ? { kind: "maintain_lower", dayCount, recovery, priority: [] }
        : { kind: "off_lower", dayCount, recovery, priority: [], maintain: [] };
  return [...muscleChoices(upper), ...muscleChoices(lower)].map((item) => item.bucket);
}

test("a choice is offered only when that bucket changes the week", () => {
  for (const dayCount of DAY_COUNTS) {
    for (const mode of ["priority", "maintain", "off"] as const) {
      const offered = new Set(choicesFor(dayCount, mode));
      for (const bucket of ALL) {
        assert.equal(
          offered.has(bucket),
          changesWeek(dayCount, mode, bucket),
          `${dayCount} ${mode} ${bucket}`,
        );
      }
    }
  }
});

test("reopening a brief drops a choice that does not change the week", () => {
  const made = makeBrief({
    dayCount: 6,
    recovery: "good",
    priority: ["chest", "side_delts"],
    maintain: ["calves", "glute_med"],
  });
  assert.equal(made.ok, true);
  if (!made.ok) return;
  assert.deepEqual(prioritySelection(made.brief), ["chest", "side_delts"]);
  assert.deepEqual(maintainSelection(made.brief), ["calves"]);
});

test("maintain hides glute med because that dose matches the unselected week", () => {
  const lower: ScheduleStep = {
    kind: "maintain_lower",
    dayCount: 3,
    recovery: "ordinary",
    priority: [],
  };
  assert.deepEqual(
    muscleChoices(lower).map((item) => item.bucket),
    ["quads", "hamstrings", "calves"],
  );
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
