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
import { mergeMutationReport, planMutation } from "./mutation-plan.mjs";
import { printPlan } from "./plan-mutation.mjs";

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
 * @param {{
 *   killed: number,
 *   survived: number,
 *   total: number,
 *   score: number,
 *   files?: Record<string, { killed: number, survived: number, mutants: number }>,
 * }} report
 */
function baselinePayload(report) {
  if (!report.files) {
    return {
      killed: report.killed,
      survived: report.survived,
      total: report.total,
      score: report.score,
    };
  }
  const plan = planMutation({ cache: null });
  return mergeMutationReport(report, { files: {} }, plan);
}

/**
 * @param {ReturnType<typeof loadBaseline>} baseline
 * @param {(options?: { paths?: string[] }) =>
 *   | {
 *       killed: number,
 *       survived: number,
 *       total: number,
 *       score: number,
 *       files?: Record<string, { killed: number, survived: number, mutants: number }>,
 *     }
 *   | Promise<{
 *       killed: number,
 *       survived: number,
 *       total: number,
 *       score: number,
 *       files?: Record<string, { killed: number, survived: number, mutants: number }>,
 *     }>} [measure]
 */
async function measureIncremental(baseline, measure) {
  const run = measure ?? measureMutation;
  const plan = planMutation({ cache: baseline });
  printPlan(plan);
  if (plan.mode === "reuse") {
    return mergeMutationReport(
      { killed: 0, survived: 0, files: {} },
      baseline,
      plan,
    );
  }
  if (plan.mode === "full") {
    const fresh = await run();
    return mergeMutationReport(fresh, baseline, plan);
  }
  const fresh = await run({
    paths: plan.affected.map((row) => row.path),
  });
  return mergeMutationReport(fresh, baseline, plan);
}

/**
 * @param {{ killed: number, survived: number, total: number, score: number }} report
 * @param {{ killed: number, total: number, score: number }} baseline
 * @param {string | undefined} gatesFile
 */
function finishCheck(report, baseline, gatesFile) {
  printReport(report, baseline);
  const gates = gatesFile ? loadGates(gatesFile) : loadGates();
  const failures = evaluateGates({ report, previous: baseline, gates });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    return 1;
  }
  console.log("check:mutation gates pass");
  return 0;
}

/**
 * @param {string[]} argv
 * @param {{
 *   measure?: (options?: { paths?: string[] }) =>
 *     | {
 *         killed: number,
 *         survived: number,
 *         total: number,
 *         score: number,
 *         files?: Record<string, { killed: number, survived: number, mutants: number }>,
 *       }
 *     | Promise<{
 *         killed: number,
 *         survived: number,
 *         total: number,
 *         score: number,
 *         files?: Record<string, { killed: number, survived: number, mutants: number }>,
 *       }>,
 *   gatesFile?: string,
 *   baselineFile?: string,
 * }} [options]
 */
export async function main(argv, options = {}) {
  const gatesFile = options.gatesFile;
  const baselineFile =
    options.baselineFile ?? process.env["MUTATION_BASELINE"] ?? baselinePath;
  if (argv.includes("--incremental")) {
    if (!fs.existsSync(baselineFile)) {
      throw new Error(
        `Missing ${baselineFile}. Run node scripts/check-mutation.mjs --write-baseline`,
      );
    }
    const baseline = loadBaseline(baselineFile);
    return finishCheck(
      await measureIncremental(baseline, options.measure),
      baseline,
      gatesFile,
    );
  }
  const measure = options.measure ?? measureMutation;
  const report = await measure();
  if (argv.includes("--write-baseline")) {
    fs.writeFileSync(
      baselineFile,
      `${JSON.stringify(baselinePayload(report), null, 2)}\n`,
    );
    printReport(report, null);
    console.log(`wrote ${baselineFile}`);
    return 0;
  }
  if (!fs.existsSync(baselineFile)) {
    throw new Error(
      `Missing ${baselineFile}. Run node scripts/check-mutation.mjs --write-baseline`,
    );
  }
  return finishCheck(report, loadBaseline(baselineFile), gatesFile);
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
