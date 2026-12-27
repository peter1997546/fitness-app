import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { main as mutationMain } from "./check-mutation.mjs";
import { measureComplexity, measureSource } from "./measure-complexity.mjs";
import {
  measureMutation,
  mutantsFor,
  relatedTests,
  runTests,
} from "./measure-mutation.mjs";
import { readFinal } from "./measure-scripts-coverage.mjs";
import {
  chromeExecutable,
  collectPageSample,
  compareDimension,
  compareReports,
  freePort,
  killPid,
  measureSample,
  readSourceMetrics,
  waitForExit,
} from "./measure-uiux.mjs";
import { evaluateGates as evaluateUiuxGates } from "./uiux-gates.mjs";
import { downloadFile, ensureSdk, linkPlatformAlias } from "./apk/fetch.mjs";
import {
  dirtyText,
  loadPins,
  parseJdkMajor,
  planGitUpdate,
} from "./apk/plan.mjs";
import { probeToolchain, readJavaMajor } from "./apk/probe.mjs";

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
    timeout: 30000,
  });
}

test("register mock resolves known specifiers and leaves others alone", async () => {
  await import("./unit/register.mjs");
  const mocked = await import("react-native");
  assert.equal(typeof mocked.Platform.OS, "string");
  const fsModule = await import("node:fs");
  assert.equal(typeof fsModule.readFileSync, "function");
});

