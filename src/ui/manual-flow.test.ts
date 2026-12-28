import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { placedWeek } from "../domain/placed-week";
import { addCategory, emptyBoard } from "../domain/placement";
import {
  isMuscleId,
  loadProgram,
  type BlockId,
  type CategoryId,
  type DayCount,
  type Week,
} from "../domain/program";
import { catalogRegions, regionIdForCategory, type RegionId } from "./catalog";
import {
  adjustSets,
  changeDays,
  chooseDayCount,
  dropCategory,
  editReps,
  forward,
  moveCategory,
  offeredCategories,
  offeredRegions,
  openCategories,
  openManual,
  openRegions,
  placeCategory,
  repDraftsReady,
  retreat,
  selectDay,
  showForward,
  stepForDraft,
  type ManualStep,
} from "./manual-flow";

const program = loadProgram(programSource);

function muscle(id: string): RegionId {
  if (!isMuscleId(id)) throw new Error(id);
  return id;
}

function categoryNamed(id: string): CategoryId {
  const found = program.categories.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found.id;
}

function boardStep(step: ManualStep): Extract<ManualStep, { kind: "board" }> {
  if (step.kind !== "board") throw new Error(step.kind);
  return step;
}

function designedWeek(dayCount: DayCount): Week {
  return placedWeek(program, dayCount);
}

void test("a missing seed opens days, and a readable week opens the board", () => {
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
        blocks: day.blocks.map((block, blockIndex) =>
          blockIndex === 0 ? { ...block, sets: 1 } : block,
        ),
      };
    }),
  };
  assert.deepEqual(openManual(program, unreadable), {
    kind: "days",
    dayCount: null,
    board: null,
  });

  const opened = boardStep(openManual(program, designedWeek(3)));
  assert.equal(opened.dayIndex, 0);
  assert.equal(opened.fromDays, false);
  assert.equal(retreat(opened), null);
  assert.equal(showForward(opened), true);
  const review = forward(program, opened);
  assert.equal(review?.kind, "review");
  assert.deepEqual(review.week, designedWeek(3));
  const back = retreat(review);
  assert.equal(back?.kind, "board");
  assert.equal(back.dayIndex, 0);
  assert.equal(back.fromDays, false);
});

void test("confirming days keeps the stored board only when the count matches", () => {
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
  assert.equal(days.dayCount, 3);
  const kept = forward(program, days);
  assert.equal(kept?.kind, "board");
  assert.deepEqual(kept.board.days, board.board.days);
  const emptied = forward(program, chooseDayCount(days, 4));
  assert.equal(emptied?.kind, "board");
  assert.equal(emptied.board.dayCount, 4);
  assert.deepEqual(
    emptied.board.days.map((day) => day.blocks.length),
    [0, 0, 0, 0],
  );
  const back = retreat(board);
  assert.equal(back?.kind, "days");
  const returned = retreat(back);
  assert.equal(returned?.kind, "board");
  assert.equal(returned.dayIndex, 0);
  assert.equal(returned.fromDays, true);
  assert.deepEqual(returned.board.days, board.board.days);
});

void test("placing an offered category stays on that region and a foreign category does not", () => {
  const board = boardStep(
    forward(program, chooseDayCount(openManual(program, null), 3)) ??
      openManual(program, null),
  );
  assert.deepEqual(selectDay(board, 3), board);
  assert.deepEqual(selectDay(board, -1), board);
  const dayTwo = boardStep(selectDay(board, 1));
  assert.equal(dayTwo.dayIndex, 1);
  assert.equal(boardStep(selectDay(dayTwo, 0)).dayIndex, 0);
  const regions = openRegions(dayTwo);
  assert.equal(regions.kind, "region");
  assert.equal(showForward(regions), false);
  const chest = openCategories(
    program,
    regions,
    regionIdForCategory(program, categoryNamed("chest_horizontal")),
  );
  assert.equal(chest.kind, "category");
  assert.equal(showForward(chest), false);
  assert.equal(
    placeCategory(program, chest, categoryNamed("quad_squat")),
    chest,
  );
  const placed = placeCategory(
    program,
    chest,
    categoryNamed("chest_horizontal"),
  );
  assert.equal(placed.kind, "category");
  assert.equal(placed.regionId, "chest");
  assert.deepEqual(
    placed.board.days[1]?.blocks.map(
      (block) => `${block.categoryId}:${String(block.sets)}`,
    ),
    ["chest_horizontal:3"],
  );
  assert.equal(
    offeredCategories(
      program,
      placed.board,
      placed.dayIndex,
      muscle("chest"),
    ).some((item) => item.id === "chest_horizontal"),
    true,
  );
  const repeated = placeCategory(
    program,
    placed,
    categoryNamed("chest_horizontal"),
  );
  assert.equal(repeated.kind, "category");
  assert.equal(repeated.board.days[1]?.blocks.length, 2);
  const region = retreat(repeated);
  const again = region && retreat(region);
  assert.equal(again?.kind, "board");
  assert.equal(again.dayIndex, 1);
  assert.equal(again.board.days[1]?.blocks.length, 2);
  assert.equal(showForward(again), true);
});

function placeOnBoard(
  step: Extract<ManualStep, { kind: "board" }>,
  categoryId: CategoryId,
) {
  const placed = placeCategory(
    program,
    openCategories(program, openRegions(step), muscle("chest")),
    categoryId,
  );
  const region = retreat(placed);
  const board = region && retreat(region);
  if (!board || board.kind !== "board") throw new Error(categoryId);
  return board;
}

function blockOn(
  step: Extract<ManualStep, { kind: "board" }>,
  categoryId: CategoryId,
): BlockId {
  const block = step.board.days[step.dayIndex]?.blocks.find(
    (item) => item.categoryId === categoryId,
  );
  if (!block) throw new Error(categoryId);
  return block.id;
}

