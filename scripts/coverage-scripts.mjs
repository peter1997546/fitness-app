import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** @type {Array<[string, string[]]>} */
export const coverageSteps = [
  ["npm", ["run", "test:scripts"]],
  ["npm", ["run", "test:unit"]],
  ["npm", ["run", "verify:training-save"]],
];

/** @type {number[][]} */
export const coverageMeasureGroups = [[0, 2], [1]];

/**
 * @param {(command: string, args: string[]) => { status: number | null }} [run]
 * @returns {number}
 */
export function runCoverageScripts(run = defaultRun) {
  return runCoverageGroup([0, 1, 2], run);
}

/**
 * @param {number[]} group
 * @param {(command: string, args: string[]) => { status: number | null }} [run]
 * @returns {number}
 */
export function runCoverageGroup(group, run = defaultRun) {
  for (const index of group) {
    const step = coverageSteps[index];
    if (!step) return 1;
    const result = run(step[0], step[1]);
    if (result.status !== 0) return result.status ?? 1;
  }
  return 0;
}

/**
 * @param {string} command
 * @param {string[]} args
 */
function defaultRun(command, args) {
  return spawnSync(command, args, {
    stdio: "inherit",
    env: process.env,
  });
}

const invoked =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  if (process.argv[2] === "--group") {
    process.exit(runCoverageGroup(JSON.parse(process.argv[3] ?? "[]")));
  }
  process.exit(runCoverageScripts());
}
