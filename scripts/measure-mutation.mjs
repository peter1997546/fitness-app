import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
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
 * @param {string} dir
 * @param {string[]} acc
 */
function walkAll(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkAll(full, acc);
    else acc.push(full);
  }
  return acc;
}

/**
 * @param {string} file
 */
function isTestFile(file) {
  return file.endsWith(".test.ts") || file.endsWith(".test.tsx");
}

/**
 * @param {string} file
 */
function isSourceFile(file) {
  return (file.endsWith(".ts") || file.endsWith(".tsx")) && !isTestFile(file);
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
 * @param {string} fromFile
 * @param {string} spec
 */
function resolveImport(fromFile, spec) {
  if (!spec.startsWith(".")) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, "index.ts"),
    path.join(base, "index.tsx"),
  ]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

/**
 * @param {string} file
 */
function importedFiles(file) {
  const source = fs.readFileSync(file, "utf8");
  /** @type {string[]} */
  const specs = [];
  for (const re of [/from\s+["']([^"']+)["']/g, /import\s+["']([^"']+)["']/g]) {
    let match;
    while ((match = re.exec(source))) {
      if (match[1]) specs.push(match[1]);
    }
  }
  return specs
    .map((spec) => resolveImport(file, spec))
    .filter((value) => value !== null);
}

/**
 * @param {string} root
 * @param {string} file
 */
function posixRel(root, file) {
  return path.relative(root, file).split(path.sep).join("/");
}

/**
 * @param {string} source
 * @param {Map<string, string[]>} reverse
 */
function testsReaching(source, reverse) {
  const seen = new Set();
  const queue = [source];
  const hitTests = new Set();
  while (queue.length) {
    const current = queue.pop();
    if (!current || seen.has(current)) continue;
    seen.add(current);
    if (isTestFile(current)) hitTests.add(current);
    for (const parent of reverse.get(current) ?? []) queue.push(parent);
  }
  return hitTests;
}

/**
 * @param {string} root
 */
export function relatedTests(root) {
  const absRoot = path.resolve(root);
  const srcDir = path.join(absRoot, "src");
  /** @type {Map<string, { colocated: string | null, tests: string[] }>} */
  const related = new Map();
  if (!fs.existsSync(srcDir)) return related;
  const files = walkAll(srcDir);
  const sources = files.filter(isSourceFile);
  const tests = files.filter(isTestFile);
  /** @type {Map<string, string[]>} */
  const reverse = new Map();
  for (const file of [...sources, ...tests]) {
    for (const dep of importedFiles(file)) {
      const list = reverse.get(dep) ?? [];
      list.push(file);
      reverse.set(dep, list);
    }
  }
  for (const source of sources) {
    const hitTests = testsReaching(source, reverse);
    const colocatedPath = source.endsWith(".tsx")
      ? source.replace(/\.tsx$/, ".test.tsx")
      : source.replace(/\.ts$/, ".test.ts");
    const colocated = fs.existsSync(colocatedPath)
      ? posixRel(absRoot, colocatedPath)
      : null;
    if (fs.existsSync(colocatedPath)) hitTests.add(colocatedPath);
    related.set(posixRel(absRoot, source), {
      colocated,
      tests: [...hitTests]
        .filter(isTestFile)
        .map((file) => posixRel(absRoot, file))
        .sort(),
    });
  }
  return related;
}

/**
 * @param {string} root
 * @param {string[]} [files]
 */
function testArgs(root, files) {
  const register = path.join(root, "scripts", "unit", "register.mjs");
  if (!fs.existsSync(register)) return null;
  /** @type {string[]} */
  let selected = [];
  if (files && files.length) {
    selected = files.filter((file) => fs.existsSync(path.join(root, file)));
  } else {
    const srcDir = path.join(root, "src");
    if (fs.existsSync(srcDir)) {
      selected = walkAll(srcDir)
        .filter(isTestFile)
        .map((file) => path.relative(root, file).split(path.sep).join("/"));
    }
  }
  if (!selected.length) return null;
  return [
    "--import",
    "./scripts/unit/register.mjs",
    "--import",
    "tsx",
    "--test",
    "--test-concurrency=1",
    ...selected,
  ];
}

/**
 * @param {string} [root]
 * @param {string[]} [files]
 */
export function runTests(root = repoRoot, files) {
  const args = testArgs(root, files);
  if (!args) return false;
  const result = spawnSync("node", args, {
    cwd: root,
    encoding: "utf8",
    env: coverageEnv(),
    timeout: 30000,
  });
  return result.status === 0;
}

/**
 * @param {string} root
 * @param {string[]} [files]
 */
function runTestsAsync(root, files) {
  const args = testArgs(root, files);
  if (!args) return Promise.resolve(false);
  return new Promise((resolve) => {
    const child = spawn("node", args, {
      cwd: root,
      env: coverageEnv(),
      stdio: "ignore",
    });
    let settled = false;
    /** @param {boolean} ok */
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(false);
    }, 30000);
    child.on("error", () => finish(false));
    child.on("exit", (code) => finish(code === 0));
  });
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
 * @param {string} root
 * @param {Map<string, { colocated: string | null, tests: string[] }>} related
 * @param {string} mutantPath
 */
async function relatedMutantSurvived(root, related, mutantPath) {
  const info = related.get(mutantPath);
  if (info?.colocated && !(await runTestsAsync(root, [info.colocated]))) {
    return false;
  }
  const rest = (info?.tests ?? []).filter((file) => file !== info?.colocated);
  if (rest.length) return runTestsAsync(root, rest);
  if (info?.colocated) return true;
  return runTestsAsync(root);
}

