import { compareMovements } from "./gym";
import { boardFromWeek, type ManualBoard } from "./placement";
import {
  category,
  cleanName,
  day,
  isBlockId,
  isCategoryId,
  isDayId,
  isGymId,
  isMovementId,
  isPhotoId,
  isPlanId,
  isVisitId,
  isWeekId,
  nextBlockId,
  weekIdForDayCount,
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
  type Range,
  type VisitId,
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
  type RpLink,
  type PlanBody,
  type SavedPlan,
  type SetRow,
  type Visit,
  type VisitSlot,
} from "./session";

const LEGACY_SLOT: Readonly<Record<string, string>> = {
  vertical_pull: "lat_vertical",
  straight_arm: "lat_horizontal",
  lateral_raise: "side_delt_isolation",
  rear_fly: "rear_delt_isolation",
  horizontal_press: "chest_horizontal",
  incline_press: "chest_incline",
  horizontal_row: "mid_back_row",
  overhead_extension: "triceps_overhead",
  arms_down_extension: "triceps_pushdown",
  curl: "biceps_isolation",
  squat_pattern: "quad_squat",
  knee_extension: "quad_isolation",
  hinge: "glute_compound",
  seated_leg_curl: "hamstring_isolation",
  hip_abduction: "glute_isolation",
};

const LEGACY_CATEGORY: Readonly<Record<string, string>> = {
  shoulder_adduction_pull: "lat_vertical",
  close_elbow_pull: "lat_horizontal",
  shoulder_abduction: "side_delt_isolation",
  horizontal_abduction: "rear_delt_isolation",
  flat_press: "chest_horizontal",
  incline_press: "chest_incline",
  open_elbow_row: "mid_back_row",
  overhead_elbow_extension: "triceps_overhead",
  arms_down_elbow_extension: "triceps_pushdown",
  elbow_flexion: "biceps_isolation",
  squat: "quad_squat",
  knee_extension: "quad_isolation",
  hip_hinge: "glute_compound",
  seated_knee_flexion: "hamstring_isolation",
  hip_abduction: "glute_isolation",
};

const LEGACY_MOVEMENT: Readonly<Record<string, string>> = {
  straight_arm_pulldown: "lat_vertical",
  single_arm_low_pulldown: "lat_vertical",
  skull_crusher: "triceps_overhead",
};

function currentCategory(program: Program, value: string): CategoryId | null {
  if (!isCategoryId(value)) return null;
  if (!category(program, { categoryId: value })) return null;
  return value;
}

function resolveCategory(
  program: Program,
  raw: string,
  movementId: string | null,
): CategoryId | null {
  const current = currentCategory(program, raw);
  if (current) return current;
  if (movementId) {
    const overridden = LEGACY_MOVEMENT[movementId];
    if (overridden) {
      const moved = currentCategory(program, overridden);
      if (moved) return moved;
    }
  }
  const mapped = LEGACY_CATEGORY[raw];
  if (!mapped) return null;
  return currentCategory(program, mapped);
}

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
    version: 4 as const,
    plan: snapshotPlan(state.plan),
    library: state.library.map((entry) => ({
      ...snapshotPlanFields(entry),
      name: entry.name,
    })),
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
      note: movement.note,
      peakResetAt: movement.peakResetAt,
    })),
    rpLinks: state.rpLinks.map((link) => ({
      rpId: link.rpId,
      movementId: link.movementId,
    })),
    draft: snapshotDraft(state.draft),
    visits: state.visits.map((visit) => {
      const stored = {
        id: visit.id,
        planId: visit.planId,
        weekId: visit.weekId,
        dayId: visit.dayId,
        trainingDate: visit.trainingDate,
        updatedAt: visit.updatedAt,
        slots: visit.slots.map((log) => ({
          blockId: log.blockId,
          categoryId: log.categoryId,
          movementId: log.movementId,
          rows: log.rows.map((row) => ({ weight: row.weight, reps: row.reps })),
        })),
      };
      if (visit.rpLogId === undefined) return stored;
      return { ...stored, rpLogId: visit.rpLogId };
    }),
  };
}

