#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compareReports, measureToFile, validateReport } from "./measure-uiux.mjs";
import { evaluateGates, loadGates } from "./uiux-gates.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const baselinePath = path.join(scriptDir, "uiux-baseline.json");

function printReport(report, baseline) {
  const beforeById = new Map((baseline?.dimensions ?? []).map((item) => [item.id, item]));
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

function flagValue(argv, name) {
  const index = argv.indexOf(name);
  if (index === -1) return null;
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${name} needs a path`);
  }
  return value;
}

async function measureCurrent() {
  const out = `/tmp/uiux-check-${process.pid}.json`;
  const report = await measureToFile(out);
  const problems = validateReport(report);
  fs.rmSync(out, { force: true });
  if (problems.length) {
    throw new Error(`Incomplete report: ${problems.join("; ")}`);
  }
  return report;
}

function enforceGates(report, previous) {
  const failures = evaluateGates({
    report,
    previous,
    gates: loadGates(),
  });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log(previous ? "check:uiux gates pass" : "check:uiux floors pass");
}

async function main(argv) {
  const report = await measureCurrent();
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(baselinePath, `${JSON.stringify(report, null, 2)}\n`);
    printReport(report, null);
    console.log(`wrote ${baselinePath}`);
    return;
  }
  const baseline = fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, "utf8"))
    : null;
  printReport(report, baseline);
  console.log("check:uiux measured 18 dimensions");
  if (argv.includes("--floors-only")) {
    enforceGates(report, null);
    return;
  }
  const against = flagValue(argv, "--against");
  if (against) {
    const previous = JSON.parse(fs.readFileSync(against, "utf8"));
    enforceGates(report, previous);
    return;
  }
  if (!baseline) {
    throw new Error(`Missing ${baselinePath}. Run node scripts/check-uiux.mjs --write-baseline`);
  }
  enforceGates(report, baseline);
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
