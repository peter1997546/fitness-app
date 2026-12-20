#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateGates, loadGates, linePercent } from "./line-coverage-gates.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.join(scriptDir, "..");
const baselinePath = path.join(scriptDir, "line-coverage-baseline.json");
const summaryPath = path.join(repoRoot, "coverage", "coverage-summary.json");

function coverageEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return env;
}

export function measureCoverage() {
  const result = spawnSync(
    process.execPath,
    [
      path.join(repoRoot, "node_modules", "c8", "bin", "c8.js"),
      "--all",
      "--include",
      "src/**/*.ts",
      "--include",
      "src/**/*.tsx",
      "--exclude",
      "**/*.test.ts",
      "--exclude",
      "**/*.test.tsx",
      "--reporter=json-summary",
      "npm",
      "test",
    ],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: coverageEnv(),
    },
  );
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0) {
    throw new Error(output.trim() || `c8 exited ${result.status}`);
  }
  if (!fs.existsSync(summaryPath)) {
    throw new Error("c8 wrote no coverage summary");
  }
  const summary = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  const lines = summary?.total?.lines;
  const covered = lines?.covered;
  const total = lines?.total;
  const percent = linePercent(covered, total);
  if (percent === null) {
    throw new Error("line coverage is unmeasured");
  }
  return { covered, total, lines: percent };
}

function main(argv) {
  const gates = loadGates();
  const report = measureCoverage();
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(
      baselinePath,
      `${JSON.stringify({ covered: report.covered, total: report.total, lines: report.lines }, null, 2)}\n`,
    );
    console.log(`wrote ${baselinePath}`);
    return;
  }
  if (!fs.existsSync(baselinePath)) {
    throw new Error(
      `Missing ${baselinePath}. Run node scripts/check-line-coverage.mjs --write-baseline`,
    );
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
  console.log(
    `lines ${report.covered}/${report.total} ${report.lines} baseline ${baseline.lines} delta ${report.lines - baseline.lines}`,
  );
  const failures = evaluateGates({ report, previous: baseline, gates });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log("check:line-coverage gates pass");
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
