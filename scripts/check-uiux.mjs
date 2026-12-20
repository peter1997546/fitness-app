#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { measureLive } from "./measure-uiux.mjs";
import {
  assertReportShape,
  compareReports,
  hardGateFailures,
  regressions,
} from "./uiux-dimensions.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const baselinePath = path.join(scriptDir, "uiux-baseline.json");

function screenKey(screen) {
  return `${screen.scheme}-${screen.name}`;
}

export function screenRegressions(before, after) {
  const failures = [];
  const previous = new Map((before.screens ?? []).map((screen) => [screenKey(screen), screen]));
  for (const screen of after.screens ?? []) {
    const old = previous.get(screenKey(screen));
    if (!old) {
      failures.push(`new screen ${screenKey(screen)} has no baseline`);
      continue;
    }
    if (screen.minTextContrast + 1e-9 < old.minTextContrast) {
      failures.push(
        `${screenKey(screen)} minTextContrast ${screen.minTextContrast.toFixed(2)} < ${old.minTextContrast.toFixed(2)}`,
      );
    }
    if (screen.failingTextCount > old.failingTextCount) {
      failures.push(
        `${screenKey(screen)} failingTextCount ${screen.failingTextCount} > ${old.failingTextCount}`,
      );
    }
    if (screen.undersized44Count > old.undersized44Count) {
      failures.push(
        `${screenKey(screen)} undersized44Count ${screen.undersized44Count} > ${old.undersized44Count}`,
      );
    }
    if (screen.occludedControlCount > old.occludedControlCount) {
      failures.push(
        `${screenKey(screen)} occludedControlCount ${screen.occludedControlCount} > ${old.occludedControlCount}`,
      );
    }
  }
  return failures;
}

function printReport(report, deltas) {
  for (const dimension of report.dimensions) {
    const delta = deltas?.find((item) => item.id === dimension.id);
    const change = delta ? ` ${delta.change}` : "";
    console.log(
      `${dimension.id}\t${dimension.status}\t${dimension.value ?? "null"}\t${dimension.unit}${change}`,
    );
  }
}

async function main(argv) {
  const writeBaseline = argv.includes("--write-baseline");
  const report = await measureLive();
  assertReportShape(report);

  if (writeBaseline) {
    fs.writeFileSync(baselinePath, `${JSON.stringify(report, null, 2)}\n`);
    printReport(report);
    console.log(`wrote ${baselinePath}`);
    return;
  }

  if (!fs.existsSync(baselinePath)) {
    throw new Error(`Missing ${baselinePath}. Run node scripts/check-uiux.mjs --write-baseline`);
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
  assertReportShape(baseline);
  const deltas = compareReports(baseline, report);
  printReport(report, deltas);

  const failures = [
    ...hardGateFailures(report),
    ...regressions(deltas).map(
      (item) => `${item.id} got worse: ${item.before.value} -> ${item.after.value}`,
    ),
    ...screenRegressions(baseline, report),
  ];
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log("check:uiux pass");
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  main(process.argv).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
