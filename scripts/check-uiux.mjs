#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DOCK_MIN,
  TOUCH_MIN_SMALL,
  compareReports,
  measureToFile,
  validateReport,
} from "./measure-uiux.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const baselinePath = path.join(scriptDir, "uiux-baseline.json");

function hardGateFailures(report) {
  const failures = [];
  const dock = report.dimensions.find((item) => item.id === "dockClearance");
  if (typeof dock?.value === "number" && dock.value < DOCK_MIN) {
    failures.push(`dockClearance ${dock.value} is under ${DOCK_MIN}`);
  }
  const touch = report.dimensions.find((item) => item.id === "touchSize");
  if (typeof touch?.value === "number" && touch.value < TOUCH_MIN_SMALL) {
    failures.push(`touchSize ${touch.value} is under ${TOUCH_MIN_SMALL}`);
  }
  for (const screen of report.screens ?? []) {
    for (const gap of screen.dockBottomGaps ?? []) {
      if (gap < DOCK_MIN) {
        failures.push(`${screen.scheme}-${screen.name} dock gap ${gap} is under ${DOCK_MIN}`);
      }
    }
  }
  return failures;
}

function printDeltas(deltas) {
  for (const delta of deltas) {
    console.log(
      `${delta.id}\t${delta.after.status}\t${delta.after.value ?? "null"}\t${delta.change}`,
    );
  }
}

async function measureCurrent() {
  const out = `/tmp/uiux-check-${process.pid}.json`;
  const report = await measureToFile(out);
  const problems = validateReport(report);
  if (problems.length) {
    throw new Error(`Incomplete report: ${problems.join("; ")}`);
  }
  fs.rmSync(out, { force: true });
  return report;
}

async function main(argv) {
  const report = await measureCurrent();
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(baselinePath, `${JSON.stringify(report, null, 2)}\n`);
    printDeltas(
      report.dimensions.map((dimension) => ({
        id: dimension.id,
        after: dimension,
        change: "baseline",
      })),
    );
    console.log(`wrote ${baselinePath}`);
    return;
  }
  if (!fs.existsSync(baselinePath)) {
    throw new Error(`Missing ${baselinePath}. Run node scripts/check-uiux.mjs --write-baseline`);
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
  const deltas = compareReports(baseline, report);
  printDeltas(deltas);
  const failures = [
    ...hardGateFailures(report),
    ...deltas
      .filter((delta) => delta.change === "worse")
      .map((delta) => `${delta.id} got worse: ${delta.before.value} -> ${delta.after.value}`),
  ];
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log("check:uiux pass");
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
