export type CategoryId = string & { readonly __brand: "CategoryId" };
export type MovementId = string & { readonly __brand: "MovementId" };
export type SlotId = string & { readonly __brand: "SlotId" };
export type DayId = string & { readonly __brand: "DayId" };
export type VisitId = string & { readonly __brand: "VisitId" };
export type GymId = string & { readonly __brand: "GymId" };
export type PhotoId = string & { readonly __brand: "PhotoId" };
export type PlanId = string & { readonly __brand: "PlanId" };
export type WeekId = "three_day" | "four_day" | "five_day" | "six_day";
export type Role = "compound" | "isolation";
export type Bias = "match" | "shifted";
export type Range = readonly [number, number];
export type DayCount = 3 | 4 | 5 | 6;

export type Category = {
  readonly id: CategoryId;
  readonly label: string;
};

export type Slot = {
  readonly id: SlotId;
  readonly bucket: string;
  readonly role: Role;
  readonly categoryId: CategoryId;
  readonly reps: Range;
  readonly rir: Range;
  readonly restSec: Range;
};

export type Block = {
  readonly slotId: SlotId;
  readonly sets: number;
};

export type Day = {
  readonly id: DayId;
  readonly label: string;
  readonly blocks: readonly Block[];
};

export type Week =
  | { readonly id: "three_day"; readonly dayCount: 3; readonly days: readonly Day[] }
  | { readonly id: "four_day"; readonly dayCount: 4; readonly days: readonly Day[] }
  | { readonly id: "five_day"; readonly dayCount: 5; readonly days: readonly Day[] }
  | { readonly id: "six_day"; readonly dayCount: 6; readonly days: readonly Day[] };

export type SeedMovement = {
  readonly id: MovementId;
  readonly categoryId: CategoryId;
  readonly name: string;
  readonly bias: Bias;
};

export type Program = {
  readonly categories: readonly Category[];
  readonly slots: readonly Slot[];
  readonly weeks: readonly Week[];
  readonly seedMovements: readonly SeedMovement[];
};

function isSnakeId(value: string): boolean {
  return /^[a-z][a-z0-9_]*$/.test(value);
}

export function isCategoryId(value: string): value is CategoryId {
  return isSnakeId(value);
}

export function isMovementId(value: string): value is MovementId {
  return isSnakeId(value);
}

export function isSlotId(value: string): value is SlotId {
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

export function nextCountedId<T extends string>(
  prefix: "gym" | "photo" | "plan",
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
    if (value > max) max = value;
  }
  const next = `${prefix}_${max + 1}`;
  if (!guard(next)) throw new Error(prefix);
  return next;
}

export function cleanName(
  input: string,
): { readonly ok: true; readonly name: string } | { readonly ok: false; readonly reason: "empty_name" | "name_too_long" } {
  const name = input.trim();
  if (name.length === 0) return { ok: false, reason: "empty_name" };
  if (name.length > 40) return { ok: false, reason: "name_too_long" };
  return { ok: true, name };
}

export function isWeekId(value: string): value is WeekId {
  return value === "three_day" || value === "four_day" || value === "five_day" || value === "six_day";
}

export function weekIdForDayCount(dayCount: DayCount): WeekId {
  if (dayCount === 3) return "three_day";
  if (dayCount === 4) return "four_day";
  if (dayCount === 5) return "five_day";
  if (dayCount === 6) return "six_day";
  const unreachable: never = dayCount;
  throw new Error(unreachable);
}

export function dayCountForWeek(weekId: WeekId): DayCount {
  if (weekId === "three_day") return 3;
  if (weekId === "four_day") return 4;
  if (weekId === "five_day") return 5;
  if (weekId === "six_day") return 6;
  const unreachable: never = weekId;
  throw new Error(unreachable);
}

function bad(message: string): never {
  throw new Error(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseObject(value: unknown, keys: readonly string[], label: string): Record<string, unknown> {
  if (!isRecord(value)) bad(label);
  const actual = Object.keys(value);
  if (actual.length !== keys.length || keys.some((key) => !Object.prototype.hasOwnProperty.call(value, key))) {
    bad(label);
  }
  return value;
}

function parseList(value: unknown, label: string): readonly unknown[] {
  if (!Array.isArray(value)) bad(label);
  return value;
}

function parseLabel(value: unknown, label: string): string {
  if (typeof value !== "string" || value.length === 0) bad(label);
  return value;
}

function parseRange(value: unknown, label: string): Range {
  if (!Array.isArray(value) || value.length !== 2) bad(label);
  const lo = value[0];
  const hi = value[1];
  if (typeof lo !== "number" || typeof hi !== "number") bad(label);
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < 0 || hi < lo) bad(label);
  const range: Range = [lo, hi];
  return range;
}

function parsePositiveInt(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) bad(label);
  return value;
}

function parseCategoryId(value: unknown): CategoryId {
  if (typeof value !== "string" || !isCategoryId(value)) bad("category");
  return value;
}

function parseMovementId(value: unknown): MovementId {
  if (typeof value !== "string" || !isMovementId(value)) bad("movement");
  return value;
}

