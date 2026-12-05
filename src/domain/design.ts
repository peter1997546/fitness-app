import { week as catalogWeek, loadProgram, weekIdForDayCount } from "./program";
import type { Block, Day, DayCount, SlotId, Week } from "./program";
import { programSource } from "../data/program";

export type SchedulableBucket =
  | "lats"
  | "mid_back"
  | "chest"
  | "side_delts"
  | "rear_delts"
  | "triceps"
  | "biceps"
  | "quads"
  | "hamstrings"
  | "calves"
  | "glute_med";

export type Emphasis = "priority" | "maintain" | "default";

export type Brief = {
  readonly dayCount: DayCount;
  readonly recovery: "ordinary" | "good";
  readonly emphasis: Readonly<Record<SchedulableBucket, Emphasis>>;
  readonly priority: readonly SchedulableBucket[];
};

export type DesignResult =
  | { readonly ok: true; readonly week: Week }
  | { readonly ok: false; readonly reason: "needs_good_recovery" };

export type MakeBriefResult =
  | { readonly ok: true; readonly brief: Brief }
  | { readonly ok: false; readonly reason: "invalid_brief" };

const BUCKETS = [
  "lats",
  "mid_back",
  "chest",
  "side_delts",
  "rear_delts",
  "triceps",
  "biceps",
  "quads",
  "hamstrings",
  "calves",
  "glute_med",
] as const satisfies readonly SchedulableBucket[];

export const schedulableBuckets = BUCKETS;

export function maintainBuckets(brief: Brief): readonly SchedulableBucket[] {
  return BUCKETS.filter((bucket) => brief.emphasis[bucket] === "maintain");
}

const DAY_BUCKET_CAP = 10;

type DoseRow = {
  readonly curve: readonly [number, number, number, number];
  readonly maintain: number;
  readonly priority: number;
};

const DOSE: Record<SchedulableBucket, DoseRow> = {
  lats: { curve: [6, 6, 6, 6], maintain: 6, priority: 10 },
  side_delts: { curve: [6, 6, 6, 6], maintain: 6, priority: 8 },
  rear_delts: { curve: [4, 4, 4, 4], maintain: 4, priority: 6 },
  mid_back: { curve: [4, 4, 4, 4], maintain: 4, priority: 4 },
  chest: { curve: [4, 6, 8, 10], maintain: 4, priority: 6 },
  triceps: { curve: [4, 4, 6, 8], maintain: 4, priority: 6 },
  biceps: { curve: [4, 4, 6, 8], maintain: 4, priority: 8 },
  quads: { curve: [6, 8, 8, 10], maintain: 6, priority: 8 },
  hamstrings: { curve: [6, 8, 8, 10], maintain: 6, priority: 8 },
  calves: { curve: [6, 6, 6, 6], maintain: 6, priority: 8 },
  glute_med: { curve: [4, 4, 4, 4], maintain: 4, priority: 10 },
};

type SlotInfo = {
  readonly id: SlotId;
  readonly bucket: SchedulableBucket;
  readonly role: "compound" | "isolation";
  readonly index: number;
};

const program = loadProgram(programSource);

const slotList: readonly SlotInfo[] = program.slots.flatMap((slot, index) => {
  if (!isBucket(slot.bucket)) return [];
  return [{ id: slot.id, bucket: slot.bucket, role: slot.role, index }];
});

const slotById = new Map<SlotId, SlotInfo>(slotList.map((slot) => [slot.id, slot]));

function isBucket(value: string): value is SchedulableBucket {
  for (const bucket of BUCKETS) {
    if (bucket === value) return true;
  }
  return false;
}

function isDayCount(value: number): value is DayCount {
  return value === 3 || value === 4 || value === 5 || value === 6;
}

function isRecovery(value: string): value is Brief["recovery"] {
  return value === "ordinary" || value === "good";
}

function slotInfo(id: string): SlotInfo {
  const found = slotList.find((slot) => slot.id === id);
  if (!found) throw new Error(id);
  return found;
}

function infoOf(slotId: SlotId): SlotInfo {
  const found = slotById.get(slotId);
  if (!found) throw new Error(slotId);
  return found;
}

function slotsIn(bucket: SchedulableBucket): readonly SlotInfo[] {
  return slotList.filter((slot) => slot.bucket === bucket);
}

function invalidBrief(): MakeBriefResult {
  return { ok: false, reason: "invalid_brief" };
}

