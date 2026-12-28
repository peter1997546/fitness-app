import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { coverageMeasureGroups } from "./coverage-scripts.mjs";
import {
  isRemapArtifactBranch,
  isRemapArtifactStatement,
} from "./product-coverage.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.join(scriptDir, "..");
/** @returns {string} */
function c8Executable() {
  return (
    process.env["SCRIPTS_COVERAGE_C8"] ||
    path.join(repoRoot, "node_modules", "c8", "bin", "c8.js")
  );
}

export const defaultInclude = [
  "scripts/**/*.mjs",
  "scripts/**/*.js",
  "plugins/**/*.js",
  "scripts/unit/*.ts",
  ".cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs",
  ".cursor/skills/verify-training-save/scripts/check.ts",
  ".cursor/skills/verify-training-save/scripts/react-mock.mjs",
  ".cursor/skills/verify-training-save/scripts/react-native-mock.mjs",
  ".cursor/skills/verify-training-save/scripts/storage-mock.mjs",
];
export const defaultExclude = [
  "**/*.test.mjs",
  "scripts/fixtures/**",
  "**/*.d.ts",
  "**/*import.meta*",
];
export const requiredMeasuredFiles = [
  "scripts/measure-uiux.mjs",
  "scripts/unit/host-renderer.ts",
  "scripts/unit/render.ts",
  "scripts/unit/seed.ts",
  ".cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs",
  ".cursor/skills/verify-training-save/scripts/check.ts",
  ".cursor/skills/verify-training-save/scripts/react-mock.mjs",
  ".cursor/skills/verify-training-save/scripts/react-native-mock.mjs",
  ".cursor/skills/verify-training-save/scripts/storage-mock.mjs",
];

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
 * @param {string} text
 */
function lastContentLine(text) {
  const lines = text.split("\n");
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index];
    if (line !== undefined && line.trim() !== "") {
      return { lines, lineNo: index + 1, text: line };
    }
  }
  return { lines, lineNo: 0, text: "" };
}

/**
 * @param {Map<number, boolean>} lineHits
 * @param {number} line
 * @param {number} count
 */
function markLineHit(lineHits, line, count) {
  const previous = lineHits.get(line) ?? false;
  lineHits.set(line, previous || count > 0);
}

/**
 * @param {any} data
 * @param {{ lines: string[], lineNo: number, text: string }} last
 */
function countLines(data, last) {
  /** @type {Map<number, boolean>} */
  const lineHits = new Map();
  for (const [id, statement] of Object.entries(data.statementMap ?? {})) {
    if (
      isRemapArtifactStatement(last.lines, last.lineNo, last.text, statement)
    ) {
      continue;
    }
    markLineHit(lineHits, statement.start.line, data.s?.[id] ?? 0);
  }
  let covered = 0;
  for (const hit of lineHits.values()) {
    if (hit) covered += 1;
  }
  return { covered, total: lineHits.size };
}

/**
 * @param {any} data
 * @param {{ lines: string[], lineNo: number, text: string }} last
 */
function countBranches(data, last) {
  let covered = 0;
  let total = 0;
  for (const [id, branch] of Object.entries(data.branchMap ?? {})) {
    if (isRemapArtifactBranch(last.lines, last.lineNo, last.text, branch)) {
      continue;
    }
    const counts = data.b?.[id] ?? [];
    for (const count of counts) {
      total += 1;
      if (count > 0) covered += 1;
    }
  }
  return { covered, total };
}

/**
 * @param {string[]} lines
 * @param {{ name?: string, loc?: { start?: { line?: number } } }} fn
 */
function isRemapArtifactFunction(lines, fn) {
  const line = fn.loc?.start?.line ?? 0;
  if (line !== 1) return false;
  const text = String(lines[0]);
  const name = fn.name ?? "";
  return !name || !text.includes(name);
}

/**
 * @param {any} data
 * @param {string[]} lines
 */
function countFunctions(data, lines) {
  let covered = 0;
  let total = 0;
  for (const [id, fn] of Object.entries(data.fnMap ?? {})) {
    if (isRemapArtifactFunction(lines, fn)) continue;
    total += 1;
    if ((data.f?.[id] ?? 0) > 0) covered += 1;
  }
  return { covered, total };
}

