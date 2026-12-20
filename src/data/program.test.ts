import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogComplete, programSource } from "./program";

void test("the checked-in catalog has muscles, categories, weeks, and movements", () => {
  assert.equal(catalogComplete(programSource), true);
});

void test("catalogComplete rejects a catalog that is missing a list", () => {
  assert.equal(catalogComplete({ ...programSource, muscles: [] }), false);
  assert.equal(catalogComplete({ ...programSource, categories: [] }), false);
  assert.equal(catalogComplete({ ...programSource, weeks: [] }), false);
  assert.equal(catalogComplete({ ...programSource, seedMovements: [] }), false);
});
