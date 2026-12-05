import assert from "node:assert/strict";
import { test } from "node:test";
import { screenPadding, type ScreenPaddingInput } from "./screen-padding";
import { space } from "./tokens";

const NAVIGATION_BAR = 48;

function padding(overrides: Partial<ScreenPaddingInput> = {}) {
  return screenPadding({
    reportedBottom: 0,
    platform: "android",
    hasDock: true,
    ...overrides,
  });
}

test("a dock keeps the content pad plus a reported bottom inset, and the scroll does not add it again", () => {
  const result = padding({ reportedBottom: 48, platform: "ios" });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + 48);
  assert.equal(result.scrollPaddingBottom, space.md);
});

test("a screen without a dock keeps the end of the scroll above a reported bottom inset", () => {
  const result = padding({
    reportedBottom: 34,
    platform: "ios",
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

test("Android with a 0 inset keeps the 3-button bar", () => {
  const result = padding({ reportedBottom: 0 });
  if (!result.hasDock) assert.fail("dock padding missing");
  assert.equal(result.dockPaddingBottom, space.md + NAVIGATION_BAR);
});

test("a zero inset on iOS or web keeps the content pad", () => {
  for (const platform of ["ios", "web"] as const) {
    const result = padding({ reportedBottom: 0, platform });
    if (!result.hasDock) assert.fail("dock padding missing");
    assert.equal(result.dockPaddingBottom, space.md);
  }
});

test("a scroll screen on Android with a 0 inset reserves the navigation bar at the end", () => {
  const result = padding({ reportedBottom: 0, hasDock: false });
  if (result.hasDock) assert.fail("scroll screen reserved a dock");
  assert.equal(result.scrollPaddingBottom, space.md + NAVIGATION_BAR);
});
