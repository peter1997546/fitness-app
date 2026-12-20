import {
  category,
  isBlockId,
  nextBlockId,
  week as catalogWeek,
  weekIdForDayCount,
  type BlockId,
  type CategoryId,
  type Day,
  type DayCount,
  type Program,
  type Range,
  type Week,
} from "./program";

export const MANUAL_SETS = { start: 3, min: 2, max: 10 } as const;

export type ManualBoard = {
  readonly dayCount: DayCount;
  readonly days: readonly Day[];
};

const REP_END = /^\d+$/;

function dayAt(board: ManualBoard, dayIndex: number): Day | null {
  if (
    !Number.isInteger(dayIndex) ||
    dayIndex < 0 ||
    dayIndex >= board.days.length
  )
    return null;
  return board.days[dayIndex] ?? null;
}

function replaceDay(
  board: ManualBoard,
  dayIndex: number,
  day: Day,
): ManualBoard {
  return {
    dayCount: board.dayCount,
    days: board.days.map((item, index) => (index === dayIndex ? day : item)),
  };
}

function weekFromDays(dayCount: DayCount, days: readonly Day[]): Week | null {
  if (days.length !== dayCount) return null;
  switch (dayCount) {
    case 3:
      return { id: "three_day", dayCount, days };
    case 4:
      return { id: "four_day", dayCount, days };
    case 5:
      return { id: "five_day", dayCount, days };
    case 6:
      return { id: "six_day", dayCount, days };
    default: {
      const unreachable: never = dayCount;
      throw new Error(unreachable);
    }
  }
}

function copyRange(range: Range): Range {
  return [range[0], range[1]];
}

function copyDays(days: readonly Day[]): Day[] {
  return days.map((day) => ({
    id: day.id,
    label: day.label,
    blocks: day.blocks.map((block) => ({
      id: block.id,
      categoryId: block.categoryId,
      sets: block.sets,
      reps: copyRange(block.reps),
    })),
  }));
}

function blockIdsOn(board: ManualBoard): string[] {
  const ids: string[] = [];
  for (const day of board.days) {
    for (const block of day.blocks) ids.push(block.id);
  }
  return ids;
}

function manualReps(reps: Range): boolean {
  const low = reps[0];
  const high = reps[1];
  return (
    Number.isInteger(low) &&
    Number.isInteger(high) &&
    low >= 1 &&
    high <= 99 &&
    low <= high
  );
}

export function repRangeFromText(low: string, high: string): Range | null {
  const left = repEnd(low);
  const right = repEnd(high);
  if (left === null || right === null || left > right) return null;
  const range: Range = [left, right];
  return range;
}

function repEnd(text: string): number | null {
  const trimmed = text.trim();
  if (!REP_END.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 1 || value > 99) return null;
  return value;
}

export function emptyBoard(program: Program, dayCount: DayCount): ManualBoard {
  const catalog = catalogWeek(program, { weekId: weekIdForDayCount(dayCount) });
  return {
    dayCount,
    days: catalog.days.map((day) => ({
      id: day.id,
      label: day.label,
      blocks: [],
    })),
  };
}

function catalogMatchesWeek(catalog: Week, source: Week): boolean {
  return (
    catalog.dayCount === source.dayCount &&
    catalog.days.length === source.days.length
  );
}

function dayMatchesModel(
  day: Week["days"][number] | undefined,
  model: Week["days"][number] | undefined,
): day is Week["days"][number] {
  if (!day || !model) return false;
  return day.id === model.id && day.label === model.label;
}

function validManualSets(sets: number): boolean {
  return (
    Number.isInteger(sets) && sets >= MANUAL_SETS.min && sets <= MANUAL_SETS.max
  );
}

