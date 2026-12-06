import { programSource } from "../data/program";
import {
  loadProgram,
  slot,
  week as catalogWeek,
  weekIdForDayCount,
  type CategoryId,
  type Day,
  type DayCount,
  type Program,
  type Slot,
  type SlotId,
  type Week,
} from "./program";

export const MANUAL_SETS = { start: 3, min: 2, max: 10 } as const;

export type ManualBoard = {
  readonly dayCount: DayCount;
  readonly days: readonly Day[];
};

const slotCategory = new Map<string, CategoryId>();

function remember(program: Program): void {
  for (const item of program.slots) {
    if (!slotCategory.has(item.id)) slotCategory.set(item.id, item.categoryId);
  }
}

remember(loadProgram(programSource));

function categoryOf(slotId: SlotId): CategoryId | null {
  return slotCategory.get(slotId) ?? null;
}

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

function soleSlot(program: Program, categoryId: CategoryId): Slot | null {
  const matches = program.slots.filter((item) => item.categoryId === categoryId);
  if (matches.length !== 1) return null;
  return matches[0] ?? null;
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
    blocks: day.blocks.map((block) => ({ slotId: block.slotId, sets: block.sets })),
  }));
}

export function emptyBoard(program: Program, dayCount: DayCount): ManualBoard {
  remember(program);
  const catalog = catalogWeek(program, { weekId: weekIdForDayCount(dayCount) });
  return {
    dayCount,
    days: catalog.days.map((day) => ({ id: day.id, label: day.label, blocks: [] })),
  };
}

export function boardFromWeek(program: Program, source: Week): ManualBoard | null {
  remember(program);
  const catalog = catalogWeek(program, { weekId: source.id });
  if (catalog.dayCount !== source.dayCount || catalog.days.length !== source.days.length) return null;
  for (let index = 0; index < source.days.length; index += 1) {
    const day = source.days[index];
    const model = catalog.days[index];
    if (!day || !model || day.id !== model.id || day.label !== model.label) return null;
    const seen = new Set<string>();
    for (const block of day.blocks) {
      const programSlot = slot(program, { slotId: block.slotId });
      if (!programSlot || !soleSlot(program, programSlot.categoryId)) return null;
      if (seen.has(programSlot.categoryId)) return null;
      seen.add(programSlot.categoryId);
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
  remember(program);
  const day = dayAt(board, input.dayIndex);
  const only = soleSlot(program, input.categoryId);
  if (!day || !only) return board;
  if (day.blocks.some((block) => categoryOf(block.slotId) === input.categoryId)) return board;
  return replaceDay(board, input.dayIndex, {
    id: day.id,
    label: day.label,
    blocks: [...day.blocks, { slotId: only.id, sets: MANUAL_SETS.start }],
  });
}

export function removeCategory(
  board: ManualBoard,
  input: { dayIndex: number; categoryId: CategoryId },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const blocks = day.blocks.filter((block) => categoryOf(block.slotId) !== input.categoryId);
  if (blocks.length === day.blocks.length) return board;
  return replaceDay(board, input.dayIndex, { id: day.id, label: day.label, blocks });
}

export function shiftCategory(
  board: ManualBoard,
  input: { dayIndex: number; categoryId: CategoryId; direction: -1 | 1 },
): ManualBoard {
  const day = dayAt(board, input.dayIndex);
  if (!day) return board;
  const index = day.blocks.findIndex((block) => categoryOf(block.slotId) === input.categoryId);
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
  const index = day.blocks.findIndex((block) => categoryOf(block.slotId) === input.categoryId);
  const block = day.blocks[index];
  if (!block) return board;
  const sets = block.sets + input.direction;
  if (sets < MANUAL_SETS.min || sets > MANUAL_SETS.max) return board;
  const blocks = day.blocks.map((item, itemIndex) => (itemIndex === index ? { slotId: item.slotId, sets } : item));
  return replaceDay(board, input.dayIndex, { id: day.id, label: day.label, blocks });
}
