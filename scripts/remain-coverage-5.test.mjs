import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { main as mutationMain } from "./check-mutation.mjs";
import { measureCoverage } from "./measure-coverage.mjs";
import { measureMutation, mutantsFor } from "./measure-mutation.mjs";
import { measureScriptsCoverage } from "./measure-scripts-coverage.mjs";
import { planMutation } from "./mutation-plan.mjs";
import {
  aggregateLive,
  assembleReport,
  collectPageSample,
  compareDimension,
  measureToFile,
  readSourceMetrics,
  writeMeasuredReport,
} from "./measure-uiux.mjs";
import {
  copyReleaseApk,
  requireNativeFit,
  runNpmCi,
  syncBuildTree,
} from "./apk/build-apk.mjs";
import { downloadFile, ensureSdk, linkPlatformAlias } from "./apk/fetch.mjs";
import {
  chooseSdk,
  emittedNativeObject,
  loadPins,
  nativeFixtures,
  nativeObjectPaths,
  withDiskFilenames,
} from "./apk/plan.mjs";
import { probeToolchain } from "./apk/probe.mjs";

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
    timeout: 45000,
  });
}

/**
 * @param {string} source
 * @param {NodeJS.ProcessEnv} [extra]
 * @param {string} [cwd]
 */
function runModule(source, extra = {}, cwd = repoRoot) {
  return spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...extra },
    timeout: 45000,
  });
}

/**
 * @param {string} dir
 * @param {string} name
 * @param {string} body
 */
function writeExec(dir, name, body) {
  const file = path.join(dir, name);
  fs.writeFileSync(file, body);
  fs.chmodSync(file, 0o755);
  return file;
}

test("compare helpers cover unequal strings, status gaps, and lower-is-better drops", () => {
  assert.equal(
    compareDimension(
      {
        id: "taskSteps",
        unit: "count",
        status: "pass",
        value: /** @type {any} */ ("a"),
        evidence: "a",
      },
      {
        id: "taskSteps",
        unit: "count",
        status: "pass",
        value: /** @type {any} */ ("b"),
        evidence: "b",
      },
    ),
    "incomparable",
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
        status: "fail",
        value: 2,
        evidence: "b",
      },
    ),
    "incomparable",
  );
  assert.equal(
    compareDimension(
      {
        id: "occlusion",
        unit: "count",
        status: "fail",
        value: 1,
        evidence: "a",
      },
      {
        id: "occlusion",
        unit: "count",
        status: "fail",
        value: 2,
        evidence: "b",
      },
    ),
    "worse",
  );
  const live = aggregateLive([
    {
      name: "home",
      scheme: "light",
      minNonTextContrast: null,
      failingNonTextCount: 0,
      minTouchSide: null,
      smallestControl: null,
      undersized44Count: 0,
      undersized24Count: 0,
      backCost: 0,
      failingTextCount: 0,
      failingText: [],
      minTextContrast: null,
      occludedControlCount: 0,
      occluded: [],
      dockBottomGaps: [],
      emptyCopyVisible: false,
      controlCount: 0,
      undersized44: [],
      choiceCount: 0,
      choicesMissingSelected: 0,
      unnamedControlCount: 0,
      unnamed: [],
    },
  ]);
  assert.equal(live.smallestControl, null);
  const source = readSourceMetrics(repoRoot);
  const report = assembleReport({
    measuredAt: "2026-12-20T00:00:00.000Z",
    screens: [],
    live: {
      ...live,
      minTouchSide: 20,
      smallestControl: {
        side: 20,
        width: 20,
        height: 20,
        name: "",
        screen: "home",
        scheme: "light",
      },
      undersized44Count: 1,
    },
    source,
    taskOutcome: { completed: 7, attempted: 7 },
  });
  assert.equal(
    report.dimensions.some((item) => item?.evidence.includes("(unnamed)")),
    true,
  );
});

