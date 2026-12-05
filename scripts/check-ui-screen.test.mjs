import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { lintBottomClearance, lintSafeAreaImports, lintScreenFrame } from './check-ui-screen.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');

test('only Screen and the root layout import safe area, and the frame omits the bottom edge', () => {
  assert.deepEqual(lintSafeAreaImports(repoRoot), []);
  const screenSource = readFileSync(join(repoRoot, 'src/ui/screen.tsx'), 'utf8');
  const paddingSource = readFileSync(join(repoRoot, 'src/ui/screen-padding.ts'), 'utf8');
  assert.deepEqual(lintScreenFrame(screenSource), []);
  assert.deepEqual(lintBottomClearance(screenSource, paddingSource), []);
});

test('a feature file that imports safe area fails the screen check', () => {
  const problems = lintSafeAreaImports(join(here, 'fixtures', 'ui-safe-area-bad'));
  assert.deepEqual(problems, ['src/app/Leak.tsx: imports react-native-safe-area-context']);
});

test('bottom clearance that reads the window metric fails the screen check', () => {
  const problems = lintBottomClearance(
    'measureInWindow\nDimensions.get("window")\n',
    'gapBelowFrame\nwindowHeight\n',
  );
  assert.deepEqual(problems, [
    'src/ui/screen-padding.ts: bottom clearance reads the window metric',
    'src/ui/screen.tsx: bottom clearance reads the window metric',
  ]);
});

test('a screen that never measures its frame fails the screen check', () => {
  const problems = lintBottomClearance('screenPadding(', 'gapBelowFrame');
  assert.deepEqual(problems, ['src/ui/screen.tsx: frame bottom is not measured']);
});

test('a frame that includes the bottom edge fails the screen check', () => {
  const problems = lintScreenFrame(`
    const FRAME_EDGES = ["top", "bottom", "left"] as const;
    edges={FRAME_EDGES}
    screenPadding(
  `);
  assert.deepEqual(problems, ['src/ui/screen.tsx: FRAME_EDGES includes bottom']);
});
