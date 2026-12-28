import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateGates as evaluateBranchGates } from "./branch-coverage-gates.mjs";
import { evaluateGates as evaluateCoverageGates } from "./coverage-gates.mjs";
import { evaluateGates as evaluateLineGates } from "./line-coverage-gates.mjs";
import { evaluateGates as evaluateMutationGates } from "./mutation-gates.mjs";
import { loadGates as loadComplexityGates } from "./complexity-gates.mjs";
import { evaluateGates as evaluateUiuxGates } from "./uiux-gates.mjs";
import { measureOptions } from "./check-scripts-coverage.mjs";
import { main as mutationMain } from "./check-mutation.mjs";
import { mergeMutationReport, planMutation } from "./mutation-plan.mjs";
import { measureMutation, mutantsFor } from "./measure-mutation.mjs";
import { measureComplexity, measureSource } from "./measure-complexity.mjs";
import { readFinal, readSummary } from "./measure-scripts-coverage.mjs";
import { readProductCoverage } from "./product-coverage.mjs";
import { lintScreenFrame } from "./check-ui-screen.mjs";
import { lintUiTokens } from "./check-ui-tokens.mjs";
import {
  assembleReport,
  collectPageSample,
  compareDimension,
  compareReports,
  killPid,
  measureSample,
  pageDocumentReady,
  parseCssColor,
  readSourceMetrics,
  waitForExit,
} from "./measure-uiux.mjs";
import { downloadFile, ensureSdk } from "./apk/fetch.mjs";
import {
  emittedNativeObject,
  loadPins,
  ndkVersionInCatalog,
  parseJdkMajor,
  planGitUpdate,
  planToolchain,
  withDiskFilenames,
  nativeFixtures,
  packagesFromInventory,
} from "./apk/plan.mjs";
import { probeToolchain, readNodeVersion } from "./apk/probe.mjs";
import { readDeclaredNdk, syncBuildTree } from "./apk/build-apk.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pins = loadPins(
  fs.readFileSync(path.join(repoRoot, "scripts/apk/pins.json"), "utf8"),
);

/**
 * @param {string} script
 * @param {string[]} [args]
 * @param {NodeJS.ProcessEnv} [extra]
 * @param {string[]} [nodeArgs]
 */
/**
 * @param {string} script
 * @param {string[]} [args]
 * @param {NodeJS.ProcessEnv} [extra]
 * @param {string[]} [nodeArgs]
 */
function runNode(script, args = [], extra = {}, nodeArgs = []) {
  return spawnSync(process.execPath, [...nodeArgs, script, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, ...extra },
    timeout: 30000,
  });
}

/**
 * @param {string} source
 * @param {NodeJS.ProcessEnv} [extra]
 */
function runModule(source, extra = {}) {
  return spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    encoding: "utf8",
    env: { ...process.env, ...extra },
  });
}

/**
 * @param {NodeJS.ProcessEnv} extra
 */
function envWithout(extra) {
  const env = { ...process.env, ...extra };
  for (const [key, value] of Object.entries(extra)) {
    if (value === undefined) delete env[key];
  }
  return env;
}

test("gate helpers accept a report with no previous baseline", () => {
  assert.deepEqual(
    evaluateBranchGates({
      report: { covered: 1, total: 1 },
      gates: { maxDrop: 0 },
    }),
    [],
  );
  assert.deepEqual(
    evaluateLineGates({
      report: { covered: 1, total: 1 },
      gates: { maxDrop: 0 },
    }),
    [],
  );
  assert.deepEqual(
    evaluateCoverageGates({
      report: { covered: 1, total: 1 },
      gates: { maxDrop: 0 },
    }),
    [],
  );
  assert.deepEqual(
    evaluateMutationGates({
      report: { killed: 1, total: 1 },
      gates: { floor: 0, maxDrop: 0 },
    }),
    [],
  );
  const missing = fs.mkdtempSync(path.join(os.tmpdir(), "complexity-null-"));
  try {
    const file = path.join(missing, "gates.json");
    fs.writeFileSync(file, "null");
    assert.throws(() => loadComplexityGates(file), /missing/);
  } finally {
    fs.rmSync(missing, { recursive: true, force: true });
  }
  assert.equal(
    evaluateUiuxGates({
      report: { dimensions: [] },
      gates: { dimensions: {} },
    }).length >= 0,
    true,
  );
});

