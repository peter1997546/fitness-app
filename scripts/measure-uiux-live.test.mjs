import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { validateReport } from "./measure-uiux.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

function writeFreshOutcome() {
  const head = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  }).stdout.trim();
  writeFileSync(
    "/tmp/fitness-verify-map-outcome.json",
    `${JSON.stringify({ head, attempted: 7, completed: 7 }, null, 2)}\n`,
  );
}

test("measure-uiux CLI prints usage for a missing command or flag", () => {
  const missing = spawnSync(process.execPath, ["scripts/measure-uiux.mjs"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /Usage:/);
  const noOut = spawnSync(
    process.execPath,
    ["scripts/measure-uiux.mjs", "measure"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.notEqual(noOut.status, 0);
  assert.match(noOut.stderr, /Usage:/);
  const noCompare = spawnSync(
    process.execPath,
    ["scripts/measure-uiux.mjs", "compare", "--before", "a.json"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.notEqual(noCompare.status, 0);
});

test("measure-uiux compare prints deltas for two reports", () => {
  const dir = mkdtempSync(join(tmpdir(), "uiux-compare-"));
  const before = join(dir, "before.json");
  const after = join(dir, "after.json");
  const report = {
    dimensions: [{ id: "textContrast", status: "pass", value: 5 }],
  };
  writeFileSync(before, `${JSON.stringify(report)}\n`);
  writeFileSync(after, `${JSON.stringify(report)}\n`);
  const result = spawnSync(
    process.execPath,
    [
      "scripts/measure-uiux.mjs",
      "compare",
      "--before",
      before,
      "--after",
      after,
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /textContrast/);
});

test("measure-uiux measure writes the live report", () => {
  writeFreshOutcome();
  const dir = mkdtempSync(join(tmpdir(), "uiux-cli-"));
  const out = join(dir, "report.json");
  const result = spawnSync(
    process.execPath,
    ["scripts/measure-uiux.mjs", "measure", "--out", out],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /wrote /);
  const report = JSON.parse(readFileSync(out, "utf8"));
  assert.deepEqual(validateReport(report), []);
  assert.equal(report.dimensions.length, 18);
});

test("measure-uiux compare and measure report missing files and unknown commands", () => {
  const unknown = spawnSync(
    process.execPath,
    ["scripts/measure-uiux.mjs", "nope"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.notEqual(unknown.status, 0);
  const missing = spawnSync(
    process.execPath,
    [
      "scripts/measure-uiux.mjs",
      "compare",
      "--before",
      "/tmp/missing-uiux-before.json",
      "--after",
      "/tmp/missing-uiux-after.json",
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.notEqual(missing.status, 0);
  const noFont = spawnSync(
    process.execPath,
    ["scripts/measure-uiux.mjs", "measure", "--out", "/tmp/uiux-no-font.json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: { ...process.env, PATH: "/tmp" },
    },
  );
  assert.notEqual(noFont.status, 0);
  assert.match(
    `${noFont.stdout}${noFont.stderr}`,
    /Droid Sans Fallback|fc-list|Missing/,
  );
});

test("check-uiux measures the live tree when no fixture report is set", () => {
  writeFreshOutcome();
  const env = { ...process.env };
  delete env["UIUX_CHECK_REPORT"];
  const result = spawnSync(process.execPath, ["scripts/check-uiux.mjs"], {
    cwd: repoRoot,
    encoding: "utf8",
    env,
  });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /check:uiux gates pass/);
});
