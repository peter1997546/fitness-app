import { completedInRow } from "./entry";
import { addGym, ranksAfterJoin } from "./gym";
import {
  cleanName,
  isCategoryId,
  isDayId,
  isPlanId,
  isWeekId,
  nextBlockId,
  type CategoryId,
  type DayId,
  type GymId,
  type MovementId,
  type PlanId,
  type Program,
  type Week,
  type WeekId,
} from "./program";
import {
  nextUserMovementId,
  nextVisitId,
  type AppState,
  type Movement,
  type RpLink,
  type SetRow,
  type Visit,
} from "./session";

export type RpCredit = { readonly muscleId: string; readonly milli: number };
export type RpTag = {
  readonly muscleId: string;
  readonly categoryId: string | null;
};
export type RpPhotoRef = {
  readonly fileName: string;
  readonly sortOrder: number;
};
export type RpExercise = {
  readonly id: string;
  readonly name: string;
  readonly tags: readonly RpTag[];
  readonly credits: readonly RpCredit[];
  readonly photos: readonly RpPhotoRef[];
};
export type RpGym = {
  readonly id: string;
  readonly name: string;
  readonly exerciseIds: readonly string[];
  readonly deprecatedIds: readonly string[];
};
export type RpLogSet = {
  readonly setIndex: number;
  readonly reps: number;
  readonly weightHundredths: number | null;
  readonly unit: "kg" | "lb";
};
export type RpLog = {
  readonly rowId: string;
  readonly exerciseId: string;
  readonly recordedAt: number | null;
  readonly sets: readonly RpLogSet[];
};
export type RpManifest = {
  readonly format: 1;
  readonly exercises: readonly RpExercise[];
  readonly gyms: readonly RpGym[];
  readonly logs: readonly RpLog[];
};

type SkipReason = "skipped_kind" | "ambiguous" | "unmapped" | "empty_name";
type GymSkipReason = "empty_name";

export type RpImportPlan = {
  readonly state: AppState;
  readonly photos: readonly {
    readonly movementId: MovementId;
    readonly fileNames: readonly string[];
  }[];
  readonly skipped: readonly {
    readonly name: string;
    readonly reason: SkipReason;
  }[];
  readonly gymsSkipped: readonly {
    readonly name: string;
    readonly reason: GymSkipReason;
  }[];
};

type KeptGym = {
  readonly gymId: GymId;
  readonly exerciseIds: ReadonlySet<string>;
  readonly deprecatedIds: ReadonlySet<string>;
};

const TAG_DESTINATION: Readonly<Record<string, string>> = {
  "chest\0horizontal_press": "chest_horizontal",
  "chest\0incline_press": "chest_incline",
  "chest\0isolation": "chest_isolation",
  "back\0vertical_pull": "lat_vertical",
  "back\0horizontal_pull": "mid_back_row",
  "back\0isolation": "skip",
  "hamstrings\0hip_hinge": "glute_compound",
  "hamstrings\0knee_flexion": "hamstring_isolation",
  "glutes\0compound": "glute_compound",
  "glutes\0lunge": "glute_lunge",
  "glutes\0hip_thrust": "glute_isolation",
  "triceps\0compound": "skip",
  "triceps\0horizontal_extension": "triceps_pushdown",
  "triceps\0overhead_extension": "triceps_overhead",
};

const CREDIT_PRESETS: readonly {
  readonly signature: string;
  readonly muscleId: string;
  readonly categoryId: string;
}[] = [
  {
    signature: "front_delts:1000,triceps:500",
    muscleId: "front_delts",
    categoryId: "front_delt_press",
  },
  {
    signature: "glutes:500,quads:1000",
    muscleId: "quads",
    categoryId: "quad_squat",
  },
  { signature: "quads:1000", muscleId: "quads", categoryId: "quad_isolation" },
  {
    signature: "biceps:1000",
    muscleId: "biceps",
    categoryId: "biceps_isolation",
  },
  { signature: "abs:1000", muscleId: "abs", categoryId: "abs_isolation" },
  {
    signature: "side_delts:1000",
    muscleId: "side_delts",
    categoryId: "side_delt_isolation",
  },
  {
    signature: "rear_delts:1000",
    muscleId: "rear_delts",
    categoryId: "rear_delt_isolation",
  },
];

