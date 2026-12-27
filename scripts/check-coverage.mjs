#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateGates, loadGates } from "./coverage-gates.mjs";
import { measureCoverage } from "./measure-coverage.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const baselinePath =
  process.env["COVERAGE_BASELINE"] ||
  path.join(scriptDir, "coverage-baseline.json");

/**
 * @param {{
 *   covered: number,
 *   total: number,
 *   functions: number,
 *   files: Array<{ path: string, covered: number, total: number }>,
 * }} report
 * @param {{ functions: number } | null} baseline
 */
function printReport(report, baseline) {
  console.log("path\tcovered\ttotal\tfunctions");
  for (const file of report.files) {
    const pct = file.total ? (100 * file.covered) / file.total : 0;
    console.log([file.path, file.covered, file.total, pct].join("\t"));
  }
  const before = baseline ? baseline.functions : null;
  const delta = before === null ? "baseline" : report.functions - before;
  console.log(
    [
      "all",
      report.covered,
      report.total,
      report.functions,
      before ?? "-",
      delta,
    ].join("\t"),
  );
}

/** @param {string[]} argv */
function main(argv) {
  const gates = loadGates();
  const fixture = process.env["COVERAGE_REPORT"];
  const report = fixture
    ? JSON.parse(fs.readFileSync(fixture, "utf8"))
    : measureCoverage(gates);
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(baselinePath, `${JSON.stringify(report, null, 2)}\n`);
    printReport(report, null);
    console.log(`wrote ${baselinePath}`);
    return;
  }
  if (!fs.existsSync(baselinePath)) {
    throw new Error(
      `Missing ${baselinePath}. Run node scripts/check-coverage.mjs --write-baseline`,
    );
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
  printReport(report, baseline);
  const failures = evaluateGates({ report, previous: baseline, gates });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log("check:coverage gates pass");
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
