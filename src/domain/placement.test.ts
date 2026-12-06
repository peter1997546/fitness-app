import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { designProgram, makeBrief } from "./design";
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
  isSlotId,
  loadProgram,
  week,
  weekIdForDayCount,
  type Block,
  type CategoryId,
  type DayCount,
  type Program,
  type SlotId,
  type Week,
} from "./program";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  const found = program.categories.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found.id;
}

function slotNamed(id: string): SlotId {
  if (!isSlotId(id)) throw new Error(id);
  const found = program.slots.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found.id;
}

function brandSlot(id: string): SlotId {
  if (!isSlotId(id)) throw new Error(id);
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
  return day.blocks.map((block) => `${block.slotId}:${block.sets}`);
}

const flat = categoryNamed("flat_press");
const incline = categoryNamed("incline_press");
const squat = categoryNamed("squat");
const press = slotNamed("horizontal_press");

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

test("adding a category appends its only slot at 3 sets, including the same category on another day", () => {
  const board = emptyBoard(program, 3);
  const first = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  const second = addCategory(program, first, { dayIndex: 0, categoryId: incline });
  const otherDay = addCategory(program, second, { dayIndex: 1, categoryId: flat });
  assert.deepEqual(blockIds(first, 0), [`${press}:3`]);
  assert.deepEqual(blockIds(second, 0), [`${press}:3`, `${slotNamed("incline_press")}:3`]);
  assert.deepEqual(blockIds(otherDay, 1), [`${press}:3`]);
  assert.deepEqual(blockIds(otherDay, 2), []);
  const weekPlan = boardWeek(otherDay);
  assert.equal(weekPlan?.id, "three_day");
  assert.equal(weekPlan?.dayCount, 3);
  assert.deepEqual(
    weekPlan?.days.map((day) => day.blocks.map((block) => `${block.slotId}:${block.sets}`)),
    [[`${press}:3`, `${slotNamed("incline_press")}:3`], [`${press}:3`], []],
  );
});

test("a category with no slot, two slots, a repeated day, or a bad day index is left off the board", () => {
  const board = emptyBoard(program, 3);
  const stripped: Program = {
    ...program,
    slots: program.slots.filter((item) => item.categoryId !== flat),
  };
  assert.deepEqual(addCategory(stripped, board, { dayIndex: 0, categoryId: flat }).days, board.days);
  const pressSlot = program.slots.find((item) => item.id === press);
  if (!pressSlot) throw new Error("press");
  const doubled: Program = {
    ...program,
    slots: [...program.slots, { ...pressSlot, id: brandSlot("flat_press_extra") }],
  };
  assert.deepEqual(addCategory(doubled, emptyBoard(doubled, 3), { dayIndex: 0, categoryId: flat }).days[0]?.blocks, []);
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
  assert.deepEqual(blockIds(removed, 1), [`${press}:3`]);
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
    shiftCategory(board, { dayIndex: 0, categoryId: categoryNamed("elbow_flexion"), direction: 1 }).days,
    board.days,
  );
  assert.deepEqual(shiftCategory(board, { dayIndex: -1, categoryId: incline, direction: -1 }).days, board.days);
  const earlier = shiftCategory(board, { dayIndex: 0, categoryId: incline, direction: -1 });
  assert.deepEqual(blockIds(earlier, 0), [
    `${slotNamed("incline_press")}:3`,
    `${press}:3`,
    `${slotNamed("squat_pattern")}:3`,
  ]);
  const later = shiftCategory(board, { dayIndex: 0, categoryId: incline, direction: 1 });
  assert.deepEqual(blockIds(later, 0), [
    `${press}:3`,
    `${slotNamed("squat_pattern")}:3`,
    `${slotNamed("incline_press")}:3`,
  ]);
});

test("sets step by one inside 2 through 10 and stay put past either end", () => {
  let board = addCategory(program, emptyBoard(program, 3), { dayIndex: 0, categoryId: flat });
  board = stepSets(board, { dayIndex: 0, categoryId: flat, direction: -1 });
  assert.deepEqual(blockIds(board, 0), [`${press}:2`]);
  assert.deepEqual(stepSets(board, { dayIndex: 0, categoryId: flat, direction: -1 }).days, board.days);
  for (let sets = 2; sets < 10; sets += 1) {
    board = stepSets(board, { dayIndex: 0, categoryId: flat, direction: 1 });
  }
  assert.deepEqual(blockIds(board, 0), [`${press}:10`]);
  assert.deepEqual(stepSets(board, { dayIndex: 0, categoryId: flat, direction: 1 }).days, board.days);
  assert.deepEqual(stepSets(board, { dayIndex: 0, categoryId: incline, direction: -1 }).days, board.days);
  assert.deepEqual(stepSets(board, { dayIndex: 8, categoryId: flat, direction: -1 }).days, board.days);
});

test("a catalog week is a board only when days, single-slot categories, and sets 2 through 10 hold", () => {
  const good = bareWeek(3, (index) => (index === 0 ? [{ slotId: press, sets: 2 }, { slotId: slotNamed("incline_press"), sets: 10 }] : []));
  const board = boardFromWeek(program, good);
  assert.ok(board);
  assert.deepEqual(boardWeek(board), good);
  assert.equal(boardFromWeek(program, bareWeek(3, () => [{ slotId: press, sets: 1 }])), null);
  assert.equal(boardFromWeek(program, bareWeek(3, () => [{ slotId: press, sets: 11 }])), null);
  assert.equal(boardFromWeek(program, bareWeek(3, () => [{ slotId: press, sets: 2.5 }])), null);
  assert.equal(
    boardFromWeek(program, bareWeek(3, () => [{ slotId: press, sets: 3 }, { slotId: press, sets: 4 }])),
    null,
  );
  assert.equal(boardFromWeek(program, bareWeek(3, () => [{ slotId: brandSlot("missing_slot"), sets: 3 }])), null);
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
  const pressSlot = program.slots.find((item) => item.id === press);
  if (!pressSlot) throw new Error("press");
  const doubled: Program = {
    ...program,
    slots: [...program.slots, { ...pressSlot, id: brandSlot("flat_press_extra") }],
  };
  assert.equal(boardFromWeek(doubled, good), null);
  const empty = boardFromWeek(program, bareWeek(3, () => []));
  assert.ok(empty);
  assert.equal(boardWeek(empty), null);
});

test("a designed week round-trips through the board", () => {
  const counts: readonly DayCount[] = [3, 4, 5, 6];
  for (const dayCount of counts) {
    const made = makeBrief({
      dayCount,
      recovery: dayCount === 5 || dayCount === 6 ? "good" : "ordinary",
      priority: ["lats", "side_delts"],
      maintain: ["calves"],
    });
    if (!made.ok) throw new Error("invalid_brief");
    const designed = designProgram(made.brief);
    if (!designed.ok) throw new Error("needs_good_recovery");
    const board = boardFromWeek(program, designed.week);
    assert.ok(board);
    assert.deepEqual(boardWeek(board), designed.week);
  }
});
