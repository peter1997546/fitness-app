import assert from "node:assert/strict";
import { test } from "node:test";
import { present } from "./present";

void test("present returns a value and throws when it is missing", () => {
  assert.equal(present(3, "n"), 3);
  assert.throws(() => {
    present(null, "n");
  }, /n/);
  assert.throws(() => {
    present(undefined, "n");
  }, /n/);
});