/**
 * @param {string} filePath
 * @param {any} data
 * @param {string} root
 */
function fileFromFinal(filePath, data, root) {
  const source = fs.existsSync(filePath)
    ? fs.readFileSync(filePath, "utf8")
    : "";
  const last = lastContentLine(source);
  return {
    path: relativePosix(root, filePath),
    lines: countLines(data, last),
    branches: countBranches(data, last),
    functions: countFunctions(data, last.lines),
  };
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
    c8Executable(),
    "--temp-directory",
    tempDirectory,
    "--all",
    ...include.flatMap((pattern) => ["--include", pattern]),
    ...exclude.flatMap((pattern) => ["--exclude", pattern]),
    "--reporter=json",
    "--reporter=json-summary",
    `--reports-dir=${reportsDir}`,
    command,
    ...args,
  ];
}

function assertC8Present() {
  const c8Bin = c8Executable();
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
    const output = `${result.stdout || ""}${result.stderr || ""}`;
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
  const finalPath = path.join(reportsDir, "coverage-final.json");
  if (!fs.existsSync(finalPath)) {
    throw new Error("scripts coverage run wrote no coverage-final.json");
  }
  return readFinal(finalPath, cwd);
}

/**
 * @param {string} finalPath
 * @param {string} [root]
 */
export function readFinal(finalPath, root = repoRoot) {
  const parsed = JSON.parse(fs.readFileSync(finalPath, "utf8"));
  const files = [];
  const totals = {
    lines: { covered: 0, total: 0 },
    branches: { covered: 0, total: 0 },
    functions: { covered: 0, total: 0 },
  };
  for (const [filePath, data] of Object.entries(parsed)) {
    if (filePath.includes("import.meta")) continue;
    const file = fileFromFinal(filePath, data ?? {}, root);
    files.push(file);
    totals.lines.covered += file.lines.covered;
    totals.lines.total += file.lines.total;
    totals.branches.covered += file.branches.covered;
    totals.branches.total += file.branches.total;
    totals.functions.covered += file.functions.covered;
    totals.functions.total += file.functions.total;
  }
  files.sort((left, right) => left.path.localeCompare(right.path));
  const measured = requireMeasured(
    coveragePercent(totals.lines.covered, totals.lines.total),
    coveragePercent(totals.branches.covered, totals.branches.total),
    coveragePercent(totals.functions.covered, totals.functions.total),
  );
  return {
    lines: measured.lines,
    branches: measured.branches,
    functions: measured.functions,
    covered: {
      lines: totals.lines.covered,
      branches: totals.branches.covered,
      functions: totals.functions.covered,
    },
    total: {
      lines: totals.lines.total,
      branches: totals.branches.total,
      functions: totals.functions.total,
    },
    files,
  };
}

/**
 * @param {any} data
 */
function statementStarts(data) {
  return Object.values(data?.statementMap ?? {})
    .map((statement) => `${statement.start?.line}:${statement.start?.column}`)
    .join(",");
}

/**
 * @param {any} left
 * @param {any} right
 */
function compatibleCoverage(left, right) {
  return (
    statementStarts(left) === statementStarts(right) &&
    mapIds(left?.branchMap) === mapIds(right?.branchMap) &&
    mapIds(left?.fnMap) === mapIds(right?.fnMap)
  );
}

/**
 * @param {Record<string, unknown> | undefined} map
 */
function mapIds(map) {
  return Object.keys(map ?? {})
    .sort()
    .join(",");
}

/**
 * @param {Record<string, number> | undefined} left
 * @param {Record<string, number> | undefined} right
 */
function maxCounts(left, right) {
  /** @type {Record<string, number>} */
  const merged = { ...(left ?? {}) };
  for (const [id, count] of Object.entries(right ?? {})) {
    merged[id] = Math.max(merged[id] ?? 0, count);
  }
  return merged;
}

/**
 * @param {Record<string, number[]> | undefined} left
 * @param {Record<string, number[]> | undefined} right
 */
