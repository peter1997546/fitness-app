import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { functionPercent, loadGates } from "./coverage-gates.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot =
  process.env["MEASURE_COVERAGE_ROOT"] || path.join(scriptDir, "..");

/**
 * @typedef {{ path: string, covered: number, total: number }} CoverageFile
 * @typedef {{
 *   covered: number,
 *   total: number,
 *   functions: number,
 *   files: CoverageFile[],
 * }} CoverageReport
 */

/**
 * @param {string} dir
 * @param {string[]} [acc]
 * @returns {string[]}
 */
function walkTs(dir, acc = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkTs(full, acc);
    else if (
      entry.name.endsWith(".ts") ||
      entry.name.endsWith(".tsx") ||
      entry.name.endsWith(".mjs")
    )
      acc.push(full);
  }
  return acc;
}

/** @param {string} filePath */
function relativePosix(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join("/");
}

/**
 * @param {string} rel
 * @param {{ exclude: string[] }} gates
 */
function excluded(rel, gates) {
  if (rel.endsWith(".test.ts") || rel.endsWith(".test.tsx")) return true;
  return gates.exclude.includes(rel);
}

/** @param {string} text */
function parseLcov(text) {
  /** @type {CoverageFile[]} */
  const files = [];
  /** @type {CoverageFile | null} */
  let current = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("SF:")) {
      current = { path: line.slice(3), covered: 0, total: 0 };
    } else if (current && line.startsWith("FNH:")) {
      current.covered = Number(line.slice(4));
    } else if (current && line.startsWith("FNF:")) {
      current.total = Number(line.slice(4));
    } else if (line === "end_of_record" && current) {
      files.push(current);
      current = null;
    }
  }
  return files;
}

/** @param {NodeJS.ProcessEnv} [extra] */
function coverageEnv(extra = {}) {
  const env = /** @type {NodeJS.ProcessEnv} */ ({ ...process.env, ...extra });
  delete env["NODE_TEST_CONTEXT"];
  env["NODE_V8_COVERAGE"] = fs.mkdtempSync(
    path.join(os.tmpdir(), "unit-coverage-v8-"),
  );
  return env;
}

/**
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} [env]
 */
function runCoverage(args, env = {}) {
  const lcovPath = path.join(
    os.tmpdir(),
    `coverage-${process.pid}-${Date.now()}.lcov`,
  );
  const isolated = coverageEnv(env);
  const v8Directory = isolated["NODE_V8_COVERAGE"];
  try {
    const result = spawnSync(
      process.execPath,
      [
        "--experimental-test-coverage",
        "--test-reporter=lcov",
        `--test-reporter-destination=${lcovPath}`,
        ...args,
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: isolated,
      },
    );
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    if (result.status !== 0) {
      throw new Error(output.trim() || `coverage run exited ${result.status}`);
    }
    if (!fs.existsSync(lcovPath)) {
      throw new Error("coverage run wrote no lcov report");
    }
    return parseLcov(fs.readFileSync(lcovPath, "utf8"));
  } finally {
    fs.rmSync(lcovPath, { force: true });
    fs.rmSync(String(v8Directory), { recursive: true, force: true });
  }
}

function testFiles() {
  return [
    ...fs.globSync("src/**/*.test.ts", { cwd: repoRoot }),
    ...fs.globSync("src/**/*.test.tsx", { cwd: repoRoot }),
  ].sort();
}

/** @param {string} rel */
function loadFileFunctions(rel) {
  const files = runCoverage(
    [
      "--import",
      "./scripts/unit/register.mjs",
      "--import",
      "tsx",
      "--test",
      "scripts/coverage-load-file.mjs",
    ],
    {
      COVERAGE_LOAD_FILE: pathToFileURL(path.join(repoRoot, rel)).href,
    },
  );
  const match = files.find(
    (file) => file.path === rel || file.path.endsWith(`/${rel}`),
  );
  if (!match || match.total <= 0) {
    throw new Error(`${rel} produced no function coverage`);
  }
  return match.total;
}

/**
 * @param {{ exclude: string[] }} [gates]
 * @returns {CoverageReport}
 */
export function measureCoverage(gates = loadGates()) {
  const tests = testFiles();
  if (!tests.length) {
    throw new Error("no unit test files");
  }
  const measured = runCoverage([
    "--test-coverage-exclude=**/*.test.ts",
    "--test-coverage-exclude=**/*.test.tsx",
    "--import",
    "./scripts/unit/register.mjs",
    "--import",
    "tsx",
    "--test",
    ...tests,
  ]);
  /** @type {Map<string, CoverageFile>} */
  const byPath = new Map();
  for (const file of measured) {
    const rel = file.path.replace(/\\/g, "/");
    if (
      !rel.startsWith("src/") ||
      rel.endsWith(".test.ts") ||
      rel.endsWith(".test.tsx")
    )
      continue;
    byPath.set(rel, { path: rel, covered: file.covered, total: file.total });
  }

  const included = walkTs(path.join(repoRoot, "src"))
    .map(relativePosix)
    .filter((rel) => !excluded(rel, gates))
    .sort();

  /** @type {CoverageFile[]} */
  const files = [];
  for (const rel of included) {
    const hit = byPath.get(rel);
    if (hit) {
      files.push(hit);
      continue;
    }
    files.push({ path: rel, covered: 0, total: loadFileFunctions(rel) });
  }

  const covered = files.reduce((sum, file) => sum + file.covered, 0);
  const total = files.reduce((sum, file) => sum + file.total, 0);
  const functions = functionPercent(covered, total);
  if (functions === null) {
    throw new Error("function coverage is unmeasured");
  }
  return { covered, total, functions, files };
}
