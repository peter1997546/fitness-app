import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { category, loadProgram, type CategoryId } from "./program";
import { boardFromSheet, sixDaySheet, type PlanSheet } from "./sheet";

const program = loadProgram(programSource);

function setsOf(dayId: string): number[] {
  const board = boardFromSheet(program, sixDaySheet);
  if (!board) throw new Error("sheet");
  const dayPlan = board.days.find((item) => item.id === dayId);
  if (!dayPlan) throw new Error(dayId);
  return dayPlan.blocks.map((block) => block.sets);
}

function categoriesOf(dayId: string): CategoryId[] {
  const board = boardFromSheet(program, sixDaySheet);
  if (!board) throw new Error("sheet");
  const dayPlan = board.days.find((item) => item.id === dayId);
  if (!dayPlan) throw new Error(dayId);
  return dayPlan.blocks.map((block) => block.categoryId);
}

void test("the six day sheet builds one board and a second build matches it", () => {
  const first = boardFromSheet(program, sixDaySheet);
  const second = boardFromSheet(program, sixDaySheet);
  assert.deepEqual(second, first);
  assert.equal(first?.dayCount, 6);
  assert.deepEqual(
    first.days.map((dayPlan) => dayPlan.label),
    ["推 A", "拉 A", "腿 A", "推 B", "拉 B", "腿 B"],
  );
  assert.deepEqual(categoriesOf("push_a"), [
    "chest_horizontal",
    "front_delt_press",
    "triceps_pushdown",
    "triceps_overhead",
    "side_delt_isolation",
  ]);
  assert.deepEqual(setsOf("push_a"), [3, 2, 2, 2, 5]);
  assert.deepEqual(setsOf("push_b"), [3, 2, 2, 2, 2, 5]);
  assert.deepEqual(categoriesOf("pull_a"), categoriesOf("pull_b"));
  assert.deepEqual(setsOf("pull_a"), [3, 3, 3, 4, 4, 3]);
  assert.deepEqual(categoriesOf("legs_a"), [
    "quad_squat",
    "glute_lunge",
    "glute_compound",
    "quad_isolation",
    "hamstring_isolation",
    "abs_isolation",
  ]);
  assert.deepEqual(setsOf("legs_a"), [2, 2, 3, 2, 2, 4]);
  assert.deepEqual(setsOf("legs_b"), [2, 2, 3, 2, 2, 4]);
  const flat = first.days[0]?.blocks[0];
  const found = flat
    ? category(program, { categoryId: flat.categoryId })
    : null;
  assert.deepEqual(flat?.reps, found?.reps);
});

void test("a bad sheet builds nothing", () => {
  const chest = program.categories.find(
    (item) => item.id === "chest_horizontal",
  );
  if (!chest) throw new Error("chest");
  const firstDay = sixDaySheet.days[0];
  if (!firstDay) throw new Error("sheet day");
  const missing: PlanSheet = {
    weekId: "six_day",
    days: [
      {
        dayId: firstDay.dayId,
        blocks: [{ categoryId: "not_a_category" as CategoryId, sets: 3 }],
      },
    ],
  };
  assert.equal(boardFromSheet(program, missing), null);
  const low: PlanSheet = {
    weekId: "six_day",
    days: [
      { dayId: firstDay.dayId, blocks: [{ categoryId: chest.id, sets: 1 }] },
    ],
  };
  assert.equal(boardFromSheet(program, low), null);
  const maxed: PlanSheet = {
    weekId: "six_day",
    days: sixDaySheet.days.map((day, index) =>
      index === 0
        ? {
            ...day,
            blocks: day.blocks.map((block, blockIndex) =>
              blockIndex === 0 ? { ...block, sets: 10 } : block,
            ),
          }
        : day,
    ),
  };
  assert.equal(boardFromSheet(program, maxed)?.days[0]?.blocks[0]?.sets, 10);
  const over: PlanSheet = {
    weekId: "six_day",
    days: sixDaySheet.days.map((day, index) =>
      index === 0
        ? {
            ...day,
            blocks: day.blocks.map((block, blockIndex) =>
              blockIndex === 0 ? { ...block, sets: 11 } : block,
            ),
          }
        : day,
    ),
  };
  assert.equal(boardFromSheet(program, over), null);
  const repeated: PlanSheet = {
    weekId: "six_day",
    days: [firstDay, firstDay],
  };
  assert.equal(boardFromSheet(program, repeated), null);
});
