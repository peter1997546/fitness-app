export type PositionalSet = {
  readonly index: number;
  readonly weight: number;
  readonly reps: number;
};

const WEIGHT = /^\d+(\.\d{1,2})?$/;
const REPS = /^\d+$/;

export function parseWeight(text: string): number | null {
  const trimmed = text.trim();
  if (!WEIGHT.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  return value;
}

export function parseReps(text: string): number | null {
  const trimmed = text.trim();
  if (!REPS.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 1) return null;
  return value;
}

export function formatWeight(value: number): string {
  return String(value);
}

export function completedInRow(row: {
  readonly index: number;
  readonly weight: string;
  readonly reps: string;
}): PositionalSet | null {
  const weight = parseWeight(row.weight);
  const reps = parseReps(row.reps);
  if (weight === null || reps === null) return null;
  return { index: row.index, weight, reps };
}
