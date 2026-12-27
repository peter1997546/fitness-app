import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const checker = join(repoRoot, "scripts/check-verify-map.mjs");

/**
 * @param {string} dir
 * @param {string} body
 */
function writeDriver(dir, body) {
  const file = join(dir, "stub-verify.mjs");
  writeFileSync(file, body);
  return file;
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

test("check-verify-map drives every feature through the verify script", () => {
  const dir = mkdtempSync(join(tmpdir(), "verify-map-pass-"));
  const driver = writeDriver(dir, "process.exit(0);\n");
  const outcome = join(dir, "outcome.json");
  const result = run({
    FITNESS_VERIFY_SCRIPT: driver,
    FITNESS_VERIFY_MAP_OUTCOME: outcome,
    FITNESS_VERIFY_EVIDENCE: join(dir, "evidence"),
  });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /verify map passed 7 features/);
});

test("check-verify-map fails when the verify script exits non-zero", () => {
  const dir = mkdtempSync(join(tmpdir(), "verify-map-fail-"));
  const driver = writeDriver(dir, "process.exit(3);\n");
  const result = run({
    FITNESS_VERIFY_SCRIPT: driver,
    FITNESS_VERIFY_MAP_OUTCOME: join(dir, "outcome.json"),
    FITNESS_VERIFY_EVIDENCE: join(dir, "evidence"),
  });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /verify .* exited 3/);
});
