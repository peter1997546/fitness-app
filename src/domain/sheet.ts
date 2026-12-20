import { MANUAL_SETS, type ManualBoard } from "./placement";
import {
  category,
  isCategoryId,
  isDayId,
  nextBlockId,
  type CategoryId,
  type DayId,
  type Program,
  type Range,
  type WeekId,
} from "./program";

export type PlanSheet = {
  readonly weekId: WeekId;
  readonly days: readonly {
    readonly dayId: DayId;
    readonly blocks: readonly {
      readonly categoryId: CategoryId;
      readonly sets: number;
    }[];
  }[];
};

function sheetDaysUnique(
  catalogDays: readonly { readonly id: DayId }[],
  sheetDays: PlanSheet["days"],
): boolean {
  const seen = new Set<string>();
  for (const listed of sheetDays) {
    if (seen.has(listed.dayId)) return false;
    seen.add(listed.dayId);
    if (!catalogDays.some((dayPlan) => dayPlan.id === listed.dayId)) {
      return false;
    }
  }
  return true;
}

function sheetSetsOk(sets: number): boolean {
  return (
    Number.isInteger(sets) && sets >= MANUAL_SETS.min && sets <= MANUAL_SETS.max
  );
}

function sheetBlocks(
  program: Program,
  rows: PlanSheet["days"][number]["blocks"],
  ids: string[],
):
  | {
      id: ReturnType<typeof nextBlockId>;
      categoryId: CategoryId;
      sets: number;
      reps: Range;
    }[]
  | null {
  const blocks = [];
  for (const row of rows) {
    const found = category(program, { categoryId: row.categoryId });
    if (!found || !sheetSetsOk(row.sets)) return null;
    const id = nextBlockId(ids);
    ids.push(id);
    const reps: Range = [found.reps[0], found.reps[1]];
    blocks.push({ id, categoryId: found.id, sets: row.sets, reps });
  }
  return blocks;
}

export function boardFromSheet(
  program: Program,
  sheet: PlanSheet,
): ManualBoard | null {
  const catalog = program.weeks.find((item) => item.id === sheet.weekId);
  if (!catalog) return null;
  if (!sheetDaysUnique(catalog.days, sheet.days)) return null;
  const ids: string[] = [];
  const days = [];
  for (const dayPlan of catalog.days) {
    const listed = sheet.days.find((item) => item.dayId === dayPlan.id);
    const blocks = sheetBlocks(program, listed?.blocks ?? [], ids);
    if (!blocks) return null;
    days.push({ id: dayPlan.id, label: dayPlan.label, blocks });
  }
  return { dayCount: catalog.dayCount, days };
}

function categoryId(value: string): CategoryId {
  if (!isCategoryId(value)) throw new Error(value);
  return value;
}

function dayId(value: string): DayId {
  if (!isDayId(value)) throw new Error(value);
  return value;
}

function dayBlocks(
  id: string,
  rows: readonly (readonly [string, number])[],
): PlanSheet["days"][number] {
  return {
    dayId: dayId(id),
    blocks: rows.map(([name, sets]) => ({
      categoryId: categoryId(name),
      sets,
    })),
  };
}

const pullBlocks = [
  ["lat_vertical", 3],
  ["mid_back_row", 3],
  ["lat_horizontal", 3],
  ["biceps_isolation", 4],
  ["biceps_isolation", 4],
  ["rear_delt_isolation", 3],
] as const;

export const sixDaySheet: PlanSheet = {
  weekId: "six_day",
  days: [
    dayBlocks("push_a", [
      ["chest_horizontal", 3],
      ["front_delt_press", 2],
      ["triceps_pushdown", 2],
      ["triceps_overhead", 2],
      ["side_delt_isolation", 5],
    ]),
    dayBlocks("pull_a", pullBlocks),
    dayBlocks("legs_a", [
      ["quad_squat", 2],
      ["glute_lunge", 2],
      ["glute_compound", 3],
      ["quad_isolation", 2],
      ["hamstring_isolation", 2],
      ["abs_isolation", 4],
    ]),
    dayBlocks("push_b", [
      ["chest_incline", 3],
      ["front_delt_press", 2],
      ["chest_isolation", 2],
      ["triceps_pushdown", 2],
      ["triceps_overhead", 2],
      ["side_delt_isolation", 5],
    ]),
    dayBlocks("pull_b", pullBlocks),
    dayBlocks("legs_b", [
      ["glute_compound", 2],
      ["quad_squat", 2],
      ["glute_compound", 3],
      ["quad_isolation", 2],
      ["hamstring_isolation", 2],
      ["abs_isolation", 4],
    ]),
  ],
};
