import {
  category,
  week as catalogWeek,
  weekIdForDayCount,
  type CategoryId,
  type Day,
  type DayCount,
  type Program,
  type Week,
} from "./program";

export const MANUAL_SETS = { start: 3, min: 2, max: 10 } as const;

export type ManualBoard = {
  readonly dayCount: DayCount;
  readonly days: readonly Day[];
};

function dayAt(board: ManualBoard, dayIndex: number): Day | null {
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex >= board.days.length) return null;
  return board.days[dayIndex] ?? null;
}

function replaceDay(board: ManualBoard, dayIndex: number, day: Day): ManualBoard {
  return {
    dayCount: board.dayCount,
    days: board.days.map((item, index) => (index === dayIndex ? day : item)),
  };
}

function weekFromDays(dayCount: DayCount, days: readonly Day[]): Week | null {
  if (days.length !== dayCount) return null;
  if (dayCount === 3) return { id: "three_day", dayCount, days };
  if (dayCount === 4) return { id: "four_day", dayCount, days };
  if (dayCount === 5) return { id: "five_day", dayCount, days };
  if (dayCount === 6) return { id: "six_day", dayCount, days };
  const unreachable: never = dayCount;
  throw new Error(unreachable);
}

function copyDays(days: readonly Day[]): Day[] {
  return days.map((day) => ({
    id: day.id,
    label: day.label,
    blocks: day.blocks.map((block) => ({ categoryId: block.categoryId, sets: block.sets })),
  }));
}

export function emptyBoard(program: Program, dayCount: DayCount): ManualBoard {
  const catalog = catalogWeek(program, { weekId: weekIdForDayCount(dayCount) });
  return {
    dayCount,
    days: catalog.days.map((day) => ({ id: day.id, label: day.label, blocks: [] })),
  };
}

export function boardFromWeek(program: Program, source: Week): ManualBoard | null {
  const catalog = catalogWeek(program, { weekId: source.id });
  if (catalog.dayCount !== source.dayCount || catalog.days.length !== source.days.length) return null;
  for (let index = 0; index < source.days.length; index += 1) {
    const day = source.days[index];
    const model = catalog.days[index];
    if (!day || !model || day.id !== model.id || day.label !== model.label) return null;
    const seen = new Set<string>();
    for (const block of day.blocks) {
      if (!category(program, { categoryId: block.categoryId })) return null;
      if (seen.has(block.categoryId)) return null;
      seen.add(block.categoryId);
      if (!Number.isInteger(block.sets) || block.sets < MANUAL_SETS.min || block.sets > MANUAL_SETS.max) return null;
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
  if (!day || !category(program, { categoryId: input.categoryId })) return board;
  if (day.blocks.some((block) => block.categoryId === input.categoryId)) return board;
  return replaceDay(board, input.dayIndex, {
    id: day.id,
    label: day.label,
    blocks: [...day.blocks, { categoryId: input.categoryId, sets: MANUAL_SETS.start }],
  });
}

export function removeCategory(
  board: ManualBoard,
  input: { dayIndex: number; categoryId: CategoryId },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const blocks = day.blocks.filter((block) => block.categoryId !== input.categoryId);
  if (blocks.length === day.blocks.length) return board;
  return replaceDay(board, input.dayIndex, { id: day.id, label: day.label, blocks });
}

export function shiftCategory(
  board: ManualBoard,
  input: { dayIndex: number; categoryId: CategoryId; direction: -1 | 1 },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const index = day.blocks.findIndex((block) => block.categoryId === input.categoryId);
  const next = index + input.direction;
  if (index < 0 || next < 0 || next >= day.blocks.length) return board;
  const blocks = [...day.blocks];
  const current = blocks[index];
  const neighbor = blocks[next];
  if (!current || !neighbor) return board;
  blocks[index] = neighbor;
  blocks[next] = current;
  return replaceDay(board, input.dayIndex, { id: day.id, label: day.label, blocks });
}

export function stepSets(
  board: ManualBoard,
  input: { dayIndex: number; categoryId: CategoryId; direction: -1 | 1 },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const index = day.blocks.findIndex((block) => block.categoryId === input.categoryId);
  const block = day.blocks[index];
  if (!block) return board;
  const sets = block.sets + input.direction;
  if (sets < MANUAL_SETS.min || sets > MANUAL_SETS.max) return board;
  const blocks = day.blocks.map((item, itemIndex) =>
    itemIndex === index ? { categoryId: item.categoryId, sets } : item,
  );
  return replaceDay(board, input.dayIndex, { id: day.id, label: day.label, blocks });
}
