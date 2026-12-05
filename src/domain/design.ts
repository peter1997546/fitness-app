import { week as catalogWeek, loadProgram, weekIdForDayCount } from "./program";
import type { Block, Day, DayCount, Range, SlotId, Week } from "./program";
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

export type Emphasis = "priority" | "maintain" | "default" | "off";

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

export function offBuckets(brief: Brief): readonly SchedulableBucket[] {
  return BUCKETS.filter((bucket) => brief.emphasis[bucket] === "off");
}

const DAY_BUCKET_CAP = 10;

type DoseRow = {
  readonly maintain: number;
  readonly effective: number;
  readonly priority: number;
};

function midpoint(band: Range): number {
  return Math.round((band[0] + band[1]) / 2);
}

function upperMidpoint(band: Range): number {
  return Math.round((midpoint(band) + band[1]) / 2);
}

function schedulable(sets: number): number {
  if (sets >= 2) return sets;
  if (sets <= 0) return 0;
  return 2;
}

function doseRow(maintainBand: Range, adaptiveBand: Range): DoseRow {
  return {
    maintain: schedulable(midpoint(maintainBand)),
    effective: schedulable(midpoint(adaptiveBand)),
    priority: schedulable(upperMidpoint(adaptiveBand)),
  };
}

function splitBack(total: number): readonly [number, number] {
  const lats = Math.round((total * 3) / 5);
  return [lats, total - lats];
}

const backMaintain = splitBack(schedulable(midpoint([2, 6])));
const backEffective = splitBack(schedulable(midpoint([8, 20])));
const backPriority = splitBack(schedulable(upperMidpoint([8, 20])));

const DOSE: Record<SchedulableBucket, DoseRow> = {
  lats: { maintain: backMaintain[0], effective: backEffective[0], priority: backPriority[0] },
  mid_back: { maintain: backMaintain[1], effective: backEffective[1], priority: backPriority[1] },
  chest: doseRow([2, 4], [6, 16]),
  side_delts: doseRow([2, 6], [8, 24]),
  rear_delts: doseRow([0, 4], [4, 12]),
  triceps: doseRow([0, 4], [6, 16]),
  biceps: doseRow([6, 8], [14, 20]),
  quads: doseRow([2, 4], [6, 14]),
  hamstrings: doseRow([0, 2], [2, 8]),
  calves: doseRow([2, 4], [6, 16]),
  glute_med: { maintain: 4, effective: 4, priority: 10 },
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
  off: readonly SchedulableBucket[],
): Record<SchedulableBucket, Emphasis> {
  const prioritySet = new Set<string>(priority);
  const maintainSet = new Set<string>(maintain);
  const offSet = new Set<string>(off);
  const level = (bucket: SchedulableBucket): Emphasis => {
    if (prioritySet.has(bucket)) return "priority";
    if (maintainSet.has(bucket)) return "maintain";
    if (offSet.has(bucket)) return "off";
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
  readonly off?: readonly string[];
}): MakeBriefResult {
  if (!isDayCount(input.dayCount) || !isRecovery(input.recovery)) return invalidBrief();
  if (!Array.isArray(input.priority) || !Array.isArray(input.maintain)) return invalidBrief();
  const offInput = input.off ?? [];
  if (!Array.isArray(offInput)) return invalidBrief();
  const priority = parseBuckets(input.priority);
  const maintain = parseBuckets(input.maintain);
  const off = parseBuckets(offInput);
  if (!priority || !maintain || !off) return invalidBrief();
  if (sharesBucket(priority, maintain) || sharesBucket(priority, off) || sharesBucket(maintain, off)) {
    return invalidBrief();
  }
  return {
    ok: true,
    brief: {
      dayCount: input.dayCount,
      recovery: input.recovery,
      emphasis: emphasisFor(priority, maintain, off),
      priority,
    },
  };
}

function sharesBucket(left: readonly SchedulableBucket[], right: readonly SchedulableBucket[]): boolean {
  const seen = new Set<string>(left);
  return right.some((bucket) => seen.has(bucket));
}

