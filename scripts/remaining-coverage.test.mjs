import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  evaluateGates as evaluateUiuxGates,
  loadGates as loadUiuxGates,
} from "./uiux-gates.mjs";
import { loadGates as loadLineGates } from "./line-coverage-gates.mjs";
import { loadBaseline as loadBranchBaseline } from "./branch-coverage-gates.mjs";
import {
  coveragePercent,
  measureScriptsCoverage,
  readFinal,
  readSummary,
} from "./measure-scripts-coverage.mjs";
import { readProductCoverage } from "./product-coverage.mjs";
import { measureComplexity, measureSource } from "./measure-complexity.mjs";
import { lintUiTokens } from "./check-ui-tokens.mjs";
import { lintSafeAreaImports } from "./check-ui-screen.mjs";
import { main as mutationMain } from "./check-mutation.mjs";
import { main as planMutationMain } from "./plan-mutation.mjs";
import { mergeMutationReport, planMutation } from "./mutation-plan.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * @param {string} script
 * @param {string[]} [args]
 * @param {NodeJS.ProcessEnv} [extra]
 */
function runNode(script, args = [], extra = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, ...extra },
  });
}

/**
 * @param {string} name
 * @param {unknown} value
 */
function writeTempJson(name, value) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "remain-"));
  const file = path.join(dir, name);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  return { dir, file };
}

test("gate helpers reject missing objects and skip unused uiux directions", () => {
  const missing = writeTempJson("line.json", null);
  assert.throws(() => loadLineGates(missing.file), /missing/);
  const baseline = writeTempJson("branch.json", null);
  assert.throws(() => loadBranchBaseline(baseline.file), /missing/);
  fs.rmSync(missing.dir, { recursive: true, force: true });
  fs.rmSync(baseline.dir, { recursive: true, force: true });

  const gates = loadUiuxGates();
  const skipped = {
    ...gates,
    dimensions: {
      ...gates.dimensions,
      textContrast: { direction: "skip", bound: 0, maxDrop: 0 },
      density: { direction: "sideways", bound: 0, maxDrop: 0 },
    },
  };
  const report = {
    dimensions: [
      { id: "textContrast", value: 1 },
      { id: "density", value: 1 },
    ],
  };
  const failures = evaluateUiuxGates({
    report,
    previous: { dimensions: [{ id: "density", value: "nope" }] },
    gates: skipped,
  });
  assert.match(failures.join("\n"), /unmeasured|cannot compare/);
  assert.deepEqual(
    evaluateUiuxGates({
      report: { dimensions: [] },
      previous: null,
      gates,
    }).length > 0,
    true,
  );
});