function parseBuckets(ids: readonly string[]): readonly SchedulableBucket[] | null {
  const seen = new Set<string>();
  const parsed: SchedulableBucket[] = [];
  for (const id of ids) {
    if (!isBucket(id) || seen.has(id)) return null;
    seen.add(id);
    parsed.push(id);
  }
  return parsed;
}

function emphasisFor(
  priority: readonly SchedulableBucket[],
  maintain: readonly SchedulableBucket[],
): Record<SchedulableBucket, Emphasis> {
  const prioritySet = new Set<string>(priority);
  const maintainSet = new Set<string>(maintain);
  const level = (bucket: SchedulableBucket): Emphasis => {
    if (prioritySet.has(bucket)) return "priority";
    if (maintainSet.has(bucket)) return "maintain";
    return "default";
  };
  return {
    lats: level("lats"),
    mid_back: level("mid_back"),
    chest: level("chest"),
    side_delts: level("side_delts"),
    rear_delts: level("rear_delts"),
    triceps: level("triceps"),
    biceps: level("biceps"),
    quads: level("quads"),
    hamstrings: level("hamstrings"),
    calves: level("calves"),
    glute_med: level("glute_med"),
  };
}

export function makeBrief(input: {
  readonly dayCount: number;
  readonly recovery: string;
  readonly priority: readonly string[];
  readonly maintain: readonly string[];
}): MakeBriefResult {
  if (!isDayCount(input.dayCount) || !isRecovery(input.recovery)) return invalidBrief();
  if (!Array.isArray(input.priority) || !Array.isArray(input.maintain)) return invalidBrief();
  const priority = parseBuckets(input.priority);
  const maintain = parseBuckets(input.maintain);
  if (!priority || !maintain) return invalidBrief();
  const maintainSet = new Set<string>(maintain);
  if (priority.some((bucket) => maintainSet.has(bucket))) return invalidBrief();
  return {
    ok: true,
    brief: {
      dayCount: input.dayCount,
      recovery: input.recovery,
      emphasis: emphasisFor(priority, maintain),
      priority,
    },
  };
}

function curveAt(row: DoseRow, dayCount: DayCount): number {
  if (dayCount === 3) return row.curve[0];
  if (dayCount === 4) return row.curve[1];
  if (dayCount === 5) return row.curve[2];
  return row.curve[3];
}

function doseFor(bucket: SchedulableBucket, emphasis: Emphasis, dayCount: DayCount): number {
  if (bucket === "mid_back") return 4;
  const row = DOSE[bucket];
  const curve = curveAt(row, dayCount);
  if (emphasis === "maintain") return row.maintain;
  if (emphasis === "priority") return Math.max(row.priority, curve);
  return curve;
}

function anchorFor(dayCount: DayCount): Week {
  return catalogWeek(program, { weekId: weekIdForDayCount(dayCount) });
}

function daysWithSlot(anchor: Week, slotId: SlotId): number {
  let count = 0;
  for (const day of anchor.days) {
    if (day.blocks.some((block) => block.slotId === slotId)) count += 1;
  }
  return count;
}

type Share = { readonly slotId: SlotId; readonly sets: number };

function splitLats(sets: number): Share[] {
  const straight = Math.round(sets * 0.4);
  return [
    { slotId: slotInfo("vertical_pull").id, sets: sets - straight },
    { slotId: slotInfo("straight_arm").id, sets: straight },
  ];
}

function splitChest(sets: number): Share[] {
  const horizontal = Math.ceil(sets / 2);
  return [
    { slotId: slotInfo("horizontal_press").id, sets: horizontal },
    { slotId: slotInfo("incline_press").id, sets: sets - horizontal },
  ];
}

function splitTriceps(sets: number): Share[] {
  const overhead = slotInfo("overhead_extension").id;
  const armsDown = slotInfo("arms_down_extension").id;
  if (sets < 4) return [{ slotId: overhead, sets }, { slotId: armsDown, sets: 0 }];
  const arms = Math.max(2, Math.round(sets * 0.4));
  return [
    { slotId: overhead, sets: sets - arms },
    { slotId: armsDown, sets: arms },
  ];
}

function splitQuads(sets: number): Share[] {
  const squat = slotInfo("squat_pattern").id;
  const knee = slotInfo("knee_extension").id;
  if (sets < 4) return [{ slotId: squat, sets }, { slotId: knee, sets: 0 }];
  return [
    { slotId: squat, sets: sets - 2 },
    { slotId: knee, sets: 2 },
  ];
}

function splitHams(sets: number, curlDays: number): Share[] {
  const curl = Math.min(2 * curlDays, Math.floor(sets / 2));
  return [
    { slotId: slotInfo("hinge").id, sets: sets - curl },
    { slotId: slotInfo("seated_leg_curl").id, sets: curl },
  ];
}

