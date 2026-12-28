import { completedInRow, formatWeight, type PositionalSet } from "./entry";
import {
  category,
  cleanName,
  isMovementId,
  isPhotoId,
  isPlanId,
  isVisitId,
  nextCountedId,
  type Bias,
  type Block,
  type BlockId,
  type CategoryId,
  type Day,
  type DayId,
  type GymId,
  type MovementId,
  type PhotoId,
  type PlanId,
  type Program,
  type VisitId,
  type Week,
  type WeekId,
} from "./program";
import { ranksAfterJoin, ranksDroppingMovement } from "./gym";
import type { ManualBoard } from "./placement";
import { present } from "./present";

export type SetRow = {
  readonly weight: string;
  readonly reps: string;
};

export type VisitSlot = {
  readonly blockId: BlockId;
  readonly categoryId: CategoryId;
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
  readonly rpLogId?: string;
  readonly slots: readonly VisitSlot[];
};

export type Movement = {
  readonly id: MovementId;
  readonly categoryId: CategoryId;
  readonly name: string;
  readonly bias: Bias;
  readonly gymIds: readonly GymId[];
  readonly photoIds: readonly PhotoId[];
  readonly note: string;
  readonly peakResetAt: string | null;
};

export type RpLink = { readonly rpId: string; readonly movementId: MovementId };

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
  readonly rpLinks: readonly RpLink[];
  readonly visits: readonly Visit[];
  readonly draft: ManualBoard | null;
};

export type OpenVisitResult =
  | { readonly ok: true; readonly state: AppState; readonly visitId: VisitId }
  | { readonly ok: false; readonly reason: "unknown_day" };

export type AddMovementResult =
  | {
      readonly ok: true;
      readonly state: AppState;
      readonly movementId: MovementId;
    }
  | {
      readonly ok: false;
      readonly reason: "empty_name" | "unknown_category" | "unknown_gym";
    };

export type RemoveMovementResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown" | "logged" };

export type SetMovementNoteResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_movement" };

export type SavePlanResult =
  | { readonly ok: true; readonly state: AppState; readonly planId: PlanId }
  | { readonly ok: false; readonly reason: "empty_name" | "needs_overwrite" };

export type LoadPlanResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_plan" | "unsaved_active" };

export type RenameSavedPlanResult =
  | { readonly ok: true; readonly state: AppState }
  | {
      readonly ok: false;
      readonly reason: "unknown_plan" | "empty_name" | "needs_overwrite";
    };

export type RemoveSavedPlanResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_plan" };

export type AddPhotoResult =
  | { readonly ok: true; readonly state: AppState; readonly photoId: PhotoId }
  | { readonly ok: false; readonly reason: "unknown_movement" };

export type RemovePhotoResult =
  | { readonly ok: true; readonly state: AppState }
  | {
      readonly ok: false;
      readonly reason: "unknown_movement" | "unknown_photo";
    };

export type MovePhotoResult =
  | { readonly ok: true; readonly state: AppState }
  | {
      readonly ok: false;
      readonly reason: "unknown_movement" | "unknown_photo" | "at_edge";
    };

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
      note: "",
      peakResetAt: null,
    })),
    rpLinks: [],
    visits: [],
    draft: null,
  };
}

export function adoptPlan(state: AppState, plan: PlanBody): AppState {
  if (state.plan && samePlanBody(state.plan, plan)) return dropDraft(state);
  return {
    ...state,
    plan: { id: nextPlanId(state), week: plan.week },
    draft: null,
  };
}

export function setDraft(state: AppState, draft: ManualBoard | null): AppState {
  if (sameDraft(state.draft, draft)) return state;
  return { ...state, draft };
}

export const SESSION_WINDOW_MS = 60 * 60 * 1000;

export function withinSession(earlierIso: string, laterIso: string): boolean {
  const earlier = Date.parse(earlierIso);
  const later = Date.parse(laterIso);
  const gap = later - earlier;
  if (!Number.isFinite(gap)) return false;
  if (gap < 0) return false;
  if (gap > SESSION_WINDOW_MS) return false;
  return true;
}

