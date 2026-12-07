import { addGym, ranksAfterJoin } from "./gym";
import {
  cleanName,
  isCategoryId,
  type CategoryId,
  type GymId,
  type MovementId,
  type Program,
} from "./program";
import { nextUserMovementId, type AppState, type Movement, type RpLink } from "./session";

export type RpCredit = { readonly muscleId: string; readonly milli: number };
export type RpTag = { readonly muscleId: string; readonly categoryId: string | null };
export type RpPhotoRef = { readonly fileName: string; readonly sortOrder: number };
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
export type RpManifest = {
  readonly format: 1;
  readonly exercises: readonly RpExercise[];
  readonly gyms: readonly RpGym[];
};

type SkipReason = "skipped_kind" | "ambiguous" | "unmapped" | "empty_name";
type GymSkipReason = "empty_name";

export type RpImportPlan = {
  readonly state: AppState;
  readonly photos: readonly { readonly movementId: MovementId; readonly fileNames: readonly string[] }[];
  readonly skipped: readonly { readonly name: string; readonly reason: SkipReason }[];
  readonly gymsSkipped: readonly { readonly name: string; readonly reason: GymSkipReason }[];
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
  { signature: "front_delts:1000,triceps:500", muscleId: "front_delts", categoryId: "front_delt_press" },
  { signature: "glutes:500,quads:1000", muscleId: "quads", categoryId: "quad_squat" },
  { signature: "quads:1000", muscleId: "quads", categoryId: "quad_isolation" },
  { signature: "biceps:1000", muscleId: "biceps", categoryId: "biceps_isolation" },
  { signature: "abs:1000", muscleId: "abs", categoryId: "abs_isolation" },
  { signature: "side_delts:1000", muscleId: "side_delts", categoryId: "side_delt_isolation" },
  { signature: "rear_delts:1000", muscleId: "rear_delts", categoryId: "rear_delt_isolation" },
];

export function parseRpManifest(value: unknown): RpManifest | null {
  if (!isRecord(value) || value.format !== 1) return null;
  if (!Array.isArray(value.exercises) || !Array.isArray(value.gyms)) return null;
  return {
    format: 1,
    exercises: parseExercises(value.exercises),
    gyms: parseGyms(value.gyms),
  };
}

export function planRpImport(program: Program, state: AppState, manifest: RpManifest): RpImportPlan {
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
    const fileNames = placed.movement.photoIds.length > 0 ? [] : photoFileNames(exercise.photos);
    photos.push({ movementId: placed.movement.id, fileNames });
  }

  return {
    state: { ...next, rpLinks: links },
    photos,
    skipped,
    gymsSkipped: placedGyms.gymsSkipped,
  };
}

export function rpImportCounts(
  before: AppState,
  after: AppState,
): { readonly movementCount: number; readonly gymCount: number } {
  const linked = new Set<string>();
  for (const link of liveLinks(before)) linked.add(link.rpId);
  const afterMovements = new Set<string>();
  for (const movement of after.movements) afterMovements.add(movement.id);
  let movementCount = 0;
  for (const link of after.rpLinks) {
    if (!afterMovements.has(link.movementId) || linked.has(link.rpId)) continue;
    movementCount += 1;
  }
  const gymIds = new Set<string>();
  for (const gym of before.gyms) gymIds.add(gym.id);
  let gymCount = 0;
  for (const gym of after.gyms) {
    if (!gymIds.has(gym.id)) gymCount += 1;
  }
  return { movementCount, gymCount };
}

function placeGyms(
  state: AppState,
  gyms: readonly RpGym[],
): { state: AppState; kept: readonly KeptGym[]; gymsSkipped: { name: string; reason: GymSkipReason }[] } {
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
    if (!gym.exerciseIds.has(rpId) || gym.deprecatedIds.has(rpId) || ids.includes(gym.gymId)) continue;
    ids.push(gym.gymId);
  }
  return ids;
}

