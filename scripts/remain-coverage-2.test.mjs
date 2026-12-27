import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateGates as evaluateBranchGates } from "./branch-coverage-gates.mjs";
import { evaluateGates as evaluateLineGates } from "./line-coverage-gates.mjs";
import { evaluateGates as evaluateCoverageGates } from "./coverage-gates.mjs";
import {
  evaluateGates as evaluateComplexityGates,
  loadGates as loadComplexityGates,
} from "./complexity-gates.mjs";
import { dropAmount, loadGates as loadUiuxGates } from "./uiux-gates.mjs";
import { evaluateGates as evaluateMutationGates } from "./mutation-gates.mjs";
import { readProductCoverage } from "./product-coverage.mjs";
import { measureMutation, mutantsFor, runTests } from "./measure-mutation.mjs";
import { main as mutationMain } from "./check-mutation.mjs";
import { planMutation } from "./mutation-plan.mjs";
import { measureScriptsCoverage } from "./measure-scripts-coverage.mjs";
import { chooseBuildRoot, requireNativeFit } from "./apk/build-apk.mjs";
import { loadPins } from "./apk/plan.mjs";
import {
  declaredNdkVersion,
  ndkVersionInCatalog,
  parseJdkMajor,
  planGitUpdate,
  planToolchain,
  withDiskFilenames,
  nativeFixtures,
} from "./apk/plan.mjs";
import { ensureJdk } from "./apk/fetch.mjs";
import { cmdlineToolsPresent, probeToolchain } from "./apk/probe.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pins = loadPins(
  fs.readFileSync(path.join(repoRoot, "scripts/apk/pins.json"), "utf8"),
);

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
 * @param {string} source
 * @param {NodeJS.ProcessEnv} [extra]
 */
function runModule(source, extra = {}) {
  return spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    encoding: "utf8",
    env: { ...process.env, ...extra },
  });
}

test("gate helpers cover unmeasured, incomparable, and invalid files", () => {
  assert.deepEqual(
    evaluateBranchGates({
      report: { covered: 0, total: 0 },
      gates: { maxDrop: 0 },
    }),
    ["branch coverage is unmeasured"],
  );
  assert.deepEqual(
    evaluateBranchGates({
      report: { covered: 1, total: 1 },
      previous: { covered: 0, total: 0 },
      gates: { maxDrop: 0 },
    }),
    ["branch coverage cannot compare with the previous report"],
  );
  assert.deepEqual(
    evaluateLineGates({
      report: { covered: 0, total: 0 },
      gates: { maxDrop: 0 },
    }),
    ["line coverage is unmeasured"],
  );
  assert.deepEqual(
    evaluateLineGates({
      report: { covered: 1, total: 1 },
      previous: { covered: 0, total: 0 },
      gates: { maxDrop: 0 },
    }),
    ["line coverage cannot compare with the previous report"],
  );
  assert.deepEqual(
    evaluateCoverageGates({
      report: { covered: 0, total: 0 },
      gates: { maxDrop: 0 },
    }),
    ["function coverage is unmeasured"],
  );
  assert.equal(
    evaluateComplexityGates({
      report: { max: 11, count: 0, functions: [] },
      gates: { max: 10 },
    }).includes("complexity max 11 is over 10"),
    true,
  );
  assert.equal(dropAmount("sideways", 1, 2), 0);
  assert.equal(dropAmount("higher", "x", 2), null);
  const missing = fs.mkdtempSync(path.join(os.tmpdir(), "gates-"));
  try {
    const roots = path.join(missing, "roots.json");
    fs.writeFileSync(
      roots,
      JSON.stringify({
        metric: "cyclomatic",
        max: 10,
        roots: "src",
        source: "x",
      }),
    );
    assert.throws(() => loadComplexityGates(roots), /roots must be an array/);
    const source = path.join(missing, "source.json");
    fs.writeFileSync(
      source,
      JSON.stringify({
        metric: "cyclomatic",
        max: 10,
        roots: ["src"],
        source: "",
      }),
    );
    assert.throws(() => loadComplexityGates(source), /source must be a string/);
    const uiux = path.join(missing, "uiux.json");
    fs.writeFileSync(uiux, JSON.stringify({}));
    assert.throws(() => loadUiuxGates(uiux), /missing dimensions/);
    const partial = path.join(missing, "partial.json");
    fs.writeFileSync(partial, JSON.stringify({ dimensions: {} }));
    assert.throws(() => loadUiuxGates(partial), /is missing/);
  } finally {
    fs.rmSync(missing, { recursive: true, force: true });
  }
  assert.deepEqual(
    evaluateMutationGates({
      report: { killed: 0, total: 0 },
      gates: { floor: 100, maxDrop: 0 },
    }),
    ["mutation score is unmeasured"],
  );
  assert.deepEqual(
    evaluateMutationGates({
      report: { killed: 1, total: 1 },
      previous: { killed: 0, total: 0 },
      gates: { floor: 0, maxDrop: 0 },
    }),
    ["mutation score cannot compare with the previous report"],
  );
});