function splitBucket(bucket: SchedulableBucket, sets: number, curlDayCount: number): Share[] {
  if (bucket === "lats") return splitLats(sets);
  if (bucket === "chest") return splitChest(sets);
  if (bucket === "triceps") return splitTriceps(sets);
  if (bucket === "quads") return splitQuads(sets);
  if (bucket === "hamstrings") return splitHams(sets, curlDayCount);
  const only = slotsIn(bucket);
  const first = only[0];
  if (only.length === 1 && first) return [{ slotId: first.id, sets }];
  return [];
}

function sharesFor(brief: Brief): Share[] {
  const anchor = anchorFor(brief.dayCount);
  const curlDayCount = daysWithSlot(anchor, slotInfo("seated_leg_curl").id);
  const shares: Share[] = [];
  for (const bucket of BUCKETS) {
    const sets = doseFor(bucket, brief.emphasis[bucket], brief.dayCount);
    for (const share of splitBucket(bucket, sets, curlDayCount)) {
      if (share.sets > 0) shares.push(share);
    }
  }
  return shares;
}

type DaySets = Map<SlotId, number>;

function add(byDay: DaySets[], dayIndex: number, slotId: SlotId, sets: number): void {
  const day = byDay[dayIndex];
  if (!day || sets <= 0) return;
  day.set(slotId, (day.get(slotId) ?? 0) + sets);
}

function bucketSets(day: DaySets | undefined, bucket: SchedulableBucket): number {
  if (!day) return 0;
  let total = 0;
  for (const [slotId, sets] of day) {
    if (infoOf(slotId).bucket === bucket) total += sets;
  }
  return total;
}

function spread(total: number, count: number, bias: "early" | "late"): number[] {
  const base = Math.floor(total / count);
  let extra = total % count;
  const shares = Array.from({ length: count }, () => base);
  if (bias === "early") {
    for (let index = 0; index < shares.length && extra > 0; index += 1) {
      const current = shares[index];
      if (current === undefined) continue;
      shares[index] = current + 1;
      extra -= 1;
    }
    return shares;
  }
  for (let index = shares.length - 1; index >= 0 && extra > 0; index -= 1) {
    const current = shares[index];
    if (current === undefined) continue;
    shares[index] = current + 1;
    extra -= 1;
  }
  return shares;
}

function occurrences(anchor: Week, slotId: SlotId): { dayIndex: number; sets: number }[] {
  const found: { dayIndex: number; sets: number }[] = [];
  anchor.days.forEach((day, dayIndex) => {
    for (const block of day.blocks) {
      if (block.slotId === slotId) found.push({ dayIndex, sets: block.sets });
    }
  });
  return found;
}

function assignKnown(
  byDay: DaySets[],
  slotId: SlotId,
  total: number,
  found: readonly { dayIndex: number; sets: number }[],
  dayCount: DayCount,
): void {
  const exampleTotal = found.reduce((sum, item) => sum + item.sets, 0);
  if (exampleTotal === total) {
    for (const item of found) add(byDay, item.dayIndex, slotId, item.sets);
    return;
  }
  const incline = slotInfo("incline_press").id;
  const bias = dayCount === 6 && slotId === incline ? "late" : "early";
  const minimum = 2;
  const kept = Math.min(found.length, Math.max(1, Math.floor(total / minimum)));
  const shares = spread(total, kept, bias);
  const start = bias === "late" ? found.length - kept : 0;
  for (let index = 0; index < kept; index += 1) {
    const item = found[start + index];
    const sets = shares[index];
    if (!item || sets === undefined || sets <= 0) continue;
    add(byDay, item.dayIndex, slotId, sets);
  }
}

function siblingDays(byDay: DaySets[], slotId: SlotId): number[] {
  const bucket = infoOf(slotId).bucket;
  const days: number[] = [];
  byDay.forEach((day, dayIndex) => {
    for (const [placedId, sets] of day) {
      if (sets > 0 && placedId !== slotId && infoOf(placedId).bucket === bucket) {
        days.push(dayIndex);
        return;
      }
    }
  });
  return days;
}

