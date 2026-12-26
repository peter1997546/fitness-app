#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  compareReports,
  measureToFile,
  validateReport,
} from "./measure-uiux.mjs";
import { evaluateGates, loadGates } from "./uiux-gates.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const baselinePath = path.join(scriptDir, "uiux-baseline.json");

/**
 * @typedef {{
 *   id: string,
 *   unit: string,
 *   value: number | null,
 *   status: string,
 *   evidence: string,
 *   formula?: string,
 * }} UiuxDimension
 *
 * @typedef {{
 *   dimensions: UiuxDimension[],
 * }} UiuxReport
 */

/**
 * @param {UiuxReport} report
 * @param {UiuxReport | null} baseline
 */
function printReport(report, baseline) {
  const beforeById = new Map(
    (baseline?.dimensions ?? []).map((item) => [item.id, item]),
  );
  const deltas = baseline ? compareReports(baseline, report) : [];
  const deltaById = new Map(deltas.map((item) => [item.id, item]));
  console.log("id\tformula\tvalue\tunit\tbaseline\tdelta");
  for (const dimension of report.dimensions) {
    const before = beforeById.get(dimension.id);
    const delta = deltaById.get(dimension.id);
    console.log(
      [
        dimension.id,
        dimension.formula,
        dimension.value ?? "null",
        dimension.unit,
        before ? (before.value ?? "null") : "-",
        delta ? delta.change : "baseline",
      ].join("\t"),
    );
  }
}

/** @returns {Promise<UiuxReport>} */
async function measureCurrent() {
  const out = `/tmp/uiux-check-${process.pid}.json`;
  const report = await measureToFile(out);
  const problems = validateReport(report);
  fs.rmSync(out, { force: true });
  if (problems.length) {
    throw new Error(`Incomplete report: ${problems.join("; ")}`);
  }
  return /** @type {UiuxReport} */ (report);
}

/** @param {string[]} argv */
async function main(argv) {
  const report = await measureCurrent();
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(baselinePath, `${JSON.stringify(report, null, 2)}\n`);
    printReport(report, null);
    console.log(`wrote ${baselinePath}`);
    return;
  }
  if (!fs.existsSync(baselinePath)) {
    throw new Error(
      `Missing ${baselinePath}. Run node scripts/check-uiux.mjs --write-baseline`,
    );
  }
  const baseline = /** @type {UiuxReport} */ (
    JSON.parse(fs.readFileSync(baselinePath, "utf8"))
  );
  printReport(report, baseline);
  console.log("check:uiux measured 18 dimensions");
  const failures = evaluateGates({
    report,
    previous: baseline,
    gates: loadGates(),
  });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log("check:uiux gates pass");
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