function placeExercise(
  state: AppState,
  links: readonly RpLink[],
  taken: Set<string>,
  input: { rpId: string; name: string; categoryId: CategoryId; gymIds: readonly GymId[] },
): { state: AppState; links: RpLink[]; movement: Movement } {
  const existing = links.find((link) => link.rpId === input.rpId);
  const linked = existing ? state.movements.find((item) => item.id === existing.movementId) : undefined;
  if (linked) {
    const joined = joinGyms(state, linked, input.gymIds);
    return { state: joined.state, links: links.slice(), movement: joined.movement };
  }
  const named = state.movements.find(
    (item) => item.categoryId === input.categoryId && item.name === input.name && !taken.has(item.id),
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
  };
  const withMovement: AppState = { ...state, movements: [...state.movements, created] };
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
    ranks = ranksAfterJoin(ranks, { gymId, categoryId: movement.categoryId, movementId: movement.id });
    changed = true;
  }
  if (!changed) return { state, movement };
  const updated: Movement = { ...movement, gymIds: gymIdsNext };
  return {
    movement: updated,
    state: {
      ...state,
      ranks,
      movements: state.movements.map((item) => (item.id === movement.id ? updated : item)),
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

function resolveExercise(
  program: Program,
  exercise: RpExercise,
): { ok: true; categoryId: CategoryId } | { ok: false; reason: "skipped_kind" | "ambiguous" | "unmapped" } {
  if (exercise.tags.length === 0) return { ok: false, reason: "unmapped" };
  for (const tag of exercise.tags) {
    if (tag.categoryId !== null && tagDestination(tag.muscleId, tag.categoryId) === "skip") {
      return { ok: false, reason: "skipped_kind" };
    }
  }
  const destinations: CategoryId[] = [];
  for (const tag of exercise.tags) {
    if (tag.categoryId === null) continue;
    const destination = tagDestination(tag.muscleId, tag.categoryId);
    if (destination === "skip") continue;
    if (destination === null) return { ok: false, reason: "unmapped" };
    const categoryId = liveCategory(program, destination);
    if (!categoryId) return { ok: false, reason: "unmapped" };
    if (!destinations.includes(categoryId)) destinations.push(categoryId);
  }
  if (exercise.tags.some((tag) => tag.categoryId === null)) {
    if (exercise.tags.length !== 1) return { ok: false, reason: "unmapped" };
    const tag = exercise.tags[0];
    if (!tag) return { ok: false, reason: "unmapped" };
    const preset = presetCategory(tag.muscleId, exercise.credits);
    if (!preset) return { ok: false, reason: "unmapped" };
    const categoryId = liveCategory(program, preset);
    if (!categoryId) return { ok: false, reason: "unmapped" };
    if (!destinations.includes(categoryId)) destinations.push(categoryId);
  }
  const only = destinations[0];
  if (destinations.length === 1 && only) return { ok: true, categoryId: only };
  if (destinations.length > 1) return { ok: false, reason: "ambiguous" };
  return { ok: false, reason: "unmapped" };
}

function tagDestination(muscleId: string, categoryId: string): string | null {
  return TAG_DESTINATION[`${muscleId}\0${categoryId}`] ?? null;
}

function presetCategory(muscleId: string, credits: readonly RpCredit[]): string | null {
  const signature = creditSignature(normalizeCredits(credits));
  for (const preset of CREDIT_PRESETS) {
    if (preset.muscleId === muscleId && preset.signature === signature) return preset.categoryId;
  }
  return null;
}

function liveCategory(program: Program, id: string): CategoryId | null {
  if (!isCategoryId(id)) return null;
  if (!program.categories.some((category) => category.id === id)) return null;
  return id;
}

function creditSignature(credits: readonly RpCredit[]): string {
  return credits.map((credit) => `${credit.muscleId}:${credit.milli}`).join(",");
}

function normalizeCredits(credits: readonly RpCredit[]): readonly RpCredit[] {
  const totals = new Map<string, number>();
  for (const credit of credits) {
    totals.set(credit.muscleId, (totals.get(credit.muscleId) ?? 0) + credit.milli);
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
  if (typeof value.id !== "string" || value.id.length === 0) return null;
  if (typeof value.name !== "string") return null;
  if (!Array.isArray(value.tags) || !Array.isArray(value.credits) || !Array.isArray(value.photos)) return null;
  return {
    id: value.id,
    name: value.name,
    tags: parseTags(value.tags),
    credits: normalizeCredits(parseCredits(value.credits)),
    photos: parsePhotos(value.photos),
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
  if (typeof value.muscleId !== "string" || value.muscleId.length === 0) return null;
  if (value.categoryId === null || value.categoryId === undefined) {
    return { muscleId: value.muscleId, categoryId: null };
  }
  if (typeof value.categoryId !== "string") return null;
  return { muscleId: value.muscleId, categoryId: value.categoryId };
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
  if (typeof value.muscleId !== "string" || value.muscleId.length === 0) return null;
  if (typeof value.milli !== "number" || !Number.isFinite(value.milli)) return null;
  return { muscleId: value.muscleId, milli: value.milli };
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
  if (typeof value.fileName !== "string" || !acceptableFileName(value.fileName)) return null;
  if (typeof value.sortOrder !== "number" || !Number.isFinite(value.sortOrder)) return null;
  return { fileName: value.fileName, sortOrder: value.sortOrder };
}

function acceptableFileName(fileName: string): boolean {
  if (fileName.trim().length === 0 || fileName === "." || fileName === "..") return false;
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
  if (typeof value.id !== "string" || value.id.length === 0) return null;
  if (typeof value.name !== "string") return null;
  if (!Array.isArray(value.exerciseIds)) return null;
  const deprecatedIds = value.deprecatedIds === undefined ? [] : value.deprecatedIds;
  if (!Array.isArray(deprecatedIds)) return null;
  return {
    id: value.id,
    name: value.name,
    exerciseIds: parseStrings(value.exerciseIds),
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
