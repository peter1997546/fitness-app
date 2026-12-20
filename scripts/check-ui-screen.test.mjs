import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  lintBottomClearance,
  lintSafeAreaImports,
  lintScreenFrame,
} from "./check-ui-screen.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");

test("only Screen and the root layout import safe area, and the frame omits the bottom edge", () => {
  assert.deepEqual(lintSafeAreaImports(repoRoot), []);
  const screenSource = readFileSync(
    join(repoRoot, "src/ui/screen.tsx"),
    "utf8",
  );
  const paddingSource = readFileSync(
    join(repoRoot, "src/ui/screen-padding.ts"),
    "utf8",
  );
  assert.deepEqual(lintScreenFrame(screenSource), []);
  assert.deepEqual(lintBottomClearance(screenSource, paddingSource), []);
});

test("a feature file that imports safe area fails the screen check", () => {
  const problems = lintSafeAreaImports(
    join(here, "fixtures", "ui-safe-area-bad"),
  );
  assert.deepEqual(problems, [
    "src/app/Leak.tsx: imports react-native-safe-area-context",
  ]);
});

test("bottom clearance split by platform fails the screen check", () => {
  const problems = lintBottomClearance(
    "screenPadding(\n",
    `
      if (input.platform !== "android") return 0;
      return ANDROID_NAVIGATION_BAR;
    `,
  );
  assert.deepEqual(problems, [
    "src/ui/screen-padding.ts: bottom clearance is split by platform",
    "src/ui/screen-padding.ts: bottom clearance does not keep the larger inset",
  ]);
});
test("bottom clearance that reads a height metric fails the screen check", () => {
  const problems = lintBottomClearance(
    'Dimensions.get("window")\n',
    "Math.max(reportedBottom, NAVIGATION_BAR)\nwindowHeight\n",
  );
  assert.deepEqual(problems, [
    "src/ui/screen-padding.ts: bottom clearance reads a height metric",
    "src/ui/screen.tsx: bottom clearance reads a height metric",
  ]);
});

test("a frame that includes the bottom edge fails the screen check", () => {
  const problems = lintScreenFrame(`
    const FRAME_EDGES = ["top", "bottom", "left"] as const;
    edges={FRAME_EDGES}
    screenPadding(
  `);
  assert.deepEqual(problems, [
    "src/ui/screen.tsx: FRAME_EDGES includes bottom",
  ]);
});
