export type CategoryId = string & { readonly __brand: "CategoryId" };
export type MuscleId = string & { readonly __brand: "MuscleId" };
export type MovementId = string & { readonly __brand: "MovementId" };
export type DayId = string & { readonly __brand: "DayId" };
export type VisitId = string & { readonly __brand: "VisitId" };
export type GymId = string & { readonly __brand: "GymId" };
export type PhotoId = string & { readonly __brand: "PhotoId" };
export type PlanId = string & { readonly __brand: "PlanId" };
export type BlockId = string & { readonly __brand: "BlockId" };
export type WeekId = "three_day" | "four_day" | "five_day" | "six_day";
export type Bias = "match" | "shifted";
export type Range = readonly [number, number];
export type DayCount = 3 | 4 | 5 | 6;

export type Muscle = {
  readonly id: MuscleId;
  readonly label: string;
};

export type Category = {
  readonly id: CategoryId;
  readonly muscleId: MuscleId;
  readonly label: string;
  readonly reps: Range;
  readonly rir: Range;
  readonly restSec: Range;
};

export type Block = {
  readonly id: BlockId;
  readonly categoryId: CategoryId;
  readonly sets: number;
  readonly reps: Range;
};

export type Day = {
  readonly id: DayId;
  readonly label: string;
  readonly blocks: readonly Block[];
};

export type Week =
  | {
      readonly id: "three_day";
      readonly dayCount: 3;
      readonly days: readonly Day[];
    }
  | {
      readonly id: "four_day";
      readonly dayCount: 4;
      readonly days: readonly Day[];
    }
  | {
      readonly id: "five_day";
      readonly dayCount: 5;
      readonly days: readonly Day[];
    }
  | {
      readonly id: "six_day";
      readonly dayCount: 6;
      readonly days: readonly Day[];
    };

export type SeedMovement = {
  readonly id: MovementId;
  readonly categoryId: CategoryId;
  readonly name: string;
  readonly bias: Bias;
};

export type Program = {
  readonly muscles: readonly Muscle[];
  readonly categories: readonly Category[];
  readonly weeks: readonly Week[];
  readonly seedMovements: readonly SeedMovement[];
};

function isSnakeId(value: string): boolean {
  return /^[a-z][a-z0-9_]*$/.test(value);
}

export function isCategoryId(value: string): value is CategoryId {
  return isSnakeId(value);
}

export function isMuscleId(value: string): value is MuscleId {
  return isSnakeId(value);
}

export function isMovementId(value: string): value is MovementId {
  return isSnakeId(value);
}

export function isDayId(value: string): value is DayId {
  return isSnakeId(value);
}

export function isVisitId(value: string): value is VisitId {
  return /^visit_[1-9][0-9]*$/.test(value);
}

export function isGymId(value: string): value is GymId {
  return /^gym_[1-9][0-9]*$/.test(value);
}

export function isPhotoId(value: string): value is PhotoId {
  return /^photo_[1-9][0-9]*$/.test(value);
}

export function isPlanId(value: string): value is PlanId {
  if (/^plan_[1-9][0-9]*$/.test(value)) return true;
  return (
    value === "plan_legacy_three_day" ||
    value === "plan_legacy_four_day" ||
    value === "plan_legacy_five_day" ||
    value === "plan_legacy_six_day"
  );
}

export function isBlockId(value: string): value is BlockId {
  return /^block_[1-9][0-9]*$/.test(value);
}

export function nextCountedId<T extends string>(
  prefix: "gym" | "photo" | "plan" | "block",
  ids: readonly string[],
  guard: (value: string) => value is T,
): T {
  let max = 0;
  const pattern = new RegExp(`^${prefix}_([1-9][0-9]*)$`);
  for (const id of ids) {
    const match = pattern.exec(id);
    const digits = match?.[1];
    if (!digits) continue;
    const value = Number(digits);
    max = Math.max(max, value);
  }
  const next = `${prefix}_${String(max + 1)}`;
  if (!guard(next)) throw new Error(prefix);
  return next;
}

export function nextBlockId(ids: readonly string[]): BlockId {
  return nextCountedId("block", ids, isBlockId);
}

export function cleanName(
  input: string,
):
  | { readonly ok: true; readonly name: string }
  | { readonly ok: false; readonly reason: "empty_name" } {
  const name = input.trim();
  if (name.length === 0) return { ok: false, reason: "empty_name" };
  return { ok: true, name };
}

