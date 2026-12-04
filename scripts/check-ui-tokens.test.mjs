import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { lintUiTokens } from './check-ui-tokens.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');

test('repo src has no raw ui literals', () => {
  assert.deepEqual(lintUiTokens(repoRoot), []);
});

test('a screen with raw hex, font size, and padding fails', () => {
  const errors = lintUiTokens(join(here, 'fixtures', 'ui-bad'));
  const text = errors.join('\n');
  assert.match(text, /#FF3B30/);
  assert.match(text, /fontSize/);
  assert.match(text, /padding/);
});