export function parseRpManifest(value: unknown): RpManifest | null {
  if (!isRecord(value) || value["format"] !== 1) return null;
  if (!Array.isArray(value["exercises"]) || !Array.isArray(value["gyms"]))
    return null;
  return {
    format: 1,
    exercises: parseExercises(value["exercises"]),
    gyms: parseGyms(value["gyms"]),
    logs: Array.isArray(value["logs"]) ? parseLogs(value["logs"]) : [],
  };
}

export function planRpImport(
  program: Program,
  state: AppState,
  manifest: RpManifest,
): RpImportPlan {
  const placedGyms = placeGyms(state, manifest.gyms);
  let next = placedGyms.state;
  let links = liveLinks(next);
  const taken = new Set<string>();
  for (const link of links) taken.add(link.movementId);
  const skipped: { name: string; reason: SkipReason }[] = [];
  const photos: { movementId: MovementId; fileNames: readonly string[] }[] = [];

  for (const exercise of manifest.exercises) {
    const resolved = resolveExercise(program, exercise);
    if (!resolved.ok) {
      skipped.push({ name: exercise.name, reason: resolved.reason });
      continue;
    }
    const cleaned = cleanName(exercise.name);
    if (!cleaned.ok) {
      skipped.push({ name: exercise.name, reason: cleaned.reason });
      continue;
    }
    const placed = placeExercise(next, links, taken, {
      rpId: exercise.id,
      name: cleaned.name,
      categoryId: resolved.categoryId,
      gymIds: activeGymIds(placedGyms.kept, exercise.id),
    });
    next = placed.state;
    links = placed.links;
    const fileNames =
      placed.movement.photoIds.length > 0
        ? []
        : photoFileNames(exercise.photos);
    photos.push({ movementId: placed.movement.id, fileNames });
  }

  const visited = placeHistory(next, links, manifest.logs);
  return {
    state: { ...visited, rpLinks: links },
    photos,
    skipped,
    gymsSkipped: placedGyms.gymsSkipped,
  };
}

function newMovementCount(before: AppState, after: AppState): number {
  const linked = new Set<string>();
  for (const link of liveLinks(before)) linked.add(link.rpId);
  const afterMovements = new Set<string>();
  for (const movement of after.movements) afterMovements.add(movement.id);
  let movementCount = 0;
  for (const link of after.rpLinks) {
    if (!afterMovements.has(link.movementId) || linked.has(link.rpId)) continue;
    movementCount += 1;
  }
  return movementCount;
}

function newGymCount(before: AppState, after: AppState): number {
  const gymIds = new Set<string>();
  for (const gym of before.gyms) gymIds.add(gym.id);
  let gymCount = 0;
  for (const gym of after.gyms) {
    if (!gymIds.has(gym.id)) gymCount += 1;
  }
  return gymCount;
}

function newLogCount(before: AppState, after: AppState): number {
  const priorLogs = new Set<string>();
  for (const visit of before.visits) {
    if (visit.rpLogId !== undefined) priorLogs.add(visit.rpLogId);
  }
  let logCount = 0;
  for (const visit of after.visits) {
    if (visit.rpLogId === undefined || priorLogs.has(visit.rpLogId)) continue;
    logCount += 1;
  }
  return logCount;
}

export function rpImportCounts(
  before: AppState,
  after: AppState,
): {
  readonly movementCount: number;
  readonly gymCount: number;
  readonly logCount: number;
} {
  return {
    movementCount: newMovementCount(before, after),
    gymCount: newGymCount(before, after),
    logCount: newLogCount(before, after),
  };
}