export function findVisit(
  state: AppState,
  input: { dayId: DayId; today: string },
): Visit | null {
  const planId = state.plan?.id;
  if (!planId) return null;
  let found: Visit | null = null;
  for (const visit of state.visits) {
    if (
      visit.planId === planId &&
      visit.dayId === input.dayId &&
      visit.trainingDate === input.today
    ) {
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
  const planId = state.plan.id;
  const sameDay = (visit: Visit) =>
    visit.planId === planId && visit.dayId === input.dayId;
  const continued = latestVisit(
    state.visits,
    (visit) => sameDay(visit) && withinSession(visit.updatedAt, input.now),
  );
  if (continued) return { ok: true, state, visitId: continued.visit.id };
  const latest = latestVisit(state.visits, sameDay);
  if (
    latest &&
    latest.visit.trainingDate === input.today &&
    blankVisit(latest.visit)
  ) {
    const visits = state.visits.map((visit) =>
      visit.id === latest.visit.id ? { ...visit, updatedAt: input.now } : visit,
    );
    return { ok: true, state: { ...state, visits }, visitId: latest.visit.id };
  }
  const visit: Visit = {
    id: nextVisitId(state.visits),
    planId: state.plan.id,
    weekId: state.plan.week.id,
    dayId: input.dayId,
    trainingDate: input.today,
    updatedAt: input.now,
    slots: dayPlan.blocks.map((block) => ({
      blockId: block.id,
      categoryId: block.categoryId,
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
  input: { visitId: VisitId; blockId: BlockId; movementId: MovementId },
): AppState {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return state;
  return replaceSlot(state, input.visitId, input.blockId, (visit, log) => {
    if (log.movementId === input.movementId) return log;
    const block = blockOnActivePlan(state, visit, input.blockId);
    if (!block) return log;
    const found = category(program, { categoryId: block.categoryId });
    if (!found || found.id !== movement.categoryId) return log;
    const peak = peakBefore(state, {
      movementId: input.movementId,
      excludingVisitId: visit.id,
    });
    return {
      blockId: log.blockId,
      categoryId: block.categoryId,
      movementId: input.movementId,
      rows: rowsFromPeak(block.sets, peak),
    };
  });
}

export function editSet(
  state: AppState,
  input: {
    visitId: VisitId;
    blockId: BlockId;
    index: number;
    weight: string;
    reps: string;
  },
): AppState {
  return replaceSlot(state, input.visitId, input.blockId, (_visit, log) => {
    if (!Number.isInteger(input.index)) return log;
    const current = log.rows[input.index];
    if (
      !current ||
      (current.weight === input.weight && current.reps === input.reps)
    )
      return log;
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
  if (
    input.gymId !== null &&
    !state.gyms.some((item) => item.id === input.gymId)
  ) {
    return { ok: false, reason: "unknown_gym" };
  }
  const movement: Movement = {
    id: nextUserMovementId(state.movements),
    categoryId: input.categoryId,
    name: cleaned.name,
    bias: "match",
    gymIds: input.gymId === null ? [] : [input.gymId],
    photoIds: [],
    note: "",
    peakResetAt: null,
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

export function setMovementNote(
  state: AppState,
  input: { movementId: MovementId; note: string },
): SetMovementNoteResult {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return { ok: false, reason: "unknown_movement" };
  if (movement.note === input.note) return { ok: true, state };
  return {
    ok: true,
    state: {
      ...state,
      movements: state.movements.map((item) =>
        item.id === movement.id ? { ...item, note: input.note } : item,
      ),
    },
  };
}

export function removeMovement(
  state: AppState,
  input: { movementId: MovementId },
): RemoveMovementResult {
  if (!state.movements.some((item) => item.id === input.movementId))
    return { ok: false, reason: "unknown" };
  const logged = state.visits.some((visit) =>
    visit.slots.some((log) => log.movementId === input.movementId),
  );
  if (logged) return { ok: false, reason: "logged" };
  return {
    ok: true,
    state: {
      ...state,
      movements: state.movements.filter((item) => item.id !== input.movementId),
      ranks: ranksDroppingMovement(state.ranks, input.movementId),
      rpLinks: state.rpLinks.filter(
        (link) => link.movementId !== input.movementId,
      ),
    },
  };
}

export function resetPeak(
  state: AppState,
  input: {
    movementId: MovementId;
    now: string;
    visitId: VisitId;
    blockId: BlockId;
  },
): AppState {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return state;
  const withCutoff: AppState = {
    ...state,
    movements: state.movements.map((item) =>
      item.id === movement.id ? { ...item, peakResetAt: input.now } : item,
    ),
  };
  return replaceSlot(
    withCutoff,
    input.visitId,
    input.blockId,
    (_visit, log) => {
      if (log.movementId !== input.movementId) return log;
      if (log.rows.every((row) => row.weight === "" && row.reps === ""))
        return log;
      return { ...log, rows: log.rows.map(() => ({ weight: "", reps: "" })) };
    },
  );
}

function considerPeakSet(
  bestByIndex: Map<number, Recency & { readonly set: PositionalSet }>,
  candidate: Recency & { readonly set: PositionalSet },
): void {
  const current = bestByIndex.get(candidate.set.index);
  if (!current || betterSet(candidate, current)) {
    bestByIndex.set(candidate.set.index, candidate);
  }
}

function collectPeakSets(
  visit: Visit,
  visitIndex: number,
  movementId: MovementId,
  bestByIndex: Map<number, Recency & { readonly set: PositionalSet }>,
): void {
  for (let slotIndex = 0; slotIndex !== visit.slots.length; slotIndex += 1) {
    const log = visit.slots[slotIndex];
    if (!log || log.movementId !== movementId) continue;
    for (const set of [...completedSets(log.rows)].reverse()) {
      considerPeakSet(bestByIndex, {
        updatedAt: visit.updatedAt,
        visitIndex,
        slotIndex,
        set,
      });
    }
  }
}

export function peakBefore(
  state: AppState,
  input: { movementId: MovementId; excludingVisitId: VisitId },
): readonly PositionalSet[] {
  const peakResetAt = peakResetAtOf(state, input.movementId);
  const bestByIndex = new Map<
    number,
    Recency & { readonly set: PositionalSet }
  >();
  for (
    let visitIndex = 0;
    visitIndex !== state.visits.length;
    visitIndex += 1
  ) {
    const visit = state.visits[visitIndex];
    if (!visit || visit.id === input.excludingVisitId) continue;
    if (!visitCountsTowardPeak(visit, peakResetAt)) continue;
    collectPeakSets(visit, visitIndex, input.movementId, bestByIndex);
  }
  return [...bestByIndex.values()]
    .map((item) => item.set)
    .sort((left, right) => left.index - right.index);
}

export type SlotSession = {
  readonly visitId: VisitId;
  readonly trainingDate: string;
  readonly updatedAt: string;
  readonly movementId: MovementId;
  readonly sets: readonly PositionalSet[];
};

function visitMatchesSession(
  visit: Visit | undefined,
  input: {
    planId: PlanId;
    dayId: DayId;
    excludingVisitId: VisitId;
  },
): visit is Visit {
  if (!visit || visit.id === input.excludingVisitId) return false;
  return visit.planId === input.planId && visit.dayId === input.dayId;
}

function collectSlotSessions(
  visit: Visit,
  visitIndex: number,
  input: { blockId: BlockId; movementId: MovementId },
  found: (Recency & SlotSession)[],
): void {
  for (let slotIndex = 0; slotIndex !== visit.slots.length; slotIndex += 1) {
    const log = visit.slots[slotIndex];
    if (
      !log ||
      log.blockId !== input.blockId ||
      log.movementId !== input.movementId
    ) {
      continue;
    }
    const sets = completedSets(log.rows);
    if (sets.length === 0) continue;
    found.push({
      updatedAt: visit.updatedAt,
      visitIndex,
      slotIndex,
      visitId: visit.id,
      trainingDate: visit.trainingDate,
      movementId: log.movementId,
      sets,
    });
  }
}

export function recentSessions(
  state: AppState,
  input: {
    planId: PlanId;
    dayId: DayId;
    blockId: BlockId;
    movementId: MovementId;
    excludingVisitId: VisitId;
    limit?: number;
  },
): readonly SlotSession[] {
  const limit = input.limit ?? 10;
  const found: (Recency & SlotSession)[] = [];
  for (
    let visitIndex = 0;
    visitIndex !== state.visits.length;
    visitIndex += 1
  ) {
    const visit = state.visits[visitIndex];
    if (!visit || !visitMatchesSession(visit, input)) continue;
    collectSlotSessions(visit, visitIndex, input, found);
  }
  const ordered = newestFirst(found);
  return ordered.slice(0, limit).map((item) => ({
    visitId: item.visitId,
    trainingDate: item.trainingDate,
    updatedAt: item.updatedAt,
    movementId: item.movementId,
    sets: item.sets,
  }));
}

export function latestPeak(
  state: AppState,
  movementId: MovementId,
): readonly PositionalSet[] {
  return movementProgress(state, movementId)?.sets ?? [];
}

export function storedVisits(
  saved: AppState,
  next: AppState,
): readonly Visit[] {
  const savedById = new Map(saved.visits.map((visit) => [visit.id, visit]));
  return next.visits.flatMap((visit) => {
    const prior = savedById.get(visit.id);
    if (!prior) {
      if (visit.rpLogId === undefined) return [];
      return [visit];
    }
    if (JSON.stringify(prior.slots) !== JSON.stringify(visit.slots))
      return [prior];
    return [visit];
  });
}

export function markSavedVisits(
  before: AppState,
  after: AppState,
  now: string,
): AppState {
  const previous = new Map(before.visits.map((visit) => [visit.id, visit]));
  const archives: Visit[] = [];
  let changed = false;
  const visits: Visit[] = [];
  for (const visit of after.visits) {
    const prior = previous.get(visit.id);
    if (prior && JSON.stringify(prior.slots) === JSON.stringify(visit.slots)) {
      visits.push(visit);
      continue;
    }
    changed = true;
    if (prior && !withinSession(prior.updatedAt, now)) {
      const copy: Visit = {
        ...prior,
        id: nextVisitId([...after.visits, ...archives]),
      };
      archives.push(copy);
      visits.push(copy);
    }
    visits.push({ ...visit, updatedAt: now });
  }
  if (!changed) return after;
  return { ...after, visits };
}

export function movementProgress(
  state: AppState,
  movementId: MovementId,
): {
  readonly trainingDate: string;
  readonly sets: readonly PositionalSet[];
} | null {
  return winningPeak(state, movementId);
}

function laterMovement(
  best: (Recency & { readonly movementId: MovementId }) | null,
  candidate: Recency & { readonly movementId: MovementId },
): Recency & { readonly movementId: MovementId } {
  if (!best || laterThan(candidate, best)) return candidate;
  return best;
}

function lastInVisit(
  visit: Visit,
  visitIndex: number,
  categoryId: CategoryId,
  best: (Recency & { readonly movementId: MovementId }) | null,
): (Recency & { readonly movementId: MovementId }) | null {
  const found: (Recency & { readonly movementId: MovementId })[] = [];
  for (let slotIndex = 0; slotIndex !== visit.slots.length; slotIndex += 1) {
    const log = visit.slots[slotIndex];
    if (!log || log.categoryId !== categoryId || log.movementId === null) {
      continue;
    }
    found.push({
      updatedAt: visit.updatedAt,
      visitIndex,
      slotIndex,
      movementId: log.movementId,
    });
  }
  const top = newestFirst(found)[0];
  if (!top) return best;
  return laterMovement(best, top);
}

export function lastMovementForCategory(
  state: AppState,
  input: { categoryId: CategoryId; excludingVisitId: VisitId },
): MovementId | null {
  let best: (Recency & { readonly movementId: MovementId }) | null = null;
  for (
    let visitIndex = 0;
    visitIndex !== state.visits.length;
    visitIndex += 1
  ) {
    const visit = state.visits[visitIndex];
    if (!visit || visit.id === input.excludingVisitId) continue;
    best = lastInVisit(visit, visitIndex, input.categoryId, best);
  }
  return best ? best.movementId : null;
}

function winningPeak(
  state: AppState,
  movementId: MovementId,
): {
  readonly trainingDate: string;
  readonly sets: readonly PositionalSet[];
} | null {
  const peakResetAt = peakResetAtOf(state, movementId);
  let best:
    | (Recency & {
        readonly trainingDate: string;
        readonly sets: PositionalSet[];
      })
    | null = null;
  for (
    let visitIndex = 0;
    visitIndex !== state.visits.length;
    visitIndex += 1
  ) {
    const visit = state.visits[visitIndex];
    if (!peakVisitOpen(visit, peakResetAt)) continue;
    best = winningPeakInVisit(visit, visitIndex, movementId, best);
  }
  if (!best) return null;
  return { trainingDate: best.trainingDate, sets: best.sets };
}

function peakVisitOpen(
  visit: Visit | undefined,
  peakResetAt: string | null,
): visit is Visit {
  if (!visit) return false;
  return visitCountsTowardPeak(visit, peakResetAt);
}

function winningPeakInVisit(
  visit: Visit,
  visitIndex: number,
  movementId: MovementId,
  best: {
    updatedAt: string;
    visitIndex: number;
    slotIndex: number;
    trainingDate: string;
    sets: PositionalSet[];
  } | null,
) {
  const found: (Recency & {
    readonly trainingDate: string;
    readonly sets: PositionalSet[];
  })[] = [];
  for (let slotIndex = 0; slotIndex !== visit.slots.length; slotIndex += 1) {
    const log = visit.slots[slotIndex];
    if (!log || log.movementId !== movementId) continue;
    const sets = completedSets(log.rows);
    if (sets.length === 0) continue;
    found.push({
      updatedAt: visit.updatedAt,
      visitIndex,
      slotIndex,
      trainingDate: visit.trainingDate,
      sets,
    });
  }
  const top = newestFirst(found)[0];
  if (!top) return best;
  if (!best || laterThan(top, best)) return top;
  return best;
}

function betterSet(
  candidate: Recency & { readonly set: PositionalSet },
  best: Recency & { readonly set: PositionalSet },
): boolean {
  if (candidate.set.weight > best.set.weight) return true;
  if (candidate.set.weight < best.set.weight) return false;
  if (candidate.set.reps - best.set.reps >= 1) return true;
  if (candidate.set.reps !== best.set.reps) return false;
  return laterThan(candidate, best);
}

function completedSets(rows: readonly SetRow[]): PositionalSet[] {
  const sets: PositionalSet[] = [];
  rows.forEach((row, index) => {
    const done = completedInRow({ index, weight: row.weight, reps: row.reps });
    if (done) sets.push(done);
  });
  return sets;
}

function blankVisit(visit: Visit): boolean {
  return visit.slots.every(
    (slot) =>
      slot.movementId === null &&
      slot.rows.every((row) => row.weight === "" && row.reps === ""),
  );
}

function latestVisit(
  visits: readonly Visit[],
  match: (visit: Visit) => boolean,
): { readonly visit: Visit; readonly index: number } | null {
  let best: { readonly visit: Visit; readonly index: number } | null = null;
  for (let index = 0; index !== visits.length; index += 1) {
    const visit = visits[index];
    if (!visit || !match(visit)) continue;
    if (
      !best ||
      laterThan(
        { updatedAt: visit.updatedAt, visitIndex: index, slotIndex: 0 },
        {
          updatedAt: best.visit.updatedAt,
          visitIndex: best.index,
          slotIndex: 0,
        },
      )
    ) {
      best = { visit, index };
    }
  }
  return best;
}

function peakResetAtOf(state: AppState, movementId: MovementId): string | null {
  return (
    state.movements.find((item) => item.id === movementId)?.peakResetAt ?? null
  );
}

function visitCountsTowardPeak(
  visit: Visit,
  peakResetAt: string | null,
): boolean {
  if (peakResetAt === null) return true;
  const visitMs = Date.parse(visit.updatedAt);
  const resetMs = Date.parse(peakResetAt);
  if (Number.isFinite(visitMs) && Number.isFinite(resetMs))
    return visitMs > resetMs;
  return visit.updatedAt > peakResetAt;
}

function newerIndex(
  items: readonly Recency[],
  bestIndex: number,
  index: number,
): number {
  const candidate = present(items[index], "candidate");
  const best = present(items[bestIndex], "best");
  return laterThan(candidate, best) ? index : bestIndex;
}

function scanNewest(
  items: readonly Recency[],
  start: number,
  step: number,
  end: number,
): number {
  let bestIndex = start;
  for (let index = start + step; index !== end; index += step) {
    bestIndex = newerIndex(items, bestIndex, index);
  }
  return bestIndex;
}

function takeNewest(items: readonly Recency[]): number {
  const forward = scanNewest(items, 0, 1, items.length);
  const reverse = scanNewest(items, items.length - 1, -1, -1);
  return Math.floor((forward + reverse) / 2);
}

function newestFirst<T extends Recency>(items: readonly T[]): T[] {
  const left = [...items];
  const ordered: T[] = [];
  while (left.length !== 0) {
    const bestIndex = takeNewest(left);
    const picked = left[bestIndex];
    left.splice(bestIndex, 1);
    if (picked) ordered.push(picked);
  }
  return ordered;
}

function laterThan(candidate: Recency, best: Recency): boolean {
  const candidateMs = Date.parse(candidate.updatedAt);
  const bestMs = Date.parse(best.updatedAt);
  if (Number.isFinite(candidateMs) && Number.isFinite(bestMs)) {
    if (candidateMs > bestMs) return true;
    if (candidateMs < bestMs) return false;
  } else {
    if (candidate.updatedAt > best.updatedAt) return true;
    if (candidate.updatedAt < best.updatedAt) return false;
  }
  if (candidate.visitIndex > best.visitIndex) return true;
  if (candidate.visitIndex < best.visitIndex) return false;
  return candidate.slotIndex >= best.slotIndex + 1;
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
  blockId: BlockId,
  update: (visit: Visit, log: VisitSlot) => VisitSlot,
): AppState {
  const visit = state.visits.find((item) => item.id === visitId);
  if (!visit) return state;
  const slots = visit.slots.map((log) =>
    log.blockId !== blockId ? log : update(visit, log),
  );
  if (slots.every((slot, index) => slot === visit.slots[index])) return state;
  return {
    ...state,
    visits: state.visits.map((item) =>
      item.id === visitId ? { ...item, slots } : item,
    ),
  };
}

function dayOnPlan(plan: Plan, dayId: DayId): Day | null {
  return plan.week.days.find((item) => item.id === dayId) ?? null;
}

function blockOnActivePlan(
  state: AppState,
  visit: Visit,
  blockId: BlockId,
): Block | null {
  const plan = state.plan;
  if (!plan || plan.id !== visit.planId) return null;
  const dayPlan = dayOnPlan(plan, visit.dayId);
  if (!dayPlan) return null;
  return dayPlan.blocks.find((item) => item.id === blockId) ?? null;
}

export function samePlanBody(left: PlanBody, right: PlanBody): boolean {
  return sameWeek(left.week, right.week);
}

function sameWeek(left: Week, right: Week): boolean {
  if (left.id !== right.id || left.days.length !== right.days.length)
    return false;
  return left.days.every((dayPlan, index) => {
    const other = right.days[index];
    return other !== undefined && sameDay(dayPlan, other);
  });
}

function dropDraft(state: AppState): AppState {
  if (state.draft === null) return state;
  return { ...state, draft: null };
}

function sameDraft(
  left: ManualBoard | null,
  right: ManualBoard | null,
): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  if (
    left.dayCount !== right.dayCount ||
    left.days.length !== right.days.length
  )
    return false;
  return left.days.every((dayPlan, index) => {
    const other = right.days[index];
    return other !== undefined && sameDay(dayPlan, other);
  });
}

function sameDay(left: Day, right: Day): boolean {
  if (
    left.id !== right.id ||
    left.label !== right.label ||
    left.blocks.length !== right.blocks.length
  )
    return false;
  return left.blocks.every((block, index) => {
    const other = right.blocks[index];
    return (
      other !== undefined &&
      other.id === block.id &&
      other.categoryId === block.categoryId &&
      other.sets === block.sets &&
      other.reps[0] === block.reps[0] &&
      other.reps[1] === block.reps[1]
    );
  });
}

export function savePlan(
  state: AppState,
  input: { name: string; overwrite: boolean; plan: PlanBody },
): SavePlanResult {
  const saved = saveNamedPlan(state, input);
  if (!saved.ok) return saved;
  return { ok: true, state: dropDraft(saved.state), planId: saved.planId };
}

function adoptPlanBody(
  state: AppState,
  plan: PlanBody,
): {
  adopted: Plan;
  planned: AppState;
} {
  const adopted: Plan =
    state.plan && samePlanBody(state.plan, plan)
      ? state.plan
      : { id: nextPlanId(state), week: plan.week };
  const planned = state.plan === adopted ? state : { ...state, plan: adopted };
  return { adopted, planned };
}

function insertNamedPlan(
  planned: AppState,
  adopted: Plan,
  name: string,
  adoptedIndex: number,
): SavePlanResult {
  if (adoptedIndex < 0) {
    const entry: SavedPlan = { id: adopted.id, week: adopted.week, name };
    return {
      ok: true,
      state: { ...planned, library: [...planned.library, entry] },
      planId: adopted.id,
    };
  }
  const copyId = nextPlanId(planned);
  const entry: SavedPlan = { id: copyId, week: adopted.week, name };
  return {
    ok: true,
    state: { ...planned, library: [...planned.library, entry] },
    planId: copyId,
  };
}

function replaceNamedPlan(
  state: AppState,
  planned: AppState,
  adopted: Plan,
  name: string,
  namedIndex: number,
): SavePlanResult {
  const otherHasId = planned.library.some(
    (item, index) => index !== namedIndex && item.id === adopted.id,
  );
  if (otherHasId) {
    const copyId = nextPlanId(planned);
    const entry: SavedPlan = { id: copyId, week: adopted.week, name };
    const library = planned.library.map((item, index) =>
      index === namedIndex ? entry : item,
    );
    return { ok: true, state: { ...planned, library }, planId: copyId };
  }
  const entry: SavedPlan = { id: adopted.id, week: adopted.week, name };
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
  const library = planned.library.map((item, index) =>
    index === namedIndex ? entry : item,
  );
  return { ok: true, state: { ...planned, library }, planId: adopted.id };
}

function saveNamedPlan(
  state: AppState,
  input: { name: string; overwrite: boolean; plan: PlanBody },
): SavePlanResult {
  const cleaned = cleanName(input.name);
  if (!cleaned.ok) return { ok: false, reason: cleaned.reason };
  const name = cleaned.name;
  const namedIndex = state.library.findIndex((item) => item.name === name);
  if (namedIndex >= 0 && !input.overwrite) {
    return { ok: false, reason: "needs_overwrite" };
  }
  const { adopted, planned } = adoptPlanBody(state, input.plan);
  const adoptedIndex = planned.library.findIndex(
    (item) => item.id === adopted.id,
  );
  if (namedIndex < 0) {
    return insertNamedPlan(planned, adopted, name, adoptedIndex);
  }
  return replaceNamedPlan(state, planned, adopted, name, namedIndex);
}

export function loadPlan(
  state: AppState,
  input: { planId: PlanId; replace: boolean },
): LoadPlanResult {
  const entry = state.library.find((item) => item.id === input.planId);
  if (!entry) return { ok: false, reason: "unknown_plan" };
  if (state.plan?.id === entry.id) return { ok: true, state };
  const activeId = state.plan === null ? null : state.plan.id;
  const unsaved =
    activeId !== null && !state.library.some((item) => item.id === activeId);
  if (unsaved && !input.replace) return { ok: false, reason: "unsaved_active" };
  return {
    ok: true,
    state: { ...state, plan: { id: entry.id, week: entry.week }, draft: null },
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
  if (state.library.some((item) => item.name === cleaned.name))
    return { ok: false, reason: "needs_overwrite" };
  const library = state.library.map((item, itemIndex) =>
    itemIndex === index ? { ...item, name: cleaned.name } : item,
  );
  return { ok: true, state: { ...state, library } };
}

export function removeSavedPlan(
  state: AppState,
  input: { planId: PlanId },
): RemoveSavedPlanResult {
  if (!state.library.some((item) => item.id === input.planId))
    return { ok: false, reason: "unknown_plan" };
  return {
    ok: true,
    state: {
      ...state,
      library: state.library.filter((item) => item.id !== input.planId),
    },
  };
}

export function addPhoto(
  state: AppState,
  input: { movementId: MovementId },
): AddPhotoResult {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return { ok: false, reason: "unknown_movement" };
  const photoId = nextPhotoId(state);
  return {
    ok: true,
    photoId,
    state: {
      ...state,
      movements: state.movements.map((item) =>
        item.id === movement.id
          ? { ...item, photoIds: [...item.photoIds, photoId] }
          : item,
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
  if (!movement.photoIds.includes(input.photoId))
    return { ok: false, reason: "unknown_photo" };
  return {
    ok: true,
    state: {
      ...state,
      movements: state.movements.map((item) =>
        item.id === movement.id
          ? {
              ...item,
              photoIds: item.photoIds.filter((id) => id !== input.photoId),
            }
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
  if (nextIndex < 0 || nextIndex >= movement.photoIds.length)
    return { ok: false, reason: "at_edge" };
  const photoIds = movement.photoIds.slice();
  const current = photoIds[index];
  const neighbor = photoIds[nextIndex];
  if (current === undefined || neighbor === undefined)
    return { ok: false, reason: "unknown_photo" };
  photoIds[index] = neighbor;
  photoIds[nextIndex] = current;
  return {
    ok: true,
    state: {
      ...state,
      movements: state.movements.map((item) =>
        item.id === movement.id ? { ...item, photoIds } : item,
      ),
    },
  };
}

export function nextVisitId(visits: readonly Visit[]): VisitId {
  let max = 0;
  for (const visit of visits) {
    const match = /^visit_([1-9][0-9]*)$/.exec(visit.id);
    if (!match) continue;
    const value = Number(match[1]);
    max = Math.max(max, value);
  }
  const next = `visit_${String(max + 1)}`;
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

export function nextUserMovementId(movements: readonly Movement[]): MovementId {
  let max = 0;
  for (const movement of movements) {
    const match = /^user_([1-9][0-9]*)$/.exec(movement.id);
    if (!match) continue;
    const value = Number(match[1]);
    max = Math.max(max, value);
  }
  const next = `user_${String(max + 1)}`;
  if (!isMovementId(next)) throw new Error("movement");
  return next;
}
