import assert from "node:assert/strict";
import { test } from "node:test";
import { screenPadding, type ScreenPaddingInput } from "./screen-padding";
import { space } from "./tokens";

const NAVIGATION_BAR = 48;

function padding(overrides: Partial<ScreenPaddingInput> = {}) {
  return screenPadding({
    reportedBottom: 0,
    platform: "android",
    gapBelowFrame: 0,
    hasDock: true,
    ...overrides,
  });
}

test("a dock keeps the content pad plus a reported bottom inset, and the scroll does not add it again", () => {
  const result = padding({ reportedBottom: 48, platform: "ios", gapBelowFrame: 0 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + 48);
  assert.equal(result.scrollPaddingBottom, space.md);
});

test("a screen without a dock keeps the end of the scroll above a reported bottom inset", () => {
  const result = padding({
    reportedBottom: 34,
    platform: "ios",
    gapBelowFrame: 0,
    hasDock: false,
  });
  if (result.hasDock) assert.fail("scroll screen reserved a dock");
  assert.equal(result.scrollPaddingBottom, space.md + 34);
});

test("a reported Android gesture inset stays as reported", () => {
  const result = padding({ reportedBottom: 24, gapBelowFrame: 0 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + 24);
});

test("a frame that reaches the screen bottom clears the 3-button bar when Android reports no inset", () => {
  const result = padding({ reportedBottom: 0, gapBelowFrame: 0 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + NAVIGATION_BAR);
});

test("a status-bar-sized gap below the frame still clears the 3-button bar", () => {
  const result = padding({ reportedBottom: 0, gapBelowFrame: 34 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + NAVIGATION_BAR);
});

test("Android adds no navigation bar when the frame already ends one bar above the screen bottom", () => {
  const result = padding({ reportedBottom: 0, gapBelowFrame: NAVIGATION_BAR });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md);
});

test("a zero inset on iOS or web keeps the content pad", () => {
  for (const platform of ["ios", "web"] as const) {
    const result = padding({ reportedBottom: 0, platform, gapBelowFrame: 0 });
    if (!result.hasDock) assert.fail("dock padding missing");
    assert.equal(result.dockPaddingBottom, space.md);
  }
});

test("a scroll screen whose frame reaches the screen bottom reserves the navigation bar at the end", () => {
  const result = padding({ reportedBottom: 0, gapBelowFrame: 0, hasDock: false });
  if (result.hasDock) assert.fail("scroll screen reserved a dock");
  assert.equal(result.scrollPaddingBottom, space.md + NAVIGATION_BAR);
});

test("a scroll screen whose frame already ends above the bar does not add it again", () => {
  const result = padding({ reportedBottom: 0, gapBelowFrame: NAVIGATION_BAR, hasDock: false });
  if (result.hasDock) assert.fail("scroll screen reserved a dock");
  assert.equal(result.scrollPaddingBottom, space.md);
});