export function parseSnapshot(input: unknown, program: Program): AppState {
  if (!isRecord(input)) return initialState(program);
  if (input["version"] === 1)
    return migrateLegacy(parseLegacyVersion1(input, program));
  if (input["version"] === 2)
    return migrateLegacy(parseLegacyVersion2(input, program));
  if (input["version"] === 3 || input["version"] === 4)
    return parseVersion3(input, program);
  return initialState(program);
}

function parseVersion3(
  input: Record<string, unknown>,
  program: Program,
): AppState {
  const gyms = parseGyms(input["gyms"]);
  const gymIds = new Set<string>(gyms.map((item) => item.id));
  const movements = parseMovementsV3(input["movements"], program, gymIds);
  const plan = parsePlanV3(input["plan"], program);
  const library = alignLibrary(plan, parseLibrary(input["library"], program));
  return {
    plan,
    library,
    currentGymId: parseCurrentGym(input["currentGymId"], gyms),
    gyms,
    ranks: parseRanks(input["ranks"], program, gyms, movements),
    movements,
    rpLinks: parseRpLinks(input["rpLinks"], movements),
    visits: parseVisitsV3(input["visits"], program, movements, plan, library),
    draft: parseDraft(input["draft"], program),
  };
}

function parseLegacyVersion2(
  input: Record<string, unknown>,
  program: Program,
): { plan: PlanBody | null; movements: Movement[]; visits: StoredVisit[] } {
  const movements = parseLegacyMovements(input["movements"], program);
  const plan = parsePlanBody(input["plan"], program);
  return {
    plan,
    movements,
    visits: parseStoredVisits(input["visits"], program, movements, plan),
  };
}

function parseLegacyVersion1(
  input: Record<string, unknown>,
  program: Program,
): { plan: PlanBody | null; movements: Movement[]; visits: StoredVisit[] } {
  const plan = null;
  const movements = parseLegacyMovements(input["movements"], program);
  return {
    plan,
    movements,
    visits: parseStoredVisits(input["visits"], program, movements, plan),
  };
}

