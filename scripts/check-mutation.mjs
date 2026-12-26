#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { measureMutation } from "./measure-mutation.mjs";
import {
  baselinePath,
  evaluateGates,
  loadBaseline,
  loadGates,
} from "./mutation-gates.mjs";

function printReport(report, baseline) {
  const before = baseline ? baseline.score : null;
  const delta = before === null ? "baseline" : report.score - before;
  console.log("killed\tsurvived\ttotal\tscore\tbaseline\tdelta");
  console.log(
    [
      report.killed,
      report.survived,
      report.total,
      report.score,
      before ?? "-",
      delta,
    ].join("\t"),
  );
}

function main(argv) {
  const report = measureMutation();
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(
      baselinePath,
      `${JSON.stringify(
        {
          killed: report.killed,
          survived: report.survived,
          total: report.total,
          score: report.score,
        },
        null,
        2,
      )}\n`,
    );
    printReport(report, null);
    console.log(`wrote ${baselinePath}`);
    return;
  }
  const gates = loadGates();
  if (!fs.existsSync(baselinePath)) {
    throw new Error(
      `Missing ${baselinePath}. Run node scripts/check-mutation.mjs --write-baseline`,
    );
  }
  const baseline = loadBaseline();
  printReport(report, baseline);
  const failures = evaluateGates({ report, previous: baseline, gates });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log("check:mutation gates pass");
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
