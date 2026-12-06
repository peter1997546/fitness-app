import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { designProgram, makeBrief } from "../domain/design";
import { isSlotId, loadProgram, type CategoryId, type DayCount, type Program } from "../domain/program";
import { regionIdForCategory } from "./catalog";
import {
  adjustSets,
  changeDays,
  chooseDayCount,
  dropCategory,
  forward,
  moveCategory,
  offeredCategories,
  offeredRegions,
  openCategories,
  openManual,
  openRegions,
  placeCategory,
  retreat,
  selectDay,
  showForward,
  type ManualStep,
} from "./manual-flow";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  const found = program.categories.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found.id;
}

function boardStep(step: ManualStep): Extract<ManualStep, { kind: "board" }> {
  if (step.kind !== "board") throw new Error(step.kind);
  return step;
}

function designedWeek(dayCount: DayCount) {
  const made = makeBrief({
    dayCount,
    recovery: dayCount === 5 || dayCount === 6 ? "good" : "ordinary",
    priority: ["lats", "side_delts"],
    maintain: ["calves"],
  });
  if (!made.ok) throw new Error("invalid_brief");
  const designed = designProgram(made.brief);
  if (!designed.ok) throw new Error("needs_good_recovery");
  return designed.week;
}

test("a missing seed opens days, and a readable week opens the board", () => {
  const fresh = openManual(program, null);
  assert.deepEqual(fresh, { kind: "days", dayCount: null, board: null });
  assert.equal(showForward(fresh), false);
  assert.equal(forward(program, fresh), null);
  assert.equal(retreat(fresh), null);

  const broken = designedWeek(3);
  const unreadable = {
    ...broken,
    days: broken.days.map((day, index) => {
      if (index !== 0) return day;
      return {
        ...day,
        blocks: day.blocks.map((block, blockIndex) => (blockIndex === 0 ? { ...block, sets: 1 } : block)),
      };
    }),
  };
  assert.deepEqual(openManual(program, unreadable), { kind: "days", dayCount: null, board: null });

  const opened = boardStep(openManual(program, designedWeek(3)));
  assert.equal(opened.dayIndex, 0);
  assert.equal(opened.fromDays, false);
  assert.equal(retreat(opened), null);
  assert.equal(showForward(opened), true);
  const review = forward(program, opened);
  assert.equal(review?.kind, "review");
  if (review?.kind !== "review") return;
  assert.deepEqual(review.week, designedWeek(3));
  const back = retreat(review);
  assert.equal(back?.kind, "board");
  if (back?.kind !== "board") return;
  assert.equal(back.dayIndex, 0);
  assert.equal(back.fromDays, false);
});

test("confirming days keeps the stored board only when the count matches", () => {
  const chosen = chooseDayCount(openManual(program, null), 3);
  assert.equal(showForward(chosen), true);
  assert.equal(chooseDayCount(chosen, 3), chosen);
  const board = boardStep(forward(program, chosen) ?? chosen);
  assert.equal(board.fromDays, true);
  assert.equal(board.dayIndex, 0);
  assert.deepEqual(
    board.board.days.map((day) => day.blocks.length),
    [0, 0, 0],
  );
  const days = changeDays(board);
  assert.equal(days.kind, "days");
  if (days.kind !== "days") return;
  assert.equal(days.dayCount, 3);
  const kept = forward(program, days);
  assert.equal(kept?.kind, "board");
  if (kept?.kind !== "board") return;
  assert.deepEqual(kept.board.days, board.board.days);
  const emptied = forward(program, chooseDayCount(days, 4));
  assert.equal(emptied?.kind, "board");
  if (emptied?.kind !== "board") return;
  assert.equal(emptied.board.dayCount, 4);
  assert.deepEqual(
    emptied.board.days.map((day) => day.blocks.length),
    [0, 0, 0, 0],
  );
  const back = retreat(board);
  assert.equal(back?.kind, "days");
  if (back?.kind !== "days") return;
  const returned = retreat(back);
  assert.equal(returned?.kind, "board");
  if (returned?.kind !== "board") return;
  assert.equal(returned.dayIndex, 0);
  assert.equal(returned.fromDays, true);
  assert.deepEqual(returned.board.days, board.board.days);
});