test("scripts coverage readers handle empty maps, summaries, and missing files", () => {
  assert.equal(coveragePercent("1", 2), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scripts-read-"));
  try {
    const missingSource = path.join(dir, "gone.mjs");
    fs.writeFileSync(
      missingSource,
      "export function kept() {\n  return 1;\n}\n",
    );
    const finalPath = path.join(dir, "coverage-final.json");
    fs.writeFileSync(
      finalPath,
      JSON.stringify({
        [missingSource]: {
          statementMap: {
            0: { start: { line: 1, column: 0 }, end: { line: 1, column: 1 } },
          },
          s: { 0: 1 },
          branchMap: {
            0: {
              loc: { start: { line: 2 } },
              locations: [{ start: { line: 2 } }, { start: { line: 2 } }],
            },
          },
          b: { 0: [1, 0] },
          fnMap: {
            0: { name: "", loc: { start: { line: 1 } } },
            1: { name: "kept", loc: { start: { line: 2 } } },
          },
          f: { 0: 0, 1: 1 },
        },
        empty: null,
      }),
    );
    const report = readFinal(finalPath, dir);
    assert.equal(report.files.length, 2);
    const summaryPath = path.join(dir, "coverage-summary.json");
    fs.writeFileSync(
      summaryPath,
      JSON.stringify({
        total: {
          lines: { covered: 1, total: 2 },
          branches: { covered: 1, total: 2 },
          functions: { covered: 1, total: 2 },
        },
        [path.join(dir, "a.mjs")]: {
          lines: { covered: 1, total: 1 },
        },
        skip: null,
      }),
    );
    const summary = readSummary(summaryPath, dir);
    assert.equal(summary.lines, 50);
    fs.writeFileSync(
      path.join(dir, "bad-summary.json"),
      JSON.stringify({ total: { lines: { covered: 0, total: 0 } } }),
    );
    assert.throws(
      () => readSummary(path.join(dir, "bad-summary.json"), dir),
      /unmeasured/,
    );
    fs.writeFileSync(path.join(dir, "empty.mjs"), "\n\n");
    const emptyFinal = path.join(dir, "empty-final.json");
    fs.writeFileSync(
      emptyFinal,
      JSON.stringify({
        [path.join(dir, "empty.mjs")]: {},
      }),
    );
    assert.throws(() => readFinal(emptyFinal, dir), /unmeasured/);
    assert.throws(
      () =>
        measureScriptsCoverage({
          cwd: dir,
          command: process.execPath,
          args: ["-e", "process.exit(0)"],
          include: ["missing-only.mjs"],
          exclude: [],
        }),
      /unmeasured|wrote no coverage-final|scripts coverage/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("product coverage reads a summary and rejects a missing final report", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "product-remain-"));
  try {
    assert.throws(() => readProductCoverage(dir, dir), /missing/);
    const filePath = path.join(dir, "sample.ts");
    fs.writeFileSync(filePath, "export const n = 1;\n");
    fs.writeFileSync(
      path.join(dir, "coverage-final.json"),
      JSON.stringify({
        [filePath]: {
          statementMap: {
            0: { start: { line: 1, column: 0 }, end: { line: 1, column: 18 } },
          },
          s: { 0: 1 },
          branchMap: {},
          b: {},
        },
      }),
    );
    fs.writeFileSync(
      path.join(dir, "coverage-summary.json"),
      JSON.stringify({
        total: {
          functions: { covered: 1, total: 1, pct: 100 },
        },
      }),
    );
    const report = readProductCoverage(dir, dir);
    assert.equal(report.functions?.pct, 100);
    assert.equal(report.raw?.functions.pct, 100);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("line, branch, unit, and function checkers honor fixture reports", () => {
  const line = writeTempJson("line.json", { covered: 10, total: 10 });
  const lineBase = path.join(line.dir, "baseline.json");
  const linePass = runNode("scripts/check-line-coverage.mjs", [], {
    LINE_COVERAGE_REPORT: line.file,
    LINE_COVERAGE_BASELINE: lineBase,
  });
  assert.notEqual(linePass.status, 0);
  const lineWrite = runNode(
    "scripts/check-line-coverage.mjs",
    ["--write-baseline"],
    {
      LINE_COVERAGE_REPORT: line.file,
      LINE_COVERAGE_BASELINE: lineBase,
    },
  );
  assert.equal(lineWrite.status, 0, lineWrite.stderr);
  const lineOk = runNode("scripts/check-line-coverage.mjs", [], {
    LINE_COVERAGE_REPORT: line.file,
    LINE_COVERAGE_BASELINE: lineBase,
  });
  assert.equal(lineOk.status, 0, lineOk.stderr);
  const lineDrop = writeTempJson("drop.json", { covered: 1, total: 10 });
  const lineFail = runNode("scripts/check-line-coverage.mjs", [], {
    LINE_COVERAGE_REPORT: lineDrop.file,
    LINE_COVERAGE_BASELINE: lineBase,
  });
  assert.notEqual(lineFail.status, 0);
  const lineUnmeasured = writeTempJson("zero.json", { covered: 0, total: 0 });
  const lineZero = runNode("scripts/check-line-coverage.mjs", [], {
    LINE_COVERAGE_REPORT: lineUnmeasured.file,
    LINE_COVERAGE_BASELINE: lineBase,
  });
  assert.notEqual(lineZero.status, 0);
  const missingC8 = runNode("scripts/check-line-coverage.mjs", [], {
    LINE_COVERAGE_C8: path.join(line.dir, "no-c8.js"),
    LINE_COVERAGE_BASELINE: lineBase,
  });
  assert.notEqual(missingC8.status, 0);
  assert.match(`${missingC8.stdout}${missingC8.stderr}`, /Missing/);

  const branch = writeTempJson("branch.json", { covered: 10, total: 10 });
  const branchBase = path.join(branch.dir, "baseline.json");
  const branchWrite = runNode(
    "scripts/check-branch-coverage.mjs",
    ["--write-baseline"],
    {
      BRANCH_COVERAGE_REPORT: branch.file,
      BRANCH_COVERAGE_BASELINE: branchBase,
    },
  );
  assert.equal(branchWrite.status, 0, branchWrite.stderr);
  const branchOk = runNode("scripts/check-branch-coverage.mjs", [], {
    BRANCH_COVERAGE_REPORT: branch.file,
    BRANCH_COVERAGE_BASELINE: branchBase,
  });
  assert.equal(branchOk.status, 0, branchOk.stderr);
  const branchDrop = writeTempJson("bdrop.json", { covered: 1, total: 10 });
  assert.notEqual(
    runNode("scripts/check-branch-coverage.mjs", [], {
      BRANCH_COVERAGE_REPORT: branchDrop.file,
      BRANCH_COVERAGE_BASELINE: branchBase,
    }).status,
    0,
  );
  const branchZero = writeTempJson("bzero.json", { covered: 0, total: 0 });
  assert.notEqual(
    runNode("scripts/check-branch-coverage.mjs", [], {
      BRANCH_COVERAGE_REPORT: branchZero.file,
      BRANCH_COVERAGE_BASELINE: branchBase,
    }).status,
    0,
  );
  const branchMissing = runNode("scripts/check-branch-coverage.mjs", [], {
    BRANCH_COVERAGE_C8: path.join(branch.dir, "no-c8.js"),
    BRANCH_COVERAGE_BASELINE: branchBase,
  });
  assert.notEqual(branchMissing.status, 0);
  const branchNoBase = runNode("scripts/check-branch-coverage.mjs", [], {
    BRANCH_COVERAGE_REPORT: branch.file,
    BRANCH_COVERAGE_BASELINE: path.join(branch.dir, "absent.json"),
  });
  assert.notEqual(branchNoBase.status, 0);

  const unitOk = {
    lines: { pct: 100 },
    statements: { pct: 100 },
    branches: { pct: 100 },
    functions: { pct: 100 },
    files: [{ path: "src/a.ts", total: 0, pct: 0 }],
  };
  const unitFile = writeTempJson("unit.json", unitOk);
  const unitPass = runNode("scripts/check-unit-coverage.mjs", [], {
    UNIT_COVERAGE_REPORT: unitFile.file,
    UNIT_COVERAGE_SKIP_NODE: "1",
  });
  assert.equal(unitPass.status, 0, unitPass.stderr);
  const unitLow = writeTempJson("unit-low.json", {
    lines: { pct: 0 },
    statements: { pct: 0 },
    branches: { pct: 0 },
    functions: { pct: 0 },
    files: [{ path: "src/data/program.ts", total: 4, pct: 10 }],
  });
  const unitFail = runNode("scripts/check-unit-coverage.mjs", [], {
    UNIT_COVERAGE_REPORT: unitLow.file,
    UNIT_COVERAGE_SKIP_NODE: "1",
  });
  assert.notEqual(unitFail.status, 0);
  const unitFileBranch = writeTempJson("unit-file-branch.json", {
    lines: { pct: 100 },
    statements: { pct: 100 },
    branches: { pct: 100 },
    functions: { pct: 100 },
    files: [{ path: "src/data/program.ts", total: 100, pct: 99 }],
  });
  const unitFileBranchFail = runNode("scripts/check-unit-coverage.mjs", [], {
    UNIT_COVERAGE_REPORT: unitFileBranch.file,
    UNIT_COVERAGE_SKIP_NODE: "1",
  });
  assert.notEqual(unitFileBranchFail.status, 0);
  assert.match(
    `${unitFileBranchFail.stdout}${unitFileBranchFail.stderr}`,
    /src\/data\/program\.ts branch coverage 99 is below 100/,
  );
  const unitNoFn = writeTempJson("unit-nofn.json", {
    lines: { pct: 100 },
    statements: { pct: 100 },
    branches: { pct: 100 },
    files: [],
  });
  assert.notEqual(
    runNode("scripts/check-unit-coverage.mjs", [], {
      UNIT_COVERAGE_REPORT: unitNoFn.file,
      UNIT_COVERAGE_SKIP_NODE: "1",
    }).status,
    0,
  );
  const unitC8 = runNode("scripts/check-unit-coverage.mjs", [], {
    UNIT_COVERAGE_C8: path.join(unitFile.dir, "no-c8.js"),
  });
  assert.notEqual(unitC8.status, 0);

  const coverage = writeTempJson("cov.json", {
    covered: 2,
    total: 2,
    functions: 100,
    files: [
      { path: "src/a.ts", covered: 0, total: 0 },
      { path: "src/b.ts", covered: 2, total: 2 },
    ],
  });
  const coverageBase = path.join(coverage.dir, "baseline.json");
  const coverageWrite = runNode(
    "scripts/check-coverage.mjs",
    ["--write-baseline"],
    {
      COVERAGE_REPORT: coverage.file,
      COVERAGE_BASELINE: coverageBase,
    },
  );
  assert.equal(coverageWrite.status, 0, coverageWrite.stderr);
  const coverageOk = runNode("scripts/check-coverage.mjs", [], {
    COVERAGE_REPORT: coverage.file,
    COVERAGE_BASELINE: coverageBase,
  });
  assert.equal(coverageOk.status, 0, coverageOk.stderr);
  const coverageDrop = writeTempJson("cov-drop.json", {
    covered: 0,
    total: 2,
    functions: 0,
    files: [{ path: "src/a.ts", covered: 0, total: 2 }],
  });
  assert.notEqual(
    runNode("scripts/check-coverage.mjs", [], {
      COVERAGE_REPORT: coverageDrop.file,
      COVERAGE_BASELINE: coverageBase,
    }).status,
    0,
  );
  assert.notEqual(
    runNode("scripts/check-coverage.mjs", [], {
      COVERAGE_REPORT: coverage.file,
      COVERAGE_BASELINE: path.join(coverage.dir, "absent.json"),
    }).status,
    0,
  );

  for (const item of [
    line,
    lineDrop,
    lineUnmeasured,
    branch,
    branchDrop,
    branchZero,
    unitFile,
    unitLow,
    unitNoFn,
    coverage,
    coverageDrop,
  ]) {
    fs.rmSync(item.dir, { recursive: true, force: true });
  }
});

test("complexity and uiux checkers cover fail, write, and missing-baseline paths", () => {
  const gates = writeTempJson("complexity.json", {
    metric: "cyclomatic",
    max: 1,
    roots: ["scripts/check-app-json.mjs"],
    source: "test",
  });
  const failed = runNode("scripts/check-complexity.mjs", [], {
    COMPLEXITY_GATES: gates.file,
  });
  assert.notEqual(failed.status, 0);
  const broken = runNode("scripts/check-complexity.mjs", [], {
    COMPLEXITY_GATES: path.join(gates.dir, "missing.json"),
  });
  assert.notEqual(broken.status, 0);

  const baseline = path.join(repoRoot, "scripts/uiux-baseline.json");
  const uiuxBase = path.join(gates.dir, "uiux-baseline.json");
  const written = runNode("scripts/check-uiux.mjs", ["--write-baseline"], {
    UIUX_CHECK_REPORT: baseline,
    UIUX_CHECK_BASELINE: uiuxBase,
  });
  assert.equal(written.status, 0, written.stderr);
  const missing = runNode("scripts/check-uiux.mjs", [], {
    UIUX_CHECK_REPORT: baseline,
    UIUX_CHECK_BASELINE: path.join(gates.dir, "absent.json"),
  });
  assert.notEqual(missing.status, 0);

  const outcome = path.join(gates.dir, "outcome.json");
  fs.writeFileSync(outcome, "{");
  const driver = path.join(gates.dir, "stub-verify.mjs");
  fs.writeFileSync(driver, "process.exit(0);\n");
  const live = runNode("scripts/check-uiux.mjs", [], {
    UIUX_LIVE_REPORT: baseline,
    UIUX_CHECK_BASELINE: uiuxBase,
    FITNESS_VERIFY_MAP_OUTCOME: outcome,
    FITNESS_VERIFY_SCRIPT: driver,
    FITNESS_VERIFY_EVIDENCE: path.join(gates.dir, "evidence"),
  });
  assert.equal(live.status, 0, `${live.stdout}${live.stderr}`);
  const failDriver = path.join(gates.dir, "fail-verify.mjs");
  fs.writeFileSync(failDriver, "process.exit(4);\n");
  fs.writeFileSync(outcome, "{");
  const liveFail = runNode("scripts/check-uiux.mjs", [], {
    UIUX_LIVE_REPORT: baseline,
    FITNESS_VERIFY_MAP_OUTCOME: outcome,
    FITNESS_VERIFY_SCRIPT: failDriver,
    FITNESS_VERIFY_EVIDENCE: path.join(gates.dir, "evidence-fail"),
  });
  assert.notEqual(liveFail.status, 0);
  fs.rmSync(gates.dir, { recursive: true, force: true });
});

test("verify map rejects a features directory that does not match the script", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-features-"));
  try {
    fs.writeFileSync(path.join(dir, "only-one.md"), "# one\n");
    const driver = path.join(dir, "stub.mjs");
    fs.writeFileSync(driver, "process.exit(0);\n");
    const result = runNode("scripts/check-verify-map.mjs", [], {
      FITNESS_VERIFY_FEATURES: dir,
      FITNESS_VERIFY_SCRIPT: driver,
      FITNESS_VERIFY_MAP_OUTCOME: path.join(dir, "outcome.json"),
      FITNESS_VERIFY_EVIDENCE: path.join(dir, "evidence"),
    });
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /feature map/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("measure-coverage reports fixture failures, missing files, and empty trees", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "measure-cov-"));
  try {
    fs.mkdirSync(path.join(dir, "scripts", "unit"), { recursive: true });
    fs.copyFileSync(
      path.join(repoRoot, "scripts", "coverage-load-file.mjs"),
      path.join(dir, "scripts", "coverage-load-file.mjs"),
    );
    fs.writeFileSync(
      path.join(dir, "scripts", "unit", "register.mjs"),
      "export {};\n",
    );
    fs.symlinkSync(
      path.join(repoRoot, "node_modules"),
      path.join(dir, "node_modules"),
    );
    fs.mkdirSync(path.join(dir, "src"));
    const runner = `
      import { measureCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-coverage.mjs"))};
      try {
        const report = measureCoverage({ exclude: [] });
        console.log(JSON.stringify(report));
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        process.exit(1);
      }
    `;
    const empty = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", runner],
      {
        encoding: "utf8",
        env: { ...process.env, MEASURE_COVERAGE_ROOT: dir },
      },
    );
    assert.notEqual(empty.status, 0);
    assert.match(empty.stderr, /no unit test files/);

    fs.writeFileSync(
      path.join(dir, "src", "fail.test.ts"),
      "import test from 'node:test';\ntest('x', () => { throw new Error('no'); });\n",
    );
    const failed = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", runner],
      {
        encoding: "utf8",
        env: { ...process.env, MEASURE_COVERAGE_ROOT: dir },
      },
    );
    assert.notEqual(failed.status, 0);

    fs.writeFileSync(
      path.join(dir, "src", "fail.test.ts"),
      "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('x', () => { assert.equal(1, 1); });\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "orphan.ts"),
      "export function orphan() {\n  return 1;\n}\n",
    );
    const orphan = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", runner],
      {
        encoding: "utf8",
        env: { ...process.env, MEASURE_COVERAGE_ROOT: dir },
      },
    );
    assert.equal(orphan.status, 0, orphan.stderr);
    const report = JSON.parse(orphan.stdout);
    assert.equal(
      report.files.some(
        (/** @type {{ path: string, covered: number }} */ file) =>
          file.path === "src/orphan.ts" && file.covered === 0,
      ),
      true,
    );

    fs.rmSync(path.join(dir, "src", "orphan.ts"));
    fs.rmSync(path.join(dir, "src", "fail.test.ts"));
    fs.writeFileSync(
      path.join(dir, "src", "only.test.ts"),
      "import test from 'node:test';\ntest('x', () => {});\n",
    );
    const unmeasured = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", runner],
      {
        encoding: "utf8",
        env: { ...process.env, MEASURE_COVERAGE_ROOT: dir },
      },
    );
    assert.notEqual(unmeasured.status, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("complexity measurement reports parse failures and default roots", async () => {
  await assert.rejects(
    () => measureSource("function (", "broken-complexity.mjs"),
    /failed to parse/,
  );
  const anonymous = await measureSource(
    "export default function () { return 1; }\n",
    "anon-complexity.mjs",
  );
  assert.equal(anonymous.count >= 1, true);
  const report = await measureComplexity();
  assert.equal(report.max <= 10, true);
});

test("ui token and screen walkers skip non-source files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ui-walk-"));
  try {
    fs.mkdirSync(path.join(dir, "src", "nested"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "readme.md"), "padding: 8\n");
    fs.writeFileSync(
      path.join(dir, "src", "nested", "Note.ts"),
      "export const n = 1;\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "ui-ok.tsx"),
      'import { View } from "react-native";\n',
    );
    assert.deepEqual(lintUiTokens(dir), []);
    assert.deepEqual(lintSafeAreaImports(dir), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation checker CLI reuses a matching baseline and plan-mutation handles a missing cache", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-cli-"));
  try {
    await assert.rejects(
      () =>
        mutationMain(["--incremental"], {
          baselineFile: path.join(dir, "missing.json"),
        }),
      /Missing/,
    );
    const baselineFile = path.join(dir, "baseline.json");
    fs.writeFileSync(
      baselineFile,
      JSON.stringify({
        killed: 1,
        survived: 0,
        total: 1,
        score: 100,
        files: {},
      }),
    );
    assert.equal(planMutationMain({ baselineFile }), 0);
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export const same = (left: number, right: number) => left === right;\n",
    );
    assert.equal(
      planMutationMain({
        root: dir,
        baselineFile: path.join(dir, "absent.json"),
      }),
      0,
    );
    const badPlan = spawnSync(process.execPath, ["scripts/plan-mutation.mjs"], {
      cwd: repoRoot,
      encoding: "utf8",
      env: { ...process.env },
    });
    assert.equal(badPlan.status, 0, badPlan.stderr);
    const plan = planMutation({ cache: null });
    assert.throws(
      () =>
        mergeMutationReport(
          { killed: 0, survived: 0, files: {} },
          { files: {} },
          plan,
        ),
      /missing score/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
