import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import {
  day,
  loadProgram,
  slot,
  week,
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

const program = loadProgram(programSource);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function containsExercise(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((item) => containsExercise(item));
  if (!isRecord(value)) return false;
  return Object.entries(value).some(([key, child]) => key === "exercise" || containsExercise(child));
}

function dayLabeled(source: Program, weekId: WeekId, label: string): Day {
  const found = week(source, { weekId }).days.find((item) => item.label === label);
  if (!found) throw new Error(label);
  return found;
}

function setsFor(source: Program, weekId: WeekId, label: string, slotId: string): number {
  const block = dayLabeled(source, weekId, label).blocks.find((item) => item.slotId === slotId);
  if (!block) throw new Error(slotId);
  return block.sets;
}

test("four day upper A starts with three sets of vertical pull and no exercise", () => {
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const first = upper.blocks[0];
  if (!first) throw new Error("missing block");
  assert.equal(first.slotId, "vertical_pull");
  assert.equal(first.sets, 3);
  assert.deepEqual(Object.keys(first).sort(), ["sets", "slotId"]);
  assert.equal(containsExercise(program), false);
  assert.equal(containsExercise(programSource), false);
});

test("three day vertical pull is three sets on each back day", () => {
  assert.equal(setsFor(program, "three_day", "全身 A", "vertical_pull"), 3);
  assert.equal(setsFor(program, "three_day", "全身 B", "vertical_pull"), 3);
});

test("every week gives lats ten sets", () => {
  const weekIds: readonly WeekId[] = ["three_day", "four_day", "five_day", "six_day"];
  for (const weekId of weekIds) {
    let total = 0;
    for (const dayPlan of week(program, { weekId }).days) {
      for (const block of dayPlan.blocks) {
        const found = slot(program, { slotId: block.slotId });
        if (!found) throw new Error("missing slot");
        if (found.bucket === "lats") total += block.sets;
      }
    }
    assert.equal(total, 10);
  }
});

test("seed movements keep the worked name, category, and bias", () => {
  const lat = program.seedMovements.find((item) => item.id === "lat_pulldown");
  const lying = program.seedMovements.find((item) => item.id === "lying_leg_curl");
  if (!lat || !lying) throw new Error("missing seed");
  assert.equal(lat.name, "高位下拉");
  assert.equal(lat.categoryId, "shoulder_adduction_pull");
  assert.equal(lat.bias, "match");
  assert.equal(lying.bias, "shifted");
  assert.equal(program.categories[0]?.id, "shoulder_adduction_pull");
  assert.equal(program.categories[0]?.label, "肩內收垂直拉");
});

test("every day id has its label", () => {
  const seen = new Set<string>();
  for (const item of program.weeks) {
    assert.equal(item.days.length, item.dayCount);
    for (const dayPlan of item.days) {
      assert.equal(dayPlan.label, DAY_LABELS[dayPlan.id]);
      seen.add(dayPlan.id);
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(DAY_LABELS)));
});

test("loadProgram rejects a bad generated source", () => {
  assert.throws(() => loadProgram(null));
  assert.throws(() => loadProgram({}));
  const raw: unknown = JSON.parse(JSON.stringify(programSource));
  if (!isRecord(raw) || !Array.isArray(raw.weeks)) throw new Error("weeks");
  const firstWeek = raw.weeks[0];
  if (!isRecord(firstWeek) || !Array.isArray(firstWeek.days)) throw new Error("days");
  const firstDay = firstWeek.days[0];
  if (!isRecord(firstDay) || !Array.isArray(firstDay.blocks)) throw new Error("blocks");
  const firstBlock = firstDay.blocks[0];
  if (!isRecord(firstBlock)) throw new Error("block");
  firstBlock.exercise = "lat_pulldown";
  assert.throws(() => loadProgram(raw));
});

test("day lookup misses a day from another week", () => {
  const full = dayLabeled(program, "three_day", "全身 A");
  assert.equal(day(program, { weekId: "four_day", dayId: full.id }), null);
});
