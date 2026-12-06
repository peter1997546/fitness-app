import { schedulableBuckets, type Brief, type SchedulableBucket } from "./design";
import { completedInRow, formatWeight, type PositionalSet } from "./entry";
import {
  cleanName,
  isMovementId,
  isPhotoId,
  isPlanId,
  isVisitId,
  nextCountedId,
  slot,
  type Bias,
  type Block,
  type CategoryId,
  type Day,
  type DayId,
  type GymId,
  type MovementId,
  type PhotoId,
  type PlanId,
  type Program,
  type SlotId,
  type VisitId,
  type Week,
  type WeekId,
} from "./program";
import { ranksAfterJoin, ranksDroppingMovement } from "./gym";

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
  readonly planId: PlanId;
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
  readonly gymIds: readonly GymId[];
  readonly photoIds: readonly PhotoId[];
};

export type Gym = {
  readonly id: GymId;
  readonly name: string;
};

export type CategoryRank = {
  readonly gymId: GymId;
  readonly categoryId: CategoryId;
  readonly movementIds: readonly MovementId[];
};

export type PlanBody = {
  readonly brief: Brief | null;
  readonly week: Week;
};

export type Plan = PlanBody & {
  readonly id: PlanId;
};

export type SavedPlan = Plan & {
  readonly name: string;
};

export type AppState = {
  readonly plan: Plan | null;
  readonly library: readonly SavedPlan[];
  readonly currentGymId: GymId | null;
  readonly gyms: readonly Gym[];
  readonly ranks: readonly CategoryRank[];
  readonly movements: readonly Movement[];
  readonly visits: readonly Visit[];
};

export type OpenVisitResult =
  | { readonly ok: true; readonly state: AppState; readonly visitId: VisitId }
  | { readonly ok: false; readonly reason: "unknown_day" };

export type AddMovementResult =
  | { readonly ok: true; readonly state: AppState; readonly movementId: MovementId }
  | { readonly ok: false; readonly reason: "empty_name" | "name_too_long" | "unknown_category" | "unknown_gym" };

export type RemoveMovementResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown" | "logged" };

export type SavePlanResult =
  | { readonly ok: true; readonly state: AppState; readonly planId: PlanId }
  | { readonly ok: false; readonly reason: "empty_name" | "name_too_long" | "needs_overwrite" };

export type LoadPlanResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_plan" | "unsaved_active" };

export type RenameSavedPlanResult =
  | { readonly ok: true; readonly state: AppState }
  | {
      readonly ok: false;
      readonly reason: "unknown_plan" | "empty_name" | "name_too_long" | "needs_overwrite";
    };

export type RemoveSavedPlanResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_plan" };

export type AddPhotoResult =
  | { readonly ok: true; readonly state: AppState; readonly photoId: PhotoId }
  | { readonly ok: false; readonly reason: "unknown_movement" };

export type RemovePhotoResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_movement" | "unknown_photo" };

export type MovePhotoResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_movement" | "unknown_photo" | "at_edge" };

type Recency = {
  readonly updatedAt: string;
  readonly visitIndex: number;
  readonly slotIndex: number;
};

export function initialState(program: Program): AppState {
  return {
    plan: null,
    library: [],
    currentGymId: null,
    gyms: [],
    ranks: [],
    movements: program.seedMovements.map((movement) => ({
      id: movement.id,
      categoryId: movement.categoryId,
      name: movement.name,
      bias: movement.bias,
      gymIds: [],
      photoIds: [],
    })),
    visits: [],
  };
}

export function adoptPlan(state: AppState, plan: PlanBody): AppState {
  if (state.plan && samePlanBody(state.plan, plan)) return state;
  return { ...state, plan: { id: nextPlanId(state), brief: plan.brief, week: plan.week } };
}