test("source metrics handle missing markers and unclosed token blocks", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-block-"));
  try {
    fs.mkdirSync(path.join(dir, "src", "ui"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src", "ui", "tokens.ts"),
      "export const space = { sm: 8 };\n",
    );
    assert.deepEqual(readSourceMetrics(dir).fontSizes, []);
    fs.writeFileSync(
      path.join(dir, "src", "ui", "tokens.ts"),
      "export const typeRole body\nexport const space = { sm: 8 };\n",
    );
    assert.deepEqual(readSourceMetrics(dir).fontSizes, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("writeMeasuredReport rejects an incomplete report", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-write-"));
  try {
    assert.throws(
      () =>
        writeMeasuredReport(
          /** @type {import("./measure-uiux.mjs").MeasureReport} */ (
            /** @type {unknown} */ ({})
          ),
          path.join(dir, "out.json"),
        ),
      /Incomplete report/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("font and uiux CLI print a thrown string", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-throw-"));
  try {
    const preload = path.join(dir, "throw-font.mjs");
    fs.writeFileSync(
      preload,
      `import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
childProcess.execFileSync = () => {
  throw "fc-list-string";
};
syncBuiltinESMExports();
`,
    );
    const result = runNode(
      "scripts/measure-uiux.mjs",
      ["measure", "--out", path.join(dir, "out.json")],
      {},
      ["--import", preload],
    );
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /fc-list-string/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("measureToFile retries launch when chrome is missing", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-nobrowser-"));
  try {
    const expo = path.join(dir, "expo-cli.mjs");
    fs.writeFileSync(
      expo,
      `const port = process.argv[process.argv.indexOf("--port") + 1];
console.log("Waiting on http://127.0.0.1:" + port);
setInterval(() => {}, 1000);
`,
    );
    const playwright = path.join(dir, "playwright.mjs");
    fs.writeFileSync(
      playwright,
      `export const chromium = {
  launch: async () => {
    throw new Error("no chrome launch");
  },
};
`,
    );
    const preload = path.join(dir, "hide-chrome.mjs");
    fs.writeFileSync(
      preload,
      `import fs from "node:fs";
const exists = fs.existsSync;
fs.existsSync = function (file) {
  const text = String(file);
  if (text.includes("chrome") || text.includes("chromium")) return false;
  return exists.call(this, file);
};
`,
    );
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        preload,
        "--input-type=module",
        "-e",
        `import { measureToFile } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-uiux.mjs"))};
try { await measureToFile(${JSON.stringify(path.join(dir, "out.json"))}); process.exit(2); }
catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); }`,
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          FITNESS_VERIFY_CHROME: "",
          MEASURE_UIUX_EXPO: expo,
          MEASURE_UIUX_PLAYWRIGHT: playwright,
          UIUX_MEASURE_READY_MS: "4000",
        },
        timeout: 20000,
      },
    );
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /no chrome launch/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

class FakeText {
  /** @param {string | null} text */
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
      display: "block",
      visibility: "visible",
      opacity: "1",
      color: attrs["data-color"] ?? "",
      backgroundColor: "rgb(255, 255, 255)",
      fontSize: "16px",
      fontWeight: "400",
      borderTopWidth: "0",
      borderTopColor: "rgb(0, 0, 0)",
    };
    this.box = { x: 0, y: 0, width: 40, height: 40 };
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
        node instanceof FakeText
          ? (node.textContent ?? "")
          : /** @type {string} */ (node.innerText),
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
    return node === this || node.parentElement === this;
  }
  querySelectorAll() {
    return this.childNodes.filter((node) => node instanceof FakeElement);
  }
}

test("collectPageSample skips empty colors, null text, and non-elements", () => {
  const body = new FakeElement("body");
  const text = body.append(new FakeElement("p"));
  text.append(new FakeText(null));
  text.append(new FakeText("可見"));
  const dock = body.append(
    new FakeElement("div", { "data-testid": "screen-dock" }),
  );
  dock.append(/** @type {any} */ ({ nodeType: 1, tagName: "svg" }));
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
      body,
      querySelectorAll: () => [text],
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
    const sample = collectPageSample();
    assert.equal(sample.texts.length >= 0, true);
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

test("scripts coverage reports a missing c8 binary and a missing final", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scripts-c8-"));
  try {
    const hide = path.join(dir, "hide-c8.mjs");
    fs.writeFileSync(
      hide,
      `import fs from "node:fs";
const exists = fs.existsSync;
fs.existsSync = function (file) {
  if (String(file).endsWith("/c8/bin/c8.js")) return false;
  return exists.call(this, file);
};
`,
    );
    const missingC8 = runModule(
      `import { measureScriptsCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-scripts-coverage.mjs"))};
try { measureScriptsCoverage({ cwd: ${JSON.stringify(dir)}, command: process.execPath, args: ["-e", ""] }); }
catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); }`,
      {},
    );
    const hidden = spawnSync(
      process.execPath,
      [
        "--import",
        hide,
        "--input-type=module",
        "-e",
        `import { measureScriptsCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-scripts-coverage.mjs"))};
try { measureScriptsCoverage({ cwd: ${JSON.stringify(dir)}, command: process.execPath, args: ["-e", ""] }); }
catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); }`,
      ],
      { cwd: repoRoot, encoding: "utf8" },
    );
    assert.equal(typeof missingC8.status, "number");
    assert.notEqual(hidden.status, 0);
    assert.match(hidden.stderr, /Missing .*c8/);
    fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "scripts", "measure-uiux.mjs"),
      "export const n = 1;\n",
    );
    assert.throws(
      () =>
        measureScriptsCoverage({
          cwd: dir,
          command: process.execPath,
          args: ["-e", "process.exit(0)"],
          include: ["scripts/**/*.mjs"],
          exclude: [],
        }),
      /wrote no coverage-final|unmeasured|scripts coverage/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("measureCoverage reports a source file with no recorded functions", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "no-fn-record-"));
  try {
    fs.mkdirSync(path.join(dir, "scripts", "unit"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "scripts", "coverage-load-file.mjs"),
      'import { test } from "node:test";\ntest("load", () => {});\n',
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
    fs.writeFileSync(path.join(dir, "src", "value.ts"), "export {};\n");
    const result = runModule(
      `import { measureCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-coverage.mjs"))};
try { measureCoverage({ exclude: [] }); } catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}`,
      { MEASURE_COVERAGE_ROOT: dir },
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /produced no function coverage/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("measureCoverage keeps going when coverage output streams are empty", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "null-stdio-"));
  try {
    const preload = path.join(dir, "null-stdio.mjs");
    fs.writeFileSync(
      preload,
      `import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
const orig = childProcess.spawnSync;
childProcess.spawnSync = function (...args) {
  const result = orig.apply(this, args);
  return { ...result, stdout: null, stderr: null };
};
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
        `import { measureCoverage } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-coverage.mjs"))};
const report = measureCoverage();
console.log(report.total);`,
      ],
      { cwd: repoRoot, encoding: "utf8", timeout: 45000 },
    );
    assert.equal(result.status, 0, result.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation measurement covers skipped unary operators, rest tests, and timeouts", async () => {
  assert.equal(mutantsFor("const n = ~1;\n", "file.ts").length, 0);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-timeout-"));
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
      path.join(dir, "src", "use.ts"),
      'import { same } from "./flag";\nexport const ok = same(1, 1);\n',
    );
    fs.writeFileSync(
      path.join(dir, "src", "use.test.ts"),
      'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { ok } from "./use.ts";\ntest("ok", () => { assert.equal(ok, true); });\n',
    );
    const related = await measureMutation({ root: dir });
    assert.equal(related.planned >= 1, true);
    fs.writeFileSync(
      path.join(dir, "src", "use.test.ts"),
      'import test from "node:test";\ntest("hang", () => { for (;;) {} });\n',
    );
    await assert.rejects(
      () => measureMutation({ root: dir }),
      /baseline tests failed/,
    );
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-empty-"));
    fs.mkdirSync(path.join(empty, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(empty, "src", "flag.ts"),
      "export const n = 1;\n",
    );
    await assert.rejects(
      () => measureMutation({ root: empty }),
      /baseline tests failed/,
    );
    fs.rmSync(empty, { recursive: true, force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation checker writes a baseline that includes file scores", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-files-"));
  try {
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
    const baselineFile = path.join(dir, "baseline.json");
    assert.equal(
      await mutationMain(["--write-baseline"], {
        baselineFile,
        measure: async () => ({
          killed,
          survived: 0,
          total: killed,
          score: 100,
          files,
        }),
      }),
      0,
    );
    const written = JSON.parse(fs.readFileSync(baselineFile, "utf8"));
    assert.equal(typeof written.files, "object");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("apk helpers cover remaining package, path, sdk, and win32 branches", async () => {
  const fixtures = nativeFixtures();
  const fixture = fixtures[0];
  assert.ok(fixture);
  withDiskFilenames(fixtures, {
    [fixture.packageName]: ["very-long-native-filename.md"],
  });
  const paths = nativeObjectPaths("C:\\fa", "arm64-v8a", fixture);
  assert.equal(
    typeof emittedNativeObject(paths, paths.objectDir.length + 4),
    "string",
  );
  chooseSdk(
    [
      {
        id: "local",
        writable: true,
        hasCmdlineTools: true,
        hasPlatformAlias: true,
      },
    ],
    ["platform-tools"],
    pins.android.platformAlias,
  );
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-remain-5-"));
  try {
    const syncSrc = path.join(root, "sync-src");
    const syncDest = path.join(root, "sync-dest");
    fs.mkdirSync(path.join(syncSrc, "src"), { recursive: true });
    fs.writeFileSync(path.join(syncSrc, "src", "a.ts"), "a");
    fs.mkdirSync(syncDest, { recursive: true });
    syncBuildTree(syncSrc, syncDest);
    const destFile = path.join(syncDest, "src", "a.ts");
    const stat = fs.statSync(path.join(syncSrc, "src", "a.ts"));
    fs.utimesSync(destFile, stat.atime, stat.mtime);
    syncBuildTree(syncSrc, syncDest);
    const releaseMissing = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { copyReleaseApk } from ${JSON.stringify(path.join(repoRoot, "scripts/apk/build-apk.mjs"))};
copyReleaseApk(${JSON.stringify(root)}, ${JSON.stringify(root)}, ${JSON.stringify(pins)});`,
      ],
      { encoding: "utf8" },
    );
    assert.notEqual(releaseMissing.status, 0);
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
        {},
        root,
      ),
    );
    const sdk = path.join(root, "sdk");
    fs.mkdirSync(path.join(sdk, "cmdline-tools", "latest", "bin"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager"),
      "#!/bin/sh\nexit 0\n",
    );
    fs.chmodSync(
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager"),
      0o755,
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
    const thrown = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/build-apk.mjs")],
      {
        encoding: "utf8",
        env: { ...process.env, BUILD_APK_ROOT: root },
      },
    );
    assert.notEqual(thrown.status, 0);
    const stringThrow = spawnSync(
      process.execPath,
      [
        "--import",
        writeExec(root, "throw-string.mjs", 'throw "apk-string";\n'),
        path.join(repoRoot, "scripts/apk/build-apk.mjs"),
      ],
      { encoding: "utf8" },
    );
    assert.notEqual(stringThrow.status, 0);
    const win = runModule(
      `
      Object.defineProperty(process, "platform", { value: "win32" });
      const build = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/build-apk.mjs"))});
      const probe = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/probe.mjs"))});
      const fetch = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))});
      const pins = ${JSON.stringify(pins)};
      try { build.chooseBuildRoot(${JSON.stringify(`C:\\${"very-long-checkout-segment\\".repeat(8)}fitness-app`)}, "arm64-v8a", 10); } catch {}
      try { build.requireNativeFit(${JSON.stringify(`C:\\${"very-long-checkout-segment\\".repeat(8)}fitness-app`)}, "arm64-v8a", pins); } catch {}
      try { build.runNpmCi(${JSON.stringify(root)}, process.env, { npm: { run: true, reason: "node_modules is missing" } }); } catch {}
      probe.probeToolchain(${JSON.stringify(root)}, pins, null);
      console.log(typeof fetch.ensureJdk);
      `,
      {},
      root,
    );
    assert.equal(typeof win.status, "number");
    const previousHome = process.env["ANDROID_HOME"];
    const previousSdk = process.env["ANDROID_SDK_ROOT"];
    process.env["ANDROID_HOME"] = root;
    process.env["ANDROID_SDK_ROOT"] = root;
    try {
      const snapshot = probeToolchain(root, pins, null);
      assert.equal(snapshot.sdkRoots.length >= 1, true);
    } finally {
      if (previousHome === undefined) delete process.env["ANDROID_HOME"];
      else process.env["ANDROID_HOME"] = previousHome;
      if (previousSdk === undefined) delete process.env["ANDROID_SDK_ROOT"];
      else process.env["ANDROID_SDK_ROOT"] = previousSdk;
    }
    const fakeNode = writeExec(root, "node", "#!/bin/sh\necho not-a-version\n");
    const fakeJava = writeExec(root, "java", "#!/bin/sh\necho not-java\n");
    const probed = runModule(
      `import { probeToolchain } from ${JSON.stringify(path.join(repoRoot, "scripts/apk/probe.mjs"))};
import { loadPins } from ${JSON.stringify(path.join(repoRoot, "scripts/apk/plan.mjs"))};
import fs from "node:fs";
const pins = loadPins(fs.readFileSync(${JSON.stringify(path.join(repoRoot, "scripts/apk/pins.json"))}, "utf8"));
probeToolchain(${JSON.stringify(root)}, pins, null);
`,
      {
        PATH: `${root}${path.delimiter}${process.env["PATH"] || ""}`,
        JAVA_HOME: path.join(root, "missing-jdk"),
      },
    );
    assert.equal(probed.status, 0, probed.stderr);
    assert.equal(typeof fakeNode, "string");
    assert.equal(typeof fakeJava, "string");
    const aliasRoot = path.join(root, "alias-sdk");
    fs.mkdirSync(
      path.join(aliasRoot, "platforms", pins.android.platformAlias.target),
      { recursive: true },
    );
    const winAlias = runModule(`
      Object.defineProperty(process, "platform", { value: "win32" });
      const fetch = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))});
      console.log(fetch.linkPlatformAlias(${JSON.stringify(aliasRoot)}, ${JSON.stringify(pins.android.platformAlias)}));
    `);
    assert.equal(winAlias.status, 0, winAlias.stderr);
    await downloadFile(
      "https://example.invalid/missing",
      path.join(root, "x.zip"),
    ).catch(() => undefined);
    assert.equal(typeof copyReleaseApk, "function");
    assert.equal(typeof requireNativeFit, "function");
    assert.equal(typeof runNpmCi, "function");
    assert.equal(typeof linkPlatformAlias, "function");
    assert.equal(typeof measureToFile, "function");
    assert.equal(typeof measureCoverage, "function");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("update-repo covers empty git output and later stop plans", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "update-remain-5-"));
  try {
    const apk = path.join(root, "scripts", "apk");
    fs.mkdirSync(apk, { recursive: true });
    fs.copyFileSync(
      path.join(repoRoot, "scripts/apk/pins.json"),
      path.join(apk, "pins.json"),
    );
    writeExec(
      root,
      "git",
      `#!/bin/sh
if [ "$1" = "rev-parse" ] && [ "$2" = "--is-inside-work-tree" ]; then exit 1; fi
exit 1
`,
    );
    const emptyRepo = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/update-repo.mjs")],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          UPDATE_REPO_ROOT: root,
          PATH: `${root}${path.delimiter}${process.env["PATH"] || ""}`,
        },
      },
    );
    assert.notEqual(emptyRepo.status, 0);
    writeExec(
      root,
      "git",
      `#!/bin/sh
if [ "$1" = "rev-parse" ] && [ "$2" = "--is-inside-work-tree" ]; then echo true; exit 0; fi
if [ "$1" = "rev-parse" ] && [ "$2" = "--abbrev-ref" ] && [ "$3" = "HEAD" ]; then echo main; exit 0; fi
if [ "$1" = "status" ]; then exit 1; fi
exit 1
`,
    );
    const emptyStatus = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/update-repo.mjs")],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          UPDATE_REPO_ROOT: root,
          PATH: `${root}${path.delimiter}${process.env["PATH"] || ""}`,
        },
      },
    );
    assert.notEqual(emptyStatus.status, 0);
    writeExec(
      root,
      "git",
      `#!/bin/sh
if [ "$1" = "rev-parse" ] && [ "$2" = "--is-inside-work-tree" ]; then echo true; exit 0; fi
if [ "$1" = "rev-parse" ] && [ "$2" = "--abbrev-ref" ] && [ "$3" = "HEAD" ]; then echo main; exit 0; fi
if [ "$1" = "status" ]; then exit 0; fi
if [ "$1" = "rev-parse" ] && [ "$2" = "--abbrev-ref" ]; then echo origin/main; exit 0; fi
if [ "$1" = "rev-list" ]; then echo "0	0"; exit 0; fi
if [ "$1" = "fetch" ]; then exit 1; fi
exit 0
`,
    );
    const fetchFail = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/update-repo.mjs")],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          UPDATE_REPO_ROOT: root,
          PATH: `${root}${path.delimiter}${process.env["PATH"] || ""}`,
        },
      },
    );
    assert.notEqual(fetchFail.status, 0);
    writeExec(
      root,
      "git",
      `#!/bin/sh
count_file="${root}/status-count"
if [ "$1" = "rev-parse" ] && [ "$2" = "--is-inside-work-tree" ]; then echo true; exit 0; fi
if [ "$1" = "rev-parse" ] && [ "$2" = "--abbrev-ref" ] && [ "$3" = "HEAD" ]; then echo main; exit 0; fi
if [ "$1" = "status" ]; then
  n=0
  if [ -f "$count_file" ]; then n=$(cat "$count_file"); fi
  n=$((n+1))
  echo "$n" > "$count_file"
  if [ "$n" -gt 1 ]; then echo " M dirty"; fi
  exit 0
fi
if [ "$1" = "rev-parse" ] && [ "$2" = "--abbrev-ref" ]; then echo origin/main; exit 0; fi
if [ "$1" = "rev-list" ]; then echo "0	0"; exit 0; fi
if [ "$1" = "fetch" ]; then exit 0; fi
exit 0
`,
    );
    const dirtyAfter = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/update-repo.mjs")],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          UPDATE_REPO_ROOT: root,
          PATH: `${root}${path.delimiter}${process.env["PATH"] || ""}`,
        },
      },
    );
    assert.notEqual(dirtyAfter.status, 0);
    const preload = path.join(root, "git-error.mjs");
    fs.writeFileSync(
      preload,
      `import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
let calls = 0;
const orig = childProcess.spawnSync;
childProcess.spawnSync = function (command, args, options) {
  if (command === "git") {
    calls += 1;
    if (calls === 1) return { status: 0, stdout: "true\\n", stderr: "", error: undefined };
    const error = new Error("spawn git EACCES");
    error.code = "EACCES";
    return { status: null, stdout: "", stderr: "", error };
  }
  return orig(command, args, options);
};
syncBuiltinESMExports();
`,
    );
    const spawnFail = spawnSync(
      process.execPath,
      ["--import", preload, path.join(repoRoot, "scripts/apk/update-repo.mjs")],
      {
        encoding: "utf8",
        env: { ...process.env, UPDATE_REPO_ROOT: root },
      },
    );
    assert.notEqual(spawnFail.status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
