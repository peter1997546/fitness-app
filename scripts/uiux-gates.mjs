import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIMENSION_IDS } from "./measure-uiux.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "uiux-gates.json");

export function loadGates(filePath = gatesPath) {
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  if (!parsed || typeof parsed !== "object" || !parsed.dimensions) {
    throw new Error(`${filePath} is missing dimensions`);
  }
  for (const id of DIMENSION_IDS) {
    if (!parsed.dimensions[id]) {
      throw new Error(`gate ${id} is missing`);
    }
  }
  return parsed;
}

function dimensionById(report, id) {
  return (report?.dimensions ?? []).find((item) => item.id === id) ?? null;
}

export function dropAmount(direction, before, after) {
  if (typeof before !== "number" || typeof after !== "number") return null;
  if (direction === "higher") return before - after;
  if (direction === "lower") return after - before;
  return 0;
}

export function evaluateGates({ report, previous = null, gates }) {
  const failures = [];
  for (const id of DIMENSION_IDS) {
    const gate = gates.dimensions[id];
    if (!gate || gate.direction === "skip") continue;
    const current = dimensionById(report, id);
    if (!current || typeof current.value !== "number") {
      failures.push(`${id} is unmeasured`);
      continue;
    }
    if (gate.direction === "higher" && current.value < gate.bound) {
      failures.push(
        `${id} ${current.value} is under the repo floor ${gate.bound}`,
      );
    }
    if (gate.direction === "lower" && current.value > gate.bound) {
      failures.push(
        `${id} ${current.value} is over the repo ceiling ${gate.bound}`,
      );
    }
    if (!previous) continue;
    const before = dimensionById(previous, id);
    const drop = dropAmount(gate.direction, before?.value, current.value);
    if (drop === null) {
      failures.push(`${id} cannot compare with the previous report`);
      continue;
    }
    if (drop > gate.maxDrop) {
      failures.push(
        `${id} dropped ${drop} from ${before.value} to ${current.value}, maxDrop ${gate.maxDrop}`,
      );
    }
  }
  return failures;
}
