import { schedulableBuckets, type Brief, type SchedulableBucket } from "./design";
import { completedInRow, formatWeight, type PositionalSet } from "./entry";
import {
  isMovementId,
  isVisitId,
  slot,
  type Bias,
  type Block,
  type CategoryId,
  type Day,
  type DayId,
  type MovementId,
  type Program,
  type SlotId,
  type VisitId,
  type Week,
  type WeekId,
} from "./program";

export type SetRow = {
  readonly weight: string;
  readonly reps: string;
};

export type VisitSlot = {
  readonly slotId: SlotId;
  readonly movementId: MovementId | null;
  readonly rows: readonly SetRow[];
};

export type Visit = {
  readonly id: VisitId;
  readonly weekId: WeekId;
  readonly dayId: DayId;
  readonly trainingDate: string;
  readonly updatedAt: string;
  readonly slots: readonly VisitSlot[];
};

export type Movement = {
  readonly id: MovementId;
  readonly categoryId: CategoryId;
  readonly name: string;
  readonly bias: Bias;
};

export type Plan = {
  readonly brief: Brief;
  readonly week: Week;
};

export type AppState = {
  readonly plan: Plan | null;
  readonly movements: readonly Movement[];
  readonly visits: readonly Visit[];
};

export type OpenVisitResult =
  | { readonly ok: true; readonly state: AppState; readonly visitId: VisitId }
  | { readonly ok: false; readonly reason: "unknown_day" };

export type AddMovementResult =
  | { readonly ok: true; readonly state: AppState; readonly movementId: MovementId }
  | { readonly ok: false; readonly reason: "empty_name" | "name_too_long" | "unknown_category" };

export type RemoveMovementResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown" | "logged" };

type Recency = {
  readonly updatedAt: string;
  readonly visitIndex: number;
  readonly slotIndex: number;
};

export function initialState(program: Program): AppState {
  return {
    plan: null,
    movements: program.seedMovements.map((movement) => ({
      id: movement.id,
      categoryId: movement.categoryId,
      name: movement.name,
      bias: movement.bias,
    })),
    visits: [],
  };
}

export function adoptPlan(state: AppState, plan: Plan): AppState {
  if (state.plan && samePlan(state.plan, plan)) return state;
  return { ...state, plan };
}

export function findVisit(state: AppState, input: { dayId: DayId; today: string }): Visit | null {
  const weekId = state.plan?.week.id;
  if (!weekId) return null;
  let found: Visit | null = null;
  for (const visit of state.visits) {
    if (visit.weekId === weekId && visit.dayId === input.dayId && visit.trainingDate === input.today) {
      found = visit;
    }
  }
  return found;
}

export function openVisit(
  state: AppState,
  input: { dayId: DayId; today: string; now: string },
): OpenVisitResult {
  const dayPlan = state.plan ? dayOnPlan(state.plan, input.dayId) : null;
  if (!dayPlan || !state.plan) return { ok: false, reason: "unknown_day" };
  const existing = findVisit(state, { dayId: input.dayId, today: input.today });
  if (existing) return { ok: true, state, visitId: existing.id };
  const visit: Visit = {
    id: nextVisitId(state.visits),
    weekId: state.plan.week.id,
    dayId: input.dayId,
    trainingDate: input.today,
    updatedAt: input.now,
    slots: dayPlan.blocks.map((block) => ({
      slotId: block.slotId,
      movementId: null,
      rows: blankRows(block.sets),
    })),
  };
  return {
    ok: true,
    state: { ...state, visits: [...state.visits, visit] },
    visitId: visit.id,
  };
}

export function chooseMovement(
  program: Program,
  state: AppState,
  input: { visitId: VisitId; slotId: SlotId; movementId: MovementId },
): AppState {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return state;
  const programSlot = slot(program, { slotId: input.slotId });
  if (!programSlot || programSlot.categoryId !== movement.categoryId) return state;
  return replaceSlot(state, input.visitId, input.slotId, (visit, log) => {
    if (log.movementId === input.movementId) return log;
    const block = blockOnActivePlan(state, visit, input.slotId);
    if (!block) return log;
    const peak = peakBefore(state, { movementId: input.movementId, excludingVisitId: visit.id });
    return { slotId: log.slotId, movementId: input.movementId, rows: rowsFromPeak(block.sets, peak) };
  });
}

export function editSet(
  state: AppState,
  input: { visitId: VisitId; slotId: SlotId; index: number; weight: string; reps: string },
): AppState {
  return replaceSlot(state, input.visitId, input.slotId, (_visit, log) => {
    if (!Number.isInteger(input.index) || input.index < 0 || input.index >= log.rows.length) return log;
    const current = log.rows[input.index];
    if (!current || (current.weight === input.weight && current.reps === input.reps)) return log;
    const rows = log.rows.map((row, index) =>
      index === input.index ? { weight: input.weight, reps: input.reps } : row,
    );
    return { ...log, rows };
  });
}

