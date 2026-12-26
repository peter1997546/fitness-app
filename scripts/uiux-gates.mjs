import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DIMENSION_IDS } from "./measure-uiux.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "uiux-gates.json");

/** @param {string} [filePath] */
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

/**
 * @param {{ dimensions?: Array<{ id: string, value?: unknown }> } | null | undefined} report
 * @param {string} id
 */
function dimensionById(report, id) {
  return (report?.dimensions ?? []).find((item) => item.id === id) ?? null;
}

/**
 * @param {unknown} direction
 * @param {unknown} before
 * @param {unknown} after
 */
export function dropAmount(direction, before, after) {
  if (typeof before !== "number" || typeof after !== "number") return null;
  if (direction === "higher") return before - after;
  if (direction === "lower") return after - before;
  return 0;
}

/**
 * @param {string} id
 * @param {{ direction: string, bound: number }} gate
 * @param {number} value
 */
function boundFailure(id, gate, value) {
  if (gate.direction === "higher" && value < gate.bound) {
    return `${id} ${value} is under the repo floor ${gate.bound}`;
  }
  if (gate.direction === "lower" && value > gate.bound) {
    return `${id} ${value} is over the repo ceiling ${gate.bound}`;
  }
  return null;
}

/**
 * @param {string} id
 * @param {{ direction: string, maxDrop: number }} gate
 * @param {{ dimensions?: Array<{ id: string, value?: unknown }> } | null | undefined} previous
 * @param {{ value: number }} current
 */
function dropFailure(id, gate, previous, current) {
  const before = dimensionById(previous, id);
  const drop = dropAmount(gate.direction, before?.value, current.value);
  if (drop === null) {
    return `${id} cannot compare with the previous report`;
  }
  if (drop > gate.maxDrop) {
    return `${id} dropped ${drop} from ${before?.value} to ${current.value}, maxDrop ${gate.maxDrop}`;
  }
  return null;
}

/**
 * @param {{
 *   id: string,
 *   gate: { direction: string, bound: number, maxDrop: number } | undefined,
 *   report: { dimensions?: Array<{ id: string, value?: unknown }> },
 *   previous: { dimensions?: Array<{ id: string, value?: unknown }> } | null,
 * }} input
 */
function evaluateDimension({ id, gate, report, previous }) {
  if (!gate || gate.direction === "skip") return [];
  const current = dimensionById(report, id);
  if (!current || typeof current.value !== "number") {
    return [`${id} is unmeasured`];
  }
  const failures = [];
  const bound = boundFailure(id, gate, current.value);
  if (bound) failures.push(bound);
  if (!previous) return failures;
  const drop = dropFailure(id, gate, previous, {
    value: current.value,
  });
  if (drop) failures.push(drop);
  return failures;
}

/**
 * @param {{
 *   report: { dimensions?: Array<{ id: string, value?: unknown }> },
 *   previous?: { dimensions?: Array<{ id: string, value?: unknown }> } | null,
 *   gates: { dimensions: Record<string, { direction: string, bound: number, maxDrop: number } | undefined> },
 * }} input
 */
export function evaluateGates({ report, previous = null, gates }) {
  const failures = [];
  for (const id of DIMENSION_IDS) {
    failures.push(
      ...evaluateDimension({
        id,
        gate: gates.dimensions[id],
        report,
        previous,
      }),
    );
  }
  return failures;
}
