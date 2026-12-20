#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateGates, loadGates } from "./coverage-gates.mjs";
import { measureCoverage } from "./measure-coverage.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const baselinePath = path.join(scriptDir, "coverage-baseline.json");

function printReport(report, baseline) {
  console.log("path\tcovered\ttotal\tfunctions\tbranchCovered\tbranchTotal\tbranches");
  for (const file of report.files) {
    const pct = file.total ? (100 * file.covered) / file.total : 0;
    const branchPct = file.branchTotal ? (100 * file.branchCovered) / file.branchTotal : 0;
    console.log(
      [file.path, file.covered, file.total, pct, file.branchCovered, file.branchTotal, branchPct].join(
        "\t",
      ),
    );
  }
  const before = baseline ? baseline.functions : null;
  const delta = before === null ? "baseline" : report.functions - before;
  const branchBefore = baseline ? baseline.branches : null;
  const branchDelta = branchBefore === null ? "baseline" : report.branches - branchBefore;
  console.log(
    [
      "all",
      report.covered,
      report.total,
      report.functions,
      before ?? "-",
      delta,
      report.branchCovered,
      report.branchTotal,
      report.branches,
      branchBefore ?? "-",
      branchDelta,
    ].join("\t"),
  );
}

function main(argv) {
  const gates = loadGates();
  const report = measureCoverage(gates);
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(baselinePath, `${JSON.stringify(report, null, 2)}\n`);
    printReport(report, null);
    console.log(`wrote ${baselinePath}`);
    return;
  }
  if (!fs.existsSync(baselinePath)) {
    throw new Error(`Missing ${baselinePath}. Run node scripts/check-coverage.mjs --write-baseline`);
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

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
