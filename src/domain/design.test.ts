import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { designProgram, makeBrief } from "./design";
import type { SchedulableBucket } from "./design";
import { loadProgram, week } from "./program";
import type { Block, Day, DayCount, Week } from "./program";

const program = loadProgram(programSource);

const EXAMPLE_PRIORITY = ["lats", "side_delts"] as const satisfies readonly SchedulableBucket[];
const EXAMPLE_MAINTAIN = ["calves"] as const satisfies readonly SchedulableBucket[];

function bucketOf(slotId: string): string {
  const found = program.slots.find((slot) => slot.id === slotId);
  if (!found) throw new Error(slotId);
  return found.bucket;
}

function weekFor(input: {
  readonly dayCount: DayCount;
  readonly recovery: "ordinary" | "good";
  readonly priority: readonly SchedulableBucket[];
  readonly maintain: readonly SchedulableBucket[];
  readonly off?: readonly SchedulableBucket[];
}): Week {
  const made = makeBrief(input);
  assert.equal(made.ok, true);
  if (!made.ok) throw new Error("invalid_brief");
  const result = designProgram(made.brief);
  assert.equal(result.ok, true);
  if (result.ok) return result.week;
  throw new Error("design");
}

function catalog(dayCount: DayCount): Week {
  if (dayCount === 3) return week(program, { weekId: "three_day" });
  if (dayCount === 4) return week(program, { weekId: "four_day" });
  if (dayCount === 5) return week(program, { weekId: "five_day" });
  return week(program, { weekId: "six_day" });
}

function dayById(source: Week, dayId: string): Day {
  const found = source.days.find((day) => day.id === dayId);
  if (!found) throw new Error(dayId);
  return found;
}

function bucketSets(source: Week, bucket: string): number {
  let total = 0;
  for (const day of source.days) {
    for (const block of day.blocks) {
      if (bucketOf(block.slotId) === bucket) total += block.sets;
    }
  }
  return total;
}

function setsOf(source: Week, slotId: string): number {
  let total = 0;
  for (const day of source.days) {
    for (const block of day.blocks) {
      if (block.slotId === slotId) total += block.sets;
    }
  }
  return total;
}

function daySets(source: Week, dayId: string, slotId: string): number {
  const block = dayById(source, dayId).blocks.find((item) => item.slotId === slotId);
  return block?.sets ?? 0;
}

function withoutChest(day: Day): Block[] {
  return day.blocks.filter((block) => bucketOf(block.slotId) !== "chest");
}

test("makeBrief rejects a bucket listed as both maintain and off", () => {
  assert.deepEqual(
    makeBrief({
      dayCount: 4,
      recovery: "ordinary",
      priority: [],
      maintain: ["calves"],
      off: ["calves"],
    }),
    { ok: false, reason: "invalid_brief" },
  );
});

test("a tier sets the same weekly direct sets on every day count", () => {
  const days = [
    { dayCount: 3, recovery: "ordinary" },
    { dayCount: 4, recovery: "ordinary" },
    { dayCount: 5, recovery: "good" },
    { dayCount: 6, recovery: "good" },
  ] as const;
  const tiers = {
    lats: [0, 2, 8, 10],
    mid_back: [0, 2, 6, 7],
    chest: [0, 3, 11, 14],
    side_delts: [0, 4, 16, 20],
    rear_delts: [0, 2, 8, 10],
    triceps: [0, 2, 11, 14],
    biceps: [0, 7, 17, 19],
    quads: [0, 3, 10, 12],
    hamstrings: [0, 2, 5, 7],
    calves: [0, 3, 11, 14],
    glute_med: [0, 4, 4, 10],
  } as const;
  const names = ["off", "maintain", "default", "priority"] as const;
  for (const plan of days) {
    for (const [bucket, doses] of Object.entries(tiers) as [
      SchedulableBucket,
      readonly [number, number, number, number],
    ][]) {
      for (const [index, name] of names.entries()) {
        const designed = weekFor({
          dayCount: plan.dayCount,
          recovery: plan.recovery,
          priority: name === "priority" ? [bucket] : [],
          maintain: name === "maintain" ? [bucket] : [],
          off: name === "off" ? [bucket] : [],
        });
        assert.equal(bucketSets(designed, bucket), doses[index], `${plan.dayCount} ${bucket} ${name}`);
      }
    }
  }
});

