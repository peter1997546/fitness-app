import { designProgram, maintainBuckets, makeBrief } from "./design";
import {
  day,
  dayCountForWeek,
  isCategoryId,
  isDayId,
  isMovementId,
  isSlotId,
  isVisitId,
  isWeekId,
  slot,
  type Block,
  type CategoryId,
  type Day,
  type DayId,
  type Program,
  type SlotId,
  type Week,
  type WeekId,
} from "./program";
import {
  initialState,
  type AppState,
  type Movement,
  type Plan,
  type SetRow,
  type Visit,
  type VisitSlot,
} from "./session";

export function toSnapshot(state: AppState) {
  return {
    version: 2 as const,
    plan: snapshotPlan(state.plan),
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
  if (!isRecord(input)) return initialState(program);
  if (input.version === 1) return parseVersion1(input, program);
  if (input.version !== 2) return initialState(program);
  const movements = parseMovements(input.movements, program);
  const plan = parsePlan(input.plan, program);
  return { plan, movements, visits: parseVisits(input.visits, program, movements, plan) };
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

function parseVisits(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: Plan | null,
): Visit[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const visits: Visit[] = [];
  for (const item of value) {
    const visit = parseVisit(item, program, movements, plan);
    if (!visit || seen.has(visit.id)) continue;
    seen.add(visit.id);
    visits.push(visit);
  }
  return visits;
}

function parseVisit(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: Plan | null,
): Visit | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const weekId = value.weekId;
  const dayId = value.dayId;
  const trainingDate = value.trainingDate;
  const updatedAt = value.updatedAt;
  if (typeof id !== "string" || !isVisitId(id)) return null;
  if (typeof weekId !== "string" || !isWeekId(weekId)) return null;
  if (typeof dayId !== "string" || !isDayId(dayId)) return null;
  const dayPlan = dayForVisit(program, plan, weekId, dayId);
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

function snapshotPlan(plan: Plan | null) {
  if (!plan) return null;
  return {
    dayCount: plan.brief.dayCount,
    recovery: plan.brief.recovery,
    priority: [...plan.brief.priority],
    maintain: [...maintainBuckets(plan.brief)],
    week: {
      id: plan.week.id,
      dayCount: plan.week.dayCount,
      days: plan.week.days.map((dayPlan) => ({
        id: dayPlan.id,
        label: dayPlan.label,
        blocks: dayPlan.blocks.map((block) => ({ slotId: block.slotId, sets: block.sets })),
      })),
    },
  };
}

function parseVersion1(input: Record<string, unknown>, program: Program): AppState {
  const weekText = input.weekId;
  const weekId = typeof weekText === "string" && isWeekId(weekText) ? weekText : "four_day";
  const plan = planForSavedWeek(weekId);
  const movements = parseMovements(input.movements, program);
  return { plan, movements, visits: parseVisits(input.visits, program, movements, plan) };
}

function planForSavedWeek(weekId: WeekId): Plan | null {
  const dayCount = dayCountForWeek(weekId);
  const made = makeBrief({
    dayCount,
    recovery: dayCount === 5 || dayCount === 6 ? "good" : "ordinary",
    priority: ["lats", "side_delts"],
    maintain: ["calves"],
  });
  if (!made.ok) return null;
  const designed = designProgram(made.brief);
  if (!designed.ok) return null;
  return { brief: made.brief, week: designed.week };
}

function parsePlan(value: unknown, program: Program): Plan | null {
  if (!isRecord(value)) return null;
  if (typeof value.dayCount !== "number" || typeof value.recovery !== "string") return null;
  const priority = stringList(value.priority);
  const maintain = stringList(value.maintain);
  if (!priority || !maintain) return null;
  const made = makeBrief({
    dayCount: value.dayCount,
    recovery: value.recovery,
    priority,
    maintain,
  });
  if (!made.ok) return null;
  const week = parseStoredWeek(value.week, program);
  if (!week || week.dayCount !== made.brief.dayCount) return null;
  return { brief: made.brief, week };
}

function stringList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") return null;
    items.push(item);
  }
  return items;
}

function parseStoredWeek(value: unknown, program: Program): Week | null {
  if (!isRecord(value)) return null;
  const days = parseStoredDays(value.days, program);
  if (!days) return null;
  if (value.id === "three_day" && value.dayCount === 3 && days.length === 3) {
    return { id: "three_day", dayCount: 3, days };
  }
  if (value.id === "four_day" && value.dayCount === 4 && days.length === 4) {
    return { id: "four_day", dayCount: 4, days };
  }
  if (value.id === "five_day" && value.dayCount === 5 && days.length === 5) {
    return { id: "five_day", dayCount: 5, days };
  }
  if (value.id === "six_day" && value.dayCount === 6 && days.length === 6) {
    return { id: "six_day", dayCount: 6, days };
  }
  return null;
}

function parseStoredDays(value: unknown, program: Program): Day[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const days: Day[] = [];
  for (const item of value) {
    const parsed = parseStoredDay(item, program);
    if (!parsed || seen.has(parsed.id)) return null;
    seen.add(parsed.id);
    days.push(parsed);
  }
  return days;
}

function parseStoredDay(value: unknown, program: Program): Day | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const label = value.label;
  if (typeof id !== "string" || !isDayId(id)) return null;
  if (typeof label !== "string" || label.length === 0) return null;
  const blocks = parseStoredBlocks(value.blocks, program);
  if (!blocks) return null;
  return { id, label, blocks };
}

function parseStoredBlocks(value: unknown, program: Program): Block[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const blocks: Block[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    const slotId = item.slotId;
    const sets = item.sets;
    if (typeof slotId !== "string" || !isSlotId(slotId) || !slot(program, { slotId })) return null;
    if (typeof sets !== "number" || !Number.isInteger(sets) || sets < 1) return null;
    if (seen.has(slotId)) return null;
    seen.add(slotId);
    blocks.push({ slotId, sets });
  }
  return blocks;
}

function dayForVisit(program: Program, plan: Plan | null, weekId: WeekId, dayId: DayId): Day | null {
  if (plan?.week.id === weekId) {
    const planned = plan.week.days.find((item) => item.id === dayId);
    if (planned) return planned;
  }
  return day(program, { weekId, dayId });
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
