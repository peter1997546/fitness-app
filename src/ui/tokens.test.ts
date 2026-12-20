import assert from "node:assert/strict";
import { test } from "node:test";
import { hex, isHexColor, lightTheme } from "./tokens";

void test("hex accepts a six digit color and rejects junk", () => {
  const accent = lightTheme.color.accent;
  assert.equal(isHexColor(accent), true);
  assert.equal(isHexColor(accent.slice(1)), false);
  assert.equal(hex(accent), accent);
  assert.throws(() => hex("red"), /Invalid hex color/);
});
