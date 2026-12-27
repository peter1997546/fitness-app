import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import {
  addCategory,
  boardFromWeek,
  boardWeek,
  emptyBoard,
  removeCategory,
  repRangeFromText,
  setBlockReps,
  shiftCategory,
  stepSets,
  type ManualBoard,
} from "./placement";
import {
  isBlockId,
  isCategoryId,
  loadProgram,
  week,
  weekIdForDayCount,
  type Block,
  type BlockId,
  type CategoryId,
  type DayCount,
  type Range,
  type Week,
} from "./program";

const program = loadProgram(programSource);

function present<T>(value: T | null | undefined, label: string): T {
  if (value == null) throw new Error(label);
  return value;
}

function assertRepeatedReps(
  board: ManualBoard,
  first: readonly [number, number],
  second: readonly [number, number],
) {
  const blocks = dayBlocks(board);
  assert.deepEqual(present(blocks[0], "first").reps, first);
  assert.deepEqual(present(blocks[1], "second").reps, second);
}

function assertRepeatedSets(board: ManualBoard, first: number, second: number) {
  const blocks = dayBlocks(board);
  const lead = present(blocks[0], "lead");
  assert.equal(lead.sets, first);
  assert.deepEqual(lead.reps, [6, 10]);
  assert.equal(present(blocks[1], "trail").sets, second);
}

function dayBlocks(board: ManualBoard) {
  return present(board.days[0], "day").blocks;
}

function assertShiftedPair(
  board: ManualBoard,
  firstId: BlockId,
  secondId: BlockId,
) {
  const blocks = dayBlocks(board);
  const lead = present(blocks[0], "lead");
  const trail = present(blocks[1], "trail");
  assert.equal(lead.id, secondId);
  assert.deepEqual(lead.reps, [8, 12]);
  assert.equal(lead.sets, 4);
  assert.equal(trail.id, firstId);
  assert.deepEqual(trail.reps, [6, 10]);
  assert.equal(trail.sets, 3);
}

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

function blockNamed(id: string): BlockId {
  if (!isBlockId(id)) throw new Error(id);
  return id;
}

function placedBlock(
  categoryId: CategoryId,
  sets: number,
  id: string,
  reps: Range = [6, 10],
): Block {
  return { id: blockNamed(id), categoryId, sets, reps };
}

function bareWeek(
  dayCount: DayCount,
  blocksForDay: (index: number) => readonly Block[],
): Week {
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
  return day.blocks.map((block) => `${block.categoryId}:${String(block.sets)}`);
}

function onlyId(
  board: ManualBoard,
  dayIndex: number,
  categoryId: CategoryId,
): BlockId {
  const matches =
    board.days[dayIndex]?.blocks.filter(
      (block) => block.categoryId === categoryId,
    ) ?? [];
  const block = matches.length === 1 ? matches[0] : undefined;
  if (!block) throw new Error(categoryId);
  return block.id;
}

function weekWithId(source: Week, id: string): Week {
  const clone = structuredClone(source);
  const days = clone.days.map((day, dayIndex) => {
    if (dayIndex !== 0) return day;
    return {
      ...day,
      blocks: day.blocks.map((block, blockIndex) =>
        blockIndex === 0 ? { ...block, id: id as BlockId } : block,
      ),
    };
  });
  return { ...clone, days };
}

const flat = categoryNamed("chest_horizontal");
const incline = categoryNamed("chest_incline");
const squat = categoryNamed("quad_squat");

