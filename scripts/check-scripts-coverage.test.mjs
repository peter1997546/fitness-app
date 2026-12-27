import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const checker = join(repoRoot, "scripts/check-scripts-coverage.mjs");

/**
 * @param {string} dir
 * @param {{ unloaded?: boolean }} [options]
 */
function writeFixture(dir, options = {}) {
  mkdirSync(join(dir, "scripts"), { recursive: true });
  writeFileSync(
    join(dir, "scripts", "measure-uiux.mjs"),
    "export function measured() {\n  return 1;\n}\nmeasured();\n",
  );
  if (options.unloaded) {
    writeFileSync(
      join(dir, "scripts", "unloaded.mjs"),
      Array.from(
        { length: 40 },
        (_, index) => `export const n${index} = ${index};`,
      ).join("\n") + "\n",
    );
  }
}

/**
 * @param {NodeJS.ProcessEnv} extra
 */
function run(extra) {
  return spawnSync(process.execPath, [checker], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, ...extra },
  });
}

test("check-scripts-coverage prints a fixture report and passes the floor", () => {
  const dir = mkdtempSync(join(tmpdir(), "scripts-coverage-pass-"));
  writeFixture(dir);
  const result = run({
    SCRIPTS_COVERAGE_CWD: dir,
    SCRIPTS_COVERAGE_COMMAND: process.execPath,
    SCRIPTS_COVERAGE_ARGS: JSON.stringify(["scripts/measure-uiux.mjs"]),
  });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /scripts\/measure-uiux\.mjs/);
  assert.match(result.stdout, /check:scripts-coverage gates pass/);
});

test("check-scripts-coverage fails when a required file was never measured", () => {
  const dir = mkdtempSync(join(tmpdir(), "scripts-coverage-missing-"));
  mkdirSync(join(dir, "scripts"), { recursive: true });
  writeFileSync(
    join(dir, "scripts", "other.mjs"),
    "export function other() {\n  return 1;\n}\nother();\n",
  );
  const result = run({
    SCRIPTS_COVERAGE_CWD: dir,
    SCRIPTS_COVERAGE_COMMAND: process.execPath,
    SCRIPTS_COVERAGE_ARGS: JSON.stringify(["scripts/other.mjs"]),
  });
  assert.notEqual(result.status, 0);
  assert.match(
    `${result.stdout}${result.stderr}`,
    /scripts coverage missing scripts\/measure-uiux\.mjs/,
  );
});

test("check-scripts-coverage fails when fixture coverage sits under the floor", () => {
  const dir = mkdtempSync(join(tmpdir(), "scripts-coverage-low-"));
  writeFixture(dir, { unloaded: true });
  const result = run({
    SCRIPTS_COVERAGE_CWD: dir,
    SCRIPTS_COVERAGE_COMMAND: process.execPath,
    SCRIPTS_COVERAGE_ARGS: JSON.stringify(["scripts/measure-uiux.mjs"]),
  });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /coverage .* is below/);
});

test("check-scripts-coverage rejects a non-array SCRIPTS_COVERAGE_ARGS value", () => {
  const result = run({
    SCRIPTS_COVERAGE_CWD: repoRoot,
    SCRIPTS_COVERAGE_ARGS: JSON.stringify({ bad: true }),
  });
  assert.notEqual(result.status, 0);
  assert.match(
    `${result.stdout}${result.stderr}`,
    /SCRIPTS_COVERAGE_ARGS must be a JSON string array/,
  );
});

test("check-scripts-coverage fails when the measured command exits non-zero", () => {
  const dir = mkdtempSync(join(tmpdir(), "scripts-coverage-cmd-"));
  writeFixture(dir);
  writeFileSync(join(dir, "scripts", "fail.mjs"), "process.exit(2);\n");
  const result = run({
    SCRIPTS_COVERAGE_CWD: dir,
    SCRIPTS_COVERAGE_COMMAND: process.execPath,
    SCRIPTS_COVERAGE_ARGS: JSON.stringify(["scripts/fail.mjs"]),
  });
  assert.notEqual(result.status, 0);
});