/**
 * @param {string} root
 * @param {{ path: string, index: number, from: string, to: string }} mutant
 * @param {Map<string, { colocated: string | null, tests: string[] }>} related
 */
async function scoreRelatedMutant(root, mutant, related) {
  const filePath = path.join(root, mutant.path);
  const original = fs.readFileSync(filePath, "utf8");
  fs.writeFileSync(filePath, applyMutant(original, mutant));
  try {
    return (await relatedMutantSurvived(root, related, mutant.path))
      ? "survived"
      : "killed";
  } finally {
    fs.writeFileSync(filePath, original);
  }
}

/**
 * @param {string} root
 */
function copyWorkerRoot(root) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-worker-"));
  for (const name of fs.readdirSync(root)) {
    if (name === ".git" || name === "node_modules") continue;
    fs.cpSync(path.join(root, name), path.join(dir, name), { recursive: true });
  }
  const modules = path.join(root, "node_modules");
  if (fs.existsSync(modules)) {
    fs.symlinkSync(modules, path.join(dir, "node_modules"));
  }
  return dir;
}

/**
 * @param {Array<{ path: string, index: number, from: string, to: string }>} selected
 * @param {string[]} roots
 * @param {Map<string, { colocated: string | null, tests: string[] }>} related
 */
async function scoreParallel(selected, roots, related) {
  let next = 0;
  let killed = 0;
  let survived = 0;
  /** @type {Record<string, { killed: number, survived: number, mutants: number }>} */
  const files = {};
  /** @type {Array<{ path: string, index: number, from: string, to: string }>} */
  const survivors = [];
  console.error(
    `mutation cpus ${os.availableParallelism()} workers ${roots.length} mutants ${selected.length}`,
  );
  /** @param {string} root */
  async function worker(root) {
    while (next < selected.length) {
      const index = next;
      next += 1;
      const mutant = selected[index];
      if (!mutant) continue;
      const row = files[mutant.path] ?? {
        killed: 0,
        survived: 0,
        mutants: 0,
      };
      files[mutant.path] = row;
      row.mutants += 1;
      if ((await scoreRelatedMutant(root, mutant, related)) === "survived") {
        survived += 1;
        row.survived += 1;
        survivors.push(mutant);
      } else {
        killed += 1;
        row.killed += 1;
      }
      const done = killed + survived;
      if (done % 25 === 0 || done === selected.length) {
        const rss = Math.round(process.memoryUsage().rss / 1048576);
        console.error(
          `mutation scored ${done}/${selected.length} rss ${rss}MiB`,
        );
      }
    }
  }
  await Promise.all(roots.map((root) => worker(root)));
  survivors.sort(
    (left, right) =>
      left.path.localeCompare(right.path) || left.index - right.index,
  );
  return { killed, survived, files, survivors };
}

/**
 * @param {number} killed
 * @param {number} survived
 * @param {number} planned
 * @param {Record<string, { killed: number, survived: number, mutants: number }>} [files]
 * @param {Array<{ path: string, index: number, from: string, to: string }>} [survivors]
 */
function reportOf(killed, survived, planned, files = {}, survivors = []) {
  const total = killed + survived;
  const score = total ? (100 * killed) / total : 100;
  return { killed, survived, total, score, planned, files, survivors };
}

/**
 * @param {{
 *   limit?: number,
 *   root?: string,
 *   paths?: string[],
 *   runTests?: (root: string) => boolean,
 * }} [options]
 */
export async function measureMutation(options = {}) {
  const root = options.root ?? repoRoot;
  const planned = planMutants(root);
  const scoped = options.paths
    ? planned.filter((mutant) => options.paths?.includes(mutant.path))
    : planned;
  const selected =
    typeof options.limit === "number" ? scoped.slice(0, options.limit) : scoped;
  if (options.runTests) {
    return scoreInjected(root, selected, planned.length, options.runTests);
  }
  return scoreDefault(root, selected, planned.length);
}

/**
 * @param {string} root
 * @param {Array<{ path: string, index: number, from: string, to: string }>} selected
 * @param {number} planned
 * @param {(root: string) => boolean} run
 */
function scoreInjected(root, selected, planned, run) {
  if (!run(root)) {
    throw new Error("mutation baseline tests failed");
  }
  let killed = 0;
  let survived = 0;
  /** @type {Record<string, { killed: number, survived: number, mutants: number }>} */
  const files = {};
  /** @type {Array<{ path: string, index: number, from: string, to: string }>} */
  const survivors = [];
  for (const mutant of selected) {
    const row = files[mutant.path] ?? { killed: 0, survived: 0, mutants: 0 };
    files[mutant.path] = row;
    row.mutants += 1;
    if (scoreMutant(root, mutant, run) === "survived") {
      survived += 1;
      row.survived += 1;
      survivors.push(mutant);
    } else {
      killed += 1;
      row.killed += 1;
    }
  }
  return reportOf(killed, survived, planned, files, survivors);
}

/**
 * @param {string} root
 * @param {Array<{ path: string, index: number, from: string, to: string }>} selected
 * @param {number} planned
 */
async function scoreDefault(root, selected, planned) {
  if (!runTests(root)) {
    throw new Error("mutation baseline tests failed");
  }
  const related = relatedTests(root);
  const workerCount = Math.max(
    1,
    Math.min(os.availableParallelism(), selected.length || 1),
  );
  const roots = Array.from({ length: workerCount }, () => copyWorkerRoot(root));
  try {
    const scored = await scoreParallel(selected, roots, related);
    return reportOf(
      scored.killed,
      scored.survived,
      planned,
      scored.files,
      scored.survivors,
    );
  } finally {
    for (const dir of roots) fs.rmSync(dir, { recursive: true, force: true });
  }
}
