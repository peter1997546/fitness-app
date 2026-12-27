#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateGates, loadGates } from "./complexity-gates.mjs";
import { measureComplexity } from "./measure-complexity.mjs";

const gatesFile = process.env["COMPLEXITY_GATES"];

/**
 * @param {{ max: number, count: number }} report
 * @param {{ max: number }} gates
 */
function printTable(report, gates) {
  console.log("max\tcount\tlimit");
  console.log([report.max, report.count, gates.max].join("\t"));
}

/** @param {string[]} failures */
function printFailures(failures) {
  for (const failure of failures) console.error(failure);
}

async function main() {
  const gates = gatesFile ? loadGates(gatesFile) : loadGates();
  const report = await measureComplexity(gates);
  printTable(report, gates);
  const failures = evaluateGates({ report, gates });
  if (failures.length) {
    printFailures(failures);
    process.exit(1);
  }
  console.log("check:complexity gates pass");
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
