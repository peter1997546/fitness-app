import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "mutation-gates.json");
export const baselinePath = path.join(scriptDir, "mutation-baseline.json");

export function loadGates(filePath = gatesPath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  assertGateFile(parsed, filePath);
  return parsed;
}

/**
 * @param {any} parsed
 * @param {string} filePath
 */
function assertGateFile(parsed, filePath) {
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`${filePath} is missing`);
  }
  if (parsed.metric !== "mutation") {
    throw new Error(`${filePath} metric must be mutation`);
  }
  if (typeof parsed.maxDrop !== "number" || parsed.maxDrop < 0) {
    throw new Error(`${filePath} maxDrop must be a number`);
  }
  if (typeof parsed.floor !== "number" || parsed.floor < 0) {
    throw new Error(`${filePath} floor must be a number`);
  }
  if (typeof parsed.source !== "string" || !parsed.source) {
    throw new Error(`${filePath} source must be a string`);
  }
}

export function loadBaseline(filePath = baselinePath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`${filePath} is missing`);
  }
  if (
    typeof parsed.killed !== "number" ||
    typeof parsed.total !== "number" ||
    typeof parsed.score !== "number"
  ) {
    throw new Error(`${filePath} killed, total, and score must be numbers`);
  }
  return parsed;
}

/**
 * @param {unknown} killed
 * @param {unknown} total
 */
export function mutationPercent(killed, total) {
  if (typeof killed !== "number" || typeof total !== "number" || total <= 0) {
    return null;
  }
  return (100 * killed) / total;
}

/**
 * @param {{
 *   report: { killed?: number, total?: number },
 *   previous?: { killed: number, total: number } | null,
 *   gates: { maxDrop: number, floor: number },
 * }} input
 */
export function evaluateGates({ report, previous = null, gates }) {
  const failures = [];
  const current = mutationPercent(report?.killed, report?.total);
  if (current === null) {
    failures.push("mutation score is unmeasured");
    return failures;
  }
  if (current < gates.floor) {
    failures.push(`mutation score ${current} is below floor ${gates.floor}`);
  }
  if (!previous) return failures;
  const before = mutationPercent(previous.killed, previous.total);
  if (before === null) {
    failures.push("mutation score cannot compare with the previous report");
    return failures;
  }
  const drop = before - current;
  if (drop > gates.maxDrop) {
    failures.push(
      `mutation score dropped ${drop} from ${before} to ${current}, maxDrop ${gates.maxDrop}`,
    );
  }
  return failures;
}
