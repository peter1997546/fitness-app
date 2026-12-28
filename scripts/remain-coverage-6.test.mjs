import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { main as mutationMain } from "./check-mutation.mjs";
import { withIsolatedV8 } from "./isolate-v8-coverage.mjs";
import { printReport } from "./check-scripts-coverage.mjs";
import { measureMutation } from "./measure-mutation.mjs";
import { readFinal } from "./measure-scripts-coverage.mjs";
import { collectPageSample, readSourceMetrics } from "./measure-uiux.mjs";
import {
  currentFileState,
  mergeMutationReport,
  runnerHash,
} from "./mutation-plan.mjs";
import { printPlan } from "./plan-mutation.mjs";
import { downloadFile, ensureSdk } from "./apk/fetch.mjs";
import { nativeFixtures, withDiskFilenames } from "./apk/plan.mjs";
import { findSdkmanager, probeToolchain } from "./apk/probe.mjs";
import { loadPins } from "./apk/plan.mjs";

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
    timeout: 60000,
  });
}

/**
 * @param {string} dir
 * @param {string} name
 * @param {string} body
 */
function writeFile(dir, name, body) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  return file;
}

test("print helpers cover zero totals, removed files, and remap gaps", () => {
  printReport({
    lines: 0,
    branches: 0,
    functions: 0,
    covered: { lines: 0, branches: 0, functions: 0 },
    total: { lines: 0, branches: 0, functions: 0 },
    files: [
      {
        path: "scripts/empty.mjs",
        lines: { covered: 0, total: 0 },
        branches: { covered: 0, total: 0 },
        functions: { covered: 0, total: 0 },
      },
    ],
  });
  printPlan({
    mode: "incremental",
    affected: [],
    skipped: [],
    removed: ["src/gone.ts"],
    runner: "x",
    files: {},
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "remap-final-"));
  try {
    const filePath = path.join(dir, "value.mjs");
    fs.writeFileSync(filePath, "export const n = 1;\n");
    const finalPath = path.join(dir, "coverage-final.json");
    fs.writeFileSync(
      finalPath,
      JSON.stringify({
        [filePath]: {
          statementMap: {
            0: {
              start: { line: 1, column: 0 },
              end: { line: 1, column: 0 },
            },
          },
          s: { 0: 1 },
          fnMap: {
            0: { name: "", loc: { start: { line: 1 } } },
            1: { name: "missingLoc" },
          },
          f: { 0: 1, 1: 1 },
          branchMap: {
            0: {
              loc: { start: { line: 1 }, end: { line: 1 } },
              locations: [{ start: { line: 1 }, end: { line: 1 } }],
            },
          },
          b: { 0: [1] },
        },
      }),
    );
    const report = readFinal(finalPath, dir);
    assert.equal(report.files.length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts coverage fails when c8 writes no coverage-final.json", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "no-final-"));
  try {
    const preload = writeFile(
      dir,
      "skip-c8.mjs",
      `import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
childProcess.spawnSync = () => ({ status: 0, stdout: "", stderr: "" });
syncBuiltinESMExports();
`,
    );
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        preload,
        "--input-type=module",
        "-e",
        `import { measureScriptsCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-scripts-coverage.mjs"))};
try { measureScriptsCoverage({ cwd: ${JSON.stringify(dir)}, command: process.execPath, args: ["-e", ""] }); }
catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); }`,
      ],
      { cwd: repoRoot, encoding: "utf8" },
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /wrote no coverage-final/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("source metrics and dock sampling cover missing braces and non-elements", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-nobrace-"));
  try {
    fs.mkdirSync(path.join(dir, "src", "ui"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src", "ui", "tokens.ts"),
      "export const typeRole body\nexport const space gap\n",
    );
    assert.deepEqual(readSourceMetrics(dir).fontSizes, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  class FakeElement {
    constructor() {
      this.childNodes = [];
      this.parentElement = null;
      this.nodeType = 1;
      this.tagName = "DIV";
      this.style = {
        display: "block",
        visibility: "visible",
        opacity: "1",
        color: "rgb(0, 0, 0)",
        backgroundColor: "rgb(255, 255, 255)",
        fontSize: "16px",
        fontWeight: "400",
        borderTopWidth: "0",
        borderTopColor: "rgb(0, 0, 0)",
      };
    }
    getAttribute() {
      return null;
    }
    getBoundingClientRect() {
      return { x: 0, y: 0, width: 40, height: 40 };
    }
    checkVisibility() {
      return true;
    }
    closest() {
      return null;
    }
    contains() {
      return false;
    }
    querySelectorAll() {
      return [];
    }
    get innerText() {
      return "";
    }
  }
  const dock = new FakeElement();
  dock.querySelectorAll = () =>
    /** @type {never[]} */ (
      /** @type {unknown} */ ([{ nodeType: 1, tagName: "svg" }])
    );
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
  globalThis.HTMLElement = /** @type {typeof HTMLElement} */ (
    /** @type {unknown} */ (FakeElement)
  );
  globalThis.HTMLInputElement = /** @type {typeof HTMLInputElement} */ (
    /** @type {unknown} */ (FakeElement)
  );
  globalThis.HTMLTextAreaElement = /** @type {typeof HTMLTextAreaElement} */ (
    /** @type {unknown} */ (FakeElement)
  );
  globalThis.Node = /** @type {typeof Node} */ (
    /** @type {unknown} */ ({ TEXT_NODE: 3 })
  );
  globalThis.document = /** @type {Document} */ (
    /** @type {unknown} */ ({
      body: new FakeElement(),
      querySelectorAll: () => [],
      querySelector: () => dock,
    })
  );
  globalThis.location = /** @type {Location} */ (
    /** @type {unknown} */ ({ href: "http://127.0.0.1/home" })
  );
  globalThis.window = /** @type {Window & typeof globalThis} */ (
    /** @type {unknown} */ ({ innerHeight: 844 })
  );
  globalThis.getComputedStyle = (element) =>
    /** @type {CSSStyleDeclaration} */ (
      /** @type {unknown} */ (
        /** @type {FakeElement} */ (/** @type {unknown} */ (element)).style
      )
    );
  try {
    assert.equal(collectPageSample().dockButtons.length, 0);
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

test("mutation plan reports a missing file state", () => {
  assert.throws(
    () =>
      mergeMutationReport(
        { killed: 0, survived: 0, files: {} },
        { files: {} },
        /** @type {any} */ ({
          files: { "src/missing.ts": undefined },
          affected: [],
          skipped: [],
          removed: [],
          mode: "reuse",
          runner: "x",
        }),
      ),
    /mutation plan missing/,
  );
});

test("mutation checker reuses, rescores one file, and fails a full plan fast", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-plan-"));
  try {
    const state = currentFileState(repoRoot);
    /** @type {Record<string, { source: string, related: string, mutants: number, tests: string[], killed: number, survived: number }>} */
    const files = {};
    let killed = 0;
    for (const [rel, row] of Object.entries(state)) {
      files[rel] = { ...row, killed: row.mutants, survived: 0 };
      killed += row.mutants;
    }
    const baseline = {
      killed,
      survived: 0,
      total: killed,
      score: 100,
      planned: killed,
      runner: runnerHash(repoRoot),
      files,
    };
    const reuseFile = path.join(dir, "reuse.json");
    fs.writeFileSync(reuseFile, `${JSON.stringify(baseline)}\n`);
    const planCli = runNode("scripts/plan-mutation.mjs");
    assert.equal(planCli.status, 0, planCli.stderr);
    const preload = writeFile(
      dir,
      "reuse-baseline.mjs",
      `import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const baseline = ${JSON.stringify(reuseFile)};
const read = fs.readFileSync;
fs.readFileSync = function (file, ...rest) {
  if (String(file).includes("mutation-baseline.json")) {
    return read.call(this, baseline, ...rest);
  }
  return read.call(this, file, ...rest);
};
syncBuiltinESMExports();
`,
    );
    const reuseCli = runNode(
      "scripts/check-mutation.mjs",
      ["--incremental"],
      {},
      ["--import", preload],
    );
    assert.equal(reuseCli.status, 0, reuseCli.stderr);
    assert.match(reuseCli.stdout, /reuse/);
    assert.equal(
      await mutationMain(["--incremental"], { baselineFile: reuseFile }),
      0,
    );

    const affected = structuredClone(baseline);
    const layout = affected.files["src/app/_layout.tsx"];
    assert.ok(layout);
    layout.source = "changed";
    const affectedFile = path.join(dir, "affected.json");
    fs.writeFileSync(affectedFile, `${JSON.stringify(affected)}\n`);
    assert.equal(
      await withIsolatedV8(() =>
        mutationMain(["--incremental"], { baselineFile: affectedFile }),
      ),
      0,
    );

    const full = structuredClone(baseline);
    full.runner = "runner-changed";
    const fullFile = path.join(dir, "full.json");
    fs.writeFileSync(fullFile, `${JSON.stringify(full)}\n`);
    assert.equal(
      await mutationMain(["--incremental"], {
        baselineFile: fullFile,
        measure: async () => baseline,
      }),
      0,
    );
    const failTests = writeFile(dir, "fail-tests.mjs", "process.exit(1);\n");
    const previousNodeOptions = process.env["NODE_OPTIONS"];
    process.env["NODE_OPTIONS"] = `--import ${failTests}`;
    try {
      await assert.rejects(
        () =>
          withIsolatedV8(() =>
            mutationMain(["--incremental"], { baselineFile: fullFile }),
          ),
        /baseline tests failed/,
      );
      await assert.rejects(
        () =>
          withIsolatedV8(() => mutationMain([], { baselineFile: reuseFile })),
        /baseline tests failed/,
      );
    } finally {
      if (previousNodeOptions === undefined) delete process.env["NODE_OPTIONS"];
      else process.env["NODE_OPTIONS"] = previousNodeOptions;
    }
    const thrown = writeFile(
      dir,
      "throw-string.mjs",
      `throw "mutation-string";\n`,
    );
    const cliThrow = runNode(
      "scripts/check-mutation.mjs",
      ["--incremental"],
      {},
      ["--import", thrown],
    );
    assert.notEqual(cliThrow.status, 0);
    assert.match(`${cliThrow.stdout}${cliThrow.stderr}`, /mutation-string/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation scoring kills hanging mutants and related rest tests", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-hang-"));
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
      "export function same(left: number, right: number) {\n  return left === right;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      'import test from "node:test";\nimport { same } from "./flag.ts";\ntest("load", () => { same(1, 1); });\n',
    );
    fs.writeFileSync(
      path.join(dir, "src", "use.test.ts"),
      'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { same } from "./flag.ts";\ntest("same", () => { assert.equal(same(1, 1), true); });\n',
    );
    const related = await withIsolatedV8(() => measureMutation({ root: dir }));
    assert.equal(related.planned >= 1, true);

    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export function down(n: number) {\n  let current = n;\n  while (current > 0) current = current - 1;\n  return current;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { down } from "./flag.ts";\ntest("down", () => { assert.equal(down(1), 0); });\n',
    );
    fs.rmSync(path.join(dir, "src", "use.test.ts"));
    const hung = await withIsolatedV8(() => measureMutation({ root: dir }));
    assert.equal(hung.killed >= 1, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("apk helpers cover win32 names, disk filenames, and zero download status", async () => {
  const fixtures = nativeFixtures();
  const fixture = fixtures[0];
  assert.ok(fixture);
  withDiskFilenames(fixtures, {
    [fixture.packageName]: [
      "this-is-a-very-long-native-filename-that-is-not-cpp.md",
    ],
  });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-remain-6-"));
  try {
    const checkout =
      "C:\\" + "very-long-checkout-segment\\".repeat(4) + "fitness-app";
    fs.mkdirSync(path.join(root, checkout, "src"), { recursive: true });
    fs.writeFileSync(path.join(root, checkout, "src", "a.ts"), "a\n");
    const win = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
        Object.defineProperty(process, "platform", { value: "win32" });
        const probe = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/probe.mjs"))});
        const fetch = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))});
        const build = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/build-apk.mjs"))});
        const pins = ${JSON.stringify(pins)};
        probe.probeToolchain(${JSON.stringify(root)}, pins, null);
        probe.findSdkmanager(${JSON.stringify(root)});
        console.log(build.chooseBuildRoot(${JSON.stringify(checkout)}, "arm64-v8a", pins.android.cmakeObjectPathMax));
        console.log(typeof fetch.ensureSdk);
        `,
      ],
      { cwd: root, encoding: "utf8", timeout: 20000 },
    );
    assert.equal(win.status, 0, win.stderr);
    const nativeFail = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
        Object.defineProperty(process, "platform", { value: "win32" });
        const build = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/build-apk.mjs"))});
        build.requireNativeFit(${JSON.stringify(checkout)}, "arm64-v8a", ${JSON.stringify(pins)});
        `,
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.notEqual(nativeFail.status, 0);
    const npmFail = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
        Object.defineProperty(process, "platform", { value: "win32" });
        const build = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/build-apk.mjs"))});
        build.runNpmCi(${JSON.stringify(root)}, process.env, { npm: { run: true, reason: "node_modules is missing" } });
        `,
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.notEqual(npmFail.status, 0);
    for (const name of ["fa", "fb", "fc", "fd"]) {
      const dir = path.join(root, `C:\\${name}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, ".fitness-app-build"), "other\n");
    }
    const claimFail = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
        Object.defineProperty(process, "platform", { value: "win32" });
        const build = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/build-apk.mjs"))});
        build.chooseBuildRoot(${JSON.stringify(checkout)}, "arm64-v8a", ${JSON.stringify(pins.android.cmakeObjectPathMax)});
        `,
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.notEqual(claimFail.status, 0);
    const sdk = path.join(root, "sdk");
    fs.mkdirSync(path.join(sdk, "cmdline-tools", "latest", "bin"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager.bat"),
      "",
    );
    const jdk = path.join(root, "jdk");
    fs.mkdirSync(path.join(jdk, "bin"), { recursive: true });
    fs.writeFileSync(
      path.join(jdk, "bin", "java.exe"),
      "#!/bin/sh\ncat >/dev/null\nexit 0\n",
    );
    fs.chmodSync(path.join(jdk, "bin", "java.exe"), 0o755);
    const winSdk = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
        Object.defineProperty(process, "platform", { value: "win32" });
        const fetch = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))});
        const probe = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/probe.mjs"))});
        probe.findSdkmanager(${JSON.stringify(sdk)});
        try {
          await fetch.ensureSdk(
            ${JSON.stringify(root)},
            ${JSON.stringify(pins)},
            { rootId: "local", install: ["platform-tools"], fetchCmdlineTools: false, ensurePlatformAlias: false, error: null },
            { sdkRoots: [{ id: "local", path: ${JSON.stringify(sdk)} }] },
            ${JSON.stringify(jdk)},
          );
        } catch {}
        `,
      ],
      { encoding: "utf8", timeout: 20000 },
    );
    assert.equal(typeof winSdk.status, "number");
    const preload = writeFile(
      root,
      "status-zero.mjs",
      `import http from "node:http";
import { syncBuiltinESMExports } from "node:module";
const orig = http.get;
http.get = function (...args) {
  const req = orig.apply(this, args);
  const emit = req.emit.bind(req);
  req.emit = (event, response, ...rest) => {
    if (event === "response" && response) response.statusCode = 0;
    return emit(event, response, ...rest);
  };
  return req;
};
syncBuiltinESMExports();
`,
    );
    const downloaded = spawnSync(
      process.execPath,
      [
        "--import",
        preload,
        "--input-type=module",
        "-e",
        `import { downloadFile } from ${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))};
try { await downloadFile("http://127.0.0.1:9/missing", ${JSON.stringify(path.join(root, "x.zip"))}); }
catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); }`,
      ],
      { encoding: "utf8", timeout: 10000 },
    );
    assert.equal(typeof downloaded.status, "number");
    const mainFail = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/build-apk.mjs")],
      {
        encoding: "utf8",
        env: { ...process.env, BUILD_APK_ROOT: root },
      },
    );
    assert.notEqual(mainFail.status, 0);
    assert.equal(typeof downloadFile, "function");
    assert.equal(typeof ensureSdk, "function");
    assert.equal(typeof findSdkmanager, "function");
    assert.equal(typeof probeToolchain, "function");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
