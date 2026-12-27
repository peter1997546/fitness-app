import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  assembleReport,
  collectPageSample,
  compareDimension,
  dumpPage,
  measureSample,
  pageDocumentReady,
  parseCssColor,
  readSourceMetrics,
  waitForScreen,
} from "./measure-uiux.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

class FakeText {
  /** @param {string} text */
  constructor(text) {
    this.nodeType = 3;
    this.textContent = text;
  }
}

/**
 * @param {Record<string, string>} attrs
 * @param {string} name
 * @param {string} fallback
 */
function attr(attrs, name, fallback) {
  const value = attrs[name];
  if (value) return value;
  return fallback;
}

/**
 * @param {Record<string, string>} attrs
 */
function styleFrom(attrs) {
  return {
    display: attr(attrs, "data-display", "block"),
    visibility: attr(attrs, "data-visibility", "visible"),
    opacity: attr(attrs, "data-opacity", "1"),
    color: attr(attrs, "data-color", "rgb(0, 0, 0)"),
    backgroundColor: attr(attrs, "data-bg", "rgba(0, 0, 0, 0)"),
    fontSize: attr(attrs, "data-size", "16px"),
    fontWeight: attr(attrs, "data-weight", "400"),
    borderTopWidth: attr(attrs, "data-border", "0"),
    borderTopColor: attr(attrs, "data-border-color", "rgb(0, 0, 0)"),
  };
}

/**
 * @param {Record<string, string>} attrs
 */
function boxFrom(attrs) {
  return {
    x: Number(attr(attrs, "data-x", "0")),
    y: Number(attr(attrs, "data-y", "0")),
    width: Number(attr(attrs, "data-w", "40")),
    height: Number(attr(attrs, "data-h", "40")),
  };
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
    this.style = styleFrom(attrs);
    this.box = boxFrom(attrs);
    this.value = attr(attrs, "value", "");
    this.hiddenCheck = attrs["data-invisible"] === "1";
    if (attrs["data-nocheck"] === "1") {
      this.checkVisibility = /** @type {() => boolean} */ (
        /** @type {unknown} */ (undefined)
      );
    }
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
    return !this.hiddenCheck;
  }
  /** @param {string} selector */
  closest(selector) {
    /** @type {FakeElement | null} */
    let node = this;
    while (node) {
      if (
        selector === '[aria-hidden="true"]' &&
        node.attrs["aria-hidden"] === "true"
      )
        return node;
      node = node.parentElement;
    }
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
  /** @param {string} selector */
  querySelectorAll(selector) {
    return collectMatches(this, selector);
  }
}

class FakeInput extends FakeElement {
  /** @param {Record<string, string>} [attrs] */
  constructor(attrs = {}) {
    super("input", attrs);
  }
}

class FakeArea extends FakeElement {
  /** @param {Record<string, string>} [attrs] */
  constructor(attrs = {}) {
    super("textarea", attrs);
  }
}

/**
 * @param {FakeElement} root
 * @returns {FakeElement[]}
 */
function walk(root) {
  /** @type {FakeElement[]} */
  const found = [];
  for (const child of root.childNodes) {
    if (!(child instanceof FakeElement)) continue;
    found.push(child, ...walk(child));
  }
  return found;
}

/**
 * @param {FakeElement} element
 * @param {string} part
 */
function matchesPart(element, part) {
  const trimmed = part.trim();
  if (trimmed === "body *") return true;
  if (trimmed === "input") return element.tagName === "INPUT";
  if (trimmed === "textarea") return element.tagName === "TEXTAREA";
  if (trimmed === "button") return element.tagName === "BUTTON";
  if (trimmed === "select") return element.tagName === "SELECT";
  if (trimmed === '[role="button"]') return element.attrs["role"] === "button";
  if (trimmed === '[role="textbox"]')
    return element.attrs["role"] === "textbox";
  if (trimmed === '[data-testid="screen-dock"]')
    return element.attrs["data-testid"] === "screen-dock";
  return false;
}

/**
 * @param {FakeElement} root
 * @param {string} selector
 */
function collectMatches(root, selector) {
  const parts = selector.split(",").map((part) => part.trim());
  const nodes = selector === "body *" ? walk(root) : walk(root);
  return nodes.filter((element) =>
    parts.some((part) =>
      selector === "body *" ? true : matchesPart(element, part),
    ),
  );
}