test("a day holds at most ten direct sets of one bucket", () => {
  const briefs = [
    { dayCount: 3 as const, recovery: "ordinary" as const, priority: [] as const, maintain: [] as const },
    { dayCount: 4 as const, recovery: "ordinary" as const, priority: ["biceps"] as const, maintain: [] as const },
    { dayCount: 5 as const, recovery: "good" as const, priority: ["side_delts"] as const, maintain: [] as const },
    { dayCount: 6 as const, recovery: "good" as const, priority: EXAMPLE_PRIORITY, maintain: EXAMPLE_MAINTAIN },
  ];
  for (const brief of briefs) {
    const designed = weekFor(brief);
    for (const day of designed.days) {
      const totals = new Map<string, number>();
      for (const block of day.blocks) {
        const bucket = bucketOf(block.slotId);
        totals.set(bucket, (totals.get(bucket) ?? 0) + block.sets);
      }
      for (const [bucket, sets] of totals) {
        assert.ok(sets <= 10, `${brief.dayCount} ${day.id} ${bucket} ${sets}`);
      }
    }
  }
});

test("lats priority leaves mid-back on its own tier", () => {
  for (const plan of [
    { dayCount: 3, recovery: "ordinary" },
    { dayCount: 6, recovery: "good" },
  ] as const) {
    const latsOnly = weekFor({
      dayCount: plan.dayCount,
      recovery: plan.recovery,
      priority: ["lats"],
      maintain: [],
    });
    assert.equal(bucketSets(latsOnly, "lats"), 10);
    assert.equal(bucketSets(latsOnly, "mid_back"), 6);
    const midOnly = weekFor({
      dayCount: plan.dayCount,
      recovery: plan.recovery,
      priority: ["mid_back"],
      maintain: [],
    });
    assert.equal(bucketSets(midOnly, "mid_back"), 7);
    assert.equal(bucketSets(midOnly, "lats"), 8);
    const maintainedLats = weekFor({
      dayCount: plan.dayCount,
      recovery: plan.recovery,
      priority: [],
      maintain: ["lats"],
    });
    assert.equal(bucketSets(maintainedLats, "lats"), 2);
    assert.equal(bucketSets(maintainedLats, "mid_back"), 6);
  }
});

test("example person matches the catalog week at every day count", () => {
  const plans = [
    { dayCount: 3, recovery: "ordinary" },
    { dayCount: 4, recovery: "ordinary" },
    { dayCount: 5, recovery: "good" },
    { dayCount: 6, recovery: "good" },
  ] as const;
  for (const plan of plans) {
    const designed = weekFor({
      dayCount: plan.dayCount,
      recovery: plan.recovery,
      priority: EXAMPLE_PRIORITY,
      maintain: EXAMPLE_MAINTAIN,
    });
    assert.deepEqual(designed, catalog(plan.dayCount));
  }
});

test("five and six days with ordinary recovery need good recovery", () => {
  for (const dayCount of [5, 6] as const) {
    const made = makeBrief({
      dayCount,
      recovery: "ordinary",
      priority: EXAMPLE_PRIORITY,
      maintain: EXAMPLE_MAINTAIN,
    });
    assert.equal(made.ok, true);
    if (!made.ok) throw new Error("invalid_brief");
    assert.deepEqual(designProgram(made.brief), { ok: false, reason: "needs_good_recovery" });
  }
});

test("three day chest priority is 7 and 7 and leaves the other buckets", () => {
  const designed = weekFor({
    dayCount: 3,
    recovery: "ordinary",
    priority: ["lats", "side_delts", "chest"],
    maintain: ["calves"],
  });
  const example = catalog(3);
  assert.equal(setsOf(designed, "horizontal_press"), 7);
  assert.equal(setsOf(designed, "incline_press"), 7);
  for (const exampleDay of example.days) {
    const designedDay = dayById(designed, exampleDay.id);
    assert.deepEqual(withoutChest(designedDay), withoutChest(exampleDay));
  }
});

