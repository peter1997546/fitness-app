import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "scripts-coverage-gates.json");

const metrics = /** @type {const} */ (["lines", "branches", "functions"]);

export function loadGates(filePath = gatesPath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!parsed || typeof parsed !== "object") {
    throw new Error(`${filePath} is missing`);
  }
  for (const metric of metrics) {
    if (typeof parsed[metric] !== "number" || parsed[metric] < 0) {
      throw new Error(`${filePath} ${metric} must be a number`);
    }
  }
  if (typeof parsed.source !== "string" || !parsed.source) {
    throw new Error(`${filePath} source must be a string`);
  }
  return parsed;
}

/**
 * @param {{
 *   report: { lines?: number, branches?: number, functions?: number },
 *   gates: { lines: number, branches: number, functions: number },
 * }} input
 */
export function evaluateGates({ report, gates }) {
  const failures = [];
  for (const metric of metrics) {
    const current = report?.[metric];
    if (typeof current !== "number") {
      failures.push(`${metric} coverage is unmeasured`);
      continue;
    }
    if (current < gates[metric]) {
      failures.push(`${metric} coverage ${current} is below ${gates[metric]}`);
    }
  }
  return failures;
}