function migrateLegacy(legacy: {
  plan: PlanBody | null;
  movements: Movement[];
  visits: StoredVisit[];
}): AppState {
  const plan = legacy.plan
    ? { id: planId("plan_1"), week: legacy.plan.week }
    : null;
  const emptyGyms: readonly GymId[] = [];
  const emptyPhotos: readonly PhotoId[] = [];
  return {
    plan,
    library: [],
    currentGymId: null,
    gyms: [],
    ranks: [],
    movements: legacy.movements.map((movement) => ({
      ...movement,
      gymIds: emptyGyms,
      photoIds: emptyPhotos,
    })),
    rpLinks: [],
    draft: null,
    visits: legacy.visits.map((visit) => ({
      ...visit,
      planId:
        plan && visit.weekId === plan.week.id
          ? plan.id
          : legacyPlanId(visit.weekId),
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
  if (!isUnknownList(value)) return seedMovements(program);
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

function parseMovementsV3(
  value: unknown,
  program: Program,
  gymIds: ReadonlySet<string>,
): Movement[] {
  if (!isUnknownList(value)) return seedMovements(program);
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
    note: "",
    peakResetAt: null,
  }));
}

function parseLegacyMovement(
  value: unknown,
  program: Program,
): Movement | null {
  const core = parseMovementCore(value, program);
  if (!core) return null;
  const gymIds: readonly GymId[] = [];
  const photoIds: readonly PhotoId[] = [];
  return {
    ...core,
    gymIds,
    photoIds,
    note: storedNote(value),
    peakResetAt: storedPeakResetAt(value),
  };
}

function parseMovementV3(
  value: unknown,
  program: Program,
  gymIds: ReadonlySet<string>,
): Movement | null {
  const core = parseMovementCore(value, program);
  if (!core || !isRecord(value)) return null;
  return {
    ...core,
    gymIds: readIds(value["gymIds"], isGymId, (id) => gymIds.has(id)),
    photoIds: readIds(value["photoIds"], isPhotoId, () => true),
    note: storedNote(value),
    peakResetAt: storedPeakResetAt(value),
  };
}

function storedNote(value: unknown): string {
  if (!isRecord(value)) return "";
  return typeof value["note"] === "string" ? value["note"] : "";
}

function storedPeakResetAt(value: unknown): string | null {
  if (!isRecord(value)) return null;
  if (typeof value["peakResetAt"] !== "string") return null;
  if (!Number.isFinite(Date.parse(value["peakResetAt"]))) return null;
  return value["peakResetAt"];
}

function parseMovementCore(
  value: unknown,
  program: Program,
): {
  id: MovementId;
  categoryId: CategoryId;
  name: string;
  bias: Movement["bias"];
} | null {
  if (!isRecord(value)) return null;
  const id = value["id"];
  const categoryId = value["categoryId"];
  const name = value["name"];
  const bias = value["bias"];
  if (typeof id !== "string" || !isMovementId(id)) return null;
  if (typeof categoryId !== "string") return null;
  const resolved = resolveCategory(program, categoryId, id);
  if (!resolved) return null;
  if (typeof name !== "string") return null;
  const cleaned = cleanName(name);
  if (!cleaned.ok) return null;
  if (bias !== "match" && bias !== "shifted") return null;
  return { id, categoryId: resolved, name: cleaned.name, bias };
}

function readIds<T extends string>(
  value: unknown,
  accept: (item: string) => item is T,
  allow: (item: T) => boolean,
): readonly T[] {
  if (!isUnknownList(value)) return [];
  const ids: T[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (
      typeof item !== "string" ||
      !accept(item) ||
      seen.has(item) ||
      !allow(item)
    )
      continue;
    seen.add(item);
    ids.push(item);
  }
  return ids;
}

function liveMovementId(
  value: unknown,
  live: ReadonlySet<string>,
): MovementId | null {
  if (typeof value !== "string" || !isMovementId(value) || !live.has(value)) {
    return null;
  }
  return value;
}

function parseRpLink(
  item: unknown,
  live: ReadonlySet<string>,
  seen: Set<string>,
): RpLink | null {
  if (!isRecord(item)) return null;
  const rpId = item["rpId"];
  if (typeof rpId !== "string" || rpId.length === 0) return null;
  const movementId = liveMovementId(item["movementId"], live);
  if (!movementId || seen.has(rpId)) return null;
  seen.add(rpId);
  return { rpId, movementId };
}

function parseRpLinks(
  value: unknown,
  movements: readonly Movement[],
): RpLink[] {
  if (!isUnknownList(value)) return [];
  const live = new Set<string>();
  for (const movement of movements) live.add(movement.id);
  const seen = new Set<string>();
  const links: RpLink[] = [];
  for (const item of value) {
    const link = parseRpLink(item, live, seen);
    if (link) links.push(link);
  }
  return links;
}

function parseGyms(value: unknown): Gym[] {
  if (!isUnknownList(value)) return [];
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
  if (typeof value["id"] !== "string" || !isGymId(value["id"])) return null;
  const name = parseStoredName(value["name"]);
  if (!name) return null;
  return { id: value["id"], name };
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
  if (!isUnknownList(value)) return [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const library: SavedPlan[] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const plan = parsePlanV3(item, program);
    const name = parseStoredName(item["name"]);
    if (!plan || name === null) continue;
    if (seenIds.has(plan.id) || seenNames.has(name)) continue;
    seenIds.add(plan.id);
    seenNames.add(name);
    library.push({ id: plan.id, week: plan.week, name });
  }
  return library;
}

function alignLibrary(
  plan: Plan | null,
  library: readonly SavedPlan[],
): readonly SavedPlan[] {
  if (!plan) return library;
  const index = library.findIndex((item) => item.id === plan.id);
  if (index < 0) return library;
  const entry = library[index];
  if (!entry || samePlanBody(entry, plan)) return library;
  return library.map((item, itemIndex) =>
    itemIndex === index
      ? { id: item.id, name: item.name, week: plan.week }
      : item,
  );
}

function listedRankIds(
  value: unknown,
  memberIds: ReadonlySet<string>,
): { listed: MovementId[]; used: Set<string> } {
  const listed: MovementId[] = [];
  const used = new Set<string>();
  if (!isUnknownList(value)) return { listed, used };
  for (const id of value) {
    if (
      typeof id !== "string" ||
      !isMovementId(id) ||
      !memberIds.has(id) ||
      used.has(id)
    ) {
      continue;
    }
    used.add(id);
    listed.push(id);
  }
  return { listed, used };
}

function rankMembers(
  movements: readonly Movement[],
  categoryId: CategoryId,
  gymId: GymId,
): Movement[] {
  return movements.filter(
    (movement) =>
      movement.categoryId === categoryId && movement.gymIds.includes(gymId),
  );
}

function parseRankItem(
  item: unknown,
  program: Program,
  gymIds: ReadonlySet<string>,
  movements: readonly Movement[],
  seen: Set<string>,
): CategoryRank | null {
  if (!isRecord(item)) return null;
  const gymId = item["gymId"];
  const categoryId = item["categoryId"];
  if (typeof gymId !== "string" || !isGymId(gymId) || !gymIds.has(gymId)) {
    return null;
  }
  if (typeof categoryId !== "string") return null;
  const resolved = resolveCategory(program, categoryId, null);
  if (!resolved) return null;
  const key = `${gymId}\0${resolved}`;
  if (seen.has(key)) return null;
  seen.add(key);
  const members = rankMembers(movements, resolved, gymId);
  const memberIds = new Set<string>(members.map((movement) => movement.id));
  const { listed, used } = listedRankIds(item["movementIds"], memberIds);
  const missing = members
    .filter((movement) => !used.has(movement.id))
    .slice()
    .sort(compareMovements);
  const movementIds = [...listed, ...missing.map((movement) => movement.id)];
  if (movementIds.length === 0) return null;
  return { gymId, categoryId: resolved, movementIds };
}

function parseRanks(
  value: unknown,
  program: Program,
  gyms: readonly Gym[],
  movements: readonly Movement[],
): CategoryRank[] {
  if (!isUnknownList(value)) return [];
  const gymIds = new Set<string>(gyms.map((item) => item.id));
  const seen = new Set<string>();
  const ranks: CategoryRank[] = [];
  for (const item of value) {
    const rank = parseRankItem(item, program, gymIds, movements, seen);
    if (rank) ranks.push(rank);
  }
  return ranks;
}

function parseStoredVisits(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: PlanBody | null,
): StoredVisit[] {
  if (!isUnknownList(value)) return [];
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

function storedVisitIds(value: Record<string, unknown>): {
  id: VisitId;
  weekId: WeekId;
  dayId: DayId;
  trainingDate: string;
  updatedAt: string;
} | null {
  const id = value["id"];
  const weekId = value["weekId"];
  const dayId = value["dayId"];
  const trainingDate = value["trainingDate"];
  const updatedAt = value["updatedAt"];
  if (typeof id !== "string" || !isVisitId(id)) return null;
  if (typeof weekId !== "string" || !isWeekId(weekId)) return null;
  if (typeof dayId !== "string" || !isDayId(dayId)) return null;
  if (typeof trainingDate !== "string" || !isTrainingDate(trainingDate)) {
    return null;
  }
  if (typeof updatedAt !== "string") return null;
  return { id, weekId, dayId, trainingDate, updatedAt };
}

function parseStoredVisit(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: PlanBody | null,
): StoredVisit | null {
  if (!isRecord(value)) return null;
  const ids = storedVisitIds(value);
  if (!ids) return null;
  const dayPlan = dayForLegacyVisit(program, plan, ids.weekId, ids.dayId);
  return {
    ...ids,
    slots: dayPlan
      ? repairSlots(value["slots"], dayPlan, program, movements)
      : keepKnownSlots(value["slots"], program, movements),
  };
}

function parseVisitsV3(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: Plan | null,
  library: readonly SavedPlan[],
): Visit[] {
  if (!isUnknownList(value)) return [];
  const seen = new Set<string>();
  const seenLogs = new Set<string>();
  const visits: Visit[] = [];
  for (const item of value) {
    const visit = parseVisitV3(item, program, movements, plan, library);
    if (!visit || seen.has(visit.id)) continue;
    if (visit.rpLogId !== undefined && seenLogs.has(visit.rpLogId)) continue;
    seen.add(visit.id);
    if (visit.rpLogId !== undefined) seenLogs.add(visit.rpLogId);
    visits.push(visit);
  }
  return visits;
}

function visitV3Ids(value: Record<string, unknown>): {
  id: VisitId;
  planId: PlanId;
  weekId: WeekId;
  dayId: DayId;
  trainingDate: string;
  updatedAt: string;
} | null {
  const stored = storedVisitIds(value);
  if (!stored) return null;
  const storedPlanId = value["planId"];
  if (typeof storedPlanId !== "string" || !isPlanId(storedPlanId)) return null;
  return { ...stored, planId: storedPlanId };
}

function parseVisitV3(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
  plan: Plan | null,
  library: readonly SavedPlan[],
): Visit | null {
  if (!isRecord(value)) return null;
  const ids = visitV3Ids(value);
  if (!ids) return null;
  const rpLogId = readRpLogId(value["rpLogId"]);
  const dayPlan = dayForStoredVisit(
    program,
    plan,
    library,
    ids.planId,
    ids.weekId,
    ids.dayId,
  );
  const visit: Visit = {
    id: ids.id,
    planId: ids.planId,
    weekId: ids.weekId,
    dayId: ids.dayId,
    trainingDate: ids.trainingDate,
    updatedAt: ids.updatedAt,
    slots: dayPlan
      ? repairSlots(value["slots"], dayPlan, program, movements)
      : keepKnownSlots(value["slots"], program, movements),
  };
  if (rpLogId === undefined) return visit;
  return { ...visit, rpLogId };
}

function dayForLegacyVisit(
  program: Program,
  plan: PlanBody | null,
  weekId: WeekId,
  dayId: DayId,
): Day | null {
  if (plan?.week.id === weekId) {
    const planned = plan.week.days.find((item) => item.id === dayId);
    if (planned) return planned;
  }
  return catalogDay(program, weekId, dayId);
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
  return catalogDay(program, weekId, dayId);
}

function catalogDay(
  program: Program,
  weekId: WeekId,
  dayId: DayId,
): Day | null {
  const found = day(program, { weekId, dayId });
  if (!found || found.blocks.length === 0) return null;
  return found;
}

type KeptSlot = {
  categoryId: CategoryId;
  blockId: BlockId | null;
  item: Record<string, unknown>;
};

function collectKnownSlots(value: unknown, program: Program): KeptSlot[] {
  if (!isUnknownList(value)) return [];
  const kept: KeptSlot[] = [];
  const seenBlock = new Set<string>();
  const seenCategory = new Set<string>();
  for (const item of value) {
    if (!isRecord(item)) continue;
    const categoryId = readBlockCategory(item, program);
    if (!categoryId || categoryId === "skip") continue;
    const blockId = readStoredBlockId(item);
    if (blockId) {
      if (seenBlock.has(blockId)) continue;
      seenBlock.add(blockId);
      kept.push({ categoryId, blockId, item });
      continue;
    }
    if (seenCategory.has(categoryId)) continue;
    seenCategory.add(categoryId);
    kept.push({ categoryId, blockId: null, item });
  }
  return kept;
}

function slotFromKept(
  slot: KeptSlot,
  ids: string[],
  movements: readonly Movement[],
): VisitSlot {
  const blockId = slot.blockId ?? takeBlockId(ids);
  const movement = movementOnSlot(
    slot.item["movementId"],
    slot.categoryId,
    movements,
  );
  const rows = isUnknownList(slot.item["rows"]) ? slot.item["rows"] : [];
  return {
    blockId,
    categoryId: slot.categoryId,
    movementId: movement?.id ?? null,
    rows: movement
      ? repairRows(slot.item["rows"], rows.length)
      : rows.map(() => ({ weight: "", reps: "" })),
  };
}

function keepKnownSlots(
  value: unknown,
  program: Program,
  movements: readonly Movement[],
): VisitSlot[] {
  const kept = collectKnownSlots(value, program);
  const ids: string[] = [];
  for (const slot of kept) {
    if (slot.blockId) ids.push(slot.blockId);
  }
  return kept.map((slot) => slotFromKept(slot, ids, movements));
}

function repairSlots(
  value: unknown,
  dayPlan: Day,
  program: Program,
  movements: readonly Movement[],
): VisitSlot[] {
  const rawSlots = isUnknownList(value) ? value.filter(isRecord) : [];
  const used = new Set<Record<string, unknown>>();
  return dayPlan.blocks.map((block) => {
    const matched =
      rawSlots.find(
        (item) => !used.has(item) && readStoredBlockId(item) === block.id,
      ) ??
      rawSlots.find((item) => {
        if (used.has(item) || readStoredBlockId(item)) return false;
        return readBlockCategory(item, program) === block.categoryId;
      });
    if (matched) used.add(matched);
    return repairSlot(matched, block, movements);
  });
}

function repairSlot(
  raw: Record<string, unknown> | undefined,
  block: Block,
  movements: readonly Movement[],
): VisitSlot {
  const blank = blankSlot(block);
  if (!raw) return blank;
  const movement = movementOnSlot(
    raw["movementId"],
    block.categoryId,
    movements,
  );
  if (!movement) return blank;
  return {
    blockId: block.id,
    categoryId: block.categoryId,
    movementId: movement.id,
    rows: repairRows(raw["rows"], block.sets),
  };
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
  const list = isUnknownList(value) ? value : [];
  const rows: SetRow[] = [];
  for (let index = 0; index < sets; index += 1) {
    const item = list[index];
    if (!isRecord(item)) {
      rows.push({ weight: "", reps: "" });
      continue;
    }
    rows.push({
      weight: typeof item["weight"] === "string" ? item["weight"] : "",
      reps: typeof item["reps"] === "string" ? item["reps"] : "",
    });
  }
  return rows;
}

function blankSlot(block: Block): VisitSlot {
  const rows: SetRow[] = [];
  for (let index = 0; index < block.sets; index += 1)
    rows.push({ weight: "", reps: "" });
  return {
    blockId: block.id,
    categoryId: block.categoryId,
    movementId: null,
    rows,
  };
}

function takeBlockId(ids: string[]): BlockId {
  const id = nextBlockId(ids);
  ids.push(id);
  return id;
}

function snapshotDraft(draft: ManualBoard | null) {
  if (!draft) return null;
  return {
    dayCount: draft.dayCount,
    days: draft.days.map((dayPlan) => ({
      id: dayPlan.id,
      label: dayPlan.label,
      blocks: dayPlan.blocks.map((block) => ({
        id: block.id,
        categoryId: block.categoryId,
        sets: block.sets,
        reps: [block.reps[0], block.reps[1]],
      })),
    })),
  };
}

function parseDraft(value: unknown, program: Program): ManualBoard | null {
  if (!isRecord(value)) return null;
  const dayCount = value["dayCount"];
  if (dayCount !== 3 && dayCount !== 4 && dayCount !== 5 && dayCount !== 6)
    return null;
  const week = parseStoredWeek(
    { id: weekIdForDayCount(dayCount), dayCount, days: value["days"] },
    program,
    true,
  );
  if (!week) return null;
  return boardFromWeek(program, week);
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
      blocks: dayPlan.blocks.map((block) => ({
        id: block.id,
        categoryId: block.categoryId,
        sets: block.sets,
        reps: [block.reps[0], block.reps[1]],
      })),
    })),
  };
}

