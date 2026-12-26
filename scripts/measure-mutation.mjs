import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.join(scriptDir, "..");

/** @type {Array<[string, string]>} */
const OPERATORS = [
  ["===", "!=="],
  ["!==", "==="],
  ["&&", "||"],
  ["||", "&&"],
];

/**
 * @param {string} dir
 * @param {string[]} acc
 */
function walk(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      acc.push(full);
    }
  }
  return acc;
}

/**
 * @param {string} source
 * @param {number} index
 */
function inIgnored(source, index) {
  let i = 0;
  while (i < source.length) {
    const skipped = skipIgnored(source, i);
    if (skipped !== null) {
      if (index >= i && index < skipped) return true;
      i = skipped;
      continue;
    }
    i += 1;
  }
  return false;
}

/**
 * @param {string} source
 * @param {number} i
 */
function skipIgnored(source, i) {
  const line = skipLineComment(source, i);
  if (line !== null) return line;
  const block = skipBlockComment(source, i);
  if (block !== null) return block;
  return skipString(source, i);
}

/**
 * @param {string} source
 * @param {number} i
 */
function skipLineComment(source, i) {
  if (source[i] !== "/" || source[i + 1] !== "/") return null;
  const end = source.indexOf("\n", i);
  return end === -1 ? source.length : end;
}

/**
 * @param {string} source
 * @param {number} i
 */
function skipBlockComment(source, i) {
  if (source[i] !== "/" || source[i + 1] !== "*") return null;
  const end = source.indexOf("*/", i + 2);
  return end === -1 ? source.length : end + 2;
}

/**
 * @param {string} source
 * @param {number} i
 */
function skipString(source, i) {
  const quote = source[i];
  if (quote !== '"' && quote !== "'" && quote !== "`") return null;
  let j = i + 1;
  while (j < source.length) {
    if (source[j] === "\\") {
      j += 2;
      continue;
    }
    if (source[j] === quote) return j + 1;
    j += 1;
  }
  return source.length;
}

/**
 * @param {string} source
 */
export function mutantsFor(source) {
  /** @type {Array<{ index: number, from: string, to: string }>} */
  const mutants = [];
  for (const [from, to] of OPERATORS) {
    let start = 0;
    while (start < source.length) {
      const index = source.indexOf(from, start);
      if (index === -1) break;
      if (!inIgnored(source, index)) {
        mutants.push({ index, from, to });
      }
      start = index + from.length;
    }
  }
  mutants.sort((left, right) => left.index - right.index);
  return mutants;
}

/**
 * @param {string} source
 * @param {{ index: number, from: string, to: string }} mutant
 */
export function applyMutant(source, mutant) {
  return (
    source.slice(0, mutant.index) +
    mutant.to +
    source.slice(mutant.index + mutant.from.length)
  );
}

export function coverageEnv() {
  const env = { ...process.env };
  delete env["NODE_TEST_CONTEXT"];
  return env;
}

/**
 * @param {string} [root]
 */
export function runTests(root = repoRoot) {
  const result = spawnSync("npm", ["run", "test:unit"], {
    cwd: root,
    encoding: "utf8",
    env: coverageEnv(),
    timeout: 30000,
  });
  return result.status === 0;
}

/**
 * @param {string} root
 */
function planMutants(root) {
  const files = walk(path.join(root, "src")).sort();
  /** @type {Array<{ path: string, index: number, from: string, to: string }>} */
  const planned = [];
  for (const filePath of files) {
    const source = fs.readFileSync(filePath, "utf8");
    const rel = path.relative(root, filePath).split(path.sep).join("/");
    for (const mutant of mutantsFor(source)) {
      planned.push({ path: rel, ...mutant });
    }
  }
  return planned;
}

/**
 * @param {string} root
 * @param {{ path: string, index: number, from: string, to: string }} mutant
 * @param {(root: string) => boolean} run
 */
function scoreMutant(root, mutant, run) {
  const filePath = path.join(root, mutant.path);
  const original = fs.readFileSync(filePath, "utf8");
  fs.writeFileSync(filePath, applyMutant(original, mutant));
  try {
    return run(root) ? "survived" : "killed";
  } finally {
    fs.writeFileSync(filePath, original);
  }
}

/**
 * @param {{
 *   limit?: number,
 *   root?: string,
 *   runTests?: (root: string) => boolean,
 * }} [options]
 */
export function measureMutation(options = {}) {
  const root = options.root ?? repoRoot;
  const run = options.runTests ?? runTests;
  const planned = planMutants(root);
  const selected =
    typeof options.limit === "number"
      ? planned.slice(0, options.limit)
      : planned;
  if (!run(root)) {
    throw new Error("mutation baseline tests failed");
  }
  let killed = 0;
  let survived = 0;
  for (const mutant of selected) {
    if (scoreMutant(root, mutant, run) === "survived") survived += 1;
    else killed += 1;
  }
  const total = killed + survived;
  const score = total ? (100 * killed) / total : 100;
  return { killed, survived, total, score, planned: planned.length };
}