export function isWeekId(value: string): value is WeekId {
  return (
    value === "three_day" ||
    value === "four_day" ||
    value === "five_day" ||
    value === "six_day"
  );
}

export function weekIdForDayCount(dayCount: DayCount): WeekId {
  switch (dayCount) {
    case 3:
      return "three_day";
    case 4:
      return "four_day";
    case 5:
      return "five_day";
    case 6:
      return "six_day";
    default: {
      const unreachable: never = dayCount;
      throw new Error(unreachable);
    }
  }
}

export function dayCountForWeek(weekId: WeekId): DayCount {
  switch (weekId) {
    case "three_day":
      return 3;
    case "four_day":
      return 4;
    case "five_day":
      return 5;
    case "six_day":
      return 6;
    default: {
      const unreachable: never = weekId;
      throw new Error(unreachable);
    }
  }
}

function bad(message: string): never {
  throw new Error(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnknownList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function parseObject(
  value: unknown,
  keys: readonly string[],
  label: string,
): Record<string, unknown> {
  if (!isRecord(value)) bad(label);
  const actual = Object.keys(value);
  if (
    actual.length !== keys.length ||
    keys.some((key) => !Object.prototype.hasOwnProperty.call(value, key))
  ) {
    bad(label);
  }
  return value;
}

function parseList(value: unknown, label: string): readonly unknown[] {
  if (!isUnknownList(value)) bad(label);
  return value;
}

function parseLabel(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) bad(label);
  return value;
}

function parseRange(value: unknown, label: string): Range {
  if (!isUnknownList(value) || value.length !== 2) bad(label);
  const lo = integerField(value[0], label);
  const hi = integerField(value[1], label);
  if (lo < 0) bad(label);
  if (hi < lo) bad(label);
  const range: Range = [lo, hi];
  return range;
}

function integerField(value: unknown, label: string): number {
  if (typeof value !== "number") bad(label);
  if (!Number.isInteger(value)) bad(label);
  return value;
}

function parsePositiveInt(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1)
    bad(label);
  return value;
}

function parseCategoryId(value: unknown): CategoryId {
  if (typeof value !== "string" || !isCategoryId(value)) bad("category");
  return value;
}

function parseMuscleId(value: unknown): MuscleId {
  if (typeof value !== "string" || !isMuscleId(value)) bad("muscle");
  return value;
}

function parseMovementId(value: unknown): MovementId {
  if (typeof value !== "string" || !isMovementId(value)) bad("movement");
  return value;
}

function parseDayId(value: unknown): DayId {
  if (typeof value !== "string" || !isDayId(value)) bad("day");
  return value;
}

function parseWeekId(value: unknown): WeekId {
  if (typeof value !== "string" || !isWeekId(value)) bad("week");
  return value;
}

function parseDayCount(value: unknown): DayCount {
  if (value === 3 || value === 4 || value === 5 || value === 6) return value;
  return bad("day count");
}

function parseBias(value: unknown): Bias {
  if (value === "match" || value === "shifted") return value;
  return bad("bias");
}

function claim(seen: Set<string>, id: string, label: string): void {
  if (seen.has(id)) bad(label);
  seen.add(id);
}

function parseMuscles(value: unknown): Muscle[] {
  const seen = new Set<string>();
  return parseList(value, "muscles").map((item) => {
    const raw = parseObject(item, ["id", "label"], "muscle");
    const id = parseMuscleId(raw["id"]);
    claim(seen, id, "muscle");
    return { id, label: parseLabel(raw["label"], "muscle label") };
  });
}

function parseCategories(
  value: unknown,
  muscleIds: ReadonlySet<string>,
): Category[] {
  const seen = new Set<string>();
  return parseList(value, "categories").map((item) => {
    const raw = parseObject(
      item,
      ["id", "muscleId", "label", "reps", "rir", "restSec"],
      "category",
    );
    const id = parseCategoryId(raw["id"]);
    claim(seen, id, "category");
    const muscleId = parseMuscleId(raw["muscleId"]);
    if (!muscleIds.has(muscleId)) bad("category muscle");
    return {
      id,
      muscleId,
      label: parseLabel(raw["label"], "category label"),
      reps: parseRange(raw["reps"], "reps"),
      rir: parseRange(raw["rir"], "rir"),
      restSec: parseRange(raw["restSec"], "rest"),
    };
  });
}

