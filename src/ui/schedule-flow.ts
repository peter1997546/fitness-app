import { designProgram, makeBrief, type Brief, type SchedulableBucket } from "../domain/design";
import type { Block, DayCount, Week } from "../domain/program";

type MuscleChoice = {
  readonly bucket: SchedulableBucket;
  readonly label: string;
};

const UPPER: readonly MuscleChoice[] = [
  { bucket: "lats", label: "背闊" },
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
  | { kind: "review"; brief: Brief; week: Week };

export type SchedulePicks = {
  readonly dayCount: DayCount | null;
  readonly recovery: Brief["recovery"] | null;
  readonly priority: readonly SchedulableBucket[];
  readonly maintain: readonly SchedulableBucket[];
};

export function muscleChoices(step: ScheduleStep): readonly MuscleChoice[] {
  const listed = listedChoices(step);
  if (
    step.kind !== "priority_upper" &&
    step.kind !== "priority_lower" &&
    step.kind !== "maintain_upper" &&
    step.kind !== "maintain_lower"
  ) {
    return listed;
  }
  const base = designedWeek(step.dayCount, step.recovery, [], []);
  if (!base) return [];
  const baseKey = sessionKey(base);
  const mode = step.kind === "maintain_upper" || step.kind === "maintain_lower" ? "maintain" : "priority";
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

function designedWeek(
  dayCount: DayCount,
  recovery: Brief["recovery"],
  priority: readonly SchedulableBucket[],
  maintain: readonly SchedulableBucket[],
): Week | null {
  const made = makeBrief({ dayCount, recovery, priority, maintain });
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
  mode: "priority" | "maintain",
  bucket: SchedulableBucket,
  baseKey: string,
): boolean {
  const next = designedWeek(
    dayCount,
    recovery,
    mode === "priority" ? [bucket] : [],
    mode === "maintain" ? [bucket] : [],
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

function offeredBuckets(
  brief: Brief,
  mode: "priority" | "maintain",
  priority: readonly SchedulableBucket[],
): ReadonlySet<string> {
  const upper: ScheduleStep =
    mode === "priority"
      ? { kind: "priority_upper", dayCount: brief.dayCount, recovery: brief.recovery }
      : { kind: "maintain_upper", dayCount: brief.dayCount, recovery: brief.recovery, priority };
  const lower: ScheduleStep =
    mode === "priority"
      ? { kind: "priority_lower", dayCount: brief.dayCount, recovery: brief.recovery }
      : { kind: "maintain_lower", dayCount: brief.dayCount, recovery: brief.recovery, priority };
  return new Set([...muscleChoices(upper), ...muscleChoices(lower)].map((item) => item.bucket));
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
    step.kind === "maintain_lower"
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
    case "review":
      return {
        kind: "maintain_lower",
        dayCount: step.brief.dayCount,
        recovery: step.brief.recovery,
        priority: step.brief.priority,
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
  const made = makeBrief({
    dayCount: step.dayCount,
    recovery: step.recovery,
    priority: step.priority,
    maintain: picks.maintain.filter((bucket) => !step.priority.includes(bucket)),
  });
  if (!made.ok) return null;
  const designed = designProgram(made.brief);
  if (!designed.ok) return null;
  return { kind: "review", brief: made.brief, week: designed.week };
}
