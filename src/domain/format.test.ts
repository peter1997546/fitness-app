import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatPeak,
  formatReps,
  formatRest,
  formatRir,
  formatTrainingDate,
} from "./format";

void test("rest uses minutes only when both ends are whole minutes", () => {
  assert.equal(formatRest([120, 180]), "休息 2 到 3 分鐘");
  assert.equal(formatRest([60, 90]), "休息 60 到 90 秒");
  assert.equal(formatRest([90, 120]), "休息 90 到 120 秒");
});

void test("reps and RIR read as ranges", () => {
  assert.equal(formatReps([6, 10]), "6 到 10 次");
  assert.equal(formatRir([2, 3]), "RIR 2 到 3");
});

void test("formatTrainingDate names an undated session and leaves other days unchanged", () => {
  assert.equal(formatTrainingDate("1970-01-01"), "先前記下的");
  assert.equal(formatTrainingDate("2026-06-15"), "2026-06-15");
});

void test("formatPeak keeps the set index", () => {
  assert.equal(
    formatPeak([
      { index: 0, weight: 80, reps: 8 },
      { index: 2, weight: 70, reps: 6 },
    ]),
    "第1組 80 kg × 8，第3組 70 kg × 6",
  );
  assert.equal(formatPeak([]), "");
});
