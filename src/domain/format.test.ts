import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPeak, formatReps, formatRest, formatRir } from "./format";

test("rest uses minutes only when both ends are whole minutes", () => {
  assert.equal(formatRest([120, 180]), "休息 2 到 3 分鐘");
  assert.equal(formatRest([60, 90]), "休息 60 到 90 秒");
});

test("reps and RIR read as ranges", () => {
  assert.equal(formatReps([6, 10]), "6 到 10 次");
  assert.equal(formatRir([2, 3]), "RIR 2 到 3");
});

test("formatPeak keeps the set index", () => {
  assert.equal(
    formatPeak([
      { index: 0, weight: 80, reps: 8 },
      { index: 2, weight: 70, reps: 6 },
    ]),
    "第1組 80 kg × 8，第3組 70 kg × 6",
  );
});
