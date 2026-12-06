import {
  addCategory,
  boardFromWeek,
  boardWeek,
  emptyBoard,
  removeCategory,
  shiftCategory,
  stepSets,
  type ManualBoard,
} from "../domain/placement";
import { slot, type Category, type CategoryId, type DayCount, type Program, type Week } from "../domain/program";
import { catalogRegions, categoriesIn, type CatalogRegion, type RegionId } from "./catalog";

export type ManualStep =
  | { kind: "days"; dayCount: DayCount | null; board: ManualBoard | null }
  | { kind: "board"; board: ManualBoard; dayIndex: number; fromDays: boolean }
  | { kind: "region"; board: ManualBoard; dayIndex: number; fromDays: boolean }
  | { kind: "category"; board: ManualBoard; dayIndex: number; fromDays: boolean; regionId: RegionId }
  | { kind: "review"; board: ManualBoard; week: Week; fromDays: boolean };

export function openManual(program: Program, seed: Week | null): ManualStep {
  if (seed) {
    const board = boardFromWeek(program, seed);
    if (board) return { kind: "board", board, dayIndex: 0, fromDays: false };
  }
  return { kind: "days", dayCount: null, board: null };
}

export function chooseDayCount(step: ManualStep, dayCount: DayCount): ManualStep {
  if (step.kind !== "days" || step.dayCount === dayCount) return step;
  return { ...step, dayCount };
}

export function selectDay(step: ManualStep, dayIndex: number): ManualStep {
  if (step.kind !== "board") return step;
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex >= step.board.days.length) return step;
  if (dayIndex === step.dayIndex) return step;
  return { ...step, dayIndex };
}

export function changeDays(step: ManualStep): ManualStep {
  if (step.kind !== "board") return step;
  return { kind: "days", dayCount: step.board.dayCount, board: step.board };
}

export function openRegions(step: ManualStep): ManualStep {
  if (step.kind !== "board") return step;
  return { kind: "region", board: step.board, dayIndex: step.dayIndex, fromDays: step.fromDays };
}

export function openCategories(program: Program, step: ManualStep, regionId: RegionId): ManualStep {
  if (step.kind !== "region") return step;
  if (!offeredRegions(program, step.board, step.dayIndex).some((region) => region.id === regionId)) return step;
  return {
    kind: "category",
    board: step.board,
    dayIndex: step.dayIndex,
    fromDays: step.fromDays,
    regionId,
  };
}

export function placeCategory(program: Program, step: ManualStep, categoryId: CategoryId): ManualStep {
  if (step.kind !== "category") return step;
  const offered = offeredCategories(program, step.board, step.dayIndex, step.regionId);
  if (!offered.some((category) => category.id === categoryId)) return step;
  const board = addCategory(program, step.board, { dayIndex: step.dayIndex, categoryId });
  if (board === step.board) return step;
  return { ...step, board };
}

export function adjustSets(step: ManualStep, categoryId: CategoryId, direction: -1 | 1): ManualStep {
  if (step.kind !== "board") return step;
  const board = stepSets(step.board, { dayIndex: step.dayIndex, categoryId, direction });
  if (board === step.board) return step;
  return { ...step, board };
}

export function moveCategory(step: ManualStep, categoryId: CategoryId, direction: -1 | 1): ManualStep {
  if (step.kind !== "board") return step;
  const board = shiftCategory(step.board, { dayIndex: step.dayIndex, categoryId, direction });
  if (board === step.board) return step;
  return { ...step, board };
}

export function dropCategory(step: ManualStep, categoryId: CategoryId): ManualStep {
  if (step.kind !== "board") return step;
  const board = removeCategory(step.board, { dayIndex: step.dayIndex, categoryId });
  if (board === step.board) return step;
  return { ...step, board };
}

export function showForward(step: ManualStep): boolean {
  if (step.kind === "days") return step.dayCount !== null;
  if (step.kind === "board") return boardWeek(step.board) !== null;
  return false;
}

export function forward(program: Program, step: ManualStep): ManualStep | null {
  if (step.kind === "days") {
    if (step.dayCount === null) return null;
    if (step.board && step.board.dayCount === step.dayCount) {
      return { kind: "board", board: step.board, dayIndex: 0, fromDays: true };
    }
    return { kind: "board", board: emptyBoard(program, step.dayCount), dayIndex: 0, fromDays: true };
  }
  if (step.kind === "board") {
    const week = boardWeek(step.board);
    if (!week) return null;
    return { kind: "review", board: step.board, week, fromDays: step.fromDays };
  }
  return null;
}

export function retreat(step: ManualStep): ManualStep | null {
  switch (step.kind) {
    case "review":
      return { kind: "board", board: step.board, dayIndex: 0, fromDays: step.fromDays };
    case "category":
      return { kind: "region", board: step.board, dayIndex: step.dayIndex, fromDays: step.fromDays };
    case "region":
      return { kind: "board", board: step.board, dayIndex: step.dayIndex, fromDays: step.fromDays };
    case "board":
      if (!step.fromDays) return null;
      return { kind: "days", dayCount: step.board.dayCount, board: step.board };
    case "days":
      if (!step.board) return null;
      return { kind: "board", board: step.board, dayIndex: 0, fromDays: true };
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

export function offeredRegions(
  program: Program,
  board: ManualBoard,
  dayIndex: number,
): readonly CatalogRegion[] {
  return catalogRegions(program.categories).filter(
    (region) => offeredCategories(program, board, dayIndex, region.id).length > 0,
  );
}

export function offeredCategories(
  program: Program,
  board: ManualBoard,
  dayIndex: number,
  regionId: RegionId,
): readonly Category[] {
  const placed = placedIds(program, board, dayIndex);
  return categoriesIn(program.categories, regionId).filter(
    (category) => !placed.has(category.id) && singleSlot(program, category.id),
  );
}

function placedIds(program: Program, board: ManualBoard, dayIndex: number): ReadonlySet<string> {
  const day = board.days[dayIndex];
  const ids = new Set<string>();
  if (!day) return ids;
  for (const block of day.blocks) {
    const programSlot = slot(program, { slotId: block.slotId });
    if (programSlot) ids.add(programSlot.categoryId);
  }
  return ids;
}

function singleSlot(program: Program, categoryId: CategoryId): boolean {
  let count = 0;
  for (const item of program.slots) {
    if (item.categoryId === categoryId) count += 1;
  }
  return count === 1;
}
