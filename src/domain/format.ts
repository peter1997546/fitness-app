import { formatWeight, type PositionalSet } from "./entry";
import type { Range } from "./program";

export function formatReps(range: Range): string {
  return `${range[0]} 到 ${range[1]} 次`;
}

export function formatRir(range: Range): string {
  return `RIR ${range[0]} 到 ${range[1]}`;
}

export function formatRest(range: Range): string {
  const lo = range[0];
  const hi = range[1];
  if (lo % 60 === 0 && hi % 60 === 0) return `休息 ${lo / 60} 到 ${hi / 60} 分鐘`;
  return `休息 ${lo} 到 ${hi} 秒`;
}

export function formatTrainingDate(trainingDate: string): string {
  if (trainingDate === "1970-01-01") return "先前記下的";
  return trainingDate;
}

export function formatPeak(sets: readonly PositionalSet[]): string {
  const ordered = [...sets].sort((left, right) => left.index - right.index);
  return ordered
    .map((set) => `第${set.index + 1}組 ${formatWeight(set.weight)} kg × ${set.reps}`)
    .join("，");
}
