import assert from "node:assert/strict";
import { test } from "node:test";
import { screenPadding, type ScreenPaddingInput } from "./screen-padding";
import { space } from "./tokens";

const NAVIGATION_BAR = 48;

function padding(overrides: Partial<ScreenPaddingInput> = {}) {
  return screenPadding({
    reportedBottom: 0,
    hasDock: true,
    ...overrides,
  });
}

void test("a dock keeps the content pad plus the taller of the reported inset and the 3-button bar", () => {
  const result = padding({ reportedBottom: 80 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + 80);
  assert.equal(result.scrollPaddingBottom, space.md);
});

void test("a startup inset taller than the 3-button bar is kept when the live report is 0", () => {
  const result = padding({ reportedBottom: 0, startupBottom: 80 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + 80);
});

void test("a short reported inset still clears the 3-button bar", () => {
  for (const reportedBottom of [0, 24, 34]) {
    const result = padding({ reportedBottom });
    if (!result.hasDock) assert.fail("dock padding missing");
    assert.equal(result.dockPaddingBottom, space.md + NAVIGATION_BAR);
  }
});

void test("a screen without a dock keeps the scroll end above the 3-button bar", () => {
  const result = padding({ reportedBottom: 0, hasDock: false });
  if (result.hasDock) assert.fail("scroll screen reserved a dock");
  assert.equal(result.scrollPaddingBottom, space.md + NAVIGATION_BAR);
});

void test("a reported inset taller than the bar is kept at the end of a scroll screen", () => {
  const result = padding({ reportedBottom: 80, hasDock: false });
  if (result.hasDock) assert.fail("scroll screen reserved a dock");
  assert.equal(result.scrollPaddingBottom, space.md + 80);
});