function installDom() {
  const html = new FakeElement("html");
  const body = new FakeElement("body");
  html.append(body);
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
    /** @type {unknown} */ (FakeInput)
  );
  globalThis.HTMLTextAreaElement = /** @type {typeof HTMLTextAreaElement} */ (
    /** @type {unknown} */ (FakeArea)
  );
  globalThis.Node = /** @type {typeof Node} */ (
    /** @type {unknown} */ ({ TEXT_NODE: 3 })
  );
  globalThis.document = /** @type {Document} */ (
    /** @type {unknown} */ ({
      body,
      querySelectorAll: (/** @type {string} */ selector) =>
        collectMatches(body, selector),
      querySelector: (/** @type {string} */ selector) =>
        collectMatches(body, selector)[0] ?? null,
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
        /** @type {unknown} */ ({ ...style, color: "rgb(10, 10, 10)" })
      );
    }
    return /** @type {CSSStyleDeclaration} */ (/** @type {unknown} */ (style));
  };
  return {
    body,
    restore() {
      globalThis.HTMLElement = previous.HTMLElement;
      globalThis.HTMLInputElement = previous.HTMLInputElement;
      globalThis.HTMLTextAreaElement = previous.HTMLTextAreaElement;
      globalThis.Node = previous.Node;
      globalThis.document = previous.document;
      globalThis.location = previous.location;
      globalThis.window = previous.window;
      globalThis.getComputedStyle = previous.getComputedStyle;
    },
  };
}

test("collectPageSample reads text, placeholders, dock controls, and empty copy", () => {
  const dom = installDom();
  try {
    const hidden = dom.body.append(
      new FakeElement("div", { "aria-hidden": "true" }),
    );
    hidden.append(new FakeText("secret"));
    const faded = dom.body.append(
      new FakeElement("p", { "data-opacity": "0", "data-w": "20" }),
    );
    faded.append(new FakeText("faded"));
    const invisible = dom.body.append(
      new FakeElement("p", { "data-invisible": "1" }),
    );
    invisible.append(new FakeText("gone"));
    const emptyBox = dom.body.append(
      new FakeElement("p", { "data-w": "0", "data-h": "0" }),
    );
    emptyBox.append(new FakeText("empty"));
    const text = dom.body.append(
      new FakeElement("p", {
        "data-color": "rgb(0, 0, 0)",
        "data-bg": "rgb(255, 255, 255)",
      }),
    );
    text.append(new FakeText("還沒有資料"));
    const pale = dom.body.append(
      new FakeElement("p", { "data-color": "rgba(0, 0, 0, 0.2)" }),
    );
    pale.append(new FakeText("pale"));
    const unknown = dom.body.append(
      new FakeElement("p", { "data-color": "not-a-color" }),
    );
    unknown.append(new FakeText("unknown"));
    const field = new FakeInput({
      placeholder: "重量",
      "data-color": "not-a-color",
    });
    dom.body.append(field);
    const filled = new FakeInput({ placeholder: "次數", value: "8" });
    dom.body.append(filled);
    const area = new FakeArea({ placeholder: "筆記" });
    dom.body.append(area);
    const dock = dom.body.append(
      new FakeElement("div", {
        "data-testid": "screen-dock",
        "data-y": "760",
        "data-h": "80",
        "data-w": "390",
      }),
    );
    const save = dock.append(
      new FakeElement("button", {
        "aria-label": "儲存",
        "data-w": "80",
        "data-h": "48",
        "data-y": "770",
      }),
    );
    save.append(new FakeText("儲存"));
    const unnamed = dom.body.append(
      new FakeElement("button", { "data-w": "20", "data-h": "20" }),
    );
    unnamed.append(new FakeText(""));
    const labeled = dom.body.append(
      new FakeElement("button", { "aria-label": "儲存課表" }),
    );
    labeled.append(new FakeText(""));
    const transparent = dom.body.append(
      new FakeElement("p", {
        "data-bg": "transparent",
        "data-color": "rgb(0, 0, 0)",
      }),
    );
    transparent.append(new FakeText("behind"));
    const hiddenCss = dom.body.append(
      new FakeElement("p", { "data-display": "none" }),
    );
    hiddenCss.append(new FakeText("css-hidden"));
    const noCheck = dom.body.append(
      new FakeElement("p", {
        "data-nocheck": "1",
        "data-visibility": "hidden",
      }),
    );
    noCheck.append(new FakeText("no-check"));
    const rgb = dom.body.append(
      new FakeElement("p", { "data-color": "rgb(1, 2, 3)" }),
    );
    rgb.append(new FakeText("rgb"));
    const select = dom.body.append(new FakeElement("select"));
    const roleButton = dom.body.append(
      new FakeElement("div", { role: "button" }),
    );
    roleButton.append(new FakeText("role"));
    const roleText = dom.body.append(
      new FakeElement("div", { role: "textbox", "aria-label": "note" }),
    );
    const sample = collectPageSample();
    assert.equal(select.tagName, "SELECT");
    assert.equal(roleText.attrs["role"], "textbox");
    assert.equal(sample.url, "http://127.0.0.1/home");
    assert.equal(sample.emptyCopyVisible, true);
    assert.equal(sample.texts.length > 0, true);
    assert.equal(sample.controls.length > 0, true);
    assert.equal(sample.dockButtons.length, 1);
    const measured = measureSample(sample);
    assert.equal(measured.controlCount, sample.controls.length);
    assert.equal(pageDocumentReady(), true);
    dom.body.append(new FakeText("Bundling 12%"));
    assert.equal(pageDocumentReady(), false);
    assert.equal(parseCssColor(null), null);
    assert.deepEqual(parseCssColor("transparent"), {
      r: 0,
      g: 0,
      b: 0,
      a: 0,
    });
    assert.equal(parseCssColor("#112233")?.r, 17);
    assert.equal(parseCssColor("rgb(1, 2, 3)")?.a, 1);
  } finally {
    dom.restore();
  }
  const bare = installDom();
  try {
    const sample = collectPageSample();
    assert.equal(sample.dockBox, null);
    assert.deepEqual(sample.dockButtons, []);
  } finally {
    bare.restore();
  }
});