function doseFor(bucket: SchedulableBucket, emphasis: Emphasis): number {
  if (emphasis === "off") return 0;
  const row = DOSE[bucket];
  if (emphasis === "maintain") return row.maintain;
  if (emphasis === "priority") return row.priority;
  return row.effective;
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
  if (bucket === "lats") return recordable(splitLats(sets));
  if (bucket === "chest") return recordable(splitChest(sets));
  if (bucket === "triceps") return recordable(splitTriceps(sets));
  if (bucket === "quads") return recordable(splitQuads(sets));
  if (bucket === "hamstrings") return recordable(splitHams(sets, curlDayCount));
  const only = slotsIn(bucket);
  const first = only[0];
  if (only.length === 1 && first) return recordable([{ slotId: first.id, sets }]);
  return [];
}

function recordable(shares: readonly Share[]): Share[] {
  const live = shares.filter((share) => share.sets > 0);
  const short = live.filter((share) => share.sets < 2);
  if (short.length === 0) return live;
  const kept = live.filter((share) => share.sets >= 2);
  const extra = short.reduce((sum, share) => sum + share.sets, 0);
  const primary = kept[0] ?? live[0];
  if (!primary) return [];
  const total = (kept[0] ? primary.sets : 0) + extra;
  if (total < 2) return [];
  return [{ slotId: primary.slotId, sets: total }, ...kept.slice(1)];
}

