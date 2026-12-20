import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { placedWeek } from "./placed-week";
import {
  isCategoryId,
  loadProgram,
  type CategoryId,
  type DayCount,
} from "./program";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}

void test("placedWeek fills every day for 3, 4, 5, and 6 with the default category", () => {
  for (const dayCount of [3, 4, 5, 6] as const satisfies readonly DayCount[]) {
    const week = placedWeek(program, dayCount);
    assert.equal(week.dayCount, dayCount);
    assert.equal(week.days.length, dayCount);
    assert.equal(week.days[0]?.blocks[0]?.categoryId, "lat_vertical");
    assert.equal(week.days[0].blocks[0].sets, 3);
  }
});

void test("placedWeek uses the given sets and category", () => {
  const week = placedWeek(program, 4, {
    sets: 5,
    categoryId: categoryNamed("chest_horizontal"),
  });
  assert.equal(week.id, "four_day");
  assert.equal(week.days[1]?.blocks[0]?.sets, 5);
  assert.equal(week.days[1].blocks[0].categoryId, "chest_horizontal");
});

void test("placedWeek rejects a category the program does not have", () => {
  assert.throws(() =>
    placedWeek(program, 3, { categoryId: categoryNamed("not_a_category") }),
  );
});