function placeGyms(
  state: AppState,
  gyms: readonly RpGym[],
): {
  state: AppState;
  kept: readonly KeptGym[];
  gymsSkipped: { name: string; reason: GymSkipReason }[];
} {
  let next = state;
  const kept: KeptGym[] = [];
  const gymsSkipped: { name: string; reason: GymSkipReason }[] = [];
  for (const gym of gyms) {
    const cleaned = cleanName(gym.name);
    if (!cleaned.ok) {
      gymsSkipped.push({ name: gym.name, reason: cleaned.reason });
      continue;
    }
    const existing = next.gyms.find((item) => item.name === cleaned.name);
    if (existing) {
      kept.push(keptGym(existing.id, gym));
      continue;
    }
    const added = addGym(next, { name: cleaned.name });
    if (!added.ok) {
      gymsSkipped.push({ name: gym.name, reason: added.reason });
      continue;
    }
    next = added.state;
    kept.push(keptGym(added.gymId, gym));
  }
  return { state: next, kept, gymsSkipped };
}

function keptGym(gymId: GymId, gym: RpGym): KeptGym {
  return {
    gymId,
    exerciseIds: new Set(gym.exerciseIds),
    deprecatedIds: new Set(gym.deprecatedIds),
  };
}

function activeGymIds(kept: readonly KeptGym[], rpId: string): GymId[] {
  const ids: GymId[] = [];
  for (const gym of kept) {
    if (
      !gym.exerciseIds.has(rpId) ||
      gym.deprecatedIds.has(rpId) ||
      ids.includes(gym.gymId)
    )
      continue;
    ids.push(gym.gymId);
  }
  return ids;
}

function placeExercise(
  state: AppState,
  links: readonly RpLink[],
  taken: Set<string>,
  input: {
    rpId: string;
    name: string;
    categoryId: CategoryId;
    gymIds: readonly GymId[];
  },
): { state: AppState; links: RpLink[]; movement: Movement } {
  const existing = links.find((link) => link.rpId === input.rpId);
  const linked = existing
    ? state.movements.find((item) => item.id === existing.movementId)
    : undefined;
  if (linked) {
    const joined = joinGyms(state, linked, input.gymIds);
    return {
      state: joined.state,
      links: links.slice(),
      movement: joined.movement,
    };
  }
  const named = state.movements.find(
    (item) =>
      item.categoryId === input.categoryId &&
      item.name === input.name &&
      !taken.has(item.id),
  );
  if (named) {
    const joined = joinGyms(state, named, input.gymIds);
    const nextLinks = [...links, { rpId: input.rpId, movementId: named.id }];
    taken.add(named.id);
    return { state: joined.state, links: nextLinks, movement: joined.movement };
  }
  const created: Movement = {
    id: nextUserMovementId(state.movements),
    categoryId: input.categoryId,
    name: input.name,
    bias: "match",
    gymIds: [],
    photoIds: [],
    note: "",
    peakResetAt: null,
  };
  const withMovement: AppState = {
    ...state,
    movements: [...state.movements, created],
  };
  const joined = joinGyms(withMovement, created, input.gymIds);
  const nextLinks = [...links, { rpId: input.rpId, movementId: created.id }];
  taken.add(created.id);
  return { state: joined.state, links: nextLinks, movement: joined.movement };
}

function joinGyms(
  state: AppState,
  movement: Movement,
  gymIds: readonly GymId[],
): { state: AppState; movement: Movement } {
  let gymIdsNext = movement.gymIds;
  let ranks = state.ranks;
  let changed = false;
  for (const gymId of gymIds) {
    if (gymIdsNext.includes(gymId)) continue;
    gymIdsNext = [...gymIdsNext, gymId];
    ranks = ranksAfterJoin(ranks, {
      gymId,
      categoryId: movement.categoryId,
      movementId: movement.id,
    });
    changed = true;
  }
  if (!changed) return { state, movement };
  const updated: Movement = { ...movement, gymIds: gymIdsNext };
  return {
    movement: updated,
    state: {
      ...state,
      ranks,
      movements: state.movements.map((item) =>
        item.id === movement.id ? updated : item,
      ),
    },
  };
}

function liveLinks(state: AppState): RpLink[] {
  const movements = new Set<string>();
  for (const movement of state.movements) movements.add(movement.id);
  return state.rpLinks.filter((link) => movements.has(link.movementId));
}

