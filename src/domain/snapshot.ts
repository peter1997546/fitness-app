import { initialState, type AppState, type Movement, type SetRow, type Visit, type VisitSlot } from "./session";
import {
  day,
  isCategoryId,
  isDayId,
  isMovementId,
  isVisitId,
  isWeekId,
  slot,
  type CategoryId,
  type Day,
  type Program,
  type SlotId,
  type WeekId,
} from "./program";

export function toSnapshot(state: AppState): {
  version: 1;
  weekId: WeekId;
  movements: readonly Movement[];
  visits: readonly Visit[];
} {
  return {
    version: 1,
    weekId: state.weekId,
    movements: state.movements.map((movement) => ({
      id: movement.id,
      categoryId: movement.categoryId,
      name: movement.name,
      bias: movement.bias,
    })),
    visits: state.visits.map((visit) => ({
      id: visit.id,
      weekId: visit.weekId,
      dayId: visit.dayId,
      trainingDate: visit.trainingDate,
      updatedAt: visit.updatedAt,
      slots: visit.slots.map((log) => ({
        slotId: log.slotId,
        movementId: log.movementId,
        rows: log.rows.map((row) => ({ weight: row.weight, reps: row.reps })),
      })),
    })),
  };
}

export function parseSnapshot(input: unknown, program: Program): AppState {
  if (!isRecord(input) || input.version !== 1) return initialState(program);
  const weekText = input.weekId;
  const weekId = typeof weekText === "string" && isWeekId(weekText) ? weekText : "four_day";
  const movements = parseMovements(input.movements, program);
  return { weekId, movements, visits: parseVisits(input.visits, program, movements) };
}

function parseMovements(value: unknown, program: Program): Movement[] {
  if (!Array.isArray(value)) {
    return program.seedMovements.map((movement) => ({
      id: movement.id,
      categoryId: movement.categoryId,
      name: movement.name,
      bias: movement.bias,
    }));
  }
  const seen = new Set<string>();
  const movements: Movement[] = [];
  for (const item of value) {
    const movement = parseMovement(item, program);
    if (!movement || seen.has(movement.id)) continue;
    seen.add(movement.id);
    movements.push(movement);
  }
  return movements;
}

function parseMovement(value: unknown, program: Program): Movement | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const categoryId = value.categoryId;
  const name = value.name;
  const bias = value.bias;
  if (typeof id !== "string" || !isMovementId(id)) return null;
  if (typeof categoryId !== "string" || !isCategoryId(categoryId)) return null;
  if (!program.categories.some((item) => item.id === categoryId)) return null;
  if (typeof name !== "string" || name.trim().length === 0 || name.length > 40) return null;
  if (bias !== "match" && bias !== "shifted") return null;
  return { id, categoryId, name, bias };
}

function parseVisits(value: unknown, program: Program, movements: readonly Movement[]): Visit[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const visits: Visit[] = [];
  for (const item of value) {
    const visit = parseVisit(item, program, movements);
    if (!visit || seen.has(visit.id)) continue;
    seen.add(visit.id);
    visits.push(visit);
  }
  return visits;
}

function parseVisit(value: unknown, program: Program, movements: readonly Movement[]): Visit | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const weekId = value.weekId;
  const dayId = value.dayId;
  const trainingDate = value.trainingDate;
  const updatedAt = value.updatedAt;
  if (typeof id !== "string" || !isVisitId(id)) return null;
  if (typeof weekId !== "string" || !isWeekId(weekId)) return null;
  if (typeof dayId !== "string" || !isDayId(dayId)) return null;
  const dayPlan = day(program, { weekId, dayId });
  if (!dayPlan) return null;
  if (typeof trainingDate !== "string" || !isTrainingDate(trainingDate)) return null;
  if (typeof updatedAt !== "string") return null;
  return {
    id,
    weekId,
    dayId,
    trainingDate,
    updatedAt,
    slots: repairSlots(value.slots, dayPlan, program, movements),
  };
}

function repairSlots(
  value: unknown,
  dayPlan: Day,
  program: Program,
  movements: readonly Movement[],
): VisitSlot[] {
  const rawSlots = Array.isArray(value) ? value : [];
  return dayPlan.blocks.map((block) =>
    repairSlot(findRawSlot(rawSlots, block.slotId), block.slotId, block.sets, program, movements),
  );
}

function findRawSlot(rawSlots: readonly unknown[], slotId: SlotId): Record<string, unknown> | undefined {
  for (const item of rawSlots) {
    if (isRecord(item) && item.slotId === slotId) return item;
  }
  return undefined;
}

function repairSlot(
  raw: Record<string, unknown> | undefined,
  slotId: SlotId,
  sets: number,
  program: Program,
  movements: readonly Movement[],
): VisitSlot {
  const blank = blankSlot(slotId, sets);
  if (!raw) return blank;
  const programSlot = slot(program, { slotId });
  const movement = programSlot ? movementOnSlot(raw.movementId, programSlot.categoryId, movements) : null;
  if (!movement) return blank;
  return { slotId, movementId: movement.id, rows: repairRows(raw.rows, sets) };
}

function movementOnSlot(
  value: unknown,
  categoryId: CategoryId,
  movements: readonly Movement[],
): Movement | null {
  if (typeof value !== "string" || !isMovementId(value)) return null;
  const found = movements.find((item) => item.id === value);
  if (!found || found.categoryId !== categoryId) return null;
  return found;
}

function repairRows(value: unknown, sets: number): SetRow[] {
  const list = Array.isArray(value) ? value : [];
  const rows: SetRow[] = [];
  for (let index = 0; index < sets; index += 1) {
    const item = list[index];
    if (!isRecord(item)) {
      rows.push({ weight: "", reps: "" });
      continue;
    }
    rows.push({
      weight: typeof item.weight === "string" ? item.weight : "",
      reps: typeof item.reps === "string" ? item.reps : "",
    });
  }
  return rows;
}

function blankSlot(slotId: SlotId, sets: number): VisitSlot {
  const rows: SetRow[] = [];
  for (let index = 0; index < sets; index += 1) rows.push({ weight: "", reps: "" });
  return { slotId, movementId: null, rows };
}

function isTrainingDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const dayOfMonth = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, dayOfMonth));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === dayOfMonth;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