function parseSlotId(value: unknown): SlotId {
  if (typeof value !== "string" || !isSlotId(value)) bad("slot");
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

function parseRole(value: unknown): Role {
  if (value === "compound" || value === "isolation") return value;
  return bad("role");
}

function parseBias(value: unknown): Bias {
  if (value === "match" || value === "shifted") return value;
  return bad("bias");
}

function claim(seen: Set<string>, id: string, label: string): void {
  if (seen.has(id)) bad(label);
  seen.add(id);
}

function parseCategories(value: unknown): Category[] {
  const seen = new Set<string>();
  return parseList(value, "categories").map((item) => {
    const raw = parseObject(item, ["id", "label"], "category");
    const id = parseCategoryId(raw.id);
    claim(seen, id, "category");
    return { id, label: parseLabel(raw.label, "category label") };
  });
}

function parseSlots(value: unknown, categoryIds: ReadonlySet<string>): Slot[] {
  const seen = new Set<string>();
  return parseList(value, "slots").map((item) => {
    const raw = parseObject(item, ["id", "bucket", "role", "categoryId", "reps", "rir", "restSec"], "slot");
    const id = parseSlotId(raw.id);
    claim(seen, id, "slot");
    const categoryId = parseCategoryId(raw.categoryId);
    if (!categoryIds.has(categoryId)) bad("slot category");
    return {
      id,
      bucket: parseLabel(raw.bucket, "bucket"),
      role: parseRole(raw.role),
      categoryId,
      reps: parseRange(raw.reps, "reps"),
      rir: parseRange(raw.rir, "rir"),
      restSec: parseRange(raw.restSec, "rest"),
    };
  });
}

function parseBlocks(value: unknown, slotIds: ReadonlySet<string>): Block[] {
  const seen = new Set<string>();
  return parseList(value, "blocks").map((item) => {
    const raw = parseObject(item, ["slotId", "sets"], "block");
    const slotId = parseSlotId(raw.slotId);
    if (!slotIds.has(slotId)) bad("block slot");
    claim(seen, slotId, "block");
    return { slotId, sets: parsePositiveInt(raw.sets, "sets") };
  });
}

function parseDays(value: unknown, slotIds: ReadonlySet<string>): Day[] {
  const seen = new Set<string>();
  return parseList(value, "days").map((item) => {
    const raw = parseObject(item, ["id", "label", "blocks"], "day");
    const id = parseDayId(raw.id);
    claim(seen, id, "day");
    return {
      id,
      label: parseLabel(raw.label, "day label"),
      blocks: parseBlocks(raw.blocks, slotIds),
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

function parseWeeks(value: unknown, slotIds: ReadonlySet<string>): Week[] {
  const seen = new Set<string>();
  const weeks = parseList(value, "weeks").map((item) => {
    const raw = parseObject(item, ["id", "dayCount", "days"], "week");
    const id = parseWeekId(raw.id);
    const dayCount = parseDayCount(raw.dayCount);
    const week = finishWeek(dayCount, parseDays(raw.days, slotIds));
    if (week.id !== id) bad("week id");
    claim(seen, week.id, "week");
    return week;
  });
  if (seen.size !== 4) bad("weeks");
  return weeks;
}

function parseSeedMovements(value: unknown, categoryIds: ReadonlySet<string>): SeedMovement[] {
  const seen = new Set<string>();
  return parseList(value, "seedMovements").map((item) => {
    const raw = parseObject(item, ["id", "categoryId", "name", "bias"], "movement");
    const id = parseMovementId(raw.id);
    claim(seen, id, "movement");
    const categoryId = parseCategoryId(raw.categoryId);
    if (!categoryIds.has(categoryId)) bad("movement category");
    return {
      id,
      categoryId,
      name: parseLabel(raw.name, "movement name"),
      bias: parseBias(raw.bias),
    };
  });
}

export function loadProgram(input: unknown): Program {
  const root = parseObject(input, ["categories", "slots", "weeks", "seedMovements"], "program");
  const categories = parseCategories(root.categories);
  const categoryIds = new Set<string>(categories.map((item) => item.id));
  const slots = parseSlots(root.slots, categoryIds);
  const slotIds = new Set<string>(slots.map((item) => item.id));
  return {
    categories,
    slots,
    weeks: parseWeeks(root.weeks, slotIds),
    seedMovements: parseSeedMovements(root.seedMovements, categoryIds),
  };
}

export function week(program: Program, input: { weekId: WeekId }): Week {
  const found = program.weeks.find((item) => item.id === input.weekId);
  if (!found) throw new Error("unknown week");
  return found;
}

export function day(program: Program, input: { weekId: WeekId; dayId: DayId }): Day | null {
  const found = week(program, { weekId: input.weekId }).days.find((item) => item.id === input.dayId);
  return found ?? null;
}

export function slot(program: Program, input: { slotId: SlotId }): Slot | null {
  return program.slots.find((item) => item.id === input.slotId) ?? null;
}

export function categoryLabel(program: Program, input: { categoryId: CategoryId }): string {
  const found = program.categories.find((item) => item.id === input.categoryId);
  if (!found) throw new Error("unknown category");
  return found.label;
}
