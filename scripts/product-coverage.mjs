import fs from "node:fs";
import path from "node:path";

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
 * @param {string} text
 */
function isCloserLine(text) {
  const trimmed = text.trim();
  return /^[}\];,]+$/.test(trimmed) || trimmed.includes("satisfies");
}

/**
 * @param {string[]} lines
 * @param {{ start: { line: number, column: number }, end?: { line: number, column: number } }} loc
 */
function sliceOf(lines, loc) {
  const text = lines[loc.start.line - 1] ?? "";
  const end =
    loc.end && loc.end.line === loc.start.line ? loc.end.column : text.length;
  return text.slice(loc.start.column, end);
}

/**
 * @param {string[]} lines
 * @param {number} lastLineNo
 * @param {string} lastText
 * @param {{ line?: number, loc: { start: { line: number, column: number }, end?: { line: number, column: number } }, locations?: Array<{ start: { line: number, column: number }, end?: { line: number, column: number } }> }} branch
 */
export function isRemapArtifactBranch(lines, lastLineNo, lastText, branch) {
  const arm = branch.locations?.[0] ?? branch.loc;
  const line = arm.start.line;
  const text = lines[line - 1] ?? "";
  const slice = sliceOf(lines, arm);
  if (line === 1 && arm.start.column === 0) return true;
  const fn = text.match(
    /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)/,
  );
  if (fn && slice.startsWith(String(fn[1]))) return true;
  return line === lastLineNo && isCloserLine(lastText);
}

/**
 * @param {string[]} _lines
 * @param {number} lastLineNo
 * @param {string} lastText
 * @param {{ start: { line: number } }} statement
 */
export function isRemapArtifactStatement(
  _lines,
  lastLineNo,
  lastText,
  statement,
) {
  return statement.start.line === lastLineNo && isCloserLine(lastText);
}

/**
 * @param {string} filePath
 * @param {any} data
 * @param {string} repoRoot
 */
function countFile(filePath, data, repoRoot) {
  const source = fs.readFileSync(filePath, "utf8");
  const last = lastContentLine(source);
  const statements = countStatements(data, last);
  const branches = countBranches(data, last);
  const total = branches.total;
  return {
    ...statements,
    branchesCovered: branches.covered,
    branchesTotal: branches.total,
    file: {
      path: path.relative(repoRoot, filePath).split(path.sep).join("/"),
      covered: branches.covered,
      total,
      pct: total ? (100 * branches.covered) / total : 100,
    },
  };
}

/**
 * @param {any} data
 * @param {{ lines: string[], lineNo: number, text: string }} last
 */
function countStatements(data, last) {
  let statementsCovered = 0;
  let statementsTotal = 0;
  /** @type {Map<number, boolean>} */
  const lineHits = new Map();
  for (const [id, statement] of Object.entries(data.statementMap ?? {})) {
    if (
      isRemapArtifactStatement(last.lines, last.lineNo, last.text, statement)
    ) {
      continue;
    }
    const count = data.s?.[id] ?? 0;
    statementsTotal += 1;
    if (count > 0) statementsCovered += 1;
    markLineHit(lineHits, statement.start.line, count);
  }
  return {
    statementsCovered,
    statementsTotal,
    ...countLineHits(lineHits),
  };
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
 * @param {Map<number, boolean>} lineHits
 */
function countLineHits(lineHits) {
  let linesCovered = 0;
  let linesTotal = 0;
  for (const hit of lineHits.values()) {
    linesTotal += 1;
    if (hit) linesCovered += 1;
  }
  return { linesCovered, linesTotal };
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
 * @param {string} reportsDir
 * @param {string} repoRoot
 */
export function readProductCoverage(reportsDir, repoRoot) {
  const loaded = loadCoverageReports(reportsDir);
  const totals = emptyTotals();
  for (const [filePath, data] of Object.entries(loaded.final)) {
    addFileTotals(totals, countFile(filePath, data, repoRoot));
  }
  totals.files.sort((left, right) => left.path.localeCompare(right.path));
  return coverageReport(totals, loaded.summary);
}

/**
 * @param {string} reportsDir
 */
function loadCoverageReports(reportsDir) {
  const finalPath = path.join(reportsDir, "coverage-final.json");
  const summaryPath = path.join(reportsDir, "coverage-summary.json");
  if (!fs.existsSync(finalPath)) {
    throw new Error(`${finalPath} is missing`);
  }
  return {
    final: JSON.parse(fs.readFileSync(finalPath, "utf8")),
    summary: fs.existsSync(summaryPath)
      ? JSON.parse(fs.readFileSync(summaryPath, "utf8"))
      : null,
  };
}

function emptyTotals() {
  return {
    statementsCovered: 0,
    statementsTotal: 0,
    linesCovered: 0,
    linesTotal: 0,
    branchesCovered: 0,
    branchesTotal: 0,
    /** @type {Array<{ path: string, covered: number, total: number, pct: number }>} */
    files: [],
  };
}

/**
 * @param {ReturnType<typeof emptyTotals>} totals
 * @param {ReturnType<typeof countFile>} counted
 */
function addFileTotals(totals, counted) {
  totals.statementsCovered += counted.statementsCovered;
  totals.statementsTotal += counted.statementsTotal;
  totals.linesCovered += counted.linesCovered;
  totals.linesTotal += counted.linesTotal;
  totals.branchesCovered += counted.branchesCovered;
  totals.branchesTotal += counted.branchesTotal;
  totals.files.push(counted.file);
}

/**
 * @param {number} covered
 * @param {number} total
 */
function metric(covered, total) {
  return {
    covered,
    total,
    pct: total ? (100 * covered) / total : 100,
  };
}

/**
 * @param {ReturnType<typeof emptyTotals>} totals
 * @param {any} summary
 */
function coverageReport(totals, summary) {
  return {
    statements: metric(totals.statementsCovered, totals.statementsTotal),
    lines: metric(totals.linesCovered, totals.linesTotal),
    branches: metric(totals.branchesCovered, totals.branchesTotal),
    functions: summary?.total?.functions ?? null,
    files: totals.files,
    raw: summary?.total ?? null,
  };
}