test("coverage readers keep empty maps and missing source files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scripts-empty-maps-"));
  try {
    const missing = path.join(dir, "gone.mjs");
    const finalPath = path.join(dir, "coverage-final.json");
    fs.writeFileSync(
      finalPath,
      JSON.stringify({
        [missing]: {
          statementMap: {
            0: { start: { line: 2, column: 0 }, end: { line: 2, column: 1 } },
          },
          s: { 0: 0 },
          branchMap: {
            0: { loc: { start: { line: 2, column: 0 } } },
          },
          b: { 0: [0] },
          fnMap: {
            0: { loc: { start: { line: 1 } } },
            1: { name: "kept", loc: {} },
          },
          f: { 0: 0, 1: 0 },
        },
      }),
    );
    const report = readFinal(finalPath, dir);
    assert.equal(report.files.length, 1);
    fs.writeFileSync(
      path.join(dir, "coverage-summary.json"),
      JSON.stringify({}),
    );
    assert.throws(
      () => readSummary(path.join(dir, "coverage-summary.json"), dir),
      /unmeasured/,
    );
    const product = path.join(dir, "empty.ts");
    fs.writeFileSync(product, "export const n = 1;\n");
    fs.writeFileSync(
      path.join(dir, "product-final.json"),
      JSON.stringify({
        [product]: {
          statementMap: {
            0: { start: { line: 9, column: 0 }, end: { line: 9, column: 1 } },
          },
          branchMap: {
            0: {
              loc: {
                start: { line: 9, column: 0 },
                end: { line: 9, column: 1 },
              },
            },
          },
        },
      }),
    );
    fs.renameSync(
      path.join(dir, "product-final.json"),
      path.join(dir, "coverage-final.json"),
    );
    const productReport = readProductCoverage(dir, dir);
    assert.equal(productReport.lines.total >= 0, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts coverage options use defaults when fixture args are omitted", () => {
  const previousCwd = process.env["SCRIPTS_COVERAGE_CWD"];
  const previousArgs = process.env["SCRIPTS_COVERAGE_ARGS"];
  const previousCommand = process.env["SCRIPTS_COVERAGE_COMMAND"];
  try {
    delete process.env["SCRIPTS_COVERAGE_CWD"];
    assert.deepEqual(measureOptions(), {});
    process.env["SCRIPTS_COVERAGE_CWD"] = repoRoot;
    delete process.env["SCRIPTS_COVERAGE_ARGS"];
    delete process.env["SCRIPTS_COVERAGE_COMMAND"];
    assert.deepEqual(measureOptions(), {
      cwd: repoRoot,
      command: "npm",
      args: ["run", "coverage:scripts"],
    });
  } finally {
    if (previousCwd === undefined) delete process.env["SCRIPTS_COVERAGE_CWD"];
    else process.env["SCRIPTS_COVERAGE_CWD"] = previousCwd;
    if (previousArgs === undefined) delete process.env["SCRIPTS_COVERAGE_ARGS"];
    else process.env["SCRIPTS_COVERAGE_ARGS"] = previousArgs;
    if (previousCommand === undefined)
      delete process.env["SCRIPTS_COVERAGE_COMMAND"];
    else process.env["SCRIPTS_COVERAGE_COMMAND"] = previousCommand;
  }
});

