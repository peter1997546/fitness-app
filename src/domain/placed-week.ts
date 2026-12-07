import {
  category,
  isCategoryId,
  nextBlockId,
  week,
  weekIdForDayCount,
  type CategoryId,
  type DayCount,
  type Program,
  type Range,
  type Week,
} from "./program";

export function placedWeek(
  program: Program,
  dayCount: DayCount,
  input?: { readonly sets?: number; readonly categoryId?: CategoryId },
): Week {
  const sets = input?.sets ?? 3;
  const categoryId = input?.categoryId ?? categoryIdOf("lat_vertical");
  const found = category(program, { categoryId });
  if (!found) throw new Error(categoryId);
  const shell = week(program, { weekId: weekIdForDayCount(dayCount) });
  const ids: string[] = [];
  const days = shell.days.map((day) => {
    const id = nextBlockId(ids);
    ids.push(id);
    const reps: Range = [found.reps[0], found.reps[1]];
    return {
      id: day.id,
      label: day.label,
      blocks: [{ id, categoryId, sets, reps }],
    };
  });
  if (dayCount === 3) return { id: "three_day", dayCount, days };
  if (dayCount === 4) return { id: "four_day", dayCount, days };
  if (dayCount === 5) return { id: "five_day", dayCount, days };
  return { id: "six_day", dayCount, days };
}

function categoryIdOf(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}
