import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import {
  categoryLabel,
  day,
  dayCountForWeek,
  isWeekId,
  loadProgram,
  week,
  weekIdForDayCount,
  type Day,
  type Program,
  type WeekId,
} from "./program";

const DAY_LABELS: Readonly<Record<string, string>> = {
  full_a: "全身 A",
  full_b: "全身 B",
  full_c: "全身 C",
  upper_a: "上肢 A",
  lower_a: "下肢 A",
  upper_b: "上肢 B",
  lower_b: "下肢 B",
  push: "推",
  pull: "拉",
  legs: "腿",
  upper: "上肢",
  lower: "下肢",
  push_a: "推 A",
  pull_a: "拉 A",
  legs_a: "腿 A",
  push_b: "推 B",
  pull_b: "拉 B",
  legs_b: "腿 B",
};

const TAXONOMY: readonly (readonly [string, readonly string[]])[] = [
  ["胸", ["水平推", "上斜推", "孤立"]],
  ["三頭", ["過頭伸展", "下壓"]],
  ["前三角", ["肩推"]],
  ["臀", ["複合", "弓步", "孤立"]],
  ["背闊", ["水平拉", "垂直拉"]],
  ["中上背", ["水平拉"]],
  ["二頭", ["孤立"]],
  ["股四", ["蹲", "孤立"]],
  ["腿後", ["孤立"]],
  ["側三角", ["孤立"]],
  ["後三角", ["孤立"]],
  ["腹", ["孤立"]],
];

const program = loadProgram(programSource);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnknownList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function dayLabeled(source: Program, weekId: WeekId, label: string): Day {
  const found = week(source, { weekId }).days.find(
    (item) => item.label === label,
  );
  if (!found) throw new Error(label);
  return found;
}

void test("muscles and variants match the training list", () => {
  assert.deepEqual(
    program.muscles.map((muscle) => [
      muscle.label,
      program.categories
        .filter((item) => item.muscleId === muscle.id)
        .map((item) => item.label),
    ]),
    TAXONOMY,
  );
  const first = program.categories[0];
  if (!first) throw new Error("category");
  assert.equal(categoryLabel(program, { categoryId: first.id }), "胸 · 水平推");
  const horizontal = program.categories.find(
    (item) => item.id === "chest_horizontal",
  );
  const fly = program.categories.find((item) => item.id === "chest_isolation");
  const press = program.categories.find(
    (item) => item.id === "front_delt_press",
  );
  if (!horizontal || !fly || !press) throw new Error("category");
  assert.deepEqual(horizontal.reps, [6, 10]);
  assert.deepEqual(fly.reps, [10, 15]);
  assert.deepEqual(press.restSec, [120, 180]);
  const abs = program.categories.find((item) => item.id === "abs_isolation");
  if (!abs) throw new Error("abs");
  assert.equal(abs.muscleId, "abs");
  assert.equal(abs.label, "孤立");
  assert.equal(categoryLabel(program, { categoryId: abs.id }), "腹 · 孤立");
  assert.deepEqual(abs.reps, [10, 15]);
  assert.deepEqual(abs.rir, [1, 2]);
  assert.deepEqual(abs.restSec, [60, 90]);
  assert.equal(
    program.seedMovements.some((item) => item.categoryId === abs.id),
    false,
  );
});

void test("catalog weeks keep day names and start empty", () => {
  const seen = new Set<string>();
  for (const item of program.weeks) {
    assert.equal(item.days.length, item.dayCount);
    for (const dayPlan of item.days) {
      assert.equal(dayPlan.label, DAY_LABELS[dayPlan.id]);
      assert.deepEqual(dayPlan.blocks, []);
      seen.add(dayPlan.id);
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(DAY_LABELS)));
  assert.equal(containsExercise(programSource), false);
});