export function findVisit(state: AppState, input: { dayId: DayId; today: string }): Visit | null {
  const planId = state.plan?.id;
  if (!planId) return null;
  let found: Visit | null = null;
  for (const visit of state.visits) {
    if (visit.planId === planId && visit.dayId === input.dayId && visit.trainingDate === input.today) {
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
    planId: state.plan.id,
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
  input: { categoryId: CategoryId; name: string; gymId: GymId | null },
): AddMovementResult {
  const cleaned = cleanName(input.name);
  if (!cleaned.ok) return { ok: false, reason: cleaned.reason };
  if (!program.categories.some((item) => item.id === input.categoryId)) {
    return { ok: false, reason: "unknown_category" };
  }
  if (input.gymId !== null && !state.gyms.some((item) => item.id === input.gymId)) {
    return { ok: false, reason: "unknown_gym" };
  }
  const movement: Movement = {
    id: nextUserMovementId(state.movements),
    categoryId: input.categoryId,
    name: cleaned.name,
    bias: "match",
    gymIds: input.gymId === null ? [] : [input.gymId],
    photoIds: [],
  };
  const ranks =
    input.gymId === null
      ? state.ranks
      : ranksAfterJoin(state.ranks, {
          gymId: input.gymId,
          categoryId: movement.categoryId,
          movementId: movement.id,
        });
  return {
    ok: true,
    state: { ...state, movements: [...state.movements, movement], ranks },
    movementId: movement.id,
  };
}

export function removeMovement(state: AppState, input: { movementId: MovementId }): RemoveMovementResult {
  if (!state.movements.some((item) => item.id === input.movementId)) return { ok: false, reason: "unknown" };
  const logged = state.visits.some((visit) => visit.slots.some((log) => log.movementId === input.movementId));
  if (logged) return { ok: false, reason: "logged" };
  return {
    ok: true,
    state: {
      ...state,
      movements: state.movements.filter((item) => item.id !== input.movementId),
      ranks: ranksDroppingMovement(state.ranks, input.movementId),
    },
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
  if (!plan || plan.id !== visit.planId) return null;
  const dayPlan = dayOnPlan(plan, visit.dayId);
  if (!dayPlan) return null;
  return dayPlan.blocks.find((item) => item.slotId === slotId) ?? null;
}

export function samePlanBody(left: PlanBody, right: PlanBody): boolean {
  if (left.brief === null || right.brief === null) {
    return left.brief === right.brief && sameWeek(left.week, right.week);
  }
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

export function savePlan(
  state: AppState,
  input: { name: string; overwrite: boolean; plan: PlanBody },
): SavePlanResult {
  const cleaned = cleanName(input.name);
  if (!cleaned.ok) return { ok: false, reason: cleaned.reason };
  const name = cleaned.name;
  const namedIndex = state.library.findIndex((item) => item.name === name);
  if (namedIndex >= 0 && !input.overwrite) return { ok: false, reason: "needs_overwrite" };

  const adopted: Plan =
    state.plan && samePlanBody(state.plan, input.plan)
      ? state.plan
      : { id: nextPlanId(state), brief: input.plan.brief, week: input.plan.week };
  const planned = state.plan === adopted ? state : { ...state, plan: adopted };
  const adoptedIndex = planned.library.findIndex((item) => item.id === adopted.id);

  if (namedIndex < 0) {
    if (adoptedIndex < 0) {
      const entry: SavedPlan = { id: adopted.id, brief: adopted.brief, week: adopted.week, name };
      return { ok: true, state: { ...planned, library: [...planned.library, entry] }, planId: adopted.id };
    }
    const copyId = nextPlanId(planned);
    const entry: SavedPlan = { id: copyId, brief: adopted.brief, week: adopted.week, name };
    return { ok: true, state: { ...planned, library: [...planned.library, entry] }, planId: copyId };
  }

  const otherHasId = planned.library.some((item, index) => index !== namedIndex && item.id === adopted.id);
  if (!otherHasId) {
    const entry: SavedPlan = { id: adopted.id, brief: adopted.brief, week: adopted.week, name };
    const current = planned.library[namedIndex];
    if (
      planned === state &&
      current &&
      current.id === entry.id &&
      current.name === entry.name &&
      samePlanBody(current, entry)
    ) {
      return { ok: true, state, planId: adopted.id };
    }
    const library = planned.library.map((item, index) => (index === namedIndex ? entry : item));
    return { ok: true, state: { ...planned, library }, planId: adopted.id };
  }

  const copyId = nextPlanId(planned);
  const entry: SavedPlan = { id: copyId, brief: adopted.brief, week: adopted.week, name };
  const library = planned.library.map((item, index) => (index === namedIndex ? entry : item));
  return { ok: true, state: { ...planned, library }, planId: copyId };
}

export function loadPlan(state: AppState, input: { planId: PlanId; replace: boolean }): LoadPlanResult {
  const entry = state.library.find((item) => item.id === input.planId);
  if (!entry) return { ok: false, reason: "unknown_plan" };
  if (state.plan?.id === entry.id) return { ok: true, state };
  const unsaved = state.plan !== null && !state.library.some((item) => item.id === state.plan?.id);
  if (unsaved && !input.replace) return { ok: false, reason: "unsaved_active" };
  return {
    ok: true,
    state: { ...state, plan: { id: entry.id, brief: entry.brief, week: entry.week } },
  };
}

export function renameSavedPlan(
  state: AppState,
  input: { planId: PlanId; name: string },
): RenameSavedPlanResult {
  const index = state.library.findIndex((item) => item.id === input.planId);
  const entry = state.library[index];
  if (!entry) return { ok: false, reason: "unknown_plan" };
  const cleaned = cleanName(input.name);
  if (!cleaned.ok) return { ok: false, reason: cleaned.reason };
  if (entry.name === cleaned.name) return { ok: true, state };
  if (state.library.some((item) => item.name === cleaned.name)) return { ok: false, reason: "needs_overwrite" };
  const library = state.library.map((item, itemIndex) =>
    itemIndex === index ? { ...item, name: cleaned.name } : item,
  );
  return { ok: true, state: { ...state, library } };
}

export function removeSavedPlan(state: AppState, input: { planId: PlanId }): RemoveSavedPlanResult {
  if (!state.library.some((item) => item.id === input.planId)) return { ok: false, reason: "unknown_plan" };
  return {
    ok: true,
    state: { ...state, library: state.library.filter((item) => item.id !== input.planId) },
  };
}

export function addPhoto(state: AppState, input: { movementId: MovementId }): AddPhotoResult {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return { ok: false, reason: "unknown_movement" };
  const photoId = nextPhotoId(state);
  return {
    ok: true,
    photoId,
    state: {
      ...state,
      movements: state.movements.map((item) =>
        item.id === movement.id ? { ...item, photoIds: [...item.photoIds, photoId] } : item,
      ),
    },
  };
}

export function removePhoto(
  state: AppState,
  input: { movementId: MovementId; photoId: PhotoId },
): RemovePhotoResult {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return { ok: false, reason: "unknown_movement" };
  if (!movement.photoIds.includes(input.photoId)) return { ok: false, reason: "unknown_photo" };
  return {
    ok: true,
    state: {
      ...state,
      movements: state.movements.map((item) =>
        item.id === movement.id
          ? { ...item, photoIds: item.photoIds.filter((id) => id !== input.photoId) }
          : item,
      ),
    },
  };
}

export function movePhoto(
  state: AppState,
  input: { movementId: MovementId; photoId: PhotoId; direction: "up" | "down" },
): MovePhotoResult {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return { ok: false, reason: "unknown_movement" };
  const index = movement.photoIds.indexOf(input.photoId);
  if (index < 0) return { ok: false, reason: "unknown_photo" };
  const nextIndex = input.direction === "up" ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= movement.photoIds.length) return { ok: false, reason: "at_edge" };
  const photoIds = movement.photoIds.slice();
  const current = photoIds[index];
  const neighbor = photoIds[nextIndex];
  if (current === undefined || neighbor === undefined) return { ok: false, reason: "unknown_photo" };
  photoIds[index] = neighbor;
  photoIds[nextIndex] = current;
  return {
    ok: true,
    state: {
      ...state,
      movements: state.movements.map((item) => (item.id === movement.id ? { ...item, photoIds } : item)),
    },
  };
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

function nextPlanId(state: AppState): PlanId {
  const ids: string[] = [];
  if (state.plan) ids.push(state.plan.id);
  for (const entry of state.library) ids.push(entry.id);
  for (const visit of state.visits) ids.push(visit.planId);
  return nextCountedId("plan", ids, isPlanId);
}

function nextPhotoId(state: AppState): PhotoId {
  const ids: string[] = [];
  for (const movement of state.movements) {
    for (const id of movement.photoIds) ids.push(id);
  }
  return nextCountedId("photo", ids, isPhotoId);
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
