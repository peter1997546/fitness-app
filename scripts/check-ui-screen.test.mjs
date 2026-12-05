import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { lintSafeAreaImports, lintScreenFrame } from './check-ui-screen.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');

test('only Screen and the root layout import safe area, and the frame omits the bottom edge', () => {
  assert.deepEqual(lintSafeAreaImports(repoRoot), []);
  const source = readFileSync(join(repoRoot, 'src/ui/screen.tsx'), 'utf8');
  assert.deepEqual(lintScreenFrame(source), []);
});

test('a feature file that imports safe area fails the screen check', () => {
  const problems = lintSafeAreaImports(join(here, 'fixtures', 'ui-safe-area-bad'));
  assert.deepEqual(problems, ['src/app/Leak.tsx: imports react-native-safe-area-context']);
});

test('a frame that includes the bottom edge fails the screen check', () => {
  const problems = lintScreenFrame(`
    const FRAME_EDGES = ["top", "bottom", "left"] as const;
    edges={FRAME_EDGES}
    screenPadding(
  `);
  assert.deepEqual(problems, ['src/ui/screen.tsx: FRAME_EDGES includes bottom']);
});
