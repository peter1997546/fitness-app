import { designProgram, maintainBuckets, makeBrief, offBuckets } from "./design";
import { compareMovements } from "./gym";
import {
  cleanName,
  day,
  dayCountForWeek,
  isCategoryId,
  isDayId,
  isGymId,
  isMovementId,
  isPhotoId,
  isPlanId,
  isSlotId,
  isVisitId,
  isWeekId,
  slot,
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
  type Week,
  type WeekId,
} from "./program";
import {
  initialState,
  samePlanBody,
  type AppState,
  type CategoryRank,
  type Gym,
  type Movement,
  type Plan,
  type PlanBody,
  type SavedPlan,
  type SetRow,
  type Visit,
  type VisitSlot,
} from "./session";

type StoredVisit = {
  readonly id: Visit["id"];
  readonly weekId: WeekId;
  readonly dayId: DayId;
  readonly trainingDate: string;
  readonly updatedAt: string;
  readonly slots: readonly VisitSlot[];
};

export function toSnapshot(state: AppState) {
  return {
    version: 3 as const,
    plan: snapshotPlan(state.plan),
    library: state.library.map((entry) => ({ ...snapshotPlanFields(entry), name: entry.name })),
    currentGymId: state.currentGymId,
    gyms: state.gyms.map((gym) => ({ id: gym.id, name: gym.name })),
    ranks: state.ranks.map((rank) => ({
      gymId: rank.gymId,
      categoryId: rank.categoryId,
      movementIds: [...rank.movementIds],
    })),
    movements: state.movements.map((movement) => ({
      id: movement.id,
      categoryId: movement.categoryId,
      name: movement.name,
      bias: movement.bias,
      gymIds: [...movement.gymIds],
      photoIds: [...movement.photoIds],
    })),
    visits: state.visits.map((visit) => ({
      id: visit.id,
      planId: visit.planId,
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
  if (input.version === 1) return migrateLegacy(parseLegacyVersion1(input, program));
  if (input.version === 2) return migrateLegacy(parseLegacyVersion2(input, program));
  if (input.version !== 3) return initialState(program);
  return parseVersion3(input, program);
}

function parseVersion3(input: Record<string, unknown>, program: Program): AppState {
  const gyms = parseGyms(input.gyms);
  const gymIds = new Set<string>(gyms.map((item) => item.id));
  const movements = parseMovementsV3(input.movements, program, gymIds);
  const plan = parsePlanV3(input.plan, program);
  const library = alignLibrary(plan, parseLibrary(input.library, program));
  return {
    plan,
    library,
    currentGymId: parseCurrentGym(input.currentGymId, gyms),
    gyms,
    ranks: parseRanks(input.ranks, program, gyms, movements),
    movements,
    visits: parseVisitsV3(input.visits, program, movements, plan, library),
  };
}

function parseLegacyVersion2(
  input: Record<string, unknown>,
  program: Program,
): { plan: PlanBody | null; movements: Movement[]; visits: StoredVisit[] } {
  const movements = parseLegacyMovements(input.movements, program);
  const plan = parsePlanBody(input.plan, program);
  return { plan, movements, visits: parseStoredVisits(input.visits, program, movements, plan) };
}

function parseLegacyVersion1(
  input: Record<string, unknown>,
  program: Program,
): { plan: PlanBody | null; movements: Movement[]; visits: StoredVisit[] } {
  const weekText = input.weekId;
  const weekId = typeof weekText === "string" && isWeekId(weekText) ? weekText : "four_day";
  const plan = planForSavedWeek(weekId);
  const movements = parseLegacyMovements(input.movements, program);
  return { plan, movements, visits: parseStoredVisits(input.visits, program, movements, plan) };
}

function migrateLegacy(legacy: { plan: PlanBody | null; movements: Movement[]; visits: StoredVisit[] }): AppState {
  const plan = legacy.plan ? { id: planId("plan_1"), brief: legacy.plan.brief, week: legacy.plan.week } : null;
  const emptyGyms: readonly GymId[] = [];
  const emptyPhotos: readonly PhotoId[] = [];
  return {
    plan,
    library: [],
    currentGymId: null,
    gyms: [],
    ranks: [],
    movements: legacy.movements.map((movement) => ({ ...movement, gymIds: emptyGyms, photoIds: emptyPhotos })),
    visits: legacy.visits.map((visit) => ({
      ...visit,
      planId: plan && visit.weekId === plan.week.id ? plan.id : legacyPlanId(visit.weekId),
    })),
  };
}

function planId(value: string): PlanId {
  if (!isPlanId(value)) throw new Error("plan");
  return value;
}

function legacyPlanId(weekId: WeekId): PlanId {
  return planId(`plan_legacy_${weekId}`);
}

function parseLegacyMovements(value: unknown, program: Program): Movement[] {
  if (!Array.isArray(value)) return seedMovements(program);
  const seen = new Set<string>();
  const movements: Movement[] = [];
  for (const item of value) {
    const movement = parseLegacyMovement(item, program);
    if (!movement || seen.has(movement.id)) continue;
    seen.add(movement.id);
    movements.push(movement);
  }
  return movements;
}

function parseMovementsV3(value: unknown, program: Program, gymIds: ReadonlySet<string>): Movement[] {
  if (!Array.isArray(value)) return seedMovements(program);
  const seen = new Set<string>();
  const movements: Movement[] = [];
  for (const item of value) {
    const movement = parseMovementV3(item, program, gymIds);
    if (!movement || seen.has(movement.id)) continue;
    seen.add(movement.id);
    movements.push(movement);
  }
  return movements;
}

function seedMovements(program: Program): Movement[] {
  const gymIds: readonly GymId[] = [];
  const photoIds: readonly PhotoId[] = [];
  return program.seedMovements.map((movement) => ({
    id: movement.id,
    categoryId: movement.categoryId,
    name: movement.name,
    bias: movement.bias,
    gymIds,
    photoIds,
  }));
}

function parseLegacyMovement(value: unknown, program: Program): Movement | null {
  const core = parseMovementCore(value, program);
  if (!core) return null;
  const gymIds: readonly GymId[] = [];
  const photoIds: readonly PhotoId[] = [];
  return { ...core, gymIds, photoIds };
}

function parseMovementV3(value: unknown, program: Program, gymIds: ReadonlySet<string>): Movement | null {
  const core = parseMovementCore(value, program);
  if (!core || !isRecord(value)) return null;
  return {
    ...core,
    gymIds: readIds(value.gymIds, isGymId, (id) => gymIds.has(id)),
    photoIds: readIds(value.photoIds, isPhotoId, () => true),
  };
}

function parseMovementCore(
  value: unknown,
  program: Program,
): { id: MovementId; categoryId: CategoryId; name: string; bias: Movement["bias"] } | null {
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

function readIds<T extends string>(
  value: unknown,
  accept: (item: string) => item is T,
  allow: (item: T) => boolean,
): readonly T[] {
  if (!Array.isArray(value)) return [];
  const ids: T[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string" || !accept(item) || seen.has(item) || !allow(item)) continue;
    seen.add(item);
    ids.push(item);
  }
  return ids;
}

function parseGyms(value: unknown): Gym[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const gyms: Gym[] = [];
  for (const item of value) {
    const gym = parseGym(item);
    if (!gym || seen.has(gym.id)) continue;
    seen.add(gym.id);
    gyms.push(gym);
  }
  return gyms;
}

function parseGym(value: unknown): Gym | null {
  if (!isRecord(value)) return null;
  if (typeof value.id !== "string" || !isGymId(value.id)) return null;
  const name = parseStoredName(value.name);
  if (!name) return null;
  return { id: value.id, name };
}

function parseStoredName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = cleanName(value);
  if (!cleaned.ok) return null;
  return cleaned.name;
}

function parseCurrentGym(value: unknown, gyms: readonly Gym[]): GymId | null {
  if (typeof value !== "string" || !isGymId(value)) return null;
  if (!gyms.some((item) => item.id === value)) return null;
  return value;
}

function parseLibrary(value: unknown, program: Program): SavedPlan[] {
  if (!Array.isArray(value)) return [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const library: SavedPlan[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const plan = parsePlanV3(item, program);
    const name = parseStoredName(item.name);
    if (!plan || name === null) continue;
    if (seenIds.has(plan.id) || seenNames.has(name)) continue;
    seenIds.add(plan.id);
    seenNames.add(name);
    library.push({ id: plan.id, brief: plan.brief, week: plan.week, name });
  }
  return library;
}

function alignLibrary(plan: Plan | null, library: readonly SavedPlan[]): readonly SavedPlan[] {
  if (!plan) return library;
  const index = library.findIndex((item) => item.id === plan.id);
  if (index < 0) return library;
  const entry = library[index];
  if (!entry || samePlanBody(entry, plan)) return library;
  return library.map((item, itemIndex) =>
    itemIndex === index ? { id: item.id, name: item.name, brief: plan.brief, week: plan.week } : item,
  );
}

function parseRanks(
  value: unknown,
  program: Program,
  gyms: readonly Gym[],
  movements: readonly Movement[],
): CategoryRank[] {
  if (!Array.isArray(value)) return [];
  const gymIds = new Set<string>(gyms.map((item) => item.id));
  const seen = new Set<string>();
  const ranks: CategoryRank[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const gymId = item.gymId;
    const categoryId = item.categoryId;
    if (typeof gymId !== "string" || !isGymId(gymId) || !gymIds.has(gymId)) continue;
    if (typeof categoryId !== "string" || !isCategoryId(categoryId)) continue;
    if (!program.categories.some((category) => category.id === categoryId)) continue;
    const key = `${gymId}\0${categoryId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const members = movements.filter((movement) => movement.categoryId === categoryId && movement.gymIds.includes(gymId));
    const memberIds = new Set<string>(members.map((movement) => movement.id));
    const listed: MovementId[] = [];
    const used = new Set<string>();
    if (Array.isArray(item.movementIds)) {
      for (const id of item.movementIds) {
        if (typeof id !== "string" || !isMovementId(id) || !memberIds.has(id) || used.has(id)) continue;
        used.add(id);
        listed.push(id);
      }
    }
    const missing = members.filter((movement) => !used.has(movement.id)).slice().sort(compareMovements);
    const movementIds = [...listed, ...missing.map((movement) => movement.id)];
    if (movementIds.length === 0) continue;
    ranks.push({ gymId, categoryId, movementIds });
  }
  return ranks;
}

function parseStoredVisits(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: PlanBody | null,
): StoredVisit[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const visits: StoredVisit[] = [];
  for (const item of value) {
    const visit = parseStoredVisit(item, program, movements, plan);
    if (!visit || seen.has(visit.id)) continue;
    seen.add(visit.id);
    visits.push(visit);
  }
  return visits;
}

function parseStoredVisit(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: PlanBody | null,
): StoredVisit | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const weekId = value.weekId;
  const dayId = value.dayId;
  const trainingDate = value.trainingDate;
  const updatedAt = value.updatedAt;
  if (typeof id !== "string" || !isVisitId(id)) return null;
  if (typeof weekId !== "string" || !isWeekId(weekId)) return null;
  if (typeof dayId !== "string" || !isDayId(dayId)) return null;
  const dayPlan = dayForLegacyVisit(program, plan, weekId, dayId);
  if (!dayPlan) return null;
  if (typeof trainingDate !== "string" || !isTrainingDate(trainingDate)) return null;
  if (typeof updatedAt !== "string") return null;
  return { id, weekId, dayId, trainingDate, updatedAt, slots: repairSlots(value.slots, dayPlan, program, movements) };
}

function parseVisitsV3(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: Plan | null,
  library: readonly SavedPlan[],
): Visit[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const visits: Visit[] = [];
  for (const item of value) {
    const visit = parseVisitV3(item, program, movements, plan, library);
    if (!visit || seen.has(visit.id)) continue;
    seen.add(visit.id);
    visits.push(visit);
  }
  return visits;
}

function parseVisitV3(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: Plan | null,
  library: readonly SavedPlan[],
): Visit | null {
  if (!isRecord(value)) return null;
  const id = value.id;
  const storedPlanId = value.planId;
  const weekId = value.weekId;
  const dayId = value.dayId;
  const trainingDate = value.trainingDate;
  const updatedAt = value.updatedAt;
  if (typeof id !== "string" || !isVisitId(id)) return null;
  if (typeof storedPlanId !== "string" || !isPlanId(storedPlanId)) return null;
  if (typeof weekId !== "string" || !isWeekId(weekId)) return null;
  if (typeof dayId !== "string" || !isDayId(dayId)) return null;
  const dayPlan = dayForStoredVisit(program, plan, library, storedPlanId, weekId, dayId);
  if (!dayPlan) return null;
  if (typeof trainingDate !== "string" || !isTrainingDate(trainingDate)) return null;
  if (typeof updatedAt !== "string") return null;
  return {
    id,
    planId: storedPlanId,
    weekId,
    dayId,
    trainingDate,
    updatedAt,
    slots: repairSlots(value.slots, dayPlan, program, movements),
  };
}

function dayForLegacyVisit(program: Program, plan: PlanBody | null, weekId: WeekId, dayId: DayId): Day | null {
  if (plan?.week.id === weekId) {
    const planned = plan.week.days.find((item) => item.id === dayId);
    if (planned) return planned;
  }
  return day(program, { weekId, dayId });
}

function dayForStoredVisit(
  program: Program,
  plan: Plan | null,
  library: readonly SavedPlan[],
  planIdValue: PlanId,
  weekId: WeekId,
  dayId: DayId,
): Day | null {
  if (plan?.id === planIdValue) {
    const planned = plan.week.days.find((item) => item.id === dayId);
    if (planned) return planned;
  }
  const saved = library.find((item) => item.id === planIdValue);
  if (saved) {
    const planned = saved.week.days.find((item) => item.id === dayId);
    if (planned) return planned;
  }
  return day(program, { weekId, dayId });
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
  return snapshotPlanFields(plan);
}

function snapshotWeek(week: Week) {
  return {
    id: week.id,
    dayCount: week.dayCount,
    days: week.days.map((dayPlan) => ({
      id: dayPlan.id,
      label: dayPlan.label,
      blocks: dayPlan.blocks.map((block) => ({ slotId: block.slotId, sets: block.sets })),
    })),
  };
}

function snapshotPlanFields(plan: Plan) {
  const week = snapshotWeek(plan.week);
  if (plan.brief === null) return { id: plan.id, placed: true, week };
  return {
    id: plan.id,
    dayCount: plan.brief.dayCount,
    recovery: plan.brief.recovery,
    priority: [...plan.brief.priority],
    maintain: [...maintainBuckets(plan.brief)],
    off: [...offBuckets(plan.brief)],
    week,
  };
}

function planForSavedWeek(weekId: WeekId): PlanBody | null {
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

function parsePlanV3(value: unknown, program: Program): Plan | null {
  const body = parsePlanBody(value, program);
  if (!body || !isRecord(value)) return null;
  if (typeof value.id !== "string" || !isPlanId(value.id)) return null;
  return { id: value.id, brief: body.brief, week: body.week };
}

function parsePlanBody(value: unknown, program: Program): PlanBody | null {
  if (!isRecord(value)) return null;
  if (value.placed === true) return parsePlacedBody(value, program);
  if (typeof value.dayCount !== "number" || typeof value.recovery !== "string") return null;
  const priority = stringList(value.priority);
  const maintain = stringList(value.maintain);
  const off = value.off === undefined ? [] : stringList(value.off);
  if (!priority || !maintain || !off) return null;
  const made = makeBrief({
    dayCount: value.dayCount,
    recovery: value.recovery,
    priority,
    maintain,
    off,
  });
  if (!made.ok) return null;
  const week = parseStoredWeek(value.week, program);
  if (!week || week.dayCount !== made.brief.dayCount) return null;
  return { brief: made.brief, week };
}

function parsePlacedBody(value: Record<string, unknown>, program: Program): PlanBody | null {
  const week = parseStoredWeek(value.week, program);
  if (!week || !placedSets(week)) return null;
  return { brief: null, week };
}

function placedSets(week: Week): boolean {
  for (const day of week.days) {
    for (const block of day.blocks) {
      if (block.sets < 2 || block.sets > 10) return false;
    }
  }
  return true;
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