function placeCapped(byDay: DaySets[], slotId: SlotId, sets: number, preferred: readonly number[]): void {
  const bucket = infoOf(slotId).bucket;
  const order = [...preferred];
  for (let dayIndex = 0; dayIndex < byDay.length; dayIndex += 1) {
    if (!order.includes(dayIndex)) order.push(dayIndex);
  }
  let remaining = sets;
  for (const dayIndex of order) {
    if (remaining <= 0) break;
    const room = DAY_BUCKET_CAP - bucketSets(byDay[dayIndex], bucket);
    if (room <= 0) continue;
    const give = Math.min(room, remaining);
    add(byDay, dayIndex, slotId, give);
    remaining -= give;
  }
}

function priorityRank(priority: readonly SchedulableBucket[], bucket: SchedulableBucket): number {
  const index = priority.indexOf(bucket);
  if (index === -1) return priority.length;
  return index;
}

function compareSlots(
  left: SlotId,
  right: SlotId,
  priority: readonly SchedulableBucket[],
  appearance: ReadonlyMap<SlotId, number>,
  bucketAt: ReadonlyMap<SchedulableBucket, number>,
): number {
  const leftInfo = infoOf(left);
  const rightInfo = infoOf(right);
  const leftRank = priorityRank(priority, leftInfo.bucket);
  const rightRank = priorityRank(priority, rightInfo.bucket);
  if (leftRank !== rightRank) return leftRank - rightRank;
  const leftRole = leftInfo.role === "compound" ? 0 : 1;
  const rightRole = rightInfo.role === "compound" ? 0 : 1;
  if (leftRole !== rightRole) return leftRole - rightRole;
  if (leftInfo.bucket !== rightInfo.bucket) {
    const leftAt = bucketAt.get(leftInfo.bucket) ?? 1000 + leftInfo.index;
    const rightAt = bucketAt.get(rightInfo.bucket) ?? 1000 + rightInfo.index;
    return leftAt - rightAt;
  }
  const leftAt = appearance.get(left) ?? 1000 + leftInfo.index;
  const rightAt = appearance.get(right) ?? 1000 + rightInfo.index;
  return leftAt - rightAt;
}

function orderBlocks(
  blocks: readonly Block[],
  exampleBlocks: readonly Block[],
  priority: readonly SchedulableBucket[],
): Block[] {
  const appearance = new Map<SlotId, number>();
  const bucketAt = new Map<SchedulableBucket, number>();
  exampleBlocks.forEach((block, index) => {
    if (!appearance.has(block.slotId)) appearance.set(block.slotId, index);
    const bucket = infoOf(block.slotId).bucket;
    if (!bucketAt.has(bucket)) bucketAt.set(bucket, index);
  });
  const ranked = blocks.map((block, index) => ({ block, index }));
  ranked.sort((left, right) => {
    const compared = compareSlots(left.block.slotId, right.block.slotId, priority, appearance, bucketAt);
    if (compared !== 0) return compared;
    return left.index - right.index;
  });
  return ranked.map((item) => item.block);
}

function place(brief: Brief, shares: readonly Share[]): Day[] {
  const anchor = anchorFor(brief.dayCount);
  const byDay: DaySets[] = anchor.days.map(() => new Map());
  for (const share of shares) {
    const found = occurrences(anchor, share.slotId);
    if (found.length === 0) continue;
    assignKnown(byDay, share.slotId, share.sets, found, brief.dayCount);
  }
  for (const share of shares) {
    if (occurrences(anchor, share.slotId).length > 0) continue;
    const siblings = siblingDays(byDay, share.slotId);
    const preferred = siblings.length > 0 ? siblings : [anchor.days.length - 1];
    placeCapped(byDay, share.slotId, share.sets, preferred);
  }
  const priority = brief.priority;
  return anchor.days.map((day, dayIndex) => {
    const sets = byDay[dayIndex] ?? new Map<SlotId, number>();
    const blocks: Block[] = [];
    for (const [slotId, count] of sets) {
      if (count > 0) blocks.push({ slotId, sets: count });
    }
    return {
      id: day.id,
      label: day.label,
      blocks: orderBlocks(blocks, day.blocks, priority),
    };
  });
}

function buildWeek(dayCount: DayCount, days: readonly Day[]): Week {
  if (dayCount === 3) return { id: "three_day", dayCount, days };
  if (dayCount === 4) return { id: "four_day", dayCount, days };
  if (dayCount === 5) return { id: "five_day", dayCount, days };
  return { id: "six_day", dayCount, days };
}

export function designProgram(brief: Brief): DesignResult {
  if ((brief.dayCount === 5 || brief.dayCount === 6) && brief.recovery === "ordinary") {
    return { ok: false, reason: "needs_good_recovery" };
  }
  return { ok: true, week: buildWeek(brief.dayCount, place(brief, sharesFor(brief))) };
}