function snapshotPlanFields(plan: Plan) {
  return { id: plan.id, week: snapshotWeek(plan.week) };
}

function parsePlanV3(value: unknown, program: Program): Plan | null {
  const body = parsePlanBody(value, program);
  if (!body || !isRecord(value)) return null;
  if (typeof value["id"] !== "string" || !isPlanId(value["id"])) return null;
  return { id: value["id"], week: body.week };
}

function parsePlanBody(value: unknown, program: Program): PlanBody | null {
  if (!isRecord(value)) return null;
  const manual =
    value["placed"] === true || typeof value["dayCount"] !== "number";
  const week = parseStoredWeek(value["week"], program, manual);
  if (!week || !week.days.some((dayPlan) => dayPlan.blocks.length > 0))
    return null;
  if (manual && !placedSets(week)) return null;
  return { week };
}

function placedSets(week: Week): boolean {
  for (const dayPlan of week.days) {
    for (const block of dayPlan.blocks) {
      if (block.sets < 2 || block.sets > 10) return false;
    }
  }
  return true;
}

const STORED_WEEKS = [
  { id: "three_day", dayCount: 3 },
  { id: "four_day", dayCount: 4 },
  { id: "five_day", dayCount: 5 },
  { id: "six_day", dayCount: 6 },
] as const;