function photoFileNames(photos: readonly RpPhotoRef[]): string[] {
  return photos
    .slice()
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((photo) => photo.fileName);
}

function skippedKind(exercise: RpExercise): boolean {
  for (const tag of exercise.tags) {
    if (
      tag.categoryId !== null &&
      tagDestination(tag.muscleId, tag.categoryId) === "skip"
    ) {
      return true;
    }
  }
  return false;
}

function addDestination(
  destinations: CategoryId[],
  categoryId: CategoryId,
): void {
  if (!destinations.includes(categoryId)) destinations.push(categoryId);
}

function taggedDestinations(
  program: Program,
  exercise: RpExercise,
): CategoryId[] | null {
  const destinations: CategoryId[] = [];
  for (const tag of exercise.tags) {
    if (tag.categoryId === null) continue;
    const destination = tagDestination(tag.muscleId, tag.categoryId);
    if (destination === "skip") continue;
    if (destination === null) return null;
    const categoryId = liveCategory(program, destination);
    if (!categoryId) return null;
    addDestination(destinations, categoryId);
  }
  return destinations;
}

function applyNullTagPreset(
  program: Program,
  exercise: RpExercise,
  destinations: CategoryId[],
): boolean {
  if (!exercise.tags.some((tag) => tag.categoryId === null)) return true;
  if (exercise.tags.length !== 1) return false;
  const tag = exercise.tags[0];
  if (!tag) return false;
  const preset = presetCategory(tag.muscleId, exercise.credits);
  if (!preset) return false;
  const categoryId = liveCategory(program, preset);
  if (!categoryId) return false;
  addDestination(destinations, categoryId);
  return true;
}

function resolveDestinations(
  destinations: CategoryId[],
):
  | { ok: true; categoryId: CategoryId }
  | { ok: false; reason: "skipped_kind" | "ambiguous" | "unmapped" } {
  const only = destinations[0];
  if (destinations.length === 1 && only) return { ok: true, categoryId: only };
  if (destinations.length > 1) return { ok: false, reason: "ambiguous" };
  return { ok: false, reason: "unmapped" };
}

function resolveExercise(
  program: Program,
  exercise: RpExercise,
):
  | { ok: true; categoryId: CategoryId }
  | { ok: false; reason: "skipped_kind" | "ambiguous" | "unmapped" } {
  if (exercise.tags.length === 0) return { ok: false, reason: "unmapped" };
  if (skippedKind(exercise)) return { ok: false, reason: "skipped_kind" };
  const destinations = taggedDestinations(program, exercise);
  if (!destinations) return { ok: false, reason: "unmapped" };
  if (!applyNullTagPreset(program, exercise, destinations)) {
    return { ok: false, reason: "unmapped" };
  }
  return resolveDestinations(destinations);
}

function tagDestination(muscleId: string, categoryId: string): string | null {
  return TAG_DESTINATION[`${muscleId}\0${categoryId}`] ?? null;
}

function presetCategory(
  muscleId: string,
  credits: readonly RpCredit[],
): string | null {
  const signature = creditSignature(normalizeCredits(credits));
  for (const preset of CREDIT_PRESETS) {
    if (preset.muscleId === muscleId && preset.signature === signature)
      return preset.categoryId;
  }
  return null;
}

function liveCategory(program: Program, id: string): CategoryId | null {
  if (!isCategoryId(id)) return null;
  if (!program.categories.some((category) => category.id === id)) return null;
  return id;
}

function creditSignature(credits: readonly RpCredit[]): string {
  return credits
    .map((credit) => `${credit.muscleId}:${String(credit.milli)}`)
    .join(",");
}

function normalizeCredits(credits: readonly RpCredit[]): readonly RpCredit[] {
  const totals = new Map<string, number>();
  for (const credit of credits) {
    totals.set(
      credit.muscleId,
      (totals.get(credit.muscleId) ?? 0) + credit.milli,
    );
  }
  const normalized: RpCredit[] = [];
  for (const muscleId of [...totals.keys()].sort()) {
    const milli = totals.get(muscleId);
    if (milli === undefined || milli === 0) continue;
    normalized.push({ muscleId, milli });
  }
  return normalized;
}

