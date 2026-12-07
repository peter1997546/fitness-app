import {
  isCategoryId,
  week,
  weekIdForDayCount,
  type CategoryId,
  type DayCount,
  type Program,
  type Week,
} from "./program";

export function placedWeek(
  program: Program,
  dayCount: DayCount,
  input?: { readonly sets?: number; readonly categoryId?: CategoryId },
): Week {
  const sets = input?.sets ?? 3;
  const categoryId = input?.categoryId ?? categoryIdOf("lat_vertical");
  const shell = week(program, { weekId: weekIdForDayCount(dayCount) });
  const days = shell.days.map((day) => ({
    id: day.id,
    label: day.label,
    blocks: [{ categoryId, sets }],
  }));
  if (dayCount === 3) return { id: "three_day", dayCount, days };
  if (dayCount === 4) return { id: "four_day", dayCount, days };
  if (dayCount === 5) return { id: "five_day", dayCount, days };
  return { id: "six_day", dayCount, days };
}

function categoryIdOf(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}