test("four day chest priority with maintained lats and quads uses those doses", () => {
  const designed = weekFor({
    dayCount: 4,
    recovery: "ordinary",
    priority: ["chest"],
    maintain: ["lats", "quads"],
  });
  assert.equal(setsOf(designed, "vertical_pull") + setsOf(designed, "straight_arm"), 2);
  assert.equal(setsOf(designed, "vertical_pull"), 2);
  assert.equal(setsOf(designed, "straight_arm"), 0);
  assert.equal(setsOf(designed, "squat_pattern") + setsOf(designed, "knee_extension"), 3);
  assert.equal(setsOf(designed, "squat_pattern"), 3);
  assert.equal(setsOf(designed, "knee_extension"), 0);
  assert.equal(setsOf(designed, "horizontal_press") + setsOf(designed, "incline_press"), 14);
  assert.equal(setsOf(designed, "horizontal_press"), 7);
  assert.equal(setsOf(designed, "incline_press"), 7);
});

test("makeBrief rejects a bucket listed as both priority and maintain", () => {
  assert.deepEqual(
    makeBrief({
      dayCount: 4,
      recovery: "ordinary",
      priority: ["lats", "chest"],
      maintain: ["chest", "calves"],
    }),
    { ok: false, reason: "invalid_brief" },
  );
});

test("chest priority blocks come before non-priority blocks", () => {
  const designed = weekFor({
    dayCount: 4,
    recovery: "ordinary",
    priority: ["chest"],
    maintain: ["lats", "quads"],
  });
  for (const day of designed.days) {
    let seenNonPriority = false;
    for (const block of day.blocks) {
      if (bucketOf(block.slotId) === "chest") {
        assert.equal(seenNonPriority, false);
      } else {
        seenNonPriority = true;
      }
    }
  }
});

function roleRank(slotId: string): number {
  const found = program.slots.find((slot) => slot.id === slotId);
  if (!found) throw new Error(slotId);
  return found.role === "compound" ? 0 : 1;
}

function assertSessionOrder(source: Week, priority: readonly string[]): void {
  for (const day of source.days) {
    let previousPriority = -1;
    let previousRole = -1;
    for (const block of day.blocks) {
      const rank = priority.indexOf(bucketOf(block.slotId));
      const priorityRank = rank === -1 ? priority.length : rank;
      const role = roleRank(block.slotId);
      const inOrder =
        priorityRank > previousPriority || (priorityRank === previousPriority && role >= previousRole);
      assert.equal(inOrder, true, `${day.id} ${block.slotId}`);
      previousPriority = priorityRank;
      previousRole = role;
    }
  }
}

test("five day with no priority starts push on the flat press", () => {
  const designed = weekFor({
    dayCount: 5,
    recovery: "good",
    priority: [],
    maintain: [],
  });
  assert.deepEqual(
    dayById(designed, "push").blocks.map((block) => block.slotId),
    ["horizontal_press", "incline_press", "lateral_raise", "overhead_extension", "arms_down_extension"],
  );
  assertSessionOrder(designed, []);
});

test("side delt priority still starts the push day on the lateral raise", () => {
  const designed = weekFor({
    dayCount: 5,
    recovery: "good",
    priority: ["side_delts"],
    maintain: [],
  });
  assert.equal(dayById(designed, "push").blocks[0]?.slotId, "lateral_raise");
});

test("equal priority ranks place every compound before every isolation", () => {
  const briefs = [
    { dayCount: 3, recovery: "ordinary", priority: [], maintain: [] },
    { dayCount: 4, recovery: "ordinary", priority: [], maintain: [] },
    { dayCount: 5, recovery: "good", priority: [], maintain: [] },
    { dayCount: 6, recovery: "good", priority: [], maintain: [] },
    { dayCount: 5, recovery: "good", priority: ["side_delts"], maintain: [] },
    { dayCount: 5, recovery: "good", priority: EXAMPLE_PRIORITY, maintain: EXAMPLE_MAINTAIN },
  ] as const;
  for (const brief of briefs) {
    assertSessionOrder(weekFor(brief), brief.priority);
  }
});

test("three day arms stay on the effective dose when they are not selected", () => {
  const briefs = [
    { dayCount: 3 as const, recovery: "ordinary" as const, priority: [], maintain: [] },
    {
      dayCount: 3 as const,
      recovery: "ordinary" as const,
      priority: EXAMPLE_PRIORITY,
      maintain: EXAMPLE_MAINTAIN,
    },
  ];
  for (const brief of briefs) {
    const designed = weekFor(brief);
    assert.equal(setsOf(designed, "overhead_extension"), 7);
    assert.equal(setsOf(designed, "arms_down_extension"), 4);
    assert.equal(setsOf(designed, "curl"), 17);
  }
});

