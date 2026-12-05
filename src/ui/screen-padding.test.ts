import assert from "node:assert/strict";
import { test } from "node:test";
import { screenPadding, type ScreenPaddingInput } from "./screen-padding";
import { space } from "./tokens";

const NAVIGATION_BAR = 48;

function padding(overrides: Partial<ScreenPaddingInput> = {}) {
  return screenPadding({
    reportedBottom: 0,
    platform: "android",
    screenHeight: 800,
    windowHeight: 800,
    hasDock: true,
    ...overrides,
  });
}

test("a dock keeps the content pad plus a reported bottom inset, and the scroll does not add it again", () => {
  const result = padding({ reportedBottom: 48, platform: "ios", screenHeight: 844, windowHeight: 844 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + 48);
  assert.equal(result.scrollPaddingBottom, space.md);
});

test("a screen without a dock keeps the end of the scroll above a reported bottom inset", () => {
  const result = padding({
    reportedBottom: 34,
    platform: "ios",
    screenHeight: 844,
    windowHeight: 844,
    hasDock: false,
  });
  if (result.hasDock) assert.fail("scroll screen reserved a dock");
  assert.equal(result.scrollPaddingBottom, space.md + 34);
});

test("a reported Android gesture inset stays as reported", () => {
  const result = padding({ reportedBottom: 24 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + 24);
});

test("Android reserves a 48dp navigation bar when the window reaches the screen bottom and the report is 0", () => {
  const result = padding({ reportedBottom: 0, screenHeight: 844, windowHeight: 844 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + NAVIGATION_BAR);
});

test("Android still reserves that bar when only a status-bar gap separates the window from the screen", () => {
  const result = padding({ reportedBottom: 0, screenHeight: 800, windowHeight: 760 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + NAVIGATION_BAR);
});

test("Android does not add a navigation bar when the window is already shorter by one", () => {
  const result = padding({ reportedBottom: 0, screenHeight: 800, windowHeight: 800 - NAVIGATION_BAR });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md);
});

test("S25 Ultra still clears the 3-button bar when the window metric already excludes the status bar and the navigation bar", () => {
  const screenHeight = 832;
  const statusBar = 34;
  const result = padding({
    reportedBottom: 0,
    screenHeight,
    windowHeight: screenHeight - statusBar - NAVIGATION_BAR,
  });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + NAVIGATION_BAR);
});

test("a zero inset on iOS or web keeps the content pad", () => {
  for (const platform of ["ios", "web"] as const) {
    const result = padding({ reportedBottom: 0, platform, screenHeight: 844, windowHeight: 844 });
    if (!result.hasDock) assert.fail("dock padding missing");
    assert.equal(result.dockPaddingBottom, space.md);
  }
});

test("a scroll screen on a full-bleed Android window reserves the navigation bar at the end", () => {
  const result = padding({ reportedBottom: 0, hasDock: false });
  if (result.hasDock) assert.fail("scroll screen reserved a dock");
  assert.equal(result.scrollPaddingBottom, space.md + NAVIGATION_BAR);
});
