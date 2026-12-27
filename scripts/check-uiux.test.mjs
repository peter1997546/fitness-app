import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const checker = join(repoRoot, "scripts/check-uiux.mjs");
const baselinePath = join(repoRoot, "scripts/uiux-baseline.json");

/**
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} extra
 */
function run(args, extra) {
  return spawnSync(process.execPath, [checker, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, ...extra },
  });
}

test("check-uiux compares a fixture report to the committed baseline", () => {
  const result = run([], { UIUX_CHECK_REPORT: baselinePath });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /check:uiux measured 18 dimensions/);
  assert.match(result.stdout, /check:uiux gates pass/);
  assert.match(result.stdout, /textContrast/);
});

test("check-uiux fails an incomplete fixture report", () => {
  const dir = mkdtempSync(join(tmpdir(), "uiux-check-"));
  const file = join(dir, "report.json");
  writeFileSync(file, `${JSON.stringify({ dimensions: [] }, null, 2)}\n`);
  const result = run([], { UIUX_CHECK_REPORT: file });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /Incomplete report/);
});

test("check-uiux fails when a fixture dimension drops past the baseline", () => {
  const dir = mkdtempSync(join(tmpdir(), "uiux-drop-"));
  const file = join(dir, "report.json");
  const report = JSON.parse(readFileSync(baselinePath, "utf8"));
  const contrast = report.dimensions.find(
    (/** @type {{ id: string }} */ item) => item.id === "textContrast",
  );
  contrast.value = 1;
  writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`);
  const result = run([], { UIUX_CHECK_REPORT: file });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /textContrast/);
});
