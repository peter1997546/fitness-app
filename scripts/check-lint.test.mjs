import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');
const biome = join(repoRoot, 'node_modules', '.bin', 'biome');
const fixture = join(here, 'fixtures', 'lint-debugger', 'debugger.js');

function run(command, args, cwd) {
  return spawnSync(command, args, { cwd, encoding: 'utf8' });
}

test('the repo passes npm run lint', () => {
  const result = run('npm', ['run', 'lint'], repoRoot);
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});

test('a fixture that contains debugger fails biome lint', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fitness-lint-'));
  try {
    const config = JSON.parse(readFileSync(join(repoRoot, 'biome.json'), 'utf8'));
    config.files = { includes: ['**'] };
    writeFileSync(join(dir, 'biome.json'), `${JSON.stringify(config, null, 2)}\n`);
    copyFileSync(fixture, join(dir, 'debugger.js'));
    const result = run(biome, ['lint', 'debugger.js'], dir);
    const text = `${result.stdout}${result.stderr}`;
    assert.notEqual(result.status, 0, text);
    assert.match(text, /noDebugger/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
