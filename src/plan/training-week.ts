export const DAY_COUNTS = [3, 4, 5, 6] as const;

export type DayCount = (typeof DAY_COUNTS)[number];

const DAY_COUNT_SET = new Set<number>(DAY_COUNTS);

export function parseDayCount(raw: string | null | undefined): DayCount | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!/^[0-9]+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!DAY_COUNT_SET.has(value)) return null;
  return value as DayCount;
}

export function sessionTitles(count: DayCount): readonly string[] {
  return Array.from({ length: count }, (_, index) => `第 ${index + 1} 天`);
}
