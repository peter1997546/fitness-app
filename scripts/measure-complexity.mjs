import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { loadGates } from "./complexity-gates.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.join(scriptDir, "..");

function posixRel(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join("/");
}

function complexityEslint() {
  return new ESLint({
    overrideConfig: { rules: { complexity: ["error", 0] } },
  });
}

function functionName(message) {
  const match = message.match(/'([^']+)'/);
  return match ? match[1] : "(anonymous)";
}

function complexityValue(message) {
  const match = message.match(/complexity of (\d+)/);
  return match ? Number(match[1]) : null;
}

function parseComplexityMessage(message) {
  const complexity = complexityValue(message.message);
  if (complexity === null) return null;
  return {
    line: message.line,
    name: functionName(message.message),
    complexity,
  };
}

function functionsFromResult(result) {
  if (result.fatalErrorCount) {
    throw new Error(`${posixRel(result.filePath)} failed to parse`);
  }
  const functions = [];
  for (const message of result.messages) {
    if (message.ruleId !== "complexity") continue;
    const parsed = parseComplexityMessage(message);
    if (!parsed) continue;
    functions.push({ path: posixRel(result.filePath), ...parsed });
  }
  return functions;
}

function reportFromFunctions(functions) {
  let max = 0;
  for (const fn of functions) {
    if (fn.complexity > max) max = fn.complexity;
  }
  return { max, count: functions.length, functions };
}

function collectFunctions(results) {
  const functions = [];
  for (const result of results) {
    functions.push(...functionsFromResult(result));
  }
  return functions;
}

export async function measureComplexity(gates = loadGates()) {
  const results = await complexityEslint().lintFiles(gates.roots);
  return reportFromFunctions(collectFunctions(results));
}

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