function parseExercises(value: readonly unknown[]): RpExercise[] {
  const exercises: RpExercise[] = [];
  for (const item of value) {
    const exercise = parseExercise(item);
    if (exercise) exercises.push(exercise);
  }
  return exercises;
}

function parseExercise(value: unknown): RpExercise | null {
  if (!isRecord(value)) return null;
  if (typeof value["id"] !== "string" || value["id"].length === 0) return null;
  if (typeof value["name"] !== "string") return null;
  if (
    !Array.isArray(value["tags"]) ||
    !Array.isArray(value["credits"]) ||
    !Array.isArray(value["photos"])
  )
    return null;
  return {
    id: value["id"],
    name: value["name"],
    tags: parseTags(value["tags"]),
    credits: normalizeCredits(parseCredits(value["credits"])),
    photos: parsePhotos(value["photos"]),
  };
}

function parseTags(value: readonly unknown[]): RpTag[] {
  const tags: RpTag[] = [];
  for (const item of value) {
    const tag = parseTag(item);
    if (tag) tags.push(tag);
  }
  return tags;
}

function parseTag(value: unknown): RpTag | null {
  if (!isRecord(value)) return null;
  if (typeof value["muscleId"] !== "string" || value["muscleId"].length === 0)
    return null;
  if (value["categoryId"] === null || value["categoryId"] === undefined) {
    return { muscleId: value["muscleId"], categoryId: null };
  }
  if (typeof value["categoryId"] !== "string") return null;
  return { muscleId: value["muscleId"], categoryId: value["categoryId"] };
}

function parseCredits(value: readonly unknown[]): RpCredit[] {
  const credits: RpCredit[] = [];
  for (const item of value) {
    const credit = parseCredit(item);
    if (credit) credits.push(credit);
  }
  return credits;
}

function parseCredit(value: unknown): RpCredit | null {
  if (!isRecord(value)) return null;
  if (typeof value["muscleId"] !== "string" || value["muscleId"].length === 0)
    return null;
  if (typeof value["milli"] !== "number" || !Number.isFinite(value["milli"]))
    return null;
  return { muscleId: value["muscleId"], milli: value["milli"] };
}

function parsePhotos(value: readonly unknown[]): RpPhotoRef[] {
  const photos: RpPhotoRef[] = [];
  for (const item of value) {
    const photo = parsePhoto(item);
    if (photo) photos.push(photo);
  }
  return photos;
}

function parsePhoto(value: unknown): RpPhotoRef | null {
  if (!isRecord(value)) return null;
  if (
    typeof value["fileName"] !== "string" ||
    !acceptableFileName(value["fileName"])
  )
    return null;
  if (
    typeof value["sortOrder"] !== "number" ||
    !Number.isFinite(value["sortOrder"])
  )
    return null;
  return { fileName: value["fileName"], sortOrder: value["sortOrder"] };
}

function acceptableFileName(fileName: string): boolean {
  if (fileName.trim().length === 0 || fileName === "." || fileName === "..")
    return false;
  return !fileName.includes("/") && !fileName.includes("\\");
}

function parseGyms(value: readonly unknown[]): RpGym[] {
  const gyms: RpGym[] = [];
  for (const item of value) {
    const gym = parseGym(item);
    if (gym) gyms.push(gym);
  }
  return gyms;
}

function parseGym(value: unknown): RpGym | null {
  if (!isRecord(value)) return null;
  if (typeof value["id"] !== "string" || value["id"].length === 0) return null;
  if (typeof value["name"] !== "string") return null;
  if (!Array.isArray(value["exerciseIds"])) return null;
  const deprecatedIds =
    value["deprecatedIds"] === undefined ? [] : value["deprecatedIds"];
  if (!Array.isArray(deprecatedIds)) return null;
  return {
    id: value["id"],
    name: value["name"],
    exerciseIds: parseStrings(value["exerciseIds"]),
    deprecatedIds: parseStrings(deprecatedIds),
  };
}

