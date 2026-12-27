import assert from "node:assert/strict";
import { test } from "node:test";
import { completedInRow, formatWeight, parseReps, parseWeight } from "./entry";

void test("parseWeight accepts a kilogram amount and rejects junk", () => {
  assert.equal(parseWeight("80"), 80);
  assert.equal(parseWeight("80.5"), 80.5);
  assert.equal(parseWeight("80.50"), 80.5);
  assert.equal(parseWeight(" 80 "), 80);
  assert.equal(parseWeight("0"), 0);
  assert.equal(parseWeight(""), null);
  assert.equal(parseWeight(" "), null);
  assert.equal(parseWeight("-1"), null);
  assert.equal(parseWeight("1e2"), null);
  assert.equal(parseWeight("1.2.3"), null);
  assert.equal(parseWeight("80."), null);
  assert.equal(parseWeight(".5"), null);
  assert.equal(parseWeight("+8"), null);
  assert.equal(parseWeight("8.555"), null);
  assert.equal(parseWeight("9".repeat(400)), null);
});

void test("parseReps accepts a count of at least one", () => {
  assert.equal(parseReps("8"), 8);
  assert.equal(parseReps("1"), 1);
  assert.equal(parseReps(" 12 "), 12);
  assert.equal(parseReps(""), null);
  assert.equal(parseReps("0"), null);
  assert.equal(parseReps("1.5"), null);
  assert.equal(parseReps("-3"), null);
  assert.equal(parseReps("1e1"), null);
  assert.equal(parseReps("2.0"), null);
});

void test("formatWeight round-trips 80 and 80.5", () => {
  assert.equal(formatWeight(80), "80");
  assert.equal(parseWeight(formatWeight(80)), 80);
  assert.equal(formatWeight(80.5), "80.5");
  assert.equal(parseWeight(formatWeight(80.5)), 80.5);
});

void test("completedInRow keeps a filled row and drops a blank or junk row", () => {
  assert.deepEqual(completedInRow({ index: 1, weight: "40", reps: "8" }), {
    index: 1,
    weight: 40,
    reps: 8,
  });
  assert.equal(completedInRow({ index: 0, weight: "", reps: "8" }), null);
  assert.equal(completedInRow({ index: 0, weight: "40", reps: "" }), null);
  assert.equal(completedInRow({ index: 0, weight: "40", reps: "0" }), null);
  assert.deepEqual(completedInRow({ index: 0, weight: "40", reps: "1" }), {
    index: 0,
    weight: 40,
    reps: 1,
  });
});
