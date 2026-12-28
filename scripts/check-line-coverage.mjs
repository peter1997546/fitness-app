#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  baselinePath,
  evaluateGates,
  linePercent,
  loadBaseline,
  loadGates,
} from "./line-coverage-gates.mjs";
import { readProductCoverage } from "./product-coverage.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(scriptDir, "..");
const c8Bin =
  process.env["LINE_COVERAGE_C8"] ||
  path.join(repoRoot, "node_modules", "c8", "bin", "c8.js");
const baselineFile = process.env["LINE_COVERAGE_BASELINE"] || baselinePath;

function coverageEnv() {
  const env = { ...process.env };
  delete env["NODE_TEST_CONTEXT"];
  delete env["NODE_V8_COVERAGE"];
  return env;
}

/** @param {string} reportsDir */
function readLineTotals(reportsDir) {
  const report = readProductCoverage(reportsDir, repoRoot);
  const covered = report.lines.covered;
  const total = report.lines.total;
  const lines = linePercent(covered, total);
  if (lines === null) {
    throw new Error("product line coverage is unmeasured");
  }
  return { covered, total, lines };
}

function measureLineCoverage() {
  const fixture = process.env["LINE_COVERAGE_REPORT"];
  if (fixture) {
    const report = JSON.parse(fs.readFileSync(fixture, "utf8"));
    const lines = linePercent(report.covered, report.total);
    if (lines === null) {
      throw new Error("product line coverage is unmeasured");
    }
    return { covered: report.covered, total: report.total, lines };
  }
  if (!fs.existsSync(c8Bin)) {
    throw new Error(`Missing ${c8Bin}. Run npm ci`);
  }
  const reportsDir = fs.mkdtempSync(path.join(os.tmpdir(), "line-coverage-"));
  const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "line-coverage-v8-"),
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
        env: coverageEnv(),
      },
    );
    const output = `${result.stdout || ""}${result.stderr || ""}`;
    if (result.status !== 0) {
      throw new Error(
        output.trim() || `line coverage run exited ${result.status}`,
      );
    }
    const finalPath = path.join(reportsDir, "coverage-final.json");
    if (!fs.existsSync(finalPath)) {
      throw new Error("line coverage run wrote no coverage-final.json");
    }
    return readLineTotals(reportsDir);
  } finally {
    fs.rmSync(reportsDir, { recursive: true, force: true });
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }
}

/**
 * @param {{ covered: number, total: number, lines: number }} report
 * @param {{ covered: number, total: number } | null} baseline
 */
function printReport(report, baseline) {
  const before = baseline
    ? linePercent(baseline.covered, baseline.total)
    : null;
  const delta = before === null ? "baseline" : report.lines - before;
  console.log("covered\ttotal\tlines\tbaseline\tdelta");
  console.log(
    [report.covered, report.total, report.lines, before ?? "-", delta].join(
      "\t",
    ),
  );
}

/** @param {string[]} argv */
function main(argv) {
  const gates = loadGates();
  const report = measureLineCoverage();
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(baselineFile, `${JSON.stringify(report, null, 2)}\n`);
    printReport(report, null);
    console.log(`wrote ${baselineFile}`);
    return;
  }
  if (!fs.existsSync(baselineFile)) {
    throw new Error(
      `Missing ${baselineFile}. Run node scripts/check-line-coverage.mjs --write-baseline`,
    );
  }
  const baseline = loadBaseline(baselineFile);
  printReport(report, baseline);
  const failures = evaluateGates({ report, previous: baseline, gates });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log("check:line-coverage gates pass");
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
