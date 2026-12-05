import { designProgram, makeBrief, type Brief, type SchedulableBucket } from "../domain/design";
import type { Block, DayCount, Week } from "../domain/program";

type MuscleChoice = {
  readonly bucket: SchedulableBucket;
  readonly label: string;
};

const UPPER: readonly MuscleChoice[] = [
  { bucket: "lats", label: "背闊" },
  { bucket: "mid_back", label: "中上背" },
  { bucket: "chest", label: "胸" },
  { bucket: "side_delts", label: "側三角" },
  { bucket: "rear_delts", label: "後三角" },
  { bucket: "triceps", label: "三頭" },
  { bucket: "biceps", label: "二頭" },
];

const LOWER: readonly MuscleChoice[] = [
  { bucket: "quads", label: "股四頭" },
  { bucket: "hamstrings", label: "腿後" },
  { bucket: "calves", label: "小腿" },
  { bucket: "glute_med", label: "臀中肌" },
];

const OFFERED: readonly MuscleChoice[] = [...UPPER, ...LOWER];

export type ScheduleStep =
  | { kind: "days" }
  | { kind: "recovery"; dayCount: DayCount }
  | { kind: "priority_upper"; dayCount: DayCount; recovery: Brief["recovery"] }
  | { kind: "priority_lower"; dayCount: DayCount; recovery: Brief["recovery"] }
  | {
      kind: "maintain_upper";
      dayCount: DayCount;
      recovery: Brief["recovery"];
      priority: readonly SchedulableBucket[];
    }
  | {
      kind: "maintain_lower";
      dayCount: DayCount;
      recovery: Brief["recovery"];
      priority: readonly SchedulableBucket[];
    }
  | {
      kind: "off_upper";
      dayCount: DayCount;
      recovery: Brief["recovery"];
      priority: readonly SchedulableBucket[];
      maintain: readonly SchedulableBucket[];
    }
  | {
      kind: "off_lower";
      dayCount: DayCount;
      recovery: Brief["recovery"];
      priority: readonly SchedulableBucket[];
      maintain: readonly SchedulableBucket[];
    }
  | { kind: "review"; brief: Brief; week: Week };

export type SchedulePicks = {
  readonly dayCount: DayCount | null;
  readonly recovery: Brief["recovery"] | null;
  readonly priority: readonly SchedulableBucket[];
  readonly maintain: readonly SchedulableBucket[];
  readonly off: readonly SchedulableBucket[];
};

export function muscleChoices(step: ScheduleStep): readonly MuscleChoice[] {
  const listed = listedChoices(step);
  if (
    step.kind !== "priority_upper" &&
    step.kind !== "priority_lower" &&
    step.kind !== "maintain_upper" &&
    step.kind !== "maintain_lower" &&
    step.kind !== "off_upper" &&
    step.kind !== "off_lower"
  ) {
    return listed;
  }
  const mode = choiceMode(step);
  if (!mode) return listed;
  const base = designedWeek(step.dayCount, step.recovery, [], []);
  if (!base) return [];
  const baseKey = sessionKey(base);
  return listed.filter((item) =>
    choiceChangesWeek(step.dayCount, step.recovery, mode, item.bucket, baseKey),
  );
}