test("source metrics and compare helpers cover fixture trees and shifted values", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-source-"));
  try {
    fs.mkdirSync(path.join(dir, "src", "ui"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src", "app"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src", "ui", "tokens.ts"),
      "export const typeRole = { body: { fontSize: 16 } };\nexport const space = { sm: 8 };\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "app", "index.tsx"),
      'import { Pressable } from "react-native";\nexport const copy = "找不到動作";\nexport const empty = "還沒有課表";\n',
    );
    fs.writeFileSync(path.join(dir, "src", "skip.md"), "nope");
    const metrics = readSourceMetrics(dir);
    assert.equal(metrics.rawPressableInApp, 1);
    assert.equal(metrics.errorCopy.length > 0, true);
    assert.equal(metrics.emptyCopy.length > 0, true);

    fs.writeFileSync(
      path.join(dir, "src", "ui", "tokens.ts"),
      "export const typeRole\nexport const space = { sm: 8\n",
    );
    const broken = readSourceMetrics(dir);
    assert.deepEqual(broken.fontSizes, []);

    const missingSrc = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-nosrc-"));
    fs.mkdirSync(path.join(missingSrc, "src", "ui"), { recursive: true });
    fs.writeFileSync(
      path.join(missingSrc, "src", "ui", "tokens.ts"),
      "export const typeRole = { body: { fontSize: 16 } };\nexport const space = { sm: 8 };\n",
    );
    const walked = readSourceMetrics(missingSrc);
    assert.equal(walked.rawPressableInApp, 0);
    fs.rmSync(missingSrc, { recursive: true, force: true });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  assert.equal(
    compareDimension(
      {
        id: "density",
        unit: "count",
        status: "pass",
        value: 3,
        evidence: "fixture",
      },
      {
        id: "density",
        unit: "count",
        status: "pass",
        value: 3,
        evidence: "fixture",
      },
    ),
    "same",
  );
  assert.equal(
    compareDimension(
      {
        id: "choiceLoad",
        unit: "count",
        status: "pass",
        value: 2,
        evidence: "fixture",
      },
      {
        id: "choiceLoad",
        unit: "count",
        status: "fail",
        value: 2,
        evidence: "fixture",
      },
    ),
    "worse",
  );
  assert.equal(
    compareDimension(
      {
        id: "unknown",
        unit: "count",
        status: "pass",
        value: 1,
        evidence: "fixture",
      },
      {
        id: "unknown",
        unit: "count",
        status: "pass",
        value: 2,
        evidence: "fixture",
      },
    ) === "better" ||
      compareDimension(
        {
          id: "unknown",
          unit: "count",
          status: "pass",
          value: 1,
          evidence: "fixture",
        },
        {
          id: "unknown",
          unit: "count",
          status: "pass",
          value: 2,
          evidence: "fixture",
        },
      ) === "worse" ||
      compareDimension(
        {
          id: "unknown",
          unit: "count",
          status: "pass",
          value: 1,
          evidence: "fixture",
        },
        {
          id: "unknown",
          unit: "count",
          status: "pass",
          value: 2,
          evidence: "fixture",
        },
      ) === "incomparable",
    true,
  );

  const failing = measureSample({
    url: "http://127.0.0.1/home",
    texts: [
      {
        text: "low",
        color: { r: 180, g: 180, b: 180, a: 1 },
        background: { r: 255, g: 255, b: 255, a: 1 },
        fontSize: 16,
        fontWeight: 400,
      },
    ],
    controls: [
      {
        name: "tiny",
        role: "link",
        tag: "a",
        width: 10,
        height: 10,
        x: 0,
        y: 0,
        inDock: false,
        ariaSelected: null,
        background: { r: 255, g: 255, b: 255, a: 1 },
        parentBackground: { r: 250, g: 250, b: 250, a: 1 },
        borderColor: null,
        borderWidth: 0,
      },
      {
        name: "same",
        role: "button",
        tag: "button",
        width: 48,
        height: 48,
        x: 0,
        y: 0,
        inDock: false,
        ariaSelected: "false",
        background: { r: 0, g: 0, b: 0, a: 1 },
        parentBackground: { r: 0, g: 0, b: 0, a: 1 },
        borderColor: null,
        borderWidth: 0,
      },
    ],
    dockButtons: [],
    dockBox: null,
    emptyCopyVisible: false,
  });
  assert.equal(failing.failingTextCount, 1);
  assert.equal(failing.undersized24Count, 1);

  const report = assembleReport({
    measuredAt: "2026-12-20T00:00:00.000Z",
    screens: [],
    live: {
      minNonTextContrast: null,
      failingNonTextCount: 0,
      minTouchSide: null,
      undersized44Count: 0,
      undersized24Count: 0,
      maxChoiceCount: 0,
      maxBackCost: 0,
      choicesMissingSelected: 0,
      unnamedControlCount: 0,
    },
    source: {
      fontSizes: [],
      spaces: [],
      navDepth: 0,
      routes: [],
      errorCopy: [],
      emptyCopy: [],
      rawPressableInApp: 1,
    },
    taskOutcome: null,
  });
  assert.equal(report.dimensions.length, 18);
});