function parseStoredWeek(
  value: unknown,
  program: Program,
  manual: boolean,
): Week | null {
  if (!isRecord(value)) return null;
  const days = parseStoredDays(value["days"], program, manual);
  if (!days) return null;
  for (const shape of STORED_WEEKS) {
    if (
      value["id"] === shape.id &&
      value["dayCount"] === shape.dayCount &&
      days.length === shape.dayCount
    ) {
      return storedWeek(shape.id, days);
    }
  }
  return null;
}

function storedWeek(
  id: (typeof STORED_WEEKS)[number]["id"],
  days: Day[],
): Week {
  if (id === "three_day") return { id, dayCount: 3, days };
  if (id === "four_day") return { id, dayCount: 4, days };
  if (id === "five_day") return { id, dayCount: 5, days };
  return { id: "six_day", dayCount: 6, days };
}

type StoredBlockDraft = {
  readonly categoryId: CategoryId;
  readonly sets: number;
  readonly id: BlockId | null;
  readonly reps: Range;
};

type StoredDayDraft = {
  readonly id: DayId;
  readonly label: string;
  readonly blocks: readonly StoredBlockDraft[];
};

function parseStoredDays(
  value: unknown,
  program: Program,
  manual: boolean,
): Day[] | null {
  if (!isUnknownList(value)) return null;
  const seen = new Set<string>();
  const days: StoredDayDraft[] = [];
  for (const item of value) {
    const parsed = parseStoredDay(item, program, manual);
    if (!parsed || seen.has(parsed.id)) return null;
    seen.add(parsed.id);
    days.push(parsed);
  }
  return assignBlockIds(days);
}

