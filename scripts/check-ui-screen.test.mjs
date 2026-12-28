import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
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

test("lintScreenFrame reports a missing padding, edges, and FRAME_EDGES", () => {
  assert.deepEqual(lintScreenFrame("export function Screen() {}"), [
    "src/ui/screen.tsx: screenPadding is not applied",
    "src/ui/screen.tsx: SafeAreaView does not use FRAME_EDGES",
    "src/ui/screen.tsx: FRAME_EDGES is missing",
  ]);
});

test("a tree without src reports no safe-area problems", () => {
  assert.deepEqual(lintSafeAreaImports(join(here, "fixtures")), []);
});

test("a feature file that imports safe area fails the screen check", () => {
  const problems = lintSafeAreaImports(
    join(here, "fixtures", "ui-safe-area-bad"),
  );
  assert.deepEqual(problems, [
    "src/app/Leak.tsx: imports react-native-safe-area-context",
  ]);
});

test("an mjs helper that imports safe area fails the screen check", () => {
  const dir = mkdtempSync(join(tmpdir(), "ui-safe-area-mjs-"));
  try {
    mkdirSync(join(dir, "src", "ui"), { recursive: true });
    writeFileSync(
      join(dir, "src", "ui", "leak.mjs"),
      'import { initialWindowMetrics } from "react-native-safe-area-context";\nexport { initialWindowMetrics };\n',
    );
    assert.deepEqual(lintSafeAreaImports(dir), [
      "src/ui/leak.mjs: imports react-native-safe-area-context",
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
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
