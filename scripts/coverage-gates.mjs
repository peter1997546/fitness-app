import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "coverage-gates.json");

/** @param {string} [filePath] */
export function loadGates(filePath = gatesPath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`${filePath} is missing`);
  }
  if (parsed.metric !== "functions") {
    throw new Error(`${filePath} metric must be functions`);
  }
  if (typeof parsed.maxDrop !== "number" || parsed.maxDrop < 0) {
    throw new Error(`${filePath} maxDrop must be a number`);
  }
  if (!Array.isArray(parsed.exclude)) {
    throw new Error(`${filePath} exclude must be an array`);
  }
  return parsed;
}

/**
 * @param {unknown} covered
 * @param {unknown} total
 */
export function functionPercent(covered, total) {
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
  const current = functionPercent(report?.covered, report?.total);
  if (current === null) {
    failures.push("function coverage is unmeasured");
    return failures;
  }
  if (!previous) return failures;
  const before = functionPercent(previous.covered, previous.total);
  if (before === null) {
    failures.push("function coverage cannot compare with the previous report");
    return failures;
  }
  const drop = before - current;
  if (drop > gates.maxDrop) {
    failures.push(
      `function coverage dropped ${drop} from ${before} to ${current}, maxDrop ${gates.maxDrop}`,
    );
  }
  return failures;
}