function boardBlockOk(
  program: Program,
  block: Week["days"][number]["blocks"][number],
  seenIds: Set<string>,
): boolean {
  if (!category(program, { categoryId: block.categoryId })) return false;
  if (!isBlockId(block.id) || seenIds.has(block.id)) return false;
  seenIds.add(block.id);
  if (!validManualSets(block.sets)) return false;
  return manualReps(block.reps);
}

export function boardFromWeek(
  program: Program,
  source: Week,
): ManualBoard | null {
  const catalog = catalogWeek(program, { weekId: source.id });
  if (!catalogMatchesWeek(catalog, source)) return null;
  const seenIds = new Set<string>();
  for (let index = 0; index < source.days.length; index += 1) {
    const day = source.days[index];
    if (!dayMatchesModel(day, catalog.days[index])) return null;
    for (const block of day.blocks) {
      if (!boardBlockOk(program, block, seenIds)) return null;
    }
  }
  return { dayCount: source.dayCount, days: copyDays(source.days) };
}

export function boardWeek(board: ManualBoard): Week | null {
  if (board.days.every((day) => day.blocks.length === 0)) return null;
  return weekFromDays(board.dayCount, board.days);
}

export function addCategory(
  program: Program,
  board: ManualBoard,
  input: { dayIndex: number; categoryId: CategoryId },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  const found = day
    ? category(program, { categoryId: input.categoryId })
    : null;
  if (!day || !found) return board;
  const id = nextBlockId(blockIdsOn(board));
  return replaceDay(board, input.dayIndex, {
    id: day.id,
    label: day.label,
    blocks: [
      ...day.blocks,
      {
        id,
        categoryId: input.categoryId,
        sets: MANUAL_SETS.start,
        reps: copyRange(found.reps),
      },
    ],
  });
}

export function removeCategory(
  board: ManualBoard,
  input: { dayIndex: number; blockId: BlockId },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const blocks = day.blocks.filter((block) => block.id !== input.blockId);
  if (blocks.length === day.blocks.length) return board;
  return replaceDay(board, input.dayIndex, {
    id: day.id,
    label: day.label,
    blocks,
  });
}

export function shiftCategory(
  board: ManualBoard,
  input: { dayIndex: number; blockId: BlockId; direction: -1 | 1 },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const index = day.blocks.findIndex((block) => block.id === input.blockId);
  const next = index + input.direction;
  if (index < 0 || next < 0 || next >= day.blocks.length) return board;
  const blocks = [...day.blocks];
  const current = blocks[index];
  const neighbor = blocks[next];
  if (!current || !neighbor) return board;
  blocks[index] = neighbor;
  blocks[next] = current;
  return replaceDay(board, input.dayIndex, {
    id: day.id,
    label: day.label,
    blocks,
  });
}

export function stepSets(
  board: ManualBoard,
  input: { dayIndex: number; blockId: BlockId; direction: -1 | 1 },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const index = day.blocks.findIndex((block) => block.id === input.blockId);
  const block = day.blocks[index];
  if (!block) return board;
  const sets = block.sets + input.direction;
  if (sets < MANUAL_SETS.min || sets > MANUAL_SETS.max) return board;
  const blocks = day.blocks.map((item, itemIndex) =>
    itemIndex === index ? { ...item, sets } : item,
  );
  return replaceDay(board, input.dayIndex, {
    id: day.id,
    label: day.label,
    blocks,
  });
}

export function setBlockReps(
  board: ManualBoard,
  input: { dayIndex: number; blockId: BlockId; reps: Range },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const index = day.blocks.findIndex((block) => block.id === input.blockId);
  const block = day.blocks[index];
  if (!block) return board;
  if (block.reps[0] === input.reps[0] && block.reps[1] === input.reps[1])
    return board;
  const reps = copyRange(input.reps);
  const blocks = day.blocks.map((item, itemIndex) =>
    itemIndex === index ? { ...item, reps } : item,
  );
  return replaceDay(board, input.dayIndex, {
    id: day.id,
    label: day.label,
    blocks,
  });
}
