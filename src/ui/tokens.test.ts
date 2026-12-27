import assert from "node:assert/strict";
import { test } from "node:test";
import { hex, isHexColor, lightTheme, typeRole } from "./tokens";

void test("hex accepts a six digit color and rejects junk", () => {
  const accent = lightTheme.color.accent;
  assert.equal(isHexColor(accent), true);
  assert.equal(isHexColor(accent.slice(1)), false);
  assert.equal(hex(accent), accent);
  assert.throws(() => hex("red"), /Invalid hex color/);
});

void test("type roles keep the signed letter spacing", () => {
  assert.equal(typeRole.largeTitle.letterSpacing, -0.4);
  assert.equal(typeRole.title.letterSpacing, -0.3);
  assert.equal(typeRole.body.letterSpacing, -0.4);
  assert.equal(typeRole.caption.letterSpacing, 0);
  assert.equal(typeRole.control.letterSpacing, -0.4);
  assert.equal(typeRole.input.letterSpacing, -0.3);
});