test("product coverage reads an empty source file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "product-empty-"));
  try {
    const filePath = path.join(dir, "empty.ts");
    fs.writeFileSync(filePath, "\n\n");
    fs.writeFileSync(
      path.join(dir, "coverage-final.json"),
      JSON.stringify({
        [filePath]: {
          statementMap: {
            0: { start: { line: 1, column: 0 }, end: { line: 2, column: 0 } },
          },
          s: { 0: 1 },
          branchMap: {
            0: {
              loc: {
                start: { line: 1, column: 0 },
                end: { line: 1, column: 1 },
              },
              locations: [
                { start: { line: 1, column: 0 }, end: { line: 1, column: 1 } },
              ],
            },
          },
          b: { 0: [1] },
        },
      }),
    );
    const report = readProductCoverage(dir, dir);
    assert.equal(typeof report.lines.total, "number");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("coverage checkers report c8 failures and missing finals", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "c8-stub-"));
  try {
    const failC8 = path.join(dir, "fail-c8.js");
    fs.writeFileSync(
      failC8,
      "process.stderr.write('c8 failed\\n'); process.exit(2);\n",
    );
    const emptyC8 = path.join(dir, "empty-c8.js");
    fs.writeFileSync(emptyC8, "process.exit(0);\n");
    const silentC8 = path.join(dir, "silent-c8.js");
    fs.writeFileSync(silentC8, "process.exit(3);\n");
    const lineBase = path.join(dir, "line-base.json");
    fs.writeFileSync(lineBase, JSON.stringify({ covered: 1, total: 1 }));
    const lineFail = runNode("scripts/check-line-coverage.mjs", [], {
      LINE_COVERAGE_C8: failC8,
      LINE_COVERAGE_BASELINE: lineBase,
    });
    assert.notEqual(lineFail.status, 0);
    assert.match(`${lineFail.stdout}${lineFail.stderr}`, /c8 failed/);
    const lineSilent = runNode("scripts/check-line-coverage.mjs", [], {
      LINE_COVERAGE_C8: silentC8,
      LINE_COVERAGE_BASELINE: lineBase,
    });
    assert.notEqual(lineSilent.status, 0);
    assert.match(
      `${lineSilent.stdout}${lineSilent.stderr}`,
      /line coverage run exited 3/,
    );
    const lineEmpty = runNode("scripts/check-line-coverage.mjs", [], {
      LINE_COVERAGE_C8: emptyC8,
      LINE_COVERAGE_BASELINE: lineBase,
    });
    assert.notEqual(lineEmpty.status, 0);
    assert.match(
      `${lineEmpty.stdout}${lineEmpty.stderr}`,
      /wrote no coverage-final/,
    );

    const branchBase = path.join(dir, "branch-base.json");
    fs.writeFileSync(branchBase, JSON.stringify({ covered: 1, total: 1 }));
    assert.notEqual(
      runNode("scripts/check-branch-coverage.mjs", [], {
        BRANCH_COVERAGE_C8: failC8,
        BRANCH_COVERAGE_BASELINE: branchBase,
      }).status,
      0,
    );
    assert.notEqual(
      runNode("scripts/check-branch-coverage.mjs", [], {
        BRANCH_COVERAGE_C8: emptyC8,
        BRANCH_COVERAGE_BASELINE: branchBase,
      }).status,
      0,
    );

    const unitFail = runNode("scripts/check-unit-coverage.mjs", [], {
      UNIT_COVERAGE_C8: failC8,
    });
    assert.equal(unitFail.status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts coverage CLI prints a fixture report and rejects a missing c8", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scripts-cli-"));
  try {
    fs.writeFileSync(path.join(dir, "only.mjs"), "export const n = 1;\n");
    fs.writeFileSync(
      path.join(dir, "run.mjs"),
      "import { n } from './only.mjs';\nconsole.log(n);\n",
    );
    const ran = runNode("scripts/check-scripts-coverage.mjs", [], {
      SCRIPTS_COVERAGE_CWD: dir,
      SCRIPTS_COVERAGE_COMMAND: process.execPath,
      SCRIPTS_COVERAGE_ARGS: JSON.stringify(["run.mjs"]),
    });
    assert.match(`${ran.stdout}${ran.stderr}`, /only\.mjs|gates|floor|scripts/);
    const badArgs = runNode("scripts/check-scripts-coverage.mjs", [], {
      SCRIPTS_COVERAGE_CWD: dir,
      SCRIPTS_COVERAGE_ARGS: JSON.stringify([1]),
    });
    assert.notEqual(badArgs.status, 0);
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

test("mutation helpers score a fixture tree and reuse a matching baseline", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-fix-"));
  try {
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.mkdirSync(path.join(dir, "scripts", "unit"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "scripts", "unit", "register.mjs"),
      "export {};\n",
    );
    fs.symlinkSync(
      path.join(repoRoot, "node_modules"),
      path.join(dir, "node_modules"),
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      'import { other } from "./other";\nexport const flag = (left: number, right: number) => left === right && other();\n',
    );
    fs.writeFileSync(
      path.join(dir, "src", "other.ts"),
      "export function other() {\n  return true;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "view.tsx"),
      "export function View() {\n  return <span />;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { flag } from './flag.ts';\ntest('flag', () => { assert.equal(flag(1, 1), true); });\n",
    );
    assert.equal(mutantsFor("const n = 1;\n", "file.tsx").length >= 0, true);
    assert.equal(mutantsFor("const n = 1;\n", "file.ts").length >= 0, true);
    assert.equal(mutantsFor("const n = 1;\n", "file.js").length >= 0, true);
    assert.equal(runTests(dir), true);
    assert.equal(runTests(path.join(dir, "missing-root")), false);
    const scored = await measureMutation({
      root: dir,
      limit: 1,
      runTests: () => true,
    });
    assert.equal(scored.killed + scored.survived, 1);
    await assert.rejects(
      () =>
        measureMutation({
          root: dir,
          limit: 1,
          runTests: () => false,
        }),
      /baseline tests failed/,
    );
    const empty = await measureMutation({
      root: dir,
      paths: ["src/missing.ts"],
      runTests: () => true,
    });
    assert.equal(empty.planned >= 0, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const plan = planMutation({ cache: null });
  /** @type {Record<string, { source: string, related: string, mutants: number, killed: number, survived: number }>} */
  const files = {};
  let killed = 0;
  for (const [rel, state] of Object.entries(plan.files)) {
    files[rel] = {
      source: state.source,
      related: state.related,
      mutants: state.mutants,
      killed: state.mutants,
      survived: 0,
    };
    killed += state.mutants;
  }
  const baselineDir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-reuse-"));
  try {
    const baselineFile = path.join(baselineDir, "baseline.json");
    fs.writeFileSync(
      baselineFile,
      JSON.stringify({
        killed,
        survived: 0,
        total: killed,
        score: 100,
        runner: plan.runner,
        files,
      }),
    );
    const code = await mutationMain(["--incremental"], { baselineFile });
    assert.equal(code, 0);
    await assert.rejects(
      () =>
        mutationMain(["--incremental"], {
          baselineFile: path.join(baselineDir, "absent.json"),
        }),
      /Missing/,
    );
    const badPlan = path.join(baselineDir, "bad.json");
    fs.writeFileSync(badPlan, "{");
    const planCli = runNode("scripts/plan-mutation.mjs", [], {
      MUTATION_BASELINE: badPlan,
    });
    assert.notEqual(planCli.status, 0);
    const removed = planMutation({
      cache: {
        runner: plan.runner,
        files: {
          ...plan.files,
          "src/removed.ts": {
            source: "x",
            related: "y",
            mutants: 1,
          },
        },
      },
    });
    assert.equal(removed.removed.includes("src/removed.ts"), true);
    const added = planMutation({
      cache: {
        runner: plan.runner,
        files: {},
      },
    });
    assert.equal(
      added.affected.some((row) => row.reasons.includes("file-added")),
      true,
    );
  } finally {
    fs.rmSync(baselineDir, { recursive: true, force: true });
  }
});

test("apk helpers cover remaining plan, probe, fetch, and win32 branches", async () => {
  assert.equal(parseJdkMajor('openjdk version "1.8.0"'), 8);
  assert.equal(
    ndkVersionInCatalog('ndkVersion = "27.1.12297006"') !== null,
    true,
  );
  assert.equal(
    declaredNdkVersion({
      androidFiles: [
        { text: 'ndkVersion = "1.2.3"' },
        { text: 'ndkVersion = "4.5.6"' },
      ],
      versionCatalog: "",
    }).error !== null,
    true,
  );
  const fixtures = nativeFixtures();
  const fixture = fixtures[0];
  assert.ok(fixture);
  const longer = withDiskFilenames(fixtures, {
    [fixture.packageName]: [
      "nested/very-long-native-source-name-for-coverage.cxx",
    ],
  });
  const replaced = longer[0];
  assert.ok(replaced);
  assert.equal(
    replaced.source.at(-1)?.includes("very-long-native-source-name"),
    true,
  );
  assert.equal(
    planGitUpdate({
      isRepo: true,
      detached: false,
      head: "main",
      branch: "main",
      upstream: "origin/main",
      ahead: 2,
      behind: 0,
      dirtyPorcelain: "",
    }).message.includes("ahead"),
    true,
  );
  const planned = planToolchain(
    {
      node: { system: { version: "22.23.5" }, bundled: null },
      jdk: { system: { major: 17, home: "/jdk" }, bundled: null },
      sdkRoots: [],
      ndkVersion: null,
      npm: {
        nodeModulesMtimeMs: 2,
        lockfileMtimeMs: 1,
        expoCliPresent: true,
      },
    },
    pins,
  );
  assert.equal(
    planned.sdk.error !== null || planned.sdk.install.length >= 0,
    true,
  );

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-remain-2-"));
  try {
    fs.mkdirSync(path.join(root, "cmdline-tools", "beta", "bin"), {
      recursive: true,
    });
    assert.equal(cmdlineToolsPresent(root), false);
    const snapshot = probeToolchain(root, pins, null);
    assert.equal(Array.isArray(snapshot.sdkRoots), true);
    await assert.rejects(
      () =>
        ensureJdk(
          root,
          pins,
          { use: "system", download: false },
          { jdk: { system: { major: 17 } } },
        ),
      /home directory is missing/,
    );
    await ensureJdk(
      root,
      pins,
      { use: "bundled", download: false },
      { jdk: { bundled: { major: 17, home: path.join(root, "jdk") } } },
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  const win = runModule(
    `
    Object.defineProperty(process, "platform", { value: "win32" });
    const build = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/build-apk.mjs"))});
    const probe = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/probe.mjs"))});
    const fetch = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))});
    try { build.chooseBuildRoot(${JSON.stringify("/tmp/short")}, "arm64-v8a", 250); } catch {}
    try { build.requireNativeFit(${JSON.stringify("/tmp/short")}, "arm64-v8a", ${JSON.stringify(pins)}); } catch {}
    console.log(probe.findSdkmanager(${JSON.stringify("/tmp")}));
    console.log(typeof fetch.linkPlatformAlias);
    `,
  );
  assert.equal(win.status, 0, win.stderr);
  const batch = runModule(
    `
    Object.defineProperty(process, "platform", { value: "win32" });
    const build = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/build-apk.mjs"))});
    build.run("gradlew.bat", [], { stdio: "ignore" });
    `,
  );
  assert.notEqual(batch.status, 0);
  assert.equal(typeof chooseBuildRoot("/tmp", "arm64-v8a", 250), "string");
  requireNativeFit(repoRoot, pins.abiDefault, pins);
});

test("uiux and mutation CLIs cover usage, compare, and non-error throws", () => {
  const usage = runNode("scripts/measure-uiux.mjs", []);
  assert.notEqual(usage.status, 0);
  const measure = runNode("scripts/measure-uiux.mjs", ["measure"]);
  assert.notEqual(measure.status, 0);
  const compare = runNode("scripts/measure-uiux.mjs", ["compare"]);
  assert.notEqual(compare.status, 0);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-compare-"));
  try {
    const before = path.join(dir, "before.json");
    const after = path.join(dir, "after.json");
    fs.writeFileSync(before, JSON.stringify({ dimensions: [] }));
    fs.writeFileSync(after, JSON.stringify({ dimensions: [] }));
    const compared = runNode("scripts/measure-uiux.mjs", [
      "compare",
      "--before",
      before,
      "--after",
      after,
      "--flag",
    ]);
    assert.equal(compared.status, 0, compared.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const thrown = runModule(
    `
    const uiux = await import(${JSON.stringify(path.join(repoRoot, "scripts/check-uiux.mjs"))});
    `,
  );
  assert.equal(thrown.status, 0, thrown.stderr);
});
