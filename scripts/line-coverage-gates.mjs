import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "line-coverage-gates.json");
export const baselinePath = path.join(scriptDir, "line-coverage-baseline.json");

/** @param {string} [filePath] */
export function loadGates(filePath = gatesPath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`${filePath} is missing`);
  }
  if (parsed.metric !== "lines") {
    throw new Error(`${filePath} metric must be lines`);
  }
  if (typeof parsed.maxDrop !== "number" || parsed.maxDrop < 0) {
    throw new Error(`${filePath} maxDrop must be a number`);
  }
  if (typeof parsed.source !== "string" || !parsed.source) {
    throw new Error(`${filePath} source must be a string`);
  }
  return parsed;
}

/** @param {string} [filePath] */
export function loadBaseline(filePath = baselinePath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`${filePath} is missing`);
  }
  if (typeof parsed.covered !== "number" || typeof parsed.total !== "number") {
    throw new Error(`${filePath} covered and total must be numbers`);
  }
  if (typeof parsed.lines !== "number") {
    throw new Error(`${filePath} lines must be a number`);
  }
  return parsed;
}

/**
 * @param {unknown} covered
 * @param {unknown} total
 */
export function linePercent(covered, total) {
  if (typeof covered !== "number" || typeof total !== "number" || total <= 0) {
    return null;
  }
  return (100 * covered) / total;
}

/**
 * @param {{
 *   report: { covered?: number, total?: number },
 *   previous?: { covered: number, total: number } | null,
 *   gates: { maxDrop: number },
 * }} input
 */
export function evaluateGates({ report, previous = null, gates }) {
  /** @type {string[]} */
  const failures = [];
  const current = linePercent(report?.covered, report?.total);
  if (current === null) {
    failures.push("line coverage is unmeasured");
    return failures;
  }
  if (!previous) return failures;
  const before = linePercent(previous.covered, previous.total);
  if (before === null) {
    failures.push("line coverage cannot compare with the previous report");
    return failures;
  }
  const drop = before - current;
  if (drop > gates.maxDrop) {
    failures.push(
      `line coverage dropped ${drop} from ${before} to ${current}, maxDrop ${gates.maxDrop}`,
    );
  }
  return failures;
}
