import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const gatesPath = path.join(scriptDir, "complexity-gates.json");

function missing(filePath) {
  throw new Error(`${filePath} is missing`);
}

function readGatesFile(filePath) {
  if (!fs.existsSync(filePath)) missing(filePath);
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function requireObject(parsed, filePath) {
  if (!parsed || typeof parsed !== "object") missing(filePath);
}

function requireMetric(parsed, filePath) {
  if (parsed.metric !== "cyclomatic") {
    throw new Error(`${filePath} metric must be cyclomatic`);
  }
}

function requireMax(parsed, filePath) {
  if (!Number.isInteger(parsed.max) || parsed.max < 1) {
    throw new Error(`${filePath} max must be an integer >= 1`);
  }
}

function requireRoots(parsed, filePath) {
  if (!Array.isArray(parsed.roots)) {
    throw new Error(`${filePath} roots must be an array`);
  }
}

function requireSource(parsed, filePath) {
  if (typeof parsed.source !== "string" || !parsed.source) {
    throw new Error(`${filePath} source must be a string`);
  }
}

export function loadGates(filePath = gatesPath) {
  const parsed = readGatesFile(filePath);
  requireObject(parsed, filePath);
  requireMetric(parsed, filePath);
  requireMax(parsed, filePath);
  requireRoots(parsed, filePath);
  requireSource(parsed, filePath);
  return parsed;
}

function reportUnmeasured(report) {
  if (!report) return true;
  if (typeof report.max !== "number") return true;
  return !Array.isArray(report.functions);
}

function overBound(fn, max) {
  return typeof fn?.complexity === "number" && fn.complexity > max;
}

function failureLine(fn, max) {
  return `${fn.path}:${fn.line} ${fn.name} ${fn.complexity} ${max}`;
}

export function evaluateGates({ report, gates }) {
  if (reportUnmeasured(report)) {
    return ["complexity is unmeasured"];
  }
  const failures = [];
  for (const fn of report.functions) {
    if (overBound(fn, gates.max)) failures.push(failureLine(fn, gates.max));
  }
  if (!failures.length && report.max > gates.max) {
    failures.push(`complexity max ${report.max} is over ${gates.max}`);
  }
  return failures;
}