function parseStoredDay(
  value: unknown,
  program: Program,
  manual: boolean,
): StoredDayDraft | null {
  if (!isRecord(value)) return null;
  const id = value["id"];
  const label = value["label"];
  if (typeof id !== "string" || !isDayId(id)) return null;
  if (typeof label !== "string" || label.length === 0) return null;
  const blocks = parseStoredBlocks(value["blocks"], program, manual);
  if (!blocks) return null;
  return { id, label, blocks };
}

function parseStoredBlocks(
  value: unknown,
  program: Program,
  manual: boolean,
): StoredBlockDraft[] | null {
  if (!isUnknownList(value)) return null;
  const blocks: StoredBlockDraft[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    const parsed = parseStoredBlock(item, program, manual);
    if (parsed === null) return null;
    if (parsed === "skip") continue;
    blocks.push(parsed);
  }
  return blocks;
}

function parseStoredBlock(
  item: Record<string, unknown>,
  program: Program,
  manual: boolean,
): StoredBlockDraft | "skip" | null {
  const categoryId = readBlockCategory(item, program);
  if (categoryId === "skip") return "skip";
  if (!categoryId) return null;
  const found = category(program, { categoryId });
  if (!found) return null;
  const sets = item["sets"];
  if (typeof sets !== "number" || !Number.isInteger(sets) || sets < 1)
    return null;
  if (manual && (sets < 2 || sets > 10)) return null;
  return {
    categoryId,
    sets,
    id: readStoredBlockId(item),
    reps: readStoredReps(item["reps"], found.reps),
  };
}