void test("an empty board copies catalog day ids and labels and starts with no blocks", () => {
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

void test("adding a category appends it at 3 sets, including the same category on another day", () => {
  const board = emptyBoard(program, 3);
  const first = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  const second = addCategory(program, first, {
    dayIndex: 0,
    categoryId: incline,
  });
  const otherDay = addCategory(program, second, {
    dayIndex: 1,
    categoryId: flat,
  });
  assert.deepEqual(blockIds(first, 0), [`${flat}:3`]);
  assert.deepEqual(blockIds(second, 0), [`${flat}:3`, `${incline}:3`]);
  assert.deepEqual(blockIds(otherDay, 1), [`${flat}:3`]);
  assert.deepEqual(blockIds(otherDay, 2), []);
  const weekPlan = boardWeek(otherDay);
  assert.equal(weekPlan?.id, "three_day");
  assert.equal(weekPlan.dayCount, 3);
  assert.deepEqual(
    weekPlan.days.map((day) =>
      day.blocks.map((block) => `${block.categoryId}:${String(block.sets)}`),
    ),
    [[`${flat}:3`, `${incline}:3`], [`${flat}:3`], []],
  );
});

void test("two adds of chest horizontal on one day get two ids, 3 sets, and 6 to 10 reps", () => {
  const once = addCategory(program, emptyBoard(program, 3), {
    dayIndex: 0,
    categoryId: flat,
  });
  const twice = addCategory(program, once, { dayIndex: 0, categoryId: flat });
  const blocks = twice.days[0]?.blocks ?? [];
  assert.deepEqual(
    blocks.map((block) => ({
      id: block.id,
      sets: block.sets,
      reps: block.reps,
    })),
    [
      { id: "block_1", sets: 3, reps: [6, 10] },
      { id: "block_2", sets: 3, reps: [6, 10] },
    ],
  );
  assert.equal(blocks[0]?.categoryId, flat);
  assert.equal(blocks[1]?.categoryId, flat);
});

void test("an unknown category or a bad day index is left off the board", () => {
  const board = emptyBoard(program, 3);
  const missing = brand("not_a_category");
  const stripped = {
    ...program,
    categories: program.categories.filter((item) => item.id !== flat),
  };
  assert.equal(
    addCategory(stripped, board, { dayIndex: 0, categoryId: flat }),
    board,
  );
  assert.equal(
    addCategory(program, board, { dayIndex: 0, categoryId: missing }),
    board,
  );
  assert.equal(
    addCategory(program, board, { dayIndex: -1, categoryId: flat }),
    board,
  );
  assert.equal(
    addCategory(program, board, { dayIndex: 3, categoryId: flat }),
    board,
  );
  assert.equal(
    addCategory(program, board, { dayIndex: 0.5, categoryId: flat }),
    board,
  );
});

void test("remove drops that block and leaves a missing id or a bad index", () => {
  const board = addCategory(
    program,
    addCategory(program, emptyBoard(program, 3), {
      dayIndex: 0,
      categoryId: flat,
    }),
    { dayIndex: 1, categoryId: flat },
  );
  const removed = removeCategory(board, {
    dayIndex: 0,
    blockId: onlyId(board, 0, flat),
  });
  assert.deepEqual(blockIds(removed, 0), []);
  assert.deepEqual(blockIds(removed, 1), [`${flat}:3`]);
  assert.equal(
    removeCategory(removed, { dayIndex: 0, blockId: onlyId(board, 0, flat) }),
    removed,
  );
  assert.equal(
    removeCategory(board, { dayIndex: 4, blockId: onlyId(board, 0, flat) }),
    board,
  );
});

void test("shift moves a block one place and leaves the ends, a miss, and a bad index", () => {
  let board = emptyBoard(program, 3);
  board = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  board = addCategory(program, board, { dayIndex: 0, categoryId: incline });
  board = addCategory(program, board, { dayIndex: 0, categoryId: squat });
  const flatId = onlyId(board, 0, flat);
  const inclineId = onlyId(board, 0, incline);
  const squatId = onlyId(board, 0, squat);
  assert.equal(
    shiftCategory(board, { dayIndex: 0, blockId: flatId, direction: -1 }),
    board,
  );
  assert.equal(
    shiftCategory(board, { dayIndex: 0, blockId: squatId, direction: 1 }),
    board,
  );
  assert.equal(
    shiftCategory(board, {
      dayIndex: 0,
      blockId: blockNamed("block_9"),
      direction: 1,
    }),
    board,
  );
  assert.equal(
    shiftCategory(board, { dayIndex: -1, blockId: inclineId, direction: -1 }),
    board,
  );
  const earlier = shiftCategory(board, {
    dayIndex: 0,
    blockId: inclineId,
    direction: -1,
  });
  assert.deepEqual(blockIds(earlier, 0), [
    `${incline}:3`,
    `${flat}:3`,
    `${squat}:3`,
  ]);
  const later = shiftCategory(board, {
    dayIndex: 0,
    blockId: inclineId,
    direction: 1,
  });
  assert.deepEqual(blockIds(later, 0), [
    `${flat}:3`,
    `${squat}:3`,
    `${incline}:3`,
  ]);
});

void test("sets step by one inside 2 through 10 and stay put past either end", () => {
  let board = addCategory(program, emptyBoard(program, 3), {
    dayIndex: 0,
    categoryId: flat,
  });
  const flatId = onlyId(board, 0, flat);
  board = stepSets(board, { dayIndex: 0, blockId: flatId, direction: -1 });
  assert.deepEqual(blockIds(board, 0), [`${flat}:2`]);
  assert.equal(
    stepSets(board, { dayIndex: 0, blockId: flatId, direction: -1 }),
    board,
  );
  for (let sets = 2; sets < 10; sets += 1) {
    board = stepSets(board, { dayIndex: 0, blockId: flatId, direction: 1 });
  }
  assert.deepEqual(blockIds(board, 0), [`${flat}:10`]);
  assert.equal(
    stepSets(board, { dayIndex: 0, blockId: flatId, direction: 1 }),
    board,
  );
  assert.equal(
    stepSets(board, {
      dayIndex: 0,
      blockId: blockNamed("block_9"),
      direction: -1,
    }),
    board,
  );
  assert.equal(
    stepSets(board, { dayIndex: 8, blockId: flatId, direction: -1 }),
    board,
  );
});

void test("editing one repeated block leaves the other block's reps and sets", () => {
  let board = addCategory(program, emptyBoard(program, 3), {
    dayIndex: 0,
    categoryId: flat,
  });
  board = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  const first = present(board.days[0]?.blocks[0], "blocks");
  const second = present(board.days[0]?.blocks[1], "blocks");
  assert.equal(
    setBlockReps(board, { dayIndex: 0, blockId: second.id, reps: [6, 10] }),
    board,
  );
  const widened = setBlockReps(board, {
    dayIndex: 0,
    blockId: second.id,
    reps: [8, 12],
  });
  assertRepeatedReps(widened, [6, 10], [8, 12]);
  assert.equal(
    setBlockReps(widened, {
      dayIndex: 0,
      blockId: blockNamed("block_9"),
      reps: [4, 6],
    }),
    widened,
  );
  const stepped = stepSets(widened, {
    dayIndex: 0,
    blockId: second.id,
    direction: 1,
  });
  assertRepeatedSets(stepped, 3, 4);
  const shifted = shiftCategory(stepped, {
    dayIndex: 0,
    blockId: second.id,
    direction: -1,
  });
  assertShiftedPair(shifted, first.id, second.id);
  const removed = removeCategory(shifted, { dayIndex: 0, blockId: second.id });
  assert.deepEqual(
    removed.days[0]?.blocks.map((block) => ({
      id: block.id,
      sets: block.sets,
      reps: [...block.reps],
    })),
    [{ id: first.id, sets: 3, reps: [6, 10] }],
  );
});

void test("rep text keeps integers from 1 through 99 when the low end is first", () => {
  assert.deepEqual(repRangeFromText("6", "10"), [6, 10]);
  assert.deepEqual(repRangeFromText(" 8 ", "8"), [8, 8]);
  assert.deepEqual(repRangeFromText("1", "99"), [1, 99]);
  assert.equal(repRangeFromText("", "10"), null);
  assert.equal(repRangeFromText("0", "10"), null);
  assert.equal(repRangeFromText("6", "100"), null);
  assert.equal(repRangeFromText("10", "6"), null);
  assert.deepEqual(repRangeFromText("01", "8"), [1, 8]);
});

void test("a week is a board when days, known categories, distinct block ids, sets, and reps hold", () => {
  const good = bareWeek(3, (index) =>
    index === 0
      ? [
          placedBlock(flat, 2, "block_1", [6, 8]),
          placedBlock(incline, 10, "block_2"),
        ]
      : [],
  );
  const board = boardFromWeek(program, good);
  assert.ok(board);
  assert.deepEqual(boardWeek(board), good);
  const edges = bareWeek(3, (index) =>
    index === 0 ? [placedBlock(flat, 2, "block_1", [1, 99])] : [],
  );
  assert.ok(boardFromWeek(program, edges));
  const tied = bareWeek(3, (index) =>
    index === 0 ? [placedBlock(flat, 2, "block_1", [8, 8])] : [],
  );
  assert.ok(boardFromWeek(program, tied));
  const high = bareWeek(3, (index) =>
    index === 0 ? [placedBlock(flat, 2, "block_1", [1, 100])] : [],
  );
  assert.equal(boardFromWeek(program, high), null);
  const repeated = bareWeek(3, (index) =>
    index === 0
      ? [
          placedBlock(flat, 3, "block_1", [6, 8]),
          placedBlock(flat, 4, "block_2", [8, 12]),
        ]
      : [],
  );
  const repeatedBoard = boardFromWeek(program, repeated);
  assert.ok(repeatedBoard);
  assert.deepEqual(boardWeek(repeatedBoard), repeated);
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [placedBlock(flat, 1, "block_1")]),
    ),
    null,
  );
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [placedBlock(flat, 11, "block_1")]),
    ),
    null,
  );
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [placedBlock(flat, 2.5, "block_1")]),
    ),
    null,
  );
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [
        placedBlock(flat, 3, "block_1"),
        placedBlock(incline, 4, "block_1"),
      ]),
    ),
    null,
  );
  assert.equal(boardFromWeek(program, weekWithId(good, "block_0")), null);
  assert.equal(boardFromWeek(program, weekWithId(good, "nope")), null);
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [placedBlock(flat, 3, "block_1", [0, 10])]),
    ),
    null,
  );
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [placedBlock(flat, 3, "block_1", [1, 100])]),
    ),
    null,
  );
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [placedBlock(flat, 3, "block_1", [10, 6])]),
    ),
    null,
  );
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [placedBlock(flat, 3, "block_1", [6.5, 10])]),
    ),
    null,
  );
  assert.equal(
    boardFromWeek(
      program,
      bareWeek(3, () => [placedBlock(brand("missing_category"), 3, "block_1")]),
    ),
    null,
  );
  const labeled = bareWeek(3, () => []);
  const renamed = {
    ...labeled,
    days: labeled.days.map((day, index) =>
      index === 0 ? { ...day, label: "別的" } : day,
    ),
  };
  assert.equal(boardFromWeek(program, renamed), null);
  const swapped = bareWeek(3, () => []);
  const reordered = {
    ...swapped,
    days: [swapped.days[1], swapped.days[0], swapped.days[2]].flatMap((day) =>
      day ? [day] : [],
    ),
  };
  assert.equal(boardFromWeek(program, reordered), null);
  const empty = boardFromWeek(
    program,
    bareWeek(3, () => []),
  );
  assert.ok(empty);
  assert.equal(boardWeek(empty), null);
});