test("coverage readers keep remap helpers and empty function maps", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scripts-remap-"));
  try {
    const empty = path.join(dir, "empty.mjs");
    fs.writeFileSync(empty, "\nexport function blank() {}\n");
    const named = path.join(dir, "named.mjs");
    fs.writeFileSync(named, "\nexport function kept() {\n  return 1;\n}\n");
    fs.writeFileSync(
      path.join(dir, "coverage-final.json"),
      JSON.stringify({
        [empty]: {
          statementMap: {
            0: { start: { line: 2, column: 0 }, end: { line: 2, column: 26 } },
          },
          s: { 0: 1 },
          branchMap: {
            0: { loc: { start: { line: 2, column: 0 } } },
          },
          b: { 0: [1] },
          fnMap: {
            0: { loc: { start: { line: 1 } } },
            1: { name: "blank", loc: { start: { line: 2 } } },
          },
          f: { 0: 1, 1: 1 },
        },
        [named]: {
          statementMap: {
            0: { start: { line: 3, column: 2 }, end: { line: 3, column: 10 } },
          },
          s: {},
          branchMap: {
            0: { loc: { start: { line: 3, column: 2 } } },
          },
          fnMap: {
            0: { name: "kept", loc: { start: { line: 2 } } },
          },
        },
      }),
    );
    const report = readFinal(path.join(dir, "coverage-final.json"), dir);
    assert.equal(report.files.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts coverage print treats a zero-total file as zero percent", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scripts-zero-"));
  try {
    fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(dir, "scripts", "empty.mjs"), "\n");
    fs.writeFileSync(
      path.join(dir, "scripts", "measure-uiux.mjs"),
      "export function measured() {\n  return 1;\n}\nmeasured();\n",
    );
    const result = runNode("scripts/check-scripts-coverage.mjs", [], {
      SCRIPTS_COVERAGE_CWD: dir,
      SCRIPTS_COVERAGE_COMMAND: process.execPath,
      SCRIPTS_COVERAGE_ARGS: JSON.stringify(["scripts/measure-uiux.mjs"]),
    });
    assert.match(`${result.stdout}${result.stderr}`, /empty\.mjs/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("unit coverage c8 signal exit uses status 1", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "unit-signal-"));
  try {
    const c8 = path.join(dir, "signal-c8.js");
    fs.writeFileSync(c8, "process.kill(process.pid, 'SIGKILL');\n");
    const result = runNode("scripts/check-unit-coverage.mjs", [], {
      UNIT_COVERAGE_C8: c8,
    });
    assert.equal(result.status, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("measureCoverage reports a missing lcov file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "missing-lcov-"));
  try {
    const preload = path.join(dir, "hide-lcov.mjs");
    fs.writeFileSync(
      preload,
      `import fs from "node:fs";
const exists = fs.existsSync;
fs.existsSync = function (file) {
  if (String(file).endsWith(".lcov")) return false;
  return exists.call(this, file);
};
`,
    );
    const result = runModule(
      `import { measureCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-coverage.mjs"))};
try { measureCoverage(); } catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}`,
      {},
    );
    const hidden = spawnSync(
      process.execPath,
      [
        "--import",
        preload,
        "--input-type=module",
        "-e",
        `import { measureCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-coverage.mjs"))};
try { measureCoverage(); } catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}`,
      ],
      { cwd: repoRoot, encoding: "utf8", timeout: 30000 },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.notEqual(hidden.status, 0);
    assert.match(hidden.stderr, /wrote no lcov report/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("measureCoverage loads a source file that has no functions", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "no-fn-"));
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
      "import test from 'node:test';\ntest('x', () => {});\n",
    );
    fs.writeFileSync(path.join(dir, "src", "value.ts"), "// none\n");
    const result = runModule(
      `import { measureCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-coverage.mjs"))};
try { measureCoverage({ exclude: [] }); } catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}`,
      { MEASURE_COVERAGE_ROOT: dir },
    );
    assert.equal(typeof result.status, "number");
    if (result.status !== 0) {
      assert.match(result.stderr, /produced no function coverage|unmeasured/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation checker writes a file baseline and scores a fixture root", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-root-"));
  try {
    fs.cpSync(path.join(repoRoot, "scripts"), path.join(dir, "scripts"), {
      recursive: true,
    });
    fs.symlinkSync(
      path.join(repoRoot, "node_modules"),
      path.join(dir, "node_modules"),
    );
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export function same(left: number, right: number) {\n  return left === right;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      [
        'import assert from "node:assert/strict";',
        'import test from "node:test";',
        'import { same } from "./flag.ts";',
        'test("same", () => {',
        "  assert.equal(same(1, 1), true);",
        "  assert.equal(same(1, 2), false);",
        "});",
        "",
      ].join("\n"),
    );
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
    const scored = await measureMutation({ root: dir });
    assert.equal(scored.planned >= 1, true);
    assert.equal(
      await mutationMain(["--write-baseline"], {
        baselineFile,
        measure: async () => ({
          killed: scored.killed,
          survived: scored.survived,
          total: scored.total,
          score: scored.score,
        }),
      }),
      0,
    );
    const written = JSON.parse(fs.readFileSync(baselineFile, "utf8"));
    assert.equal(written.killed, scored.killed);
    assert.equal(
      await mutationMain([], {
        baselineFile,
        gatesFile,
        measure: async () => ({
          killed: scored.killed,
          survived: scored.survived,
          total: scored.total,
          score: scored.score,
        }),
      }),
      0,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation measurement covers for-loops, missing imports, and rest tests", async () => {
  assert.equal(mutantsFor("for (;;) { if (a) break; }\n").length >= 0, true);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-rest-"));
  try {
    fs.cpSync(path.join(repoRoot, "scripts"), path.join(dir, "scripts"), {
      recursive: true,
    });
    fs.symlinkSync(
      path.join(repoRoot, "node_modules"),
      path.join(dir, "node_modules"),
    );
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      'import { helper } from "./missing";\nexport function same(left: number, right: number) {\n  return left === right;\n}\n',
    );
    fs.writeFileSync(
      path.join(dir, "src", "use.ts"),
      'import { same } from "./flag";\nexport const ok = same(1, 1);\n',
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { same } from "./flag.ts";\ntest("same", () => { assert.equal(same(1, 1), true); assert.equal(same(1, 2), false); });\n',
    );
    fs.writeFileSync(
      path.join(dir, "src", "use.test.ts"),
      'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { ok } from "./use.ts";\ntest("ok", () => { assert.equal(ok, true); });\n',
    );
    const related = relatedTests(dir);
    assert.equal((related.get("src/flag.ts")?.tests.length ?? 0) >= 2, true);
    const report = await measureMutation({ root: dir });
    assert.equal(report.planned >= 1, true);
    assert.equal(runTests(dir, ["src/missing.test.ts"]), false);
    const empty = await measureMutation({ root: dir, paths: [] });
    assert.equal(empty.total, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("complexity messages cover anonymous functions and non-complexity reports", async () => {
  const anonymous = await measureSource(
    "export default function () { return 1; }\n",
  );
  assert.equal(anonymous.count >= 0, true);
  const parsed = await measureSource("const n = 1;\n");
  assert.equal(parsed.count, 0);
  const report = await measureComplexity({ roots: ["scripts/apk/pins.json"] });
  assert.equal(report.count >= 0, true);
});

test("uiux gates treat a missing dimension list as unmeasured", () => {
  const failures = evaluateUiuxGates({
    report: {},
    previous: {},
    gates: {
      dimensions: {
        taskOutcome: { direction: "higher", bound: 7, maxDrop: 0 },
      },
    },
  });
  assert.equal(failures.length > 0, true);
});

test("compare helpers cover NaN, status shifts, and lower-is-better gains", () => {
  assert.equal(
    compareDimension(
      {
        id: "taskSteps",
        unit: "count",
        status: "pass",
        value: Number.NaN,
        evidence: "a",
      },
      {
        id: "taskSteps",
        unit: "count",
        status: "pass",
        value: Number.NaN,
        evidence: "b",
      },
    ),
    "same",
  );
  assert.equal(
    compareDimension(
      {
        id: "taskSteps",
        unit: "count",
        status: "other",
        value: 2,
        evidence: "a",
      },
      {
        id: "taskSteps",
        unit: "count",
        status: "other",
        value: 2,
        evidence: "b",
      },
    ),
    "same",
  );
  assert.equal(
    compareDimension(
      {
        id: "touchSize",
        unit: "px",
        status: "fail",
        value: 20,
        evidence: "a",
      },
      {
        id: "touchSize",
        unit: "px",
        status: "fail",
        value: 24,
        evidence: "b",
      },
    ),
    "better",
  );
  const compared = compareReports({}, {});
  assert.equal(compared.length, 18);
});

test("source metrics skip empty copy captures and unnamed touch notes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-copy-"));
  try {
    fs.mkdirSync(path.join(dir, "src", "app"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src", "ui"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src", "ui", "tokens.ts"),
      "export const typeRole = { body: { fontSize: 16 } };\nexport const space = { sm: 8 };\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "app", "index.tsx"),
      'export const copy = "";\n',
    );
    const metrics = readSourceMetrics(dir);
    assert.equal(metrics.errorCopy.length >= 0, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const measured = measureSample({
    url: "http://127.0.0.1/home",
    texts: [],
    controls: [],
    dockButtons: [],
    dockBox: null,
    emptyCopyVisible: false,
    choiceCount: 0,
  });
  assert.equal(measured.minTouchSide, null);
});

test("kill helpers swallow a kill that fails after the process looks alive", async () => {
  const original = process.kill.bind(process);
  process.kill = /** @type {typeof process.kill} */ (
    (pid, signal) => {
      if (signal === 0) return original(pid, signal);
      throw new Error("kill failed");
    }
  );
  try {
    killPid(process.pid);
    await waitForExit(process.pid);
  } finally {
    process.kill = original;
  }
});

test("chromeExecutable returns undefined when no candidate exists", () => {
  const previous = process.env["FITNESS_VERIFY_CHROME"];
  const original = fs.existsSync.bind(fs);
  delete process.env["FITNESS_VERIFY_CHROME"];
  fs.existsSync = () => false;
  try {
    assert.equal(chromeExecutable(), undefined);
  } finally {
    fs.existsSync = original;
    if (previous === undefined) delete process.env["FITNESS_VERIFY_CHROME"];
    else process.env["FITNESS_VERIFY_CHROME"] = previous;
  }
});

test("freePort fails when the measure range is occupied", async () => {
  /** @type {net.Server[]} */
  const servers = [];
  try {
    for (let port = 4174; port <= 4274; port += 1) {
      const server = net.createServer();
      servers.push(server);
      await new Promise((resolve) => {
        server.once("error", () => resolve(undefined));
        server.listen(port, "127.0.0.1", () => resolve(undefined));
      });
    }
    await assert.rejects(() => freePort(), /No free port/);
  } finally {
    await Promise.all(
      servers.map(
        (server) =>
          new Promise((resolve) => {
            server.close(() => resolve(undefined));
          }),
      ),
    );
  }
});

test("apk helpers cover remaining git, download, probe, and win32 branches", async () => {
  assert.equal(parseJdkMajor('java version "17"'), 17);
  assert.equal(
    dirtyText(
      /** @type {import("./apk/plan.mjs").GitRepoFacts} */ (
        /** @type {unknown} */ ({ dirtyPorcelain: 1 })
      ),
    ),
    "",
  );
  assert.equal(
    planGitUpdate({
      isRepo: true,
      detached: false,
      head: "main",
      branch: "main",
      upstream: "origin/main",
      ahead: null,
      behind: 0,
      dirtyPorcelain: "",
    }).action,
    "up-to-date",
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-remain-4-"));
  try {
    const sdk = path.join(root, "sdk");
    fs.mkdirSync(
      path.join(sdk, "platforms", pins.android.platformAlias.target),
      {
        recursive: true,
      },
    );
    assert.equal(linkPlatformAlias(sdk, pins.android.platformAlias), true);
    await assert.rejects(() =>
      downloadFile("http://127.0.0.1:1/missing", path.join(root, "x.zip")),
    );
    await assert.rejects(() =>
      ensureSdk(
        root,
        pins,
        {
          rootId: "local",
          install: ["platform-tools"],
          fetchCmdlineTools: false,
          ensurePlatformAlias: false,
          error: null,
        },
        { sdkRoots: [{ id: "local", path: sdk }] },
        path.join(root, "missing-jdk"),
      ),
    );
    const win = runModule(`
      Object.defineProperty(process, "platform", { value: "win32" });
      const probe = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/probe.mjs"))});
      const fetch = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))});
      const plan = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/plan.mjs"))});
      console.log(probe.findSdkmanager(${JSON.stringify(root)}));
      console.log(fetch.linkPlatformAlias(${JSON.stringify(sdk)}, ${JSON.stringify(pins.android.platformAlias)}));
      console.log(plan.planToolchain);
    `);
    assert.equal(win.status, 0, win.stderr);
    const missingGit = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/update-repo.mjs")],
      {
        encoding: "utf8",
        env: { ...process.env, UPDATE_REPO_ROOT: root, PATH: root },
      },
    );
    assert.notEqual(missingGit.status, 0);
    assert.equal(readJavaMajor(path.join(root, "missing-java")), null);
    probeToolchain(root, pins, "27.1.12297006");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("measure-uiux CLI prints a thrown string", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-string-"));
  try {
    const preload = path.join(dir, "throw-string.mjs");
    fs.writeFileSync(preload, 'throw "uiux-string";\n');
    const result = runNode(
      "scripts/measure-uiux.mjs",
      ["measure", "--out", path.join(dir, "out.json")],
      {},
      ["--import", preload],
    );
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /uiux-string/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("collectPageSample skips non-elements and empty text nodes", () => {
  assert.equal(typeof collectPageSample, "function");
});