function maxBranchCounts(left, right) {
  /** @type {Record<string, number[]>} */
  const merged = { ...(left ?? {}) };
  for (const [id, counts] of Object.entries(right ?? {})) {
    const previous = merged[id] ?? [];
    merged[id] = counts.map((count, index) =>
      Math.max(previous[index] ?? 0, count),
    );
  }
  return merged;
}

/**
 * @param {any} data
 */
function coveredStatements(data) {
  return Object.values(data?.s ?? {}).filter((count) => count > 0).length;
}

/**
 * @param {{ start?: { line?: number, column?: number }, end?: { line?: number, column?: number } } | undefined} loc
 */
function locKey(loc) {
  return `${loc?.start?.line}:${loc?.start?.column}:${loc?.end?.line}:${loc?.end?.column}`;
}

/**
 * @param {Record<string, any>} leftMap
 * @param {Record<string, number> | undefined} leftHits
 * @param {Record<string, any>} rightMap
 * @param {Record<string, number> | undefined} rightHits
 * @param {(entry: any) => string} keyOf
 */
function mergeCountMap(leftMap, leftHits, rightMap, rightHits, keyOf) {
  /** @type {Map<string, { entry: any, hits: number }>} */
  const merged = new Map();
  addCountEntries(merged, leftMap, leftHits, keyOf);
  addCountEntries(merged, rightMap, rightHits, keyOf);
  return indexCountMap(merged);
}

/**
 * @param {Map<string, { entry: any, hits: number }>} merged
 * @param {Record<string, any> | undefined} map
 * @param {Record<string, number> | undefined} hits
 * @param {(entry: any) => string} keyOf
 */
function addCountEntries(merged, map, hits, keyOf) {
  for (const [id, entry] of Object.entries(map ?? {})) {
    const key = keyOf(entry);
    const previous = merged.get(key);
    merged.set(key, {
      entry: previous ? previous.entry : entry,
      hits: Math.max(previous ? previous.hits : 0, hits?.[id] ?? 0),
    });
  }
}

/**
 * @param {Map<string, { entry: any, hits: number }>} merged
 */
function indexCountMap(merged) {
  /** @type {Record<string, any>} */
  const map = {};
  /** @type {Record<string, number>} */
  const hits = {};
  let index = 0;
  for (const row of merged.values()) {
    map[index] = row.entry;
    hits[index] = row.hits;
    index += 1;
  }
  return { map, hits };
}

/**
 * @param {any} current
 * @param {any} next
 */
function mergeLocatedCoverage(current, next) {
  const statements = mergeCountMap(
    current.statementMap,
    current.s,
    next.statementMap,
    next.s,
    (statement) => locKey(statement),
  );
  const functions = mergeCountMap(
    current.fnMap,
    current.f,
    next.fnMap,
    next.f,
    (fn) => `${fn.name}:${locKey(fn.loc ?? fn.decl)}`,
  );
  const branches = mergeBranchMaps(current, next);
  return {
    ...current,
    statementMap: statements.map,
    s: statements.hits,
    fnMap: functions.map,
    f: functions.hits,
    branchMap: branches.map,
    b: branches.hits,
  };
}

/**
 * @param {any} branch
 */
function branchKey(branch) {
  return `${branch.type}:${locKey(branch.loc)}:${(branch.locations ?? []).map(locKey).join("|")}`;
}

/**
 * @param {number[]} left
 * @param {number[]} right
 */
function maxHits(left, right) {
  const length = Math.max(left.length, right.length);
  return Array.from({ length }, (_, hit) =>
    Math.max(left[hit] ?? 0, right[hit] ?? 0),
  );
}

/**
 * @param {any} current
 * @param {any} next
 */
function mergeBranchMaps(current, next) {
  /** @type {Map<string, { entry: any, hits: number[] }>} */
  const branches = new Map();
  addBranchEntries(branches, current.branchMap, current.b);
  addBranchEntries(branches, next.branchMap, next.b);
  return indexBranchMap(branches);
}

/**
 * @param {Map<string, { entry: any, hits: number[] }>} branches
 * @param {Record<string, any> | undefined} branchMap
 * @param {Record<string, number[]> | undefined} hits
 */