test("default weeks keep both straight-arm sets on the earlier day", () => {
  const plans = [
    { dayCount: 3, recovery: "ordinary", dayId: "full_b", otherId: "full_c", vertical: ["full_a", "full_b"] },
    { dayCount: 4, recovery: "ordinary", dayId: "upper_a", otherId: "upper_b", vertical: ["upper_a", "upper_b"] },
    { dayCount: 5, recovery: "good", dayId: "pull", otherId: "upper", vertical: ["pull", "upper"] },
    { dayCount: 6, recovery: "good", dayId: "pull_a", otherId: "pull_b", vertical: ["pull_a", "pull_b"] },
  ] as const;
  for (const plan of plans) {
    const designed = weekFor({
      dayCount: plan.dayCount,
      recovery: plan.recovery,
      priority: [],
      maintain: [],
    });
    assert.equal(setsOf(designed, "straight_arm"), 3, `${plan.dayCount} weekly`);
    assert.equal(setsOf(designed, "vertical_pull"), 5, `${plan.dayCount} vertical`);
    assert.equal(daySets(designed, plan.dayId, "straight_arm"), 3, plan.dayId);
    assert.equal(daySets(designed, plan.otherId, "straight_arm"), 0, plan.otherId);
    assert.equal(daySets(designed, plan.vertical[0] ?? "", "vertical_pull"), 3, `${plan.dayCount} early`);
    assert.equal(daySets(designed, plan.vertical[1] ?? "", "vertical_pull"), 2, `${plan.dayCount} late`);
  }
});

test("a prescribed block has at least two sets", () => {
  const briefs = [
    { dayCount: 3, recovery: "ordinary", priority: [], maintain: [] },
    { dayCount: 4, recovery: "ordinary", priority: [], maintain: [] },
    { dayCount: 5, recovery: "good", priority: [], maintain: [] },
    { dayCount: 6, recovery: "good", priority: [], maintain: [] },
    { dayCount: 4, recovery: "ordinary", priority: [], maintain: ["lats"] },
    { dayCount: 5, recovery: "good", priority: [], maintain: ["chest"] },
    { dayCount: 6, recovery: "good", priority: [], maintain: ["chest"] },
    { dayCount: 5, recovery: "good", priority: [], maintain: ["triceps"] },
    { dayCount: 6, recovery: "good", priority: [], maintain: ["triceps"] },
    { dayCount: 4, recovery: "ordinary", priority: [], maintain: ["hamstrings"] },
    { dayCount: 5, recovery: "good", priority: [], maintain: ["hamstrings"] },
    { dayCount: 6, recovery: "good", priority: [], maintain: ["hamstrings"] },
  ] as const;
  for (const brief of briefs) {
    const designed = weekFor(brief);
    for (const day of designed.days) {
      for (const block of day.blocks) {
        assert.ok(block.sets >= 2, `${brief.dayCount} ${day.id} ${block.slotId} ${block.sets}`);
      }
    }
  }
});

test("six day maintained chest is three flat-press sets", () => {
  const designed = weekFor({
    dayCount: 6,
    recovery: "good",
    priority: [],
    maintain: ["chest"],
  });
  assert.equal(setsOf(designed, "horizontal_press"), 3);
  assert.equal(setsOf(designed, "incline_press"), 0);
  assert.equal(daySets(designed, "push_a", "horizontal_press"), 3);
  assert.equal(daySets(designed, "push_b", "horizontal_press"), 0);
});

test("three day triceps priority keeps both slots and a larger overhead share", () => {
  const designed = weekFor({
    dayCount: 3,
    recovery: "ordinary",
    priority: ["triceps"],
    maintain: ["calves"],
  });
  const overhead = setsOf(designed, "overhead_extension");
  const armsDown = setsOf(designed, "arms_down_extension");
  assert.equal(overhead + armsDown, 14);
  assert.ok(overhead > 0);
  assert.ok(armsDown > 0);
  assert.ok(overhead > armsDown);
});