void test("sets, order, and remove on the board follow the placement rules", () => {
  const start = boardStep(
    forward(program, chooseDayCount(openManual(program, null), 3)) ??
      openManual(program, null),
  );
  const flat = categoryNamed("chest_horizontal");
  const incline = categoryNamed("chest_incline");
  const step = placeOnBoard(placeOnBoard(start, flat), incline);
  assert.equal(showForward(step), true);
  const flatId = blockOn(step, flat);
  const inclineId = blockOn(step, incline);
  const once = boardStep(adjustSets(step, flatId, -1));
  const down = boardStep(adjustSets(once, flatId, -1));
  assert.equal(down.board.days[0]?.blocks[0]?.sets, 2);
  assert.equal(
    boardStep(adjustSets(down, flatId, -1)).board.days[0]?.blocks[0]?.sets,
    2,
  );
  const moved = boardStep(moveCategory(step, inclineId, -1));
  assert.deepEqual(
    moved.board.days[0]?.blocks.map((block) => block.categoryId),
    ["chest_incline", "chest_horizontal"],
  );
  assert.deepEqual(
    boardStep(
      moveCategory(moved, blockOn(moved, incline), -1),
    ).board.days[0]?.blocks.map((block) => block.categoryId),
    ["chest_incline", "chest_horizontal"],
  );
  const removed = boardStep(dropCategory(moved, blockOn(moved, flat)));
  assert.deepEqual(
    removed.board.days[0]?.blocks.map((block) => block.categoryId),
    ["chest_incline"],
  );
  assert.deepEqual(
    boardStep(dropCategory(removed, flatId)).board.days[0]?.blocks.map(
      (block) => block.categoryId,
    ),
    ["chest_incline"],
  );
});

void test("a rep draft that does not match the stored range is not ready", () => {
  const start = boardStep(
    forward(program, chooseDayCount(openManual(program, null), 3)) ??
      openManual(program, null),
  );
  const step = placeOnBoard(start, categoryNamed("chest_horizontal"));
  const block = step.board.days[0]?.blocks[0];
  if (!block) throw new Error("block");
  assert.equal(repDraftsReady(step.board, {}), true);
  assert.equal(
    repDraftsReady(step.board, { [block.id]: { low: "6", high: "10" } }),
    true,
  );
  assert.equal(
    repDraftsReady(step.board, { [block.id]: { low: "", high: "10" } }),
    false,
  );
  assert.equal(
    repDraftsReady(step.board, { [block.id]: { low: "8", high: "12" } }),
    false,
  );
  assert.equal(
    repDraftsReady(step.board, { [block.id]: { low: "8", high: "10" } }),
    false,
  );
  assert.equal(
    repDraftsReady(step.board, { [block.id]: { low: "6", high: "12" } }),
    false,
  );
  const edited = editReps(step, block.id, [8, 12]);
  if (edited.kind !== "board") throw new Error(edited.kind);
  assert.deepEqual(edited.board.days[0]?.blocks[0]?.reps, [8, 12]);
  assert.equal(
    repDraftsReady(edited.board, { [block.id]: { low: "8", high: "12" } }),
    true,
  );
});

void test("a day that already holds every category still offers every region", () => {
  let step = boardStep(
    forward(program, chooseDayCount(openManual(program, null), 3)) ??
      openManual(program, null),
  );
  for (const category of program.categories) {
    const placed = placeCategory(
      program,
      openCategories(
        program,
        openRegions(step),
        regionIdForCategory(program, category.id),
      ),
      category.id,
    );
    if (placed.kind !== "category") throw new Error(category.id);
    step = {
      kind: "board",
      board: placed.board,
      dayIndex: placed.dayIndex,
      fromDays: placed.fromDays,
    };
  }
  assert.equal(step.board.days[0]?.blocks.length, program.categories.length);
  assert.deepEqual(
    offeredRegions(program, step.board, 0).map((region) => region.id),
    catalogRegions(program).map((region) => region.id),
  );
  const chest = openCategories(
    program,
    openRegions(step),
    regionIdForCategory(program, categoryNamed("chest_horizontal")),
  );
  assert.equal(chest.kind, "category");
  assert.equal(
    offeredCategories(
      program,
      chest.board,
      chest.dayIndex,
      chest.regionId,
    ).some((item) => item.id === "chest_horizontal"),
    true,
  );
});

void test("chest offers its three variants", () => {
  const opened = boardStep(
    forward(program, chooseDayCount(openManual(program, null), 3)) ??
      openManual(program, null),
  );
  assert.deepEqual(
    offeredCategories(program, opened.board, 0, muscle("chest")).map(
      (item) => item.id,
    ),
    ["chest_horizontal", "chest_incline", "chest_isolation"],
  );
});

void test("offered regions are empty when the day index is off the board", () => {
  const board = emptyBoard(program, 4);
  assert.deepEqual(offeredRegions(program, board, 9), []);
  assert.deepEqual(
    offeredRegions(program, board, 0).map((region) => region.id),
    catalogRegions(program).map((region) => region.id),
  );
});

void test("a stored board opens on day one and back leaves the screen", () => {
  const chest = program.categories.find(
    (item) => item.id === "chest_horizontal",
  );
  if (!chest) throw new Error("chest");
  const board = addCategory(program, emptyBoard(program, 6), {
    dayIndex: 0,
    categoryId: chest.id,
  });
  const step = stepForDraft(board);
  assert.equal(step.kind, "board");
  assert.equal(step.dayIndex, 0);
  assert.equal(step.fromDays, false);
  assert.equal(retreat(step), null);
  assert.equal(step.board.days[0]?.blocks[0]?.categoryId, chest.id);
});
