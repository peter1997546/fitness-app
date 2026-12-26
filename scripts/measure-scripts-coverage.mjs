import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.join(scriptDir, "..");
const c8Bin = path.join(repoRoot, "node_modules", "c8", "bin", "c8.js");

export const defaultInclude = [
  "scripts/**/*.mjs",
  "scripts/**/*.js",
  "plugins/**/*.js",
];
export const defaultExclude = ["**/*.test.mjs", "scripts/fixtures/**"];
export const requiredMeasuredFiles = ["scripts/measure-uiux.mjs"];

function coverageEnv() {
  const env = { ...process.env };
  delete env["NODE_TEST_CONTEXT"];
  delete env["NODE_V8_COVERAGE"];
  return env;
}

/**
 * @param {unknown} covered
 * @param {unknown} total
 * @returns {number | null}
 */
export function coveragePercent(covered, total) {
  if (typeof covered !== "number" || typeof total !== "number" || total <= 0) {
    return null;
  }
  return (100 * covered) / total;
}

/**
 * @param {string} root
 * @param {string} filePath
 */
function relativePosix(root, filePath) {
  const rel = path.isAbsolute(filePath)
    ? path.relative(root, filePath)
    : filePath;
  return rel.split(path.sep).join("/");
}

/** @param {{ covered?: number, total?: number } | null | undefined} block */
function metricTotals(block) {
  const totals = block ?? {};
  return {
    covered: typeof totals.covered === "number" ? totals.covered : 0,
    total: typeof totals.total === "number" ? totals.total : 0,
  };
}

/**
 * @param {Record<string, { lines?: { covered?: number, total?: number }, branches?: { covered?: number, total?: number }, functions?: { covered?: number, total?: number } }>} parsed
 * @param {string} root
 */
function filesFromSummary(parsed, root) {
  const files = [];
  for (const [filePath, data] of Object.entries(parsed)) {
    if (filePath === "total") continue;
    const entry = data ?? {};
    files.push({
      path: relativePosix(root, filePath),
      lines: metricTotals(entry.lines),
      branches: metricTotals(entry.branches),
      functions: metricTotals(entry.functions),
    });
  }
  files.sort((left, right) => left.path.localeCompare(right.path));
  return files;
}

/**
 * @param {Record<string, { covered?: number, total?: number } | undefined>} total
 * @param {string} metric
 */
function percentFromTotal(total, metric) {
  const block = total?.[metric] ?? {};
  return coveragePercent(block.covered, block.total);
}

/**
 * @param {number | null} lines
 * @param {number | null} branches
 * @param {number | null} functions
 * @returns {{ lines: number, branches: number, functions: number }}
 */
function requireMeasured(lines, branches, functions) {
  if (lines === null || branches === null || functions === null) {
    throw new Error("scripts coverage is unmeasured");
  }
  return { lines, branches, functions };
}

/**
 * @param {string} summaryPath
 * @param {string} [root]
 */
export function readSummary(summaryPath, root = repoRoot) {
  const parsed = JSON.parse(fs.readFileSync(summaryPath, "utf8"));
  const total = parsed.total ?? {};
  const measured = requireMeasured(
    percentFromTotal(total, "lines"),
    percentFromTotal(total, "branches"),
    percentFromTotal(total, "functions"),
  );
  return {
    lines: measured.lines,
    branches: measured.branches,
    functions: measured.functions,
    covered: {
      lines: metricTotals(total.lines).covered,
      branches: metricTotals(total.branches).covered,
      functions: metricTotals(total.functions).covered,
    },
    total: {
      lines: metricTotals(total.lines).total,
      branches: metricTotals(total.branches).total,
      functions: metricTotals(total.functions).total,
    },
    files: filesFromSummary(parsed, root),
  };
}

/**
 * @param {{
 *   tempDirectory: string,
 *   reportsDir: string,
 *   include: string[],
 *   exclude: string[],
 *   command: string,
 *   args: string[],
 * }} input
 */
function c8Args({
  tempDirectory,
  reportsDir,
  include,
  exclude,
  command,
  args,
}) {
  return [
    c8Bin,
    "--temp-directory",
    tempDirectory,
    "--all",
    ...include.flatMap((pattern) => ["--include", pattern]),
    ...exclude.flatMap((pattern) => ["--exclude", pattern]),
    "--reporter=json-summary",
    `--reports-dir=${reportsDir}`,
    command,
    ...args,
  ];
}

function assertC8Present() {
  if (!fs.existsSync(c8Bin)) {
    throw new Error(`Missing ${c8Bin}. Run npm ci`);
  }
}

/**
 * @param {{
 *   cwd: string,
 *   tempDirectory: string,
 *   reportsDir: string,
 *   include: string[],
 *   exclude: string[],
 *   command: string,
 *   args: string[],
 * }} options
 */
function runMeasuredC8(options) {
  const result = spawnSync(process.execPath, c8Args(options), {
    cwd: options.cwd,
    encoding: "utf8",
    env: coverageEnv(),
  });
  if (result.status !== 0) {
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    throw new Error(
      output.trim() || `scripts coverage run exited ${result.status}`,
    );
  }
}

/**
 * @param {string} reportsDir
 * @param {string} cwd
 */
function readMeasuredSummary(reportsDir, cwd) {
  const summaryPath = path.join(reportsDir, "coverage-summary.json");
  if (!fs.existsSync(summaryPath)) {
    throw new Error("scripts coverage run wrote no coverage-summary.json");
  }
  return readSummary(summaryPath, cwd);
}

export function measureScriptsCoverage({
  cwd = repoRoot,
  command = "npm",
  args = ["test"],
  include = defaultInclude,
  exclude = defaultExclude,
} = {}) {
  assertC8Present();
  const reportsDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "scripts-coverage-"),
  );
  const tempDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "scripts-coverage-v8-"),
  );
  try {
    runMeasuredC8({
      cwd,
      tempDirectory,
      reportsDir,
      include,
      exclude,
      command,
      args,
    });
    return readMeasuredSummary(reportsDir, cwd);
  } finally {
    fs.rmSync(reportsDir, { recursive: true, force: true });
    fs.rmSync(tempDirectory, { recursive: true, force: true });
  }
}

/**
 * @param {{ files: Array<{ path: string }> }} report
 * @param {string[]} [required]
 */
export function missingRequiredFiles(report, required = requiredMeasuredFiles) {
  const present = new Set(report.files.map((file) => file.path));
  return required.filter((file) => !present.has(file));
}