function listedChoices(step: ScheduleStep): readonly MuscleChoice[] {
  switch (step.kind) {
    case "priority_upper":
      return UPPER;
    case "priority_lower":
      return LOWER;
    case "maintain_upper":
      return UPPER.filter((item) => !step.priority.includes(item.bucket));
    case "maintain_lower":
      return LOWER.filter((item) => !step.priority.includes(item.bucket));
    case "off_upper":
      return UPPER.filter((item) => openForOff(item.bucket, step.priority, step.maintain));
    case "off_lower":
      return LOWER.filter((item) => openForOff(item.bucket, step.priority, step.maintain));
    case "days":
    case "recovery":
    case "review":
      return [];
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function choiceMode(step: ScheduleStep): "priority" | "maintain" | "off" | null {
  switch (step.kind) {
    case "priority_upper":
    case "priority_lower":
      return "priority";
    case "maintain_upper":
    case "maintain_lower":
      return "maintain";
    case "off_upper":
    case "off_lower":
      return "off";
    case "days":
    case "recovery":
    case "review":
      return null;
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function designedWeek(
  dayCount: DayCount,
  recovery: Brief["recovery"],
  priority: readonly SchedulableBucket[],
  maintain: readonly SchedulableBucket[],
  off: readonly SchedulableBucket[] = [],
): Week | null {
  const made = makeBrief({ dayCount, recovery, priority, maintain, off });
  if (!made.ok) return null;
  const designed = designProgram(made.brief);
  if (!designed.ok) return null;
  return designed.week;
}

function sessionKey(week: Week): string {
  return week.days.map((day) => day.blocks.map(blockKey).join(",")).join("|");
}

function blockKey(block: Block): string {
  return `${block.slotId}:${block.sets}`;
}

function choiceChangesWeek(
  dayCount: DayCount,
  recovery: Brief["recovery"],
  mode: "priority" | "maintain" | "off",
  bucket: SchedulableBucket,
  baseKey: string,
): boolean {
  const next = designedWeek(
    dayCount,
    recovery,
    mode === "priority" ? [bucket] : [],
    mode === "maintain" ? [bucket] : [],
    mode === "off" ? [bucket] : [],
  );
  return next !== null && sessionKey(next) !== baseKey;
}

export function prioritySelection(brief: Brief | null): SchedulableBucket[] {
  if (!brief) return [];
  const offered = offeredBuckets(brief, "priority", []);
  return brief.priority.filter((bucket) => offered.has(bucket));
}

export function maintainSelection(brief: Brief | null): SchedulableBucket[] {
  if (!brief) return [];
  const priority = prioritySelection(brief);
  const offered = offeredBuckets(brief, "maintain", priority);
  return OFFERED.flatMap((item) =>
    brief.emphasis[item.bucket] === "maintain" && offered.has(item.bucket) ? [item.bucket] : [],
  );
}

export function offSelection(brief: Brief | null): SchedulableBucket[] {
  if (!brief) return [];
  const priority = prioritySelection(brief);
  const maintain = maintainSelection(brief);
  const offered = offeredBuckets(brief, "off", priority, maintain);
  return OFFERED.flatMap((item) =>
    brief.emphasis[item.bucket] === "off" && offered.has(item.bucket) ? [item.bucket] : [],
  );
}

function offeredBuckets(
  brief: Brief,
  mode: "priority" | "maintain" | "off",
  priority: readonly SchedulableBucket[],
  maintain: readonly SchedulableBucket[] = [],
): ReadonlySet<string> {
  const upper = stepFor(mode, "upper", brief, priority, maintain);
  const lower = stepFor(mode, "lower", brief, priority, maintain);
  return new Set([...muscleChoices(upper), ...muscleChoices(lower)].map((item) => item.bucket));
}

function stepFor(
  mode: "priority" | "maintain" | "off",
  half: "upper" | "lower",
  brief: Brief,
  priority: readonly SchedulableBucket[],
  maintain: readonly SchedulableBucket[],
): ScheduleStep {
  if (mode === "priority" && half === "upper") {
    return { kind: "priority_upper", dayCount: brief.dayCount, recovery: brief.recovery };
  }
  if (mode === "priority") {
    return { kind: "priority_lower", dayCount: brief.dayCount, recovery: brief.recovery };
  }
  if (mode === "maintain" && half === "upper") {
    return { kind: "maintain_upper", dayCount: brief.dayCount, recovery: brief.recovery, priority };
  }
  if (mode === "maintain") {
    return { kind: "maintain_lower", dayCount: brief.dayCount, recovery: brief.recovery, priority };
  }
  if (half === "upper") {
    return {
      kind: "off_upper",
      dayCount: brief.dayCount,
      recovery: brief.recovery,
      priority,
      maintain,
    };
  }
  return {
    kind: "off_lower",
    dayCount: brief.dayCount,
    recovery: brief.recovery,
    priority,
    maintain,
  };
}

export function recoveryBlocked(step: ScheduleStep, picks: SchedulePicks): boolean {
  return step.kind === "recovery" && picks.recovery !== null && needsGoodRecovery(step.dayCount, picks.recovery);
}

export function showForward(step: ScheduleStep, picks: SchedulePicks): boolean {
  if (step.kind === "days") return picks.dayCount !== null;
  if (step.kind === "recovery") {
    return picks.recovery !== null && !needsGoodRecovery(step.dayCount, picks.recovery);
  }
  return (
    step.kind === "priority_upper" ||
    step.kind === "priority_lower" ||
    step.kind === "maintain_upper" ||
    step.kind === "maintain_lower" ||
    step.kind === "off_upper" ||
    step.kind === "off_lower"
  );
}

export function retreat(step: ScheduleStep): ScheduleStep | null {
  const previous = previousStep(step);
  if (!previous) return null;
  if (skips(previous)) return retreat(previous);
  return previous;
}

export function advance(step: ScheduleStep, picks: SchedulePicks): ScheduleStep | null {
  const next = nextStep(step, picks);
  if (!next) return null;
  if (skips(next)) return advance(next, picks);
  return next;
}

function skips(step: ScheduleStep): boolean {
  switch (step.kind) {
    case "priority_upper":
    case "priority_lower":
    case "maintain_upper":
    case "maintain_lower":
    case "off_upper":
    case "off_lower":
      return muscleChoices(step).length === 0;
    case "days":
    case "recovery":
    case "review":
      return false;
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function openForOff(
  bucket: SchedulableBucket,
  priority: readonly SchedulableBucket[],
  maintain: readonly SchedulableBucket[],
): boolean {
  return !priority.includes(bucket) && !maintain.includes(bucket);
}

function needsGoodRecovery(dayCount: DayCount, recovery: Brief["recovery"]): boolean {
  return (dayCount === 5 || dayCount === 6) && recovery === "ordinary";
}

function previousStep(step: ScheduleStep): ScheduleStep | null {
  switch (step.kind) {
    case "days":
      return null;
    case "recovery":
      return { kind: "days" };
    case "priority_upper":
      return { kind: "recovery", dayCount: step.dayCount };
    case "priority_lower":
      return { kind: "priority_upper", dayCount: step.dayCount, recovery: step.recovery };
    case "maintain_upper":
      return { kind: "priority_lower", dayCount: step.dayCount, recovery: step.recovery };
    case "maintain_lower":
      return {
        kind: "maintain_upper",
        dayCount: step.dayCount,
        recovery: step.recovery,
        priority: step.priority,
      };
    case "off_upper":
      return {
        kind: "maintain_lower",
        dayCount: step.dayCount,
        recovery: step.recovery,
        priority: step.priority,
      };
    case "off_lower":
      return {
        kind: "off_upper",
        dayCount: step.dayCount,
        recovery: step.recovery,
        priority: step.priority,
        maintain: step.maintain,
      };
    case "review":
      return {
        kind: "off_lower",
        dayCount: step.brief.dayCount,
        recovery: step.brief.recovery,
        priority: step.brief.priority,
        maintain: maintainSelection(step.brief),
      };
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function nextStep(step: ScheduleStep, picks: SchedulePicks): ScheduleStep | null {
  switch (step.kind) {
    case "days":
      if (picks.dayCount === null) return null;
      return { kind: "recovery", dayCount: picks.dayCount };
    case "recovery":
      if (picks.recovery === null || needsGoodRecovery(step.dayCount, picks.recovery)) return null;
      return { kind: "priority_upper", dayCount: step.dayCount, recovery: picks.recovery };
    case "priority_upper":
      return { kind: "priority_lower", dayCount: step.dayCount, recovery: step.recovery };
    case "priority_lower":
      return {
        kind: "maintain_upper",
        dayCount: step.dayCount,
        recovery: step.recovery,
        priority: picks.priority,
      };
    case "maintain_upper":
      return {
        kind: "maintain_lower",
        dayCount: step.dayCount,
        recovery: step.recovery,
        priority: step.priority,
      };
    case "maintain_lower":
      return {
        kind: "off_upper",
        dayCount: step.dayCount,
        recovery: step.recovery,
        priority: step.priority,
        maintain: picks.maintain.filter((bucket) => !step.priority.includes(bucket)),
      };
    case "off_upper":
      return {
        kind: "off_lower",
        dayCount: step.dayCount,
        recovery: step.recovery,
        priority: step.priority,
        maintain: step.maintain,
      };
    case "off_lower":
      return reviewStep(step, picks);
    case "review":
      return null;
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}

function reviewStep(
  step: {
    dayCount: DayCount;
    recovery: Brief["recovery"];
    priority: readonly SchedulableBucket[];
  },
  picks: SchedulePicks,
): ScheduleStep | null {
  const maintain = picks.maintain.filter((bucket) => !step.priority.includes(bucket));
  const taken = new Set<string>([...step.priority, ...maintain]);
  const made = makeBrief({
    dayCount: step.dayCount,
    recovery: step.recovery,
    priority: step.priority,
    maintain,
    off: picks.off.filter((bucket) => !taken.has(bucket)),
  });
  if (!made.ok) return null;
  const designed = designProgram(made.brief);
  if (!designed.ok) return null;
  return { kind: "review", brief: made.brief, week: designed.week };
}