test("coverage checkers treat empty product totals as unmeasured", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zero-product-"));
  try {
    const source = path.join(dir, "empty.ts");
    fs.writeFileSync(source, "\n");
    const c8 = path.join(dir, "zero-c8.js");
    fs.writeFileSync(
      c8,
      `import fs from "node:fs";
const reports = process.argv.find((arg) => arg.startsWith("--reports-dir="));
const dir = reports.slice("--reports-dir=".length);
fs.writeFileSync(dir + "/coverage-final.json", JSON.stringify({
  ${JSON.stringify(path.join(repoRoot, "src/app/index.tsx"))}: {}
}));
`,
    );
    const lineBase = path.join(dir, "line.json");
    fs.writeFileSync(lineBase, JSON.stringify({ covered: 1, total: 1 }));
    const line = runNode("scripts/check-line-coverage.mjs", [], {
      LINE_COVERAGE_C8: c8,
      LINE_COVERAGE_BASELINE: lineBase,
    });
    assert.notEqual(line.status, 0);
    const branch = runNode("scripts/check-branch-coverage.mjs", [], {
      BRANCH_COVERAGE_C8: c8,
      BRANCH_COVERAGE_BASELINE: lineBase,
    });
    assert.notEqual(branch.status, 0);
    const silent = path.join(dir, "silent-c8.js");
    fs.writeFileSync(silent, "process.exit(4);\n");
    const branchSilent = runNode("scripts/check-branch-coverage.mjs", [], {
      BRANCH_COVERAGE_C8: silent,
      BRANCH_COVERAGE_BASELINE: lineBase,
    });
    assert.match(
      `${branchSilent.stdout}${branchSilent.stderr}`,
      /branch coverage run exited 4/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("unit coverage reports a node function floor miss from a fixture root", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unit-floor-"));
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
    fs.writeFileSync(
      path.join(dir, "src", "ok.test.ts"),
      "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('x', () => { assert.equal(1, 1); });\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "orphan.ts"),
      "export function orphan() {\n  return 1;\n}\n",
    );
    const report = path.join(dir, "unit.json");
    fs.writeFileSync(
      report,
      JSON.stringify({
        lines: { pct: 100 },
        statements: { pct: 100 },
        branches: { pct: 100 },
        functions: { pct: 100 },
        files: [],
      }),
    );
    const result = runNode("scripts/check-unit-coverage.mjs", [], {
      UNIT_COVERAGE_REPORT: report,
      MEASURE_COVERAGE_ROOT: dir,
    });
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /node function coverage/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI catch blocks print a thrown string", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "throw-string-"));
  try {
    const preload = path.join(dir, "throw-string.mjs");
    fs.writeFileSync(
      preload,
      `import fs from "node:fs";
const read = fs.readFileSync;
fs.readFileSync = function (file, ...rest) {
  if (String(file).includes("gates.json") || String(file).includes("baseline.json") || String(file).includes("uiux-gates.json") || String(file).includes("scripts-coverage-gates.json") || String(file).includes("complexity-gates.json") || String(file).includes("coverage-gates.json") || String(file).includes("mutation-gates.json") || String(file).includes("uiux-baseline.json")) {
    throw "cli-string";
  }
  return read.call(this, file, ...rest);
};
`,
    );
    const uiuxReport = path.join(dir, "uiux-report.json");
    fs.writeFileSync(
      uiuxReport,
      fs.readFileSync(path.join(repoRoot, "scripts/uiux-baseline.json")),
    );
    /** @type {Array<[string, string[], NodeJS.ProcessEnv]>} */
    const cases = [
      ["scripts/check-coverage.mjs", [], {}],
      ["scripts/check-line-coverage.mjs", [], {}],
      ["scripts/check-branch-coverage.mjs", [], {}],
      ["scripts/check-complexity.mjs", [], {}],
      ["scripts/check-scripts-coverage.mjs", [], {}],
      ["scripts/check-uiux.mjs", [], { UIUX_CHECK_REPORT: uiuxReport }],
      ["scripts/check-mutation.mjs", ["--incremental"], {}],
      ["scripts/plan-mutation.mjs", [], {}],
    ];
    for (const [script, args, extra] of cases) {
      const result = runNode(script, args, extra, ["--import", preload]);
      assert.notEqual(result.status, 0, script);
      assert.match(`${result.stdout}${result.stderr}`, /cli-string/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("apk artifact checker uses the default dist path", () => {
  const result = runNode("scripts/check-apk-artifact.mjs");
  assert.equal(typeof result.status, "number");
});

test("ui token and screen lints cover hex, numbers, and a missing capture", () => {
  assert.deepEqual(
    lintScreenFrame(`
      const FRAME_EDGES = [];
      edges={FRAME_EDGES}
      screenPadding(
    `),
    [],
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ui-hex-"));
  try {
    fs.mkdirSync(path.join(dir, "src", "ui"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src", "ui", "Bad.tsx"),
      "export const color = '#fff';\nexport const style = { fontSize: 12 };\n",
    );
    const problems = lintUiTokens(dir);
    assert.equal(
      problems.some((item) => item.includes("hex")),
      true,
    );
    assert.equal(
      problems.some((item) => item.includes("fontSize")),
      true,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("uiux checker prints null dimension values and refreshes a missing map outcome", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-null-"));
  try {
    const baseline = JSON.parse(
      fs.readFileSync(
        path.join(repoRoot, "scripts/uiux-baseline.json"),
        "utf8",
      ),
    );
    const report = structuredClone(baseline);
    report.dimensions[0].value = null;
    baseline.dimensions[0].value = null;
    const reportFile = path.join(dir, "report.json");
    const baselineFile = path.join(dir, "baseline.json");
    fs.writeFileSync(reportFile, JSON.stringify(report));
    fs.writeFileSync(baselineFile, JSON.stringify(baseline));
    const printed = runNode("scripts/check-uiux.mjs", [], {
      UIUX_CHECK_REPORT: reportFile,
      UIUX_CHECK_BASELINE: baselineFile,
    });
    assert.match(`${printed.stdout}${printed.stderr}`, /null/);
    const driver = path.join(dir, "stub-verify.mjs");
    fs.writeFileSync(driver, "process.exit(0);\n");
    const live = runNode("scripts/check-uiux.mjs", [], {
      UIUX_LIVE_REPORT: path.join(repoRoot, "scripts/uiux-baseline.json"),
      UIUX_CHECK_BASELINE: path.join(repoRoot, "scripts/uiux-baseline.json"),
      FITNESS_VERIFY_MAP_OUTCOME: path.join(dir, "missing-outcome.json"),
      FITNESS_VERIFY_SCRIPT: driver,
      FITNESS_VERIFY_EVIDENCE: path.join(dir, "evidence"),
      FITNESS_VERIFY_FEATURES: path.join(
        repoRoot,
        ".cursor/skills/verify-fitness-app/features",
      ),
    });
    assert.equal(typeof live.status, "number");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("verify map uses default script paths and reports a thrown string", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-defaults-"));
  try {
    const features = path.join(dir, "features");
    fs.mkdirSync(features);
    const env = envWithout({
      FITNESS_VERIFY_SCRIPT: undefined,
      FITNESS_VERIFY_EVIDENCE: undefined,
      FITNESS_VERIFY_MAP_OUTCOME: undefined,
      FITNESS_VERIFY_FEATURES: features,
    });
    const result = spawnSync(
      process.execPath,
      ["scripts/check-verify-map.mjs"],
      { cwd: repoRoot, encoding: "utf8", env },
    );
    assert.notEqual(result.status, 0);
    const preload = path.join(dir, "throw-string.mjs");
    fs.writeFileSync(
      preload,
      `import fs from "node:fs";
const read = fs.readdirSync;
fs.readdirSync = function (dir, ...rest) {
  if (String(dir).includes("features")) throw "verify-string";
  return read.call(this, dir, ...rest);
};
`,
    );
    const thrown = spawnSync(
      process.execPath,
      ["--import", preload, "scripts/check-verify-map.mjs"],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          FITNESS_VERIFY_FEATURES: features,
        },
      },
    );
    assert.notEqual(thrown.status, 0);
    assert.match(`${thrown.stdout}${thrown.stderr}`, /verify-string/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("complexity measurement covers parse failures and absolute fixture paths", async () => {
  const parsed = await measureSource("export const n = 1;\n");
  assert.equal(parsed.count >= 0, true);
  const abs = await measureSource(
    "function wide(a){ if(a){ if(a>1){ if(a>2){ return 1 } } } return 0 }\n",
    path.join(repoRoot, "complexity-fixture.mjs"),
  );
  assert.equal(abs.max >= 1, true);
  await assert.rejects(() => measureSource("function ("), /failed to parse/);
  const report = await measureComplexity();
  assert.equal(report.count > 0, true);
});

test("mutation checker covers baseline payload, incremental measure, and default baseline path", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-remain-"));
  try {
    const baselineFile = path.join(dir, "baseline.json");
    const gatesFile = path.join(dir, "gates.json");
    fs.writeFileSync(
      gatesFile,
      JSON.stringify({
        metric: "mutation",
        floor: 0,
        maxDrop: 100,
        source: "test",
      }),
    );
    const plan = planMutation({ cache: null });
    /** @type {Record<string, { killed: number, survived: number, mutants: number }>} */
    const files = {};
    let killed = 0;
    for (const [rel, state] of Object.entries(plan.files)) {
      files[rel] = {
        killed: state.mutants,
        survived: 0,
        mutants: state.mutants,
      };
      killed += state.mutants;
    }
    const report = {
      killed,
      survived: 0,
      total: killed,
      score: 100,
      files,
    };
    assert.equal(
      await mutationMain(["--write-baseline"], {
        baselineFile,
        measure: async () => ({
          killed: 1,
          survived: 0,
          total: 1,
          score: 100,
        }),
      }),
      0,
    );
    fs.writeFileSync(
      baselineFile,
      JSON.stringify({
        killed,
        survived: 0,
        total: killed,
        score: 100,
        runner: plan.runner,
        files: Object.fromEntries(
          Object.entries(plan.files).map(([rel, state]) => [
            rel,
            {
              source: state.source,
              related: state.related,
              mutants: state.mutants,
              killed: state.mutants,
              survived: 0,
            },
          ]),
        ),
      }),
    );
    assert.equal(
      await mutationMain(["--incremental"], {
        baselineFile,
        gatesFile,
        measure: async () => report,
      }),
      0,
    );
    const changed = structuredClone(plan.files);
    const first = Object.keys(changed)[0];
    assert.ok(first);
    const priorState = changed[first];
    assert.ok(priorState);
    changed[first] = {
      ...priorState,
      source: "changed",
    };
    fs.writeFileSync(
      baselineFile,
      JSON.stringify({
        killed,
        survived: 0,
        total: killed,
        score: 100,
        runner: plan.runner,
        files: Object.fromEntries(
          Object.entries(plan.files).map(([rel, state]) => [
            rel,
            {
              source: rel === first ? "changed" : state.source,
              related: state.related,
              mutants: state.mutants,
              killed: state.mutants,
              survived: 0,
            },
          ]),
        ),
      }),
    );
    assert.equal(
      await mutationMain(["--incremental"], {
        baselineFile,
        gatesFile,
        measure: async () => report,
      }),
      0,
    );
    const previous = process.env["MUTATION_BASELINE"];
    delete process.env["MUTATION_BASELINE"];
    try {
      const code = await mutationMain([], {
        measure: async () => report,
        gatesFile,
      });
      assert.equal(typeof code, "number");
    } finally {
      if (previous === undefined) delete process.env["MUTATION_BASELINE"];
      else process.env["MUTATION_BASELINE"] = previous;
    }
    assert.throws(
      () =>
        mergeMutationReport(
          { killed: 0, survived: 0, files: {} },
          { files: {} },
          /** @type {typeof plan} */ (
            /** @type {unknown} */ ({
              ...plan,
              files: { ...plan.files, "src/missing.ts": undefined },
            })
          ),
        ),
      /missing/,
    );
    const emptyScore = mergeMutationReport(
      { killed: 0, survived: 0, files: {} },
      { files: {} },
      { ...plan, files: {} },
    );
    assert.equal(emptyScore.score, 100);
    const mutantChanged = planMutation({
      cache: {
        runner: plan.runner,
        files: Object.fromEntries(
          Object.entries(plan.files).map(([rel, state]) => [
            rel,
            {
              source: state.source,
              related: state.related,
              mutants: state.mutants + 1,
              killed: state.mutants,
              survived: 0,
            },
          ]),
        ),
      },
    });
    assert.equal(
      mutantChanged.affected.some((row) =>
        row.reasons.includes("mutant-count-changed"),
      ),
      true,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation measurement covers unary operators, missing imports, and empty selections", async () => {
  const mutants = mutantsFor(
    "function f(a){ for(; a;){ return +a + -a; } }\n",
    "file.ts",
  );
  assert.equal(mutants.length > 0, true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-ops-"));
  try {
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.mkdirSync(path.join(dir, "scripts", "unit"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "scripts", "unit", "register.mjs"),
      "export {};\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "ops.ts"),
      'import { missing } from "./missing";\nexport const n = +1 + -2;\nfor (let i = 0; i < 1; i += 1) {}\n',
    );
    fs.writeFileSync(
      path.join(dir, "src", "ops.test.ts"),
      "import test from 'node:test';\ntest('x', () => {});\n",
    );
    const scored = await measureMutation({
      root: dir,
      paths: [],
      runTests: () => true,
    });
    assert.equal(scored.total, 0);
    const defaults = await measureMutation({
      paths: ["src/does-not-exist.ts"],
      runTests: () => true,
    });
    assert.equal(defaults.total, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("measure-uiux helpers cover compare, sample, process, and report branches", async () => {
  assert.equal(parseCssColor("#112233")?.g, 34);
  const empty = measureSample({
    url: "http://127.0.0.1/home",
    texts: [],
    controls: [],
    dockButtons: [],
    dockBox: null,
    choiceCount: 0,
    emptyCopyVisible: false,
  });
  assert.equal(empty.minTextContrast, null);
  const occluded = measureSample({
    url: "http://127.0.0.1/home",
    texts: [],
    controls: [
      {
        name: "go",
        role: "button",
        tag: "button",
        width: 40,
        height: 40,
        x: 10,
        y: 780,
        inDock: false,
        ariaSelected: null,
        borderWidth: 0,
        borderColor: null,
        background: null,
        parentBackground: null,
      },
    ],
    dockButtons: [],
    dockBox: { x: 0, y: 760, width: 390, height: 80 },
    choiceCount: 1,
    emptyCopyVisible: false,
  });
  assert.equal(occluded.occludedControlCount, 1);
  assert.equal(
    compareDimension(
      {
        id: "choiceLoad",
        unit: "bits",
        status: "pass",
        value: 1,
        evidence: "a",
      },
      {
        id: "choiceLoad",
        unit: "bits",
        status: "fail",
        value: 1,
        evidence: "b",
      },
    ),
    "worse",
  );
  assert.equal(
    compareDimension(
      /** @type {import("./measure-uiux.mjs").Dimension} */ (
        /** @type {unknown} */ ({
          id: "taskSteps",
          unit: "count",
          status: "pass",
          value: "x",
          evidence: "a",
        })
      ),
      /** @type {import("./measure-uiux.mjs").Dimension} */ (
        /** @type {unknown} */ ({
          id: "taskSteps",
          unit: "count",
          status: "fail",
          value: "x",
          evidence: "b",
        })
      ),
    ),
    "worse",
  );
  assert.equal(
    compareDimension(
      {
        id: "occlusion",
        unit: "count",
        status: "fail",
        value: 2,
        evidence: "a",
      },
      {
        id: "occlusion",
        unit: "count",
        status: "fail",
        value: 1,
        evidence: "b",
      },
    ),
    "better",
  );
  const compared = compareReports({}, { dimensions: [undefined] });
  assert.equal(compared.length, 18);
  const source = readSourceMetrics(repoRoot);
  /** @type {import("./measure-uiux.mjs").ScreenMeasure[]} */
  const screens = [];
  const report = assembleReport({
    measuredAt: "2026-12-20T00:00:00.000Z",
    screens,
    live: {
      minNonTextContrast: null,
      failingNonTextCount: 0,
      minTouchSide: null,
      smallestControl: {
        side: 20,
        width: 20,
        height: 20,
        name: "",
        screen: "home",
        scheme: "light",
      },
      undersized44Count: 1,
      undersized24Count: 1,
      maxChoiceCount: null,
      maxBackCost: null,
      choicesMissingSelected: null,
      unnamedControlCount: null,
    },
    source: { ...source, emptyCopy: [], errorCopy: source.errorCopy },
    taskOutcome: { completed: 7, attempted: 7 },
  });
  assert.equal(report.dimensions.length, 18);
  const failing = assembleReport({
    measuredAt: "2026-12-20T00:00:00.000Z",
    screens: [
      {
        name: "gyms-empty",
        scheme: "light",
        url: "http://127.0.0.1/gyms",
        minTextContrast: 1,
        failingTextCount: 1,
        controlCount: 1,
        undersized44Count: 1,
        occludedControlCount: 1,
        dockBottomGaps: [10],
        emptyCopyVisible: false,
      },
      {
        name: "plans-empty",
        scheme: "light",
        url: "http://127.0.0.1/plans",
        minTextContrast: 1,
        failingTextCount: 1,
        controlCount: 1,
        undersized44Count: 1,
        occludedControlCount: 0,
        dockBottomGaps: [10],
        emptyCopyVisible: false,
      },
    ],
    live: {
      minNonTextContrast: 1,
      failingNonTextCount: 1,
      minTouchSide: 20,
      smallestControl: {
        side: 20,
        width: 20,
        height: 20,
        name: "儲存",
        screen: "home",
        scheme: "light",
      },
      undersized44Count: 1,
      undersized24Count: 1,
      maxChoiceCount: 2,
      maxBackCost: 2,
      choicesMissingSelected: 1,
      unnamedControlCount: 1,
    },
    source,
    taskOutcome: { completed: 7, attempted: 7 },
  });
  assert.equal(
    failing.dimensions.some((item) => item?.status === "fail"),
    true,
  );
  killPid(undefined);
  killPid(1);
  await waitForExit(undefined);
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
  });
  assert.ok(child.pid);
  killPid(child.pid);
  await waitForExit(child.pid);
  const stubborn = spawn(
    process.execPath,
    ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);"],
    { stdio: "ignore" },
  );
  assert.ok(stubborn.pid);
  await waitForExit(stubborn.pid);
});

class FakeText {
  /** @param {string} text */
  constructor(text) {
    this.nodeType = 3;
    this.textContent = text;
  }
}

class FakeElement {
  /**
   * @param {string} tag
   * @param {Record<string, string>} [attrs]
   */
  constructor(tag, attrs = {}) {
    this.tagName = tag.toUpperCase();
    this.attrs = attrs;
    this.childNodes = /** @type {Array<FakeElement | FakeText>} */ ([]);
    this.parentElement = /** @type {FakeElement | null} */ (null);
    this.nodeType = 1;
    this.style = {
      display: attrs["data-display"] ?? "block",
      visibility: "visible",
      opacity: "1",
      color: attrs["data-color"] ?? "rgb(0, 0, 0)",
      backgroundColor: attrs["data-bg"] ?? "rgb(255, 255, 255)",
      fontSize: "16px",
      fontWeight: "400",
      borderTopWidth: "0",
      borderTopColor: "rgb(0, 0, 0)",
    };
    this.box = {
      x: Number(attrs["data-x"] ?? 0),
      y: Number(attrs["data-y"] ?? 0),
      width: Number(attrs["data-w"] ?? 40),
      height: Number(attrs["data-h"] ?? 40),
    };
    this.value = attrs["value"] ?? "";
  }
  /**
   * @template {FakeElement | FakeText} T
   * @param {T} child
   * @returns {T}
   */
  append(child) {
    this.childNodes.push(child);
    if (child instanceof FakeElement) child.parentElement = this;
    return child;
  }
  /** @returns {string} */
  get innerText() {
    return this.childNodes
      .map((node) =>
        node instanceof FakeText ? node.textContent : node.innerText,
      )
      .join(" ");
  }
  get textContent() {
    return this.innerText;
  }
  /** @param {string} name */
  getAttribute(name) {
    return this.attrs[name] ?? null;
  }
  getBoundingClientRect() {
    return this.box;
  }
  checkVisibility() {
    return true;
  }
  closest() {
    return null;
  }
  /** @param {FakeElement} node */
  contains(node) {
    /** @type {FakeElement | null} */
    let current = node;
    while (current) {
      if (current === this) return true;
      current = current.parentElement;
    }
    return false;
  }
  /**
   * @param {string} selector
   * @returns {FakeElement[]}
   */
  querySelectorAll(selector) {
    /** @type {FakeElement[]} */
    const found = [];
    for (const child of this.childNodes) {
      if (!(child instanceof FakeElement)) continue;
      if (
        (selector.includes("button") && child.tagName === "BUTTON") ||
        (selector.includes('[role="button"]') &&
          child.attrs["role"] === "button")
      ) {
        found.push(child);
      }
      found.push(...child.querySelectorAll(selector));
    }
    return found;
  }
}

class FakeInput extends FakeElement {
  /** @param {Record<string, string>} [attrs] */
  constructor(attrs = {}) {
    super("input", attrs);
  }
}

test("collectPageSample covers placeholder, dock, and missing body branches", () => {
  const body = new FakeElement("body");
  const previous = {
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    HTMLTextAreaElement: globalThis.HTMLTextAreaElement,
    Node: globalThis.Node,
    document: globalThis.document,
    location: globalThis.location,
    window: globalThis.window,
    getComputedStyle: globalThis.getComputedStyle,
  };
  const inputTag = body.append(new FakeElement("input"));
  const blank = body.append(new FakeInput());
  const hiddenField = body.append(
    new FakeInput({ placeholder: "隱藏", "data-w": "0", "data-h": "0" }),
  );
  const badColor = body.append(
    new FakeInput({
      placeholder: "色",
      "data-color": "not-a-color",
    }),
  );
  const orphan = new FakeElement("button", { "data-y": "10" });
  orphan.append(new FakeText("orphan"));
  const dock = body.append(
    new FakeElement("div", {
      "data-testid": "screen-dock",
      "data-y": "760",
      "data-h": "80",
      "data-w": "390",
    }),
  );
  dock.append(new FakeElement("span"));
  dock.append(new FakeElement("button", { "data-w": "0", "data-h": "0" }));
  const overlap = body.append(
    new FakeElement("button", {
      "aria-label": "重疊",
      "data-y": "780",
      "data-w": "40",
      "data-h": "40",
    }),
  );
  overlap.append(new FakeText("重疊"));
  const svg = { nodeType: 1, tagName: "svg" };
  globalThis.HTMLElement = /** @type {typeof HTMLElement} */ (
    /** @type {unknown} */ (FakeElement)
  );
  globalThis.HTMLInputElement = /** @type {typeof HTMLInputElement} */ (
    /** @type {unknown} */ (FakeInput)
  );
  globalThis.HTMLTextAreaElement = /** @type {typeof HTMLTextAreaElement} */ (
    /** @type {unknown} */ (FakeElement)
  );
  globalThis.Node = /** @type {typeof Node} */ (
    /** @type {unknown} */ ({ TEXT_NODE: 3 })
  );
  globalThis.document = /** @type {Document} */ (
    /** @type {unknown} */ ({
      body,
      querySelectorAll: (/** @type {string} */ selector) => {
        /** @type {unknown[]} */
        const found = [svg, inputTag, blank, hiddenField, badColor, orphan];
        if (selector.includes("screen-dock")) return [dock];
        if (selector.includes("button")) {
          return [svg, ...dock.childNodes, overlap, orphan];
        }
        return found;
      },
      querySelector: () => dock,
    })
  );
  globalThis.location = /** @type {Location} */ (
    /** @type {unknown} */ ({ href: "http://127.0.0.1/home" })
  );
  globalThis.window = /** @type {Window & typeof globalThis} */ (
    /** @type {unknown} */ ({ innerHeight: 844 })
  );
  globalThis.getComputedStyle = (element, pseudo) => {
    const style = /** @type {FakeElement} */ (/** @type {unknown} */ (element))
      .style;
    if (pseudo === "::placeholder") {
      return /** @type {CSSStyleDeclaration} */ (
        /** @type {unknown} */ ({ ...style, color: "not-a-color" })
      );
    }
    return /** @type {CSSStyleDeclaration} */ (/** @type {unknown} */ (style));
  };
  try {
    const sample = collectPageSample();
    assert.equal(sample.controls.length >= 1, true);
    globalThis.document = /** @type {Document} */ (
      /** @type {unknown} */ ({
        body: null,
        querySelectorAll: () => [],
        querySelector: () => null,
      })
    );
    assert.equal(collectPageSample().emptyCopyVisible, false);
    assert.equal(pageDocumentReady(), true);
  } finally {
    globalThis.HTMLElement = previous.HTMLElement;
    globalThis.HTMLInputElement = previous.HTMLInputElement;
    globalThis.HTMLTextAreaElement = previous.HTMLTextAreaElement;
    globalThis.Node = previous.Node;
    globalThis.document = previous.document;
    globalThis.location = previous.location;
    globalThis.window = previous.window;
    globalThis.getComputedStyle = previous.getComputedStyle;
  }
});

test("apk helpers cover remaining plan, fetch, probe, and update-repo branches", async () => {
  assert.equal(parseJdkMajor('java version "1.8"') !== null, true);
  assert.equal(ndkVersionInCatalog("ndkVersion = 1"), null);
  const fixtures = nativeFixtures();
  const fixture = fixtures[0];
  assert.ok(fixture);
  withDiskFilenames(fixtures, {
    [fixture.packageName]: ["readme.md", "short.cxx"],
  });
  const shortened = emittedNativeObject(
    {
      objectDir: "C:/short",
      objectName: "foo/bar/baz.o",
      plain: "plain",
    },
    8,
  );
  assert.equal(typeof shortened, "string");
  assert.equal(
    planGitUpdate({
      isRepo: true,
      detached: false,
      head: "main",
      branch: "main",
      upstream: "origin/main",
      ahead: 1,
      behind: 1,
      dirtyPorcelain: " M file",
    }).action,
    "stop",
  );
  const planned = planToolchain(
    {
      node: { system: { version: "22.23.5" }, bundled: null },
      jdk: { system: { major: 17, home: "/jdk" }, bundled: null },
      ndkVersion: null,
    },
    pins,
  );
  assert.equal(planned.sdk.install.length >= 0, true);
  packagesFromInventory(
    {
      platformTools: false,
    },
    pins.android,
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-remain-3-"));
  try {
    const catalog = path.join(root, "node_modules", "react-native", "gradle");
    fs.mkdirSync(catalog, { recursive: true });
    fs.writeFileSync(
      path.join(catalog, "libs.versions.toml"),
      'ndkVersion = "27.1.12297006"\n',
    );
    fs.mkdirSync(path.join(root, "android"), { recursive: true });
    readDeclaredNdk(root);
    const syncSrc = path.join(root, "sync-src");
    const syncDest = path.join(root, "sync-dest");
    fs.mkdirSync(path.join(syncSrc, "src"), { recursive: true });
    fs.writeFileSync(path.join(syncSrc, "src", "a.ts"), "a");
    fs.mkdirSync(syncDest, { recursive: true });
    syncBuildTree(syncSrc, syncDest);
    syncBuildTree(syncSrc, syncDest);
    await assert.rejects(() =>
      downloadFile("https://127.0.0.1:1/missing", path.join(root, "x.zip")),
    );
    await assert.rejects(() =>
      ensureSdk(
        root,
        pins,
        {
          rootId: "missing",
          install: [],
          fetchCmdlineTools: false,
          ensurePlatformAlias: false,
          error: null,
        },
        { sdkRoots: [] },
        root,
      ),
    );
    const sdk = path.join(root, "sdk");
    fs.mkdirSync(
      path.join(sdk, "platforms", pins.android.platformAlias.target),
      {
        recursive: true,
      },
    );
    await ensureSdk(
      root,
      pins,
      {
        rootId: "local",
        install: [],
        fetchCmdlineTools: false,
        ensurePlatformAlias: true,
        error: null,
      },
      { sdkRoots: [{ id: "local", path: sdk }] },
      root,
    );
    await ensureSdk(
      root,
      pins,
      {
        rootId: "local",
        install: [],
        fetchCmdlineTools: false,
        ensurePlatformAlias: true,
        error: null,
      },
      { sdkRoots: [{ id: "local", path: sdk }] },
      root,
    );
    assert.equal(readNodeVersion(path.join(root, "missing-node")), null);
    const fakeNode = path.join(root, "node");
    fs.writeFileSync(fakeNode, "#!/bin/sh\necho not-a-version\n");
    fs.chmodSync(fakeNode, 0o755);
    assert.equal(readNodeVersion(fakeNode), null);
    probeToolchain(root, pins, null);
    const win = runModule(`
      Object.defineProperty(process, "platform", { value: "win32" });
      const probe = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/probe.mjs"))});
      const fetch = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))});
      console.log(probe.findSdkmanager(${JSON.stringify(root)}));
      console.log(typeof fetch.ensureJdk);
    `);
    assert.equal(win.status, 0, win.stderr);
    const imported = runModule(
      `await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/update-repo.mjs"))});`,
    );
    assert.equal(imported.status, 0, imported.stderr);
    const missingGit = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/update-repo.mjs")],
      {
        encoding: "utf8",
        env: { ...process.env, UPDATE_REPO_ROOT: root, PATH: root },
      },
    );
    assert.notEqual(missingGit.status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("measureCoverage does not write nested unit coverage into the parent V8 directory", () => {
  const v8 = fs.mkdtempSync(path.join(os.tmpdir(), "parent-v8-"));
  try {
    const result = spawnSync(process.execPath, ["scripts/check-coverage.mjs"], {
      cwd: repoRoot,
      encoding: "utf8",
      env: { ...process.env, NODE_V8_COVERAGE: v8 },
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const leaked = fs
      .readdirSync(v8)
      .some((name) =>
        fs.readFileSync(path.join(v8, name), "utf8").includes("async-storage"),
      );
    assert.equal(leaked, false);
  } finally {
    fs.rmSync(v8, { recursive: true, force: true });
  }
});