function sharesFor(brief: Brief): Share[] {
  const anchor = anchorFor(brief.dayCount);
  const curlDayCount = daysWithSlot(anchor, slotInfo("seated_leg_curl").id);
  const shares: Share[] = [];
  for (const bucket of BUCKETS) {
    const sets = doseFor(bucket, brief.emphasis[bucket]);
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

function slotRoom(byDay: DaySets[], dayIndex: number, slotId: SlotId): number {
  const day = byDay[dayIndex];
  if (!day) return 0;
  const have = day.get(slotId) ?? 0;
  const bucketRoom = DAY_BUCKET_CAP - bucketSets(day, infoOf(slotId).bucket);
  if (bucketRoom <= 0) return 0;
  if (have === 0 && bucketRoom < 2) return 0;
  return bucketRoom;
}

function give(byDay: DaySets[], dayIndex: number, slotId: SlotId, want: number): number {
  const have = byDay[dayIndex]?.get(slotId) ?? 0;
  const amount = Math.min(want, slotRoom(byDay, dayIndex, slotId));
  if (amount <= 0) return 0;
  if (have === 0 && amount < 2) return 0;
  add(byDay, dayIndex, slotId, amount);
  return amount;
}

function placeOddSet(byDay: DaySets[], slotId: SlotId): boolean {
  let donor = -1;
  let donorSets = 0;
  for (let index = 0; index < byDay.length; index += 1) {
    const sets = byDay[index]?.get(slotId) ?? 0;
    if (sets >= 3 && sets > donorSets) {
      donor = index;
      donorSets = sets;
    }
  }
  const donorDay = donor < 0 ? undefined : byDay[donor];
  if (!donorDay) return false;
  const target = spillDays(byDay, slotId, [donor]).find((index) => (byDay[index]?.get(slotId) ?? 0) === 0);
  if (target === undefined || slotRoom(byDay, target, slotId) < 2) return false;
  donorDay.set(slotId, donorSets - 1);
  add(byDay, target, slotId, 2);
  return true;
}

function dayLoad(day: DaySets | undefined): number {
  if (!day) return 0;
  let total = 0;
  for (const sets of day.values()) total += sets;
  return total;
}

function anchorTargets(
  slotId: SlotId,
  total: number,
  found: readonly { dayIndex: number; sets: number }[],
  dayCount: DayCount,
): { dayIndex: number; sets: number }[] {
  const incline = slotInfo("incline_press").id;
  const bias = dayCount === 6 && slotId === incline ? "late" : "early";
  const kept = Math.min(found.length, Math.max(1, Math.floor(total / 2)));
  const shares = spread(total, kept, bias);
  const start = bias === "late" ? found.length - kept : 0;
  const targets: { dayIndex: number; sets: number }[] = [];
  for (let index = 0; index < kept; index += 1) {
    const item = found[start + index];
    const sets = shares[index];
    if (!item || sets === undefined || sets <= 0) continue;
    targets.push({ dayIndex: item.dayIndex, sets });
  }
  return targets;
}

function requiredDays(dayIds: readonly string[], slotId: SlotId, total: number): number[] {
  const bucket = infoOf(slotId).bucket;
  const prefix = bucket === "chest" ? "push" : bucket === "lats" ? "pull" : "";
  if (!prefix) return [];
  const indexes: number[] = [];
  dayIds.forEach((dayId, index) => {
    if (dayId.startsWith(prefix)) indexes.push(index);
  });
  if (indexes.length < 2 || total < 2 * indexes.length) return [];
  return indexes;
}

function spillDays(byDay: DaySets[], slotId: SlotId, home: readonly number[]): number[] {
  const names = new Set<SchedulableBucket>();
  for (const index of home) {
    const day = byDay[index];
    if (!day) continue;
    for (const id of day.keys()) names.add(infoOf(id).bucket);
  }
  const indexes = byDay.map((_, index) => index).filter((index) => slotRoom(byDay, index, slotId) > 0);
  indexes.sort((left, right) => {
    const leftHas = (byDay[left]?.get(slotId) ?? 0) > 0 ? 1 : 0;
    const rightHas = (byDay[right]?.get(slotId) ?? 0) > 0 ? 1 : 0;
    if (leftHas !== rightHas) return rightHas - leftHas;
    const count = (day: DaySets | undefined): number => {
      if (!day) return 0;
      const seen = new Set<SchedulableBucket>();
      for (const id of day.keys()) {
        const bucket = infoOf(id).bucket;
        if (names.has(bucket)) seen.add(bucket);
      }
      return seen.size;
    };
    const shared = count(byDay[right]) - count(byDay[left]);
    if (shared !== 0) return shared;
    const load = dayLoad(byDay[left]) - dayLoad(byDay[right]);
    if (load !== 0) return load;
    return left - right;
  });
  return indexes;
}

function heavyDays(byDay: DaySets[], slotId: SlotId): number[] {
  const bucket = infoOf(slotId).bucket;
  const days: number[] = [];
  byDay.forEach((day, dayIndex) => {
    if ((day.get(slotId) ?? 0) >= 2) return;
    for (const [placedId, sets] of day) {
      if (placedId !== slotId && sets >= 5 && infoOf(placedId).bucket === bucket) {
        days.push(dayIndex);
        return;
      }
    }
  });
  return days;
}

function placeSlot(
  byDay: DaySets[],
  dayIds: readonly string[],
  slotId: SlotId,
  total: number,
  found: readonly { dayIndex: number; sets: number }[],
  dayCount: DayCount,
): void {
  const exampleTotal = found.reduce((sum, item) => sum + item.sets, 0);
  if (found.length > 0 && exampleTotal === total) {
    for (const item of found) add(byDay, item.dayIndex, slotId, item.sets);
    return;
  }
  let remaining = total;
  const reserved = [...requiredDays(dayIds, slotId, total), ...heavyDays(byDay, slotId)];
  for (const dayIndex of reserved) {
    if (remaining < 2) break;
    if ((byDay[dayIndex]?.get(slotId) ?? 0) >= 2) continue;
    remaining -= give(byDay, dayIndex, slotId, 2);
  }
  const homes =
    found.length > 0
      ? anchorTargets(slotId, remaining, found, dayCount)
      : heavyDays(byDay, slotId).map((dayIndex) => ({ dayIndex, sets: remaining }));
  for (const target of homes) {
    if (remaining <= 0) break;
    remaining -= give(byDay, target.dayIndex, slotId, Math.min(target.sets, remaining));
  }
  const home = found.map((item) => item.dayIndex);
  for (const dayIndex of spillDays(byDay, slotId, home.length > 0 ? home : [0])) {
    if (remaining <= 0) break;
    remaining -= give(byDay, dayIndex, slotId, remaining);
  }
  if (remaining === 1 && placeOddSet(byDay, slotId)) remaining = 0;
  if (remaining > 0) throw new Error(slotId);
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
  const dayIds = anchor.days.map((day) => day.id);
  const byDay: DaySets[] = anchor.days.map(() => new Map());
  const pending = [...shares].sort((left, right) => {
    if (infoOf(left.slotId).bucket !== infoOf(right.slotId).bucket) return 0;
    return right.sets - left.sets;
  });
  for (const share of pending) {
    placeSlot(byDay, dayIds, share.slotId, share.sets, occurrences(anchor, share.slotId), brief.dayCount);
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