function parseStrings(value: readonly unknown[]): string[] {
  const ids: string[] = [];
  for (const item of value) {
    if (typeof item === "string") ids.push(item);
  }
  return ids;
}

function placeHistory(
  state: AppState,
  links: readonly RpLink[],
  logs: readonly RpLog[],
): AppState {
  const anchor = historyAnchor();
  if (!anchor || logs.length === 0) return state;
  const taken = new Set<string>();
  for (const visit of state.visits) {
    if (visit.rpLogId !== undefined) taken.add(visit.rpLogId);
  }
  const ids = blockIdsOf(state);
  let visits = state.visits;
  for (const log of logs.slice().sort(compareLogs)) {
    if (taken.has(log.rowId)) continue;
    const movement = linkedMovement(state, links, log.exerciseId);
    if (!movement) continue;
    const rows = rowsForLog(log.sets);
    if (!rows) continue;
    const blockId = nextBlockId(ids);
    ids.push(blockId);
    const stamped = stampFor(log.recordedAt);
    const visit: Visit = {
      id: nextVisitId(visits),
      planId: anchor.planId,
      weekId: anchor.weekId,
      dayId: anchor.dayId,
      trainingDate: stamped.trainingDate,
      updatedAt: stamped.updatedAt,
      rpLogId: log.rowId,
      slots: [
        {
          blockId,
          categoryId: movement.categoryId,
          movementId: movement.id,
          rows,
        },
      ],
    };
    visits = [...visits, visit];
    taken.add(log.rowId);
  }
  if (visits === state.visits) return state;
  return { ...state, visits };
}

function historyAnchor(): {
  planId: PlanId;
  weekId: WeekId;
  dayId: DayId;
} | null {
  const planId = "plan_legacy_six_day";
  const weekId = "six_day";
  const dayId = "rp_log";
  if (!isPlanId(planId) || !isWeekId(weekId) || !isDayId(dayId)) return null;
  return { planId, weekId, dayId };
}

function compareLogs(left: RpLog, right: RpLog): number {
  if (left.recordedAt === null && right.recordedAt !== null) return -1;
  if (left.recordedAt !== null && right.recordedAt === null) return 1;
  if (
    left.recordedAt !== null &&
    right.recordedAt !== null &&
    left.recordedAt !== right.recordedAt
  ) {
    return left.recordedAt - right.recordedAt;
  }
  return Number(left.rowId) - Number(right.rowId);
}

function blockIdsOf(state: AppState): string[] {
  const ids: string[] = [];
  if (state.plan) pushWeek(ids, state.plan.week);
  for (const entry of state.library) pushWeek(ids, entry.week);
  for (const visit of state.visits) {
    for (const slot of visit.slots) ids.push(slot.blockId);
  }
  return ids;
}

function pushWeek(ids: string[], week: Week): void {
  for (const dayPlan of week.days) {
    for (const block of dayPlan.blocks) ids.push(block.id);
  }
}

function linkedMovement(
  state: AppState,
  links: readonly RpLink[],
  exerciseId: string,
): Movement | null {
  const link = links.find((item) => item.rpId === exerciseId);
  if (!link) return null;
  return state.movements.find((item) => item.id === link.movementId) ?? null;
}

function rowsForLog(sets: readonly RpLogSet[]): SetRow[] | null {
  const chosen = new Map<number, RpLogSet>();
  let highest = 0;
  for (const set of sets) {
    if (set.setIndex > highest) highest = set.setIndex;
    if (!chosen.has(set.setIndex)) chosen.set(set.setIndex, set);
  }
  const rows: SetRow[] = [];
  let completed = false;
  for (let setIndex = 1; setIndex <= highest; setIndex += 1) {
    const set = chosen.get(setIndex);
    const row = set ? rowForSet(set) : { weight: "", reps: "" };
    if (
      completedInRow({
        index: setIndex - 1,
        weight: row.weight,
        reps: row.reps,
      })
    )
      completed = true;
    rows.push(row);
  }
  if (!completed) return null;
  return rows;
}