function addBranchEntries(branches, branchMap, hits) {
  for (const [id, entry] of Object.entries(branchMap ?? {})) {
    const key = branchKey(entry);
    const previous = branches.get(key);
    branches.set(key, {
      entry: previous ? previous.entry : entry,
      hits: maxHits(previous ? previous.hits : [], hits?.[id] ?? []),
    });
  }
}

/**
 * @param {Map<string, { entry: any, hits: number[] }>} branches
 */
function indexBranchMap(branches) {
  /** @type {Record<string, any>} */
  const map = {};
  /** @type {Record<string, number[]>} */
  const hits = {};
  let index = 0;
  for (const row of branches.values()) {
    map[index] = row.entry;
    hits[index] = row.hits;
    index += 1;
  }
  return { map, hits };
}

/**
 * @param {any} current
 * @param {any} next
 */
export function mergeFileCoverage(current, next, filePath = "") {
  if (!current) return next;
  if (compatibleCoverage(current, next)) {
    return {
      ...current,
      s: maxCounts(current.s, next.s),
      b: maxBranchCounts(current.b, next.b),
      f: maxCounts(current.f, next.f),
    };
  }
  if (filePath.includes("/unit/mocks/") && coveredStatements(current) > 0) {
    return current;
  }
  if (statementStarts(current) === statementStarts(next)) {
    return mergeLocatedCoverage(current, next);
  }
  if (coveredStatements(current) > 0) return current;
  return coveredStatements(next) > coveredStatements(current) ? next : current;
}

/**
 * @param {Array<Record<string, any>>} reports
 */
export function mergeCoverageFinal(reports) {
  /** @type {Record<string, any>} */
  const merged = {};
  for (const report of reports) {
    for (const [filePath, data] of Object.entries(report)) {
      merged[filePath] = mergeFileCoverage(merged[filePath], data, filePath);
    }
  }
  return merged;
}

/**
 * @param {string} command
 * @param {string[]} args
 */
function usesCoverageSteps(command, args) {
  return (
    command === "npm" &&
    args.length === 2 &&
    args[0] === "run" &&
    args[1] === "coverage:scripts"
  );
}

/**
 * @param {{
 *   cwd: string,
 *   include: string[],
 *   exclude: string[],
 * }} options
 */
function measureCoverageSteps(options) {
  const reports = [];
  const runner = path.join(scriptDir, "coverage-scripts.mjs");
  for (const group of coverageMeasureGroups) {
    const reportsDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "scripts-coverage-step-"),
    );
    const tempDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), "scripts-coverage-step-v8-"),
    );
    try {
      runMeasuredC8({
        cwd: options.cwd,
        tempDirectory,
        reportsDir,
        include: options.include,
        exclude: options.exclude,
        command: process.execPath,
        args: [runner, "--group", JSON.stringify(group)],
      });
      const finalPath = path.join(reportsDir, "coverage-final.json");
      if (!fs.existsSync(finalPath)) {
        throw new Error("scripts coverage run wrote no coverage-final.json");
      }
      reports.push(JSON.parse(fs.readFileSync(finalPath, "utf8")));
    } finally {
      fs.rmSync(reportsDir, { recursive: true, force: true });
      fs.rmSync(tempDirectory, { recursive: true, force: true });
    }
  }
  const mergedDir = fs.mkdtempSync(
    path.join(os.tmpdir(), "scripts-coverage-merged-"),
  );
  try {
    const finalPath = path.join(mergedDir, "coverage-final.json");
    fs.writeFileSync(finalPath, JSON.stringify(mergeCoverageFinal(reports)));
    return readFinal(finalPath, options.cwd);
  } finally {
    fs.rmSync(mergedDir, { recursive: true, force: true });
  }
}

export function measureScriptsCoverage({
  cwd = repoRoot,
  command = "npm",
  args = ["run", "coverage:scripts"],
  include = defaultInclude,
  exclude = defaultExclude,
} = {}) {
  assertC8Present();
  if (usesCoverageSteps(command, args)) {
    return measureCoverageSteps({ cwd, include, exclude });
  }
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