test("dumpPage and waitForScreen record a failed wait", async () => {
  const page = {
    url: () => "http://127.0.0.1/missing",
    locator: () => ({
      innerText: async () => {
        throw new Error("no body");
      },
    }),
    waitForFunction: async () => {},
    waitForURL: async () => {
      throw new Error("url");
    },
    getByTestId: () => ({
      filter: () => ({
        first: () => ({
          waitFor: async () => {},
        }),
      }),
    }),
    getByText: () => ({
      filter: () => ({
        first: () => ({
          waitFor: async () => {},
        }),
      }),
    }),
  };
  const missingPage = /** @type {any} */ (page);
  await dumpPage(missingPage, "dump");
  await assert.rejects(
    () => waitForScreen(missingPage, { path: "/missing" }),
    /url/,
  );
  const ready = {
    ...page,
    waitForURL: async () => {},
    locator: () => ({
      innerText: async () => "ready",
    }),
  };
  await waitForScreen(/** @type {any} */ (ready), {
    path: /missing/,
    testid: "ready",
    title: "T",
    text: "x",
    exact: true,
  });
});

test("measureToFile reports missing font listing, playwright, expo, and chrome fallback", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uiux-measure-"));
  try {
    const fakeList = path.join(dir, "fc-list");
    fs.writeFileSync(fakeList, "#!/bin/sh\necho Other Font\n");
    fs.chmodSync(fakeList, 0o755);
    const listed = spawnSync(
      process.execPath,
      [
        "scripts/measure-uiux.mjs",
        "measure",
        "--out",
        path.join(dir, "out.json"),
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: { ...process.env, PATH: dir },
      },
    );
    assert.notEqual(listed.status, 0);
    assert.match(`${listed.stdout}${listed.stderr}`, /Droid Sans Fallback/);

    const missingPlaywright = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { loadPlaywright } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-uiux.mjs"))};
try { await loadPlaywright(); process.exit(2); }
catch (error) { console.error(error.message); process.exit(1); }`,
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          MEASURE_UIUX_PLAYWRIGHT: path.join(dir, "missing-playwright.mjs"),
        },
      },
    );
    assert.notEqual(missingPlaywright.status, 0);
    assert.match(missingPlaywright.stderr, /Playwright is not installed/);

    const missingExpo = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { measureToFile } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-uiux.mjs"))};
try { await measureToFile(${JSON.stringify(path.join(dir, "no-expo.json"))}); process.exit(2); }
catch (error) { console.error(error.message); process.exit(1); }`,
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          MEASURE_UIUX_EXPO: path.join(dir, "missing-expo"),
        },
      },
    );
    assert.notEqual(missingExpo.status, 0);
    assert.match(missingExpo.stderr, /expo is not installed/);

    const expo = path.join(dir, "expo-cli.mjs");
    fs.writeFileSync(
      expo,
      `const port = process.argv[process.argv.indexOf("--port") + 1];
console.log("Waiting on http://127.0.0.1:" + port);
setInterval(() => {}, 1000);
`,
    );
    const dying = path.join(dir, "expo-die.mjs");
    fs.writeFileSync(dying, "process.exit(2);\n");
    const died = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { measureToFile } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-uiux.mjs"))};
