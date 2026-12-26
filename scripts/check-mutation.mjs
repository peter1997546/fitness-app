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

/**
 * @param {{ killed: number, survived: number, total: number, score: number }} report
 * @param {{ score: number } | null} baseline
 */
export function printReport(report, baseline) {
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

/**
 * @param {string[]} argv
 * @param {{
 *   measure?: () =>
 *     | { killed: number, survived: number, total: number, score: number }
 *     | Promise<{ killed: number, survived: number, total: number, score: number }>,
 *   gatesFile?: string,
 *   baselineFile?: string,
 * }} [options]
 */
export async function main(argv, options = {}) {
  const measure = options.measure ?? measureMutation;
  const gatesFile = options.gatesFile;
  const baselineFile = options.baselineFile ?? baselinePath;
  const report = await measure();
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(
      baselineFile,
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
    console.log(`wrote ${baselineFile}`);
    return 0;
  }
  const gates = gatesFile ? loadGates(gatesFile) : loadGates();
  if (!fs.existsSync(baselineFile)) {
    throw new Error(
      `Missing ${baselineFile}. Run node scripts/check-mutation.mjs --write-baseline`,
    );
  }
  const baseline = loadBaseline(baselineFile);
  printReport(report, baseline);
  const failures = evaluateGates({ report, previous: baseline, gates });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    return 1;
  }
  console.log("check:mutation gates pass");
  return 0;
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exit(code);
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    });
}