function parseBlocks(
  value: unknown,
  categories: readonly Category[],
  ids: string[],
): Block[] {
  const seen = new Set<string>();
  return parseList(value, "blocks").map((item) => {
    const raw = parseObject(item, ["categoryId", "sets"], "block");
    const categoryId = parseCategoryId(raw["categoryId"]);
    const found = categories.find((category) => category.id === categoryId);
    if (!found) bad("block category");
    claim(seen, categoryId, "block");
    const id = nextBlockId(ids);
    ids.push(id);
    const reps: Range = [found.reps[0], found.reps[1]];
    return {
      id,
      categoryId,
      sets: parsePositiveInt(raw["sets"], "sets"),
      reps,
    };
  });
}

function parseDays(value: unknown, categories: readonly Category[]): Day[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  return parseList(value, "days").map((item) => {
    const raw = parseObject(item, ["id", "label", "blocks"], "day");
    const id = parseDayId(raw["id"]);
    claim(seen, id, "day");
    return {
      id,
      label: parseLabel(raw["label"], "day label"),
      blocks: parseBlocks(raw["blocks"], categories, ids),
    };
  });
}

function finishWeek(dayCount: DayCount, days: readonly Day[]): Week {
  if (days.length !== dayCount) bad("week days");
  if (dayCount === 3) return { id: "three_day", dayCount, days };
  if (dayCount === 4) return { id: "four_day", dayCount, days };
  if (dayCount === 5) return { id: "five_day", dayCount, days };
  return { id: "six_day", dayCount, days };
}

function parseWeeks(value: unknown, categories: readonly Category[]): Week[] {
  const seen = new Set<string>();
  const weeks = parseList(value, "weeks").map((item) => {
    const raw = parseObject(item, ["id", "dayCount", "days"], "week");
    const id = parseWeekId(raw["id"]);
    const dayCount = parseDayCount(raw["dayCount"]);
    const week = finishWeek(dayCount, parseDays(raw["days"], categories));
    if (week.id !== id) bad("week id");
    claim(seen, week.id, "week");
    return week;
  });
  if (seen.size !== 4) bad("weeks");
  return weeks;
}

function parseSeedMovements(
  value: unknown,
  categoryIds: ReadonlySet<string>,
): SeedMovement[] {
  const seen = new Set<string>();
  return parseList(value, "seedMovements").map((item) => {
    const raw = parseObject(
      item,
      ["id", "categoryId", "name", "bias"],
      "movement",
    );
    const id = parseMovementId(raw["id"]);
    claim(seen, id, "movement");
    const categoryId = parseCategoryId(raw["categoryId"]);
    if (!categoryIds.has(categoryId)) bad("movement category");
    return {
      id,
      categoryId,
      name: parseLabel(raw["name"], "movement name"),
      bias: parseBias(raw["bias"]),
    };
  });
}

export function loadProgram(input: unknown): Program {
  const root = parseObject(
    input,
    ["muscles", "categories", "weeks", "seedMovements"],
    "program",
  );
  const muscles = parseMuscles(root["muscles"]);
  const muscleIds = new Set<string>(muscles.map((item) => item.id));
  const categories = parseCategories(root["categories"], muscleIds);
  const categoryIds = new Set<string>(categories.map((item) => item.id));
  return {
    muscles,
    categories,
    weeks: parseWeeks(root["weeks"], categories),
    seedMovements: parseSeedMovements(root["seedMovements"], categoryIds),
  };
}

export function week(program: Program, input: { weekId: WeekId }): Week {
  const found = program.weeks.find((item) => item.id === input.weekId);
  if (!found) throw new Error("unknown week");
  return found;
}

export function day(
  program: Program,
  input: { weekId: WeekId; dayId: DayId },
): Day | null {
  const found = week(program, { weekId: input.weekId }).days.find(
    (item) => item.id === input.dayId,
  );
  return found ?? null;
}

export function category(
  program: Program,
  input: { categoryId: CategoryId },
): Category | null {
  return (
    program.categories.find((item) => item.id === input.categoryId) ?? null
  );
}

export function categoryLabel(
  program: Program,
  input: { categoryId: CategoryId },
): string {
  const found = category(program, input);
  if (!found) throw new Error("unknown category");
  const muscle = program.muscles.find((item) => item.id === found.muscleId);
  if (!muscle) throw new Error("unknown muscle");
  return `${muscle.label} · ${found.label}`;
}