function rowForSet(set: RpLogSet): SetRow {
  if (set.reps < 1) return { weight: "", reps: "" };
  const hundredths = kgHundredths(set);
  const reps = String(set.reps);
  if (hundredths === null) return { weight: "", reps };
  return { weight: textFromHundredths(hundredths), reps };
}

function kgHundredths(set: RpLogSet): number | null {
  if (set.weightHundredths === null) return null;
  if (set.unit === "kg") return set.weightHundredths;
  return Math.round(set.weightHundredths * 0.45359237);
}

function textFromHundredths(hundredths: number): string {
  const whole = Math.trunc(hundredths / 100);
  const frac = hundredths % 100;
  if (frac === 0) return String(whole);
  if (frac % 10 === 0) return `${String(whole)}.${String(frac / 10)}`;
  return `${String(whole)}.${String(frac).padStart(2, "0")}`;
}

function stampFor(recordedAt: number | null): {
  trainingDate: string;
  updatedAt: string;
} {
  if (recordedAt === null) {
    return {
      trainingDate: "1970-01-01",
      updatedAt: "1970-01-01T00:00:00.000Z",
    };
  }
  const date = new Date(recordedAt);
  return { trainingDate: calendarDay(date), updatedAt: date.toISOString() };
}

function calendarDay(now: Date): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${String(year)}-${month}-${day}`;
}

function parseLogs(value: readonly unknown[]): RpLog[] {
  const logs: RpLog[] = [];
  for (const item of value) {
    const log = parseLog(item);
    if (log) logs.push(log);
  }
  return logs;
}

function parseLog(value: unknown): RpLog | null {
  if (!isRecord(value)) return null;
  const rowId = parseRowId(value["rowId"]);
  if (!rowId) return null;
  if (
    typeof value["exerciseId"] !== "string" ||
    value["exerciseId"].length === 0
  )
    return null;
  const recordedAt = parseRecordedAt(value["recordedAt"]);
  if (recordedAt === undefined) return null;
  const sets = parseLogSets(value);
  if (!sets) return null;
  return { rowId, exerciseId: value["exerciseId"], recordedAt, sets };
}

function parseLogSets(value: Record<string, unknown>): RpLogSet[] | null {
  if (value["sets"] === undefined) {
    const legacy = parseLegacySet(value);
    return legacy ? [legacy] : null;
  }
  if (!Array.isArray(value["sets"])) return null;
  const sets: RpLogSet[] = [];
  for (const item of value["sets"]) {
    const set = parseLogSet(item);
    if (set) sets.push(set);
  }
  if (sets.length === 0) return null;
  return sets;
}

function parseLegacySet(value: Record<string, unknown>): RpLogSet | null {
  const reps = parseSafeInt(value["reps"]);
  if (reps === null) return null;
  const weightHundredths = parseHundredths(value["weightHundredths"]);
  if (weightHundredths === undefined) return null;
  return { setIndex: 1, reps, weightHundredths, unit: "kg" };
}

function parseLogSet(value: unknown): RpLogSet | null {
  if (!isRecord(value)) return null;
  const setIndex = parseSafeInt(value["setIndex"]);
  if (setIndex === null || setIndex < 1) return null;
  const reps = parseSafeInt(value["reps"]);
  if (reps === null) return null;
  const weightHundredths = parseHundredths(value["weightHundredths"]);
  if (weightHundredths === undefined) return null;
  const unit = parseUnit(value["unit"]);
  if (!unit) return null;
  return { setIndex, reps, weightHundredths, unit };
}

function parseRowId(value: unknown): string | null {
  const rowId = parseSafeInt(value);
  if (rowId === null || rowId < 1) return null;
  return String(rowId);
}

function parseRecordedAt(value: unknown): number | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value))
    return undefined;
  if (Number.isNaN(new Date(value).getTime())) return undefined;
  return value;
}

function parseHundredths(value: unknown): number | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    return undefined;
  return value;
}

function parseUnit(value: unknown): "kg" | "lb" | null {
  if (value === undefined) return "kg";
  if (value === "kg" || value === "lb") return value;
  return null;
}

function parseSafeInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) return null;
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
