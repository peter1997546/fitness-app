import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "line-coverage-gates.json");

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
  return parsed;
}

export function linePercent(covered, total) {
  if (typeof covered !== "number" || typeof total !== "number" || total <= 0) {
    return null;
  }
  return (100 * covered) / total;
}

export function evaluateGates({ report, previous = null, gates }) {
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