void test("seed movements keep the worked name and land on the new variant", () => {
  const lat = program.seedMovements.find((item) => item.id === "lat_pulldown");
  const row = program.seedMovements.find(
    (item) => item.id === "close_grip_row",
  );
  const pulldown = program.seedMovements.find(
    (item) => item.id === "straight_arm_pulldown",
  );
  const skull = program.seedMovements.find(
    (item) => item.id === "skull_crusher",
  );
  const lying = program.seedMovements.find(
    (item) => item.id === "lying_leg_curl",
  );
  const press = program.seedMovements.find(
    (item) => item.id === "barbell_shoulder_press",
  );
  if (!lat || !row || !pulldown || !skull || !lying || !press)
    throw new Error("missing seed");
  assert.equal(lat.name, "高位下拉");
  assert.equal(lat.categoryId, "lat_vertical");
  assert.equal(lat.bias, "match");
  assert.equal(row.categoryId, "lat_horizontal");
  assert.equal(pulldown.categoryId, "lat_vertical");
  assert.equal(skull.categoryId, "triceps_overhead");
  assert.equal(lying.bias, "shifted");
  assert.equal(lying.categoryId, "hamstring_isolation");
  assert.equal(press.categoryId, "front_delt_press");
  assert.equal(
    program.seedMovements.some((item) => item.name.includes("提踵")),
    false,
  );
});

void test("loadProgram rejects a bad generated source", () => {
  assert.throws(() => loadProgram(null));
  assert.throws(() => loadProgram({}));
  const raw: unknown = JSON.parse(JSON.stringify(programSource));
  if (!isRecord(raw) || !isUnknownList(raw["weeks"])) throw new Error("weeks");
  const firstWeek = raw["weeks"][0];
  if (!isRecord(firstWeek) || !isUnknownList(firstWeek["days"]))
    throw new Error("days");
  const firstDay = firstWeek["days"][0];
  if (!isRecord(firstDay) || !isUnknownList(firstDay["blocks"]))
    throw new Error("blocks");
  firstDay["blocks"].push({
    categoryId: "chest_horizontal",
    sets: 3,
    exercise: "lat_pulldown",
  });
  assert.throws(() => loadProgram(raw));
});

void test("a bundled block gets the next id and the category reps, and a repeated category is rejected", () => {
  const raw: unknown = JSON.parse(JSON.stringify(programSource));
  if (!isRecord(raw) || !isUnknownList(raw["weeks"])) throw new Error("weeks");
  const firstWeek = raw["weeks"][0];
  if (!isRecord(firstWeek) || !isUnknownList(firstWeek["days"]))
    throw new Error("days");
  const firstDay = firstWeek["days"][0];
  if (!isRecord(firstDay) || !isUnknownList(firstDay["blocks"]))
    throw new Error("blocks");
  firstDay["blocks"].push({ categoryId: "chest_horizontal", sets: 4 });
  firstDay["blocks"].push({ categoryId: "chest_incline", sets: 2 });
  const loaded = loadProgram(raw);
  assert.deepEqual(loaded.weeks[0]?.days[0]?.blocks, [
    { id: "block_1", categoryId: "chest_horizontal", sets: 4, reps: [6, 10] },
    { id: "block_2", categoryId: "chest_incline", sets: 2, reps: [6, 10] },
  ]);
  firstDay["blocks"].push({ categoryId: "chest_horizontal", sets: 3 });
  assert.throws(() => loadProgram(raw));
});

void test("day lookup misses a day from another week", () => {
  const full = dayLabeled(program, "three_day", "全身 A");
  assert.equal(day(program, { weekId: "four_day", dayId: full.id }), null);
});

void test("week ids and day counts convert both ways", () => {
  assert.equal(isWeekId("four_day"), true);
  assert.equal(isWeekId("two_day"), false);
  assert.equal(weekIdForDayCount(3), "three_day");
  assert.equal(weekIdForDayCount(5), "five_day");
  assert.equal(weekIdForDayCount(6), "six_day");
  assert.equal(dayCountForWeek("three_day"), 3);
  assert.equal(dayCountForWeek("four_day"), 4);
  assert.equal(dayCountForWeek("five_day"), 5);
  assert.equal(dayCountForWeek("six_day"), 6);
  assert.throws(() =>
    categoryLabel(program, {
      categoryId: "missing" as (typeof program.categories)[0]["id"],
    }),
  );
});

function containsExercise(value: unknown): boolean {
  if (isUnknownList(value)) return value.some((item) => containsExercise(item));
  if (!isRecord(value)) return false;
  return Object.entries(value).some(
    ([key, child]) => key === "exercise" || containsExercise(child),
  );
}