export function addMovement(
  program: Program,
  state: AppState,
  input: { categoryId: CategoryId; name: string },
): AddMovementResult {
  const name = input.name.trim();
  if (name.length === 0) return { ok: false, reason: "empty_name" };
  if (name.length > 40) return { ok: false, reason: "name_too_long" };
  if (!program.categories.some((item) => item.id === input.categoryId)) {
    return { ok: false, reason: "unknown_category" };
  }
  const movement: Movement = {
    id: nextUserMovementId(state.movements),
    categoryId: input.categoryId,
    name,
    bias: "match",
  };
  return {
    ok: true,
    state: { ...state, movements: [...state.movements, movement] },
    movementId: movement.id,
  };
}

export function removeMovement(state: AppState, input: { movementId: MovementId }): RemoveMovementResult {
  if (!state.movements.some((item) => item.id === input.movementId)) return { ok: false, reason: "unknown" };
  const logged = state.visits.some((visit) => visit.slots.some((log) => log.movementId === input.movementId));
  if (logged) return { ok: false, reason: "logged" };
  return {
    ok: true,
    state: { ...state, movements: state.movements.filter((item) => item.id !== input.movementId) },
  };
}

export function peakBefore(
  state: AppState,
  input: { movementId: MovementId; excludingVisitId: VisitId },
): readonly PositionalSet[] {
  return winningPeak(state, input.movementId, input.excludingVisitId)?.sets ?? [];
}

export function latestPeak(state: AppState, movementId: MovementId): readonly PositionalSet[] {
  return movementProgress(state, movementId)?.sets ?? [];
}

export function markSavedVisits(before: AppState, after: AppState, now: string): AppState {
  const previous = new Map(before.visits.map((visit) => [visit.id, visit]));
  let changed = false;
  const visits = after.visits.map((visit) => {
    const prior = previous.get(visit.id);
    if (prior && JSON.stringify(prior.slots) === JSON.stringify(visit.slots)) return visit;
    changed = true;
    return { ...visit, updatedAt: now };
  });
  if (!changed) return after;
  return { ...after, visits };
}

export function movementProgress(
  state: AppState,
  movementId: MovementId,
): { readonly trainingDate: string; readonly sets: readonly PositionalSet[] } | null {
  return winningPeak(state, movementId, null);
}

export function lastMovementForSlot(
  state: AppState,
  input: { slotId: SlotId; excludingVisitId: VisitId },
): MovementId | null {
  let best: (Recency & { readonly movementId: MovementId }) | null = null;
  for (let visitIndex = 0; visitIndex < state.visits.length; visitIndex += 1) {
    const visit = state.visits[visitIndex];
    if (!visit || visit.id === input.excludingVisitId) continue;
    for (let slotIndex = 0; slotIndex < visit.slots.length; slotIndex += 1) {
      const log = visit.slots[slotIndex];
      if (!log || log.slotId !== input.slotId || log.movementId === null) continue;
      const candidate = {
        updatedAt: visit.updatedAt,
        visitIndex,
        slotIndex,
        movementId: log.movementId,
      };
      if (!best || laterThan(candidate, best)) best = candidate;
    }
  }
  return best ? best.movementId : null;
}

function winningPeak(
  state: AppState,
  movementId: MovementId,
  excludingVisitId: VisitId | null,
): { readonly trainingDate: string; readonly sets: readonly PositionalSet[] } | null {
  let best: (Recency & { readonly trainingDate: string; readonly sets: PositionalSet[] }) | null = null;
  for (let visitIndex = 0; visitIndex < state.visits.length; visitIndex += 1) {
    const visit = state.visits[visitIndex];
    if (!visit || (excludingVisitId !== null && visit.id === excludingVisitId)) continue;
    for (let slotIndex = 0; slotIndex < visit.slots.length; slotIndex += 1) {
      const log = visit.slots[slotIndex];
      if (!log || log.movementId !== movementId) continue;
      const sets = completedSets(log.rows);
      if (sets.length === 0) continue;
      const candidate = {
        updatedAt: visit.updatedAt,
        visitIndex,
        slotIndex,
        trainingDate: visit.trainingDate,
        sets,
      };
      if (!best || laterThan(candidate, best)) best = candidate;
    }
  }
  if (!best) return null;
  return { trainingDate: best.trainingDate, sets: best.sets };
}

