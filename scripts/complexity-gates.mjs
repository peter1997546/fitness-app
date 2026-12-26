import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "complexity-gates.json");

/** @param {string} filePath */
function missing(filePath) {
  throw new Error(`${filePath} is missing`);
}

/** @param {string} filePath */
function readGatesFile(filePath) {
  if (!fs.existsSync(filePath)) missing(filePath);
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

/**
 * @param {unknown} parsed
 * @param {string} filePath
 * @returns {asserts parsed is Record<string, unknown>}
 */
function requireObject(parsed, filePath) {
  if (!parsed || typeof parsed !== "object") missing(filePath);
}

/**
 * @param {Record<string, unknown>} parsed
 * @param {string} filePath
 */
function requireMetric(parsed, filePath) {
  if (parsed["metric"] !== "cyclomatic") {
    throw new Error(`${filePath} metric must be cyclomatic`);
  }
}

/**
 * @param {Record<string, unknown>} parsed
 * @param {string} filePath
 */
function requireMax(parsed, filePath) {
  if (!Number.isInteger(parsed["max"]) || Number(parsed["max"]) < 1) {
    throw new Error(`${filePath} max must be an integer >= 1`);
  }
}

/**
 * @param {Record<string, unknown>} parsed
 * @param {string} filePath
 */
function requireRoots(parsed, filePath) {
  if (!Array.isArray(parsed["roots"])) {
    throw new Error(`${filePath} roots must be an array`);
  }
}

/**
 * @param {Record<string, unknown>} parsed
 * @param {string} filePath
 */
function requireSource(parsed, filePath) {
  if (typeof parsed["source"] !== "string" || !parsed["source"]) {
    throw new Error(`${filePath} source must be a string`);
  }
}

/**
 * @typedef {{
 *   metric: string,
 *   max: number,
 *   roots: string[],
 *   source: string,
 * }} ComplexityGates
 */

/**
 * @param {string} [filePath]
 * @returns {ComplexityGates}
 */
export function loadGates(filePath = gatesPath) {
  const parsed = readGatesFile(filePath);
  requireObject(parsed, filePath);
  requireMetric(parsed, filePath);
  requireMax(parsed, filePath);
  requireRoots(parsed, filePath);
  requireSource(parsed, filePath);
  return {
    metric: "cyclomatic",
    max: Number(parsed["max"]),
    roots: /** @type {string[]} */ (parsed["roots"]),
    source: String(parsed["source"]),
  };
}

/** @param {unknown} report */
function reportUnmeasured(report) {
  if (!report || typeof report !== "object") return true;
  const value = /** @type {Record<string, unknown>} */ (report);
  if (typeof value["max"] !== "number") return true;
  return !Array.isArray(value["functions"]);
}

/**
 * @param {{ complexity?: unknown } | null | undefined} fn
 * @param {number} max
 */
function overBound(fn, max) {
  return typeof fn?.complexity === "number" && fn.complexity > max;
}

/**
 * @param {{ path: string, line: number, name: string, complexity: number }} fn
 * @param {number} max
 */
function failureLine(fn, max) {
  return `${fn.path}:${fn.line} ${fn.name} ${fn.complexity} ${max}`;
}

/**
 * @param {{
 *   report: unknown,
 *   gates: { max: number },
 * }} input
 */
export function evaluateGates({ report, gates }) {
  if (reportUnmeasured(report)) {
    return ["complexity is unmeasured"];
  }
  const measured =
    /** @type {{ max: number, functions: Array<{ path: string, line: number, name: string, complexity: number }> }} */ (
      report
    );
  /** @type {string[]} */
  const failures = [];
  for (const fn of measured.functions) {
    if (overBound(fn, gates.max)) failures.push(failureLine(fn, gates.max));
  }
  if (!failures.length && measured.max > gates.max) {
    failures.push(`complexity max ${measured.max} is over ${gates.max}`);
  }
  return failures;
}
