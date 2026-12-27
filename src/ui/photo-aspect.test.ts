import assert from "node:assert/strict";
import { test } from "node:test";
import { photoAspectRatio } from "./photo-aspect";

void test("a 120 by 360 photo keeps a third of the width per height", () => {
  assert.equal(photoAspectRatio({ width: 120, height: 360 }), 120 / 360);
});

void test("a wide photo keeps width over height", () => {
  assert.equal(photoAspectRatio({ width: 400, height: 200 }), 2);
});

void test("a zero, negative, or non-finite side has no ratio", () => {
  assert.equal(photoAspectRatio({ width: 0, height: 360 }), null);
  assert.equal(photoAspectRatio({ width: 120, height: 0 }), null);
  assert.equal(photoAspectRatio({ width: 120, height: -1 }), null);
  assert.equal(photoAspectRatio({ width: Number.NaN, height: 360 }), null);
  assert.equal(
    photoAspectRatio({ width: 120, height: Number.POSITIVE_INFINITY }),
    null,
  );
  assert.equal(
    photoAspectRatio({ width: Number.POSITIVE_INFINITY, height: 360 }),
    null,
  );
});