function completedSets(rows: readonly SetRow[]): PositionalSet[] {
  const sets: PositionalSet[] = [];
  rows.forEach((row, index) => {
    const done = completedInRow({ index, weight: row.weight, reps: row.reps });
    if (done) sets.push(done);
  });
  return sets;
}

function laterThan(candidate: Recency, best: Recency): boolean {
  const candidateMs = Date.parse(candidate.updatedAt);
  const bestMs = Date.parse(best.updatedAt);
  const bothTimes = Number.isFinite(candidateMs) && Number.isFinite(bestMs);
  if (bothTimes && candidateMs !== bestMs) return candidateMs > bestMs;
  if (!bothTimes && candidate.updatedAt !== best.updatedAt) return candidate.updatedAt > best.updatedAt;
  if (candidate.visitIndex !== best.visitIndex) return candidate.visitIndex > best.visitIndex;
  return candidate.slotIndex > best.slotIndex;
}

function rowsFromPeak(sets: number, peak: readonly PositionalSet[]): SetRow[] {
  const byIndex = new Map<number, PositionalSet>();
  for (const item of peak) byIndex.set(item.index, item);
  const rows: SetRow[] = [];
  for (let index = 0; index < sets; index += 1) {
    const found = byIndex.get(index);
    if (!found) {
      rows.push({ weight: "", reps: "" });
      continue;
    }
    rows.push({ weight: formatWeight(found.weight), reps: String(found.reps) });
  }
  return rows;
}

function blankRows(sets: number): SetRow[] {
  return rowsFromPeak(sets, []);
}

function replaceSlot(
  state: AppState,
  visitId: VisitId,
  slotId: SlotId,
  update: (visit: Visit, log: VisitSlot) => VisitSlot,
): AppState {
  let changed = false;
  const visits = state.visits.map((visit) => {
    if (visit.id !== visitId) return visit;
    let slotChanged = false;
    const slots = visit.slots.map((log) => {
      if (log.slotId !== slotId) return log;
      const next = update(visit, log);
      if (next !== log) slotChanged = true;
      return next;
    });
    if (!slotChanged) return visit;
    changed = true;
    return { ...visit, slots };
  });
  if (!changed) return state;
  return { ...state, visits };
}

function dayOnPlan(plan: Plan, dayId: DayId): Day | null {
  return plan.week.days.find((item) => item.id === dayId) ?? null;
}

function blockOnActivePlan(state: AppState, visit: Visit, slotId: SlotId): Block | null {
  const plan = state.plan;
  if (!plan || plan.week.id !== visit.weekId) return null;
  const dayPlan = dayOnPlan(plan, visit.dayId);
  if (!dayPlan) return null;
  return dayPlan.blocks.find((item) => item.slotId === slotId) ?? null;
}

function samePlan(left: Plan, right: Plan): boolean {
  return sameBrief(left.brief, right.brief) && sameWeek(left.week, right.week);
}

function sameBrief(left: Brief, right: Brief): boolean {
  if (left.dayCount !== right.dayCount || left.recovery !== right.recovery) return false;
  if (!sameBuckets(left.priority, right.priority)) return false;
  return schedulableBuckets.every((bucket) => left.emphasis[bucket] === right.emphasis[bucket]);
}

function sameBuckets(left: readonly SchedulableBucket[], right: readonly SchedulableBucket[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((bucket, index) => bucket === right[index]);
}

function sameWeek(left: Week, right: Week): boolean {
  if (left.id !== right.id || left.days.length !== right.days.length) return false;
  return left.days.every((dayPlan, index) => {
    const other = right.days[index];
    return other !== undefined && sameDay(dayPlan, other);
  });
}

function sameDay(left: Day, right: Day): boolean {
  if (left.id !== right.id || left.label !== right.label || left.blocks.length !== right.blocks.length) return false;
  return left.blocks.every((block, index) => {
    const other = right.blocks[index];
    return other !== undefined && other.slotId === block.slotId && other.sets === block.sets;
  });
}

function nextVisitId(visits: readonly Visit[]): VisitId {
  let max = 0;
  for (const visit of visits) {
    const match = /^visit_([1-9][0-9]*)$/.exec(visit.id);
    if (!match) continue;
    const value = Number(match[1]);
    if (value > max) max = value;
  }
  const next = `visit_${max + 1}`;
  if (!isVisitId(next)) throw new Error("visit");
  return next;
}

function nextUserMovementId(movements: readonly Movement[]): MovementId {
  let max = 0;
  for (const movement of movements) {
    const match = /^user_([1-9][0-9]*)$/.exec(movement.id);
    if (!match) continue;
    const value = Number(match[1]);
    if (value > max) max = value;
  }
  const next = `user_${max + 1}`;
  if (!isMovementId(next)) throw new Error("movement");
  return next;
}
