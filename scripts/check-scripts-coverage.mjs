#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  measureScriptsCoverage,
  missingRequiredFiles,
} from "./measure-scripts-coverage.mjs";
import { evaluateGates, loadGates } from "./scripts-coverage-gates.mjs";

/**
 * @param {{
 *   lines: number,
 *   branches: number,
 *   functions: number,
 *   covered: { lines: number, branches: number, functions: number },
 *   total: { lines: number, branches: number, functions: number },
 *   files: Array<{
 *     path: string,
 *     lines: { covered: number, total: number },
 *     branches: { covered: number, total: number },
 *     functions: { covered: number, total: number },
 *   }>,
 * }} report
 */
export function printReport(report) {
  console.log("path\tlines\tbranches\tfunctions");
  for (const file of report.files) {
    const lines = file.lines.total
      ? (100 * file.lines.covered) / file.lines.total
      : 0;
    const branches = file.branches.total
      ? (100 * file.branches.covered) / file.branches.total
      : 0;
    const functions = file.functions.total
      ? (100 * file.functions.covered) / file.functions.total
      : 0;
    console.log([file.path, lines, branches, functions].join("\t"));
  }
  console.log(
    [
      "all",
      report.lines,
      report.branches,
      report.functions,
      `${report.covered.lines}/${report.total.lines}`,
      `${report.covered.branches}/${report.total.branches}`,
      `${report.covered.functions}/${report.total.functions}`,
    ].join("\t"),
  );
}

/**
 * @returns {{ cwd?: string, command?: string, args?: string[] }}
 */
export function measureOptions() {
  const cwd = process.env["SCRIPTS_COVERAGE_CWD"];
  if (!cwd) return {};
  const command = process.env["SCRIPTS_COVERAGE_COMMAND"] || "npm";
  const rawArgs = process.env["SCRIPTS_COVERAGE_ARGS"];
  const args = rawArgs ? JSON.parse(rawArgs) : ["run", "coverage:scripts"];
  if (!Array.isArray(args) || args.some((item) => typeof item !== "string")) {
    throw new Error("SCRIPTS_COVERAGE_ARGS must be a JSON string array");
  }
  return { cwd, command, args };
}

function main() {
  const gates = loadGates();
  const report = measureScriptsCoverage(measureOptions());
  printReport(report);
  const missing = missingRequiredFiles(report);
  if (missing.length) {
    throw new Error(`scripts coverage missing ${missing.join(", ")}`);
  }
  const failures = evaluateGates({ report, gates });
  if (failures.length) {
    for (const failure of failures) console.error(failure);
    process.exit(1);
  }
  console.log("check:scripts-coverage gates pass");
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