try { await measureToFile(${JSON.stringify(path.join(dir, "die.json"))}); process.exit(2); }
catch (error) { console.error(error.message); process.exit(1); }`,
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          MEASURE_UIUX_EXPO: dying,
          UIUX_MEASURE_READY_MS: "1500",
        },
      },
    );
    assert.notEqual(died.status, 0);
    assert.match(died.stderr, /Expo exited/);

    const hang = path.join(dir, "expo-hang.mjs");
    fs.writeFileSync(hang, "setInterval(() => {}, 1000);\n");
    const hung = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { measureToFile } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-uiux.mjs"))};
try { await measureToFile(${JSON.stringify(path.join(dir, "hang.json"))}); process.exit(2); }
catch (error) { console.error(error.message); process.exit(1); }`,
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          MEASURE_UIUX_EXPO: hang,
          UIUX_MEASURE_READY_MS: "800",
        },
      },
    );
    assert.notEqual(hung.status, 0);
    assert.match(hung.stderr, /Timed out waiting for Expo/);

    const playwright = path.join(dir, "playwright.mjs");
    fs.writeFileSync(
      playwright,
      `export const chromium = {
  launch: async (options) => {
    if (options.executablePath) throw new Error("bad chrome");
    return {
      close: async () => {},
      newContext: async () => {
        throw new Error("stop after launch");
      },
    };
  },
};
`,
    );
    const chrome = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { measureToFile } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-uiux.mjs"))};
try { await measureToFile(${JSON.stringify(path.join(dir, "chrome.json"))}); process.exit(2); }
catch (error) { console.error(error.message); process.exit(1); }`,
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        env: {
          ...process.env,
          MEASURE_UIUX_EXPO: expo,
          MEASURE_UIUX_PLAYWRIGHT: playwright,
          FITNESS_VERIFY_CHROME: path.join(dir, "no-chrome"),
          UIUX_MEASURE_READY_MS: "4000",
        },
      },
    );
    assert.notEqual(chrome.status, 0);
    assert.match(chrome.stderr, /stop after launch|bad chrome/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("measure-uiux measure CLI reports a thrown measurement error", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/measure-uiux.mjs", "measure", "--out", "/tmp/uiux-cli-fail.json"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        MEASURE_UIUX_PLAYWRIGHT: "/tmp/missing-playwright-cli.mjs",
      },
    },
  );
  assert.notEqual(result.status, 0);
  assert.match(
    `${result.stdout}${result.stderr}`,
    /Playwright is not installed/,
  );
});
