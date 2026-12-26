#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { measureCoverage } from "./measure-coverage.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const c8Bin = path.join(repoRoot, "node_modules", "c8", "bin", "c8.js");
const functionFloor = 100;
const fileBranchFloor = 80;

function coverageEnv() {
  const env = { ...process.env };
  delete env["NODE_TEST_CONTEXT"];
  delete env["NODE_V8_COVERAGE"];
  return env;
}

function runC8() {
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), "unit-coverage-"));
  const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "unit-coverage-v8-"),
  );
  try {
    const result = spawnSync(
      process.execPath,
      [
        c8Bin,
        "--temp-directory",
        tempDirectory,
        "--all",
        "--include",
        "src/**/*.ts",
        "--include",
        "src/**/*.tsx",
        "--exclude",
        "**/*.test.ts",
        "--exclude",
        "**/*.test.tsx",
        "--reporter=text",
        "--reporter=text-summary",
        "--reporter=json-summary",
        `--reports-dir=${reportsDir}`,
        "--check-coverage",
        "--lines",
        "98",
        "--statements",
        "98",
        "--functions",
        "100",
        "--branches",
        "85",
        "npm",
        "run",
        "test:unit",
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: "inherit",
        env: coverageEnv(),
      },
    );
    if (result.status !== 0) {
      process.exit(result.status ?? 1);
    }
    assertFileBranchFloor(path.join(reportsDir, "coverage-summary.json"));
  } finally {
    fs.rmSync(reportsDir, { recursive: true, force: true });
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }
}

/** @param {string} summaryPath */
function assertFileBranchFloor(summaryPath) {
  const summary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  /** @type {string[]} */
  const failures = [];
  for (const [filePath, data] of Object.entries(summary)) {
    if (filePath === "total") continue;
    if (filePath.endsWith("src/data/program.ts")) continue;
    const branches = data?.branches;
    if (!branches || branches.total === 0) continue;
    const pct = (100 * branches.covered) / branches.total;
    if (pct < fileBranchFloor) {
      failures.push(
        `${path.relative(repoRoot, filePath)} branch coverage ${pct} is below ${fileBranchFloor}`,
      );
    }
  }
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
}

function main() {
  runC8();
  const report = measureCoverage();
  console.log(
    `node functions ${report.covered}/${report.total} ${report.functions}`,
  );
  if (report.functions < functionFloor) {
    console.error(
      `node function coverage ${report.functions} is below ${functionFloor}`,
    );
    process.exit(1);
  }
  console.log("check:unit-coverage gates pass");
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main();
