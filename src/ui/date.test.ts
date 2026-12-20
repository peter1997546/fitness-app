import assert from "node:assert/strict";
import { test } from "node:test";
import { localToday } from "./date";

void test("localToday pads month and day in local time", () => {
  assert.equal(localToday(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(localToday(new Date(2026, 11, 20)), "2026-12-20");
  assert.equal(localToday(new Date(2026, 9, 9)), "2026-10-09");
});