function assignBlockIds(days: readonly StoredDayDraft[]): Day[] {
  const counts = new Map<string, number>();
  for (const dayPlan of days) {
    for (const block of dayPlan.blocks) {
      if (!block.id) continue;
      counts.set(block.id, (counts.get(block.id) ?? 0) + 1);
    }
  }
  const reserved: string[] = [];
  for (const dayPlan of days) {
    for (const block of dayPlan.blocks) {
      if (block.id && counts.get(block.id) === 1) reserved.push(block.id);
    }
  }
  const assigned = reserved.slice();
  return days.map((dayPlan) => ({
    id: dayPlan.id,
    label: dayPlan.label,
    blocks: dayPlan.blocks.map((block) => {
      if (block.id && counts.get(block.id) === 1) {
        return {
          id: block.id,
          categoryId: block.categoryId,
          sets: block.sets,
          reps: block.reps,
        };
      }
      const id = takeBlockId(assigned);
      return {
        id,
        categoryId: block.categoryId,
        sets: block.sets,
        reps: block.reps,
      };
    }),
  }));
}

function readStoredBlockId(item: Record<string, unknown>): BlockId | null {
  if (typeof item["blockId"] !== "string" || !isBlockId(item["blockId"])) {
    if (typeof item["id"] !== "string" || !isBlockId(item["id"])) return null;
    return item["id"];
  }
  return item["blockId"];
}

function readStoredReps(value: unknown, fallback: Range): Range {
  const copy: Range = [fallback[0], fallback[1]];
  if (!isUnknownList(value) || value.length !== 2) return copy;
  const low = value[0];
  const high = value[1];
  if (typeof low !== "number" || typeof high !== "number") return copy;
  if (
    !Number.isInteger(low) ||
    !Number.isInteger(high) ||
    low < 1 ||
    high > 99 ||
    low > high
  )
    return copy;
  return [low, high];
}

function readBlockCategory(
  item: Record<string, unknown>,
  program: Program,
): CategoryId | "skip" | null {
  if (typeof item["categoryId"] === "string")
    return resolveCategory(program, item["categoryId"], null);
  if (typeof item["slotId"] !== "string") return null;
  const mapped = LEGACY_SLOT[item["slotId"]];
  if (!mapped) return "skip";
  return resolveCategory(program, mapped, null);
}

function readRpLogId(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^[1-9][0-9]*$/.test(value))
    return undefined;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || String(parsed) !== value)
    return undefined;
  return value;
}

function isTrainingDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const dayOfMonth = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, dayOfMonth));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === dayOfMonth
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnknownList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}
