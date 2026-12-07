import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import {
  addCategory,
  boardFromWeek,
  boardWeek,
  emptyBoard,
  removeCategory,
  shiftCategory,
  stepSets,
  type ManualBoard,
} from "./placement";
import {
  isCategoryId,
  loadProgram,
  week,
  weekIdForDayCount,
  type Block,
  type CategoryId,
  type DayCount,
  type Week,
} from "./program";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  const idValue = brand(id);
  const found = program.categories.find((item) => item.id === idValue);
  if (!found) throw new Error(id);
  return found.id;
}

function brand(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}

function bareWeek(dayCount: DayCount, blocksForDay: (index: number) => readonly Block[]): Week {
  const catalog = week(program, { weekId: weekIdForDayCount(dayCount) });
  const days = catalog.days.map((day, index) => ({
    id: day.id,
    label: day.label,
    blocks: blocksForDay(index),
  }));
  if (dayCount === 3) return { id: "three_day", dayCount, days };
  if (dayCount === 4) return { id: "four_day", dayCount, days };
  if (dayCount === 5) return { id: "five_day", dayCount, days };
  return { id: "six_day", dayCount, days };
}

function blockIds(board: ManualBoard, dayIndex: number): readonly string[] {
  const day = board.days[dayIndex];
  if (!day) return [];
  return day.blocks.map((block) => `${block.categoryId}:${block.sets}`);
}

const flat = categoryNamed("chest_horizontal");
const incline = categoryNamed("chest_incline");
const squat = categoryNamed("quad_squat");

test("an empty board copies catalog day ids and labels and starts with no blocks", () => {
  const counts: readonly DayCount[] = [3, 4, 5, 6];
  for (const dayCount of counts) {
    const board = emptyBoard(program, dayCount);
    const catalog = week(program, { weekId: weekIdForDayCount(dayCount) });
    assert.equal(board.dayCount, dayCount);
    assert.deepEqual(
      board.days.map((day) => [day.id, day.label, day.blocks.length]),
      catalog.days.map((day) => [day.id, day.label, 0]),
    );
    assert.equal(boardWeek(board), null);
  }
});

test("adding a category appends it at 3 sets, including the same category on another day", () => {
  const board = emptyBoard(program, 3);
  const first = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  const second = addCategory(program, first, { dayIndex: 0, categoryId: incline });
  const otherDay = addCategory(program, second, { dayIndex: 1, categoryId: flat });
  assert.deepEqual(blockIds(first, 0), [`${flat}:3`]);
  assert.deepEqual(blockIds(second, 0), [`${flat}:3`, `${incline}:3`]);
  assert.deepEqual(blockIds(otherDay, 1), [`${flat}:3`]);
  assert.deepEqual(blockIds(otherDay, 2), []);
  const weekPlan = boardWeek(otherDay);
  assert.equal(weekPlan?.id, "three_day");
  assert.equal(weekPlan?.dayCount, 3);
  assert.deepEqual(
    weekPlan?.days.map((day) => day.blocks.map((block) => `${block.categoryId}:${block.sets}`)),
    [[`${flat}:3`, `${incline}:3`], [`${flat}:3`], []],
  );
});

test("an unknown category, a repeat, or a bad day index is left off the board", () => {
  const board = emptyBoard(program, 3);
  const missing = brand("not_a_category");
  const stripped = {
    ...program,
    categories: program.categories.filter((item) => item.id !== flat),
  };
  assert.deepEqual(addCategory(stripped, board, { dayIndex: 0, categoryId: flat }).days, board.days);
  assert.deepEqual(addCategory(program, board, { dayIndex: 0, categoryId: missing }).days, board.days);
  const placed = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  assert.deepEqual(addCategory(program, placed, { dayIndex: 0, categoryId: flat }).days, placed.days);
  assert.deepEqual(addCategory(program, board, { dayIndex: -1, categoryId: flat }).days, board.days);
  assert.deepEqual(addCategory(program, board, { dayIndex: 3, categoryId: flat }).days, board.days);
});

test("remove drops that category on that day and leaves a missing category or a bad index", () => {
  const board = addCategory(
    program,
    addCategory(program, emptyBoard(program, 3), { dayIndex: 0, categoryId: flat }),
    { dayIndex: 1, categoryId: flat },
  );
  const removed = removeCategory(board, { dayIndex: 0, categoryId: flat });
  assert.deepEqual(blockIds(removed, 0), []);
  assert.deepEqual(blockIds(removed, 1), [`${flat}:3`]);
  assert.deepEqual(removeCategory(removed, { dayIndex: 0, categoryId: flat }).days, removed.days);
  assert.deepEqual(removeCategory(board, { dayIndex: 4, categoryId: flat }).days, board.days);
});

