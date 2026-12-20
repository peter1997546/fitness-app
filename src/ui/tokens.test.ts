import assert from "node:assert/strict";
import { test } from "node:test";
import { hex, isHexColor } from "./tokens";

test("hex accepts a six digit color and rejects junk", () => {
  assert.equal(isHexColor("#1F6B4A"), true);
  assert.equal(isHexColor("1F6B4A"), false);
  assert.equal(hex("#1F6B4A"), "#1F6B4A");
  assert.throws(() => hex("red"), /Invalid hex color/);
});