test("placing an offered category stays on that region and a foreign category does not", () => {
  const board = boardStep(forward(program, chooseDayCount(openManual(program, null), 3)) ?? openManual(program, null));
  assert.deepEqual(selectDay(board, 3), board);
  assert.deepEqual(selectDay(board, -1), board);
  const dayTwo = selectDay(board, 1);
  const regions = openRegions(dayTwo);
  assert.equal(regions.kind, "region");
  const chest = openCategories(program, regions, regionIdForCategory(categoryNamed("flat_press")));
  assert.equal(chest.kind, "category");
  if (chest.kind !== "category") return;
  assert.equal(placeCategory(program, chest, categoryNamed("squat")), chest);
  const placed = placeCategory(program, chest, categoryNamed("flat_press"));
  assert.equal(placed.kind, "category");
  if (placed.kind !== "category") return;
  assert.equal(placed.regionId, "chest");
  assert.deepEqual(
    placed.board.days[1]?.blocks.map((block) => `${block.slotId}:${block.sets}`),
    ["horizontal_press:3"],
  );
  assert.equal(
    offeredCategories(program, placed.board, placed.dayIndex, "chest").some((item) => item.id === "flat_press"),
    false,
  );
  assert.equal(placeCategory(program, placed, categoryNamed("flat_press")), placed);
  const region = retreat(placed);
  const again = region && retreat(region);
  assert.equal(again?.kind, "board");
  if (again?.kind !== "board") return;
  assert.equal(again.dayIndex, 1);
  assert.equal(again.board.days[1]?.blocks.length, 1);
  assert.equal(showForward(again), true);
});

function placeOnBoard(step: Extract<ManualStep, { kind: "board" }>, categoryId: CategoryId) {
  const placed = placeCategory(program, openCategories(program, openRegions(step), "chest"), categoryId);
  const region = retreat(placed);
  const board = region && retreat(region);
  if (!board || board.kind !== "board") throw new Error(categoryId);
  return board;
}

test("sets, order, and remove on the board follow the placement rules", () => {
  const start = boardStep(forward(program, chooseDayCount(openManual(program, null), 3)) ?? openManual(program, null));
  const flat = categoryNamed("flat_press");
  const incline = categoryNamed("incline_press");
  const step = placeOnBoard(placeOnBoard(start, flat), incline);
  assert.equal(showForward(step), true);
  const once = boardStep(adjustSets(step, flat, -1));
  const down = boardStep(adjustSets(once, flat, -1));
  assert.equal(down.board.days[0]?.blocks[0]?.sets, 2);
  assert.equal(boardStep(adjustSets(down, flat, -1)).board.days[0]?.blocks[0]?.sets, 2);
  const moved = boardStep(moveCategory(step, incline, -1));
  assert.deepEqual(
    moved.board.days[0]?.blocks.map((block) => block.slotId),
    ["incline_press", "horizontal_press"],
  );
  assert.deepEqual(
    boardStep(moveCategory(moved, incline, -1)).board.days[0]?.blocks.map((block) => block.slotId),
    ["incline_press", "horizontal_press"],
  );
  const removed = boardStep(dropCategory(moved, flat));
  assert.deepEqual(
    removed.board.days[0]?.blocks.map((block) => block.slotId),
    ["incline_press"],
  );
  assert.deepEqual(
    boardStep(dropCategory(removed, flat)).board.days[0]?.blocks.map((block) => block.slotId),
    ["incline_press"],
  );
});

test("a day that already holds every category offers no region", () => {
  let step = boardStep(forward(program, chooseDayCount(openManual(program, null), 3)) ?? openManual(program, null));
  for (const category of program.categories) {
    const placed = placeCategory(program, openCategories(program, openRegions(step), regionIdForCategory(category.id)), category.id);
    if (placed.kind !== "category") throw new Error(category.id);
    step = { kind: "board", board: placed.board, dayIndex: placed.dayIndex, fromDays: placed.fromDays };
  }
  assert.equal(step.board.days[0]?.blocks.length, program.categories.length);
  assert.deepEqual(offeredRegions(program, step.board, 0), []);
  assert.equal(showForward(openRegions(step)), false);
});

test("a category with two slots is not offered", () => {
  const press = program.slots.find((item) => item.id === "horizontal_press");
  const extra = "flat_press_extra";
  if (!press || !isSlotId(extra)) throw new Error("slot");
  const doubled: Program = { ...program, slots: [...program.slots, { ...press, id: extra }] };
  const opened = boardStep(forward(doubled, chooseDayCount(openManual(doubled, null), 3)) ?? openManual(doubled, null));
  const chest = offeredCategories(doubled, opened.board, 0, "chest").map((item) => item.id);
  assert.equal(chest.includes(categoryNamed("flat_press")), false);
  assert.equal(chest.includes(categoryNamed("incline_press")), true);
});