test("shift moves a category one place and leaves the ends, a miss, and a bad index", () => {
  let board = emptyBoard(program, 3);
  board = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  board = addCategory(program, board, { dayIndex: 0, categoryId: incline });
  board = addCategory(program, board, { dayIndex: 0, categoryId: squat });
  assert.deepEqual(shiftCategory(board, { dayIndex: 0, categoryId: flat, direction: -1 }).days, board.days);
  assert.deepEqual(shiftCategory(board, { dayIndex: 0, categoryId: squat, direction: 1 }).days, board.days);
  assert.deepEqual(
    shiftCategory(board, { dayIndex: 0, categoryId: categoryNamed("biceps_isolation"), direction: 1 }).days,
    board.days,
  );
  assert.deepEqual(shiftCategory(board, { dayIndex: -1, categoryId: incline, direction: -1 }).days, board.days);
  const earlier = shiftCategory(board, { dayIndex: 0, categoryId: incline, direction: -1 });
  assert.deepEqual(blockIds(earlier, 0), [`${incline}:3`, `${flat}:3`, `${squat}:3`]);
  const later = shiftCategory(board, { dayIndex: 0, categoryId: incline, direction: 1 });
  assert.deepEqual(blockIds(later, 0), [`${flat}:3`, `${squat}:3`, `${incline}:3`]);
});

test("sets step by one inside 2 through 10 and stay put past either end", () => {
  let board = addCategory(program, emptyBoard(program, 3), { dayIndex: 0, categoryId: flat });
  board = stepSets(board, { dayIndex: 0, categoryId: flat, direction: -1 });
  assert.deepEqual(blockIds(board, 0), [`${flat}:2`]);
  assert.deepEqual(stepSets(board, { dayIndex: 0, categoryId: flat, direction: -1 }).days, board.days);
  for (let sets = 2; sets < 10; sets += 1) {
    board = stepSets(board, { dayIndex: 0, categoryId: flat, direction: 1 });
  }
  assert.deepEqual(blockIds(board, 0), [`${flat}:10`]);
  assert.deepEqual(stepSets(board, { dayIndex: 0, categoryId: flat, direction: 1 }).days, board.days);
  assert.deepEqual(stepSets(board, { dayIndex: 0, categoryId: incline, direction: -1 }).days, board.days);
  assert.deepEqual(stepSets(board, { dayIndex: 8, categoryId: flat, direction: -1 }).days, board.days);
});

test("a week is a board only when days, known categories, and sets 2 through 10 hold", () => {
  const good = bareWeek(3, (index) => (index === 0 ? [{ categoryId: flat, sets: 2 }, { categoryId: incline, sets: 10 }] : []));
  const board = boardFromWeek(program, good);
  assert.ok(board);
  assert.deepEqual(boardWeek(board), good);
  assert.equal(boardFromWeek(program, bareWeek(3, () => [{ categoryId: flat, sets: 1 }])), null);
  assert.equal(boardFromWeek(program, bareWeek(3, () => [{ categoryId: flat, sets: 11 }])), null);
  assert.equal(boardFromWeek(program, bareWeek(3, () => [{ categoryId: flat, sets: 2.5 }])), null);
  assert.equal(
    boardFromWeek(program, bareWeek(3, () => [{ categoryId: flat, sets: 3 }, { categoryId: flat, sets: 4 }])),
    null,
  );
  assert.equal(boardFromWeek(program, bareWeek(3, () => [{ categoryId: brand("missing_category"), sets: 3 }])), null);
  const labeled = bareWeek(3, () => []);
  const renamed = {
    ...labeled,
    days: labeled.days.map((day, index) => (index === 0 ? { ...day, label: "別的" } : day)),
  };
  assert.equal(boardFromWeek(program, renamed), null);
  const swapped = bareWeek(3, () => []);
  const reordered = {
    ...swapped,
    days: [swapped.days[1], swapped.days[0], swapped.days[2]].flatMap((day) => (day ? [day] : [])),
  };
  assert.equal(boardFromWeek(program, reordered), null);
  const empty = boardFromWeek(program, bareWeek(3, () => []));
  assert.ok(empty);
  assert.equal(boardWeek(empty), null);
});
