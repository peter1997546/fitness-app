#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { measureCoverage } from "./measure-coverage.mjs";
import { readProductCoverage } from "./product-coverage.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const c8Bin =
  process.env["UNIT_COVERAGE_C8"] ||
  path.join(repoRoot, "node_modules", "c8", "bin", "c8.js");
const functionFloor = 100;
const lineFloor = 100;
const statementFloor = 100;
const branchFloor = 100;
const fileBranchFloor = 100;

function coverageEnv() {
  const env = { ...process.env };
  delete env["NODE_TEST_CONTEXT"];
  delete env["NODE_V8_COVERAGE"];
  return env;
}

function runC8() {
  const fixture = process.env["UNIT_COVERAGE_REPORT"];
  if (fixture) {
    assertFloors(JSON.parse(fs.readFileSync(fixture, "utf8")));
    return;
  }
  if (!fs.existsSync(c8Bin)) {
    throw new Error(`Missing ${c8Bin}. Run npm ci`);
  }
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
        "--include",
        "src/**/*.mjs",
        "--exclude",
        "**/*.test.ts",
        "--exclude",
        "**/*.test.tsx",
        "--reporter=text",
        "--reporter=text-summary",
        "--reporter=json",
        "--reporter=json-summary",
        `--reports-dir=${reportsDir}`,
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
    const report = readProductCoverage(reportsDir, repoRoot);
    assertFloors(report);
  } finally {
    fs.rmSync(reportsDir, { recursive: true, force: true });
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }
}

/**
 * @param {ReturnType<typeof readProductCoverage>} report
 */
function assertFloors(report) {
  printCoverage(report);
  const failures = floorFailures(report);
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
}

/**
 * @param {ReturnType<typeof readProductCoverage>} report
 */
function printCoverage(report) {
  if (report.raw) {
    console.log(
      `raw c8 lines ${report.raw.lines.covered}/${report.raw.lines.total} statements ${report.raw.statements.covered}/${report.raw.statements.total} branches ${report.raw.branches.covered}/${report.raw.branches.total} functions ${report.raw.functions.covered}/${report.raw.functions.total}`,
    );
  }
  console.log(
    `product lines ${report.lines.covered}/${report.lines.total} statements ${report.statements.covered}/${report.statements.total} branches ${report.branches.covered}/${report.branches.total}`,
  );
}

/**
 * @param {ReturnType<typeof readProductCoverage>} report
 */
function floorFailures(report) {
  const failures = [];
  if (report.lines.pct < lineFloor) {
    failures.push(`line coverage ${report.lines.pct} is below ${lineFloor}`);
  }
  if (report.statements.pct < statementFloor) {
    failures.push(
      `statement coverage ${report.statements.pct} is below ${statementFloor}`,
    );
  }
  if (report.branches.pct < branchFloor) {
    failures.push(
      `branch coverage ${report.branches.pct} is below ${branchFloor}`,
    );
  }
  failures.push(...functionFailures(report), ...fileBranchFailures(report));
  return failures;
}

/**
 * @param {ReturnType<typeof readProductCoverage>} report
 */
function functionFailures(report) {
  const functions = report.functions;
  if (!functions || functions.pct < functionFloor) {
    return [
      `c8 function coverage ${functions?.pct ?? "unmeasured"} is below ${functionFloor}`,
    ];
  }
  return [];
}

/**
 * @param {ReturnType<typeof readProductCoverage>} report
 */
function fileBranchFailures(report) {
  const failures = [];
  for (const file of report.files) {
    if (file.total === 0) continue;
    if (file.pct < fileBranchFloor) {
      failures.push(
        `${file.path} branch coverage ${file.pct} is below ${fileBranchFloor}`,
      );
    }
  }
  return failures;
}

function main() {
  runC8();
  if (process.env["UNIT_COVERAGE_SKIP_NODE"]) {
    console.log("check:unit-coverage gates pass");
    return;
  }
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
