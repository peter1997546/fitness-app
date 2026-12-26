import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { loadGates } from "./complexity-gates.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.join(scriptDir, "..");

/** @param {string} filePath */
function posixRel(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join("/");
}

function complexityEslint() {
  return new ESLint({
    overrideConfig: { rules: { complexity: ["error", 0] } },
  });
}

/** @param {string} message */
function functionName(message) {
  const match = message.match(/'([^']+)'/);
  return match?.[1] ?? "(anonymous)";
}

/** @param {string} message */
function complexityValue(message) {
  const match = message.match(/complexity of (\d+)/);
  return match?.[1] ? Number(match[1]) : null;
}

/** @param {import("eslint").Linter.LintMessage} message */
function parseComplexityMessage(message) {
  const complexity = complexityValue(message.message);
  if (complexity === null) return null;
  return {
    line: message.line,
    name: functionName(message.message),
    complexity,
  };
}

/**
 * @typedef {{
 *   path: string,
 *   line: number,
 *   name: string,
 *   complexity: number,
 * }} ComplexityFunction
 */

/** @param {import("eslint").ESLint.LintResult} result */
function functionsFromResult(result) {
  if (result.fatalErrorCount) {
    throw new Error(`${posixRel(result.filePath)} failed to parse`);
  }
  /** @type {ComplexityFunction[]} */
  const functions = [];
  for (const message of result.messages) {
    if (message.ruleId !== "complexity") continue;
    const parsed = parseComplexityMessage(message);
    if (!parsed) continue;
    functions.push({ path: posixRel(result.filePath), ...parsed });
  }
  return functions;
}

/** @param {ComplexityFunction[]} functions */
function reportFromFunctions(functions) {
  let max = 0;
  for (const fn of functions) {
    if (fn.complexity > max) max = fn.complexity;
  }
  return { max, count: functions.length, functions };
}

/** @param {import("eslint").ESLint.LintResult[]} results */
function collectFunctions(results) {
  /** @type {ComplexityFunction[]} */
  const functions = [];
  for (const result of results) {
    functions.push(...functionsFromResult(result));
  }
  return functions;
}

/** @param {{ roots: string[] }} [gates] */
export async function measureComplexity(gates = loadGates()) {
  const results = await complexityEslint().lintFiles(gates.roots);
  return reportFromFunctions(collectFunctions(results));
}

/**
 * @param {string} source
 * @param {string} [filePath]
 */
export async function measureSource(
  source,
  filePath = "complexity-fixture.mjs",
) {
  const abs = path.isAbsolute(filePath)
    ? filePath
    : path.join(repoRoot, filePath);
  const results = await complexityEslint().lintText(source, { filePath: abs });
  return reportFromFunctions(collectFunctions(results));
}
