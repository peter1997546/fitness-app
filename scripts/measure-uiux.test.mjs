import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  DIMENSION_IDS,
  REQUIRED_SCREEN_NAMES,
  assembleReport,
  compareDimension,
  compareReports,
  contrastNeed,
  contrastRatio,
  fontWeightNumber,
  isLargeText,
  knownTasks,
  measureSample,
  parseCssColor,
  readSourceMetrics,
  readTaskOutcome,
  reportHasScoreField,
  requireCjkFont,
  textMeetsContrast,
  validateReport,
} from "./measure-uiux.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

/** @param {string} value */
function rgb(value) {
  const parsed = parseCssColor(value);
  assert.ok(parsed);
  return parsed;
}

function mockScreens() {
  const screens = [];
  for (const scheme of ["light", "dark"]) {
    for (const name of REQUIRED_SCREEN_NAMES) {
      screens.push({
        name,
        scheme,
        url: `http://127.0.0.1/${name}`,
        minTextContrast: 5,
        failingTextCount: 0,
        controlCount: 4,
        undersized44Count: 0,
        occludedControlCount: 0,
        dockBottomGaps: name === "manual-review" ? [64] : [],
        emptyCopyVisible: name === "gyms-empty" || name === "plans-empty",
      });
    }
  }
  return screens;
}

function mockLive() {
  return {
    minNonTextContrast: 4,
    failingNonTextCount: 0,
    minTouchSide: 44,
    undersized44Count: 0,
    undersized24Count: 0,
    maxChoiceCount: 6,
    maxBackCost: 3,
    choicesMissingSelected: 0,
    unnamedControlCount: 0,
  };
}

/** @param {{ live?: Record<string, unknown> }} [overrides] */
function mockReport(overrides = {}) {
  return assembleReport({
    measuredAt: "2026-12-20T00:00:00.000Z",
    screens: mockScreens(),
    live: { ...mockLive(), ...overrides.live },
    source: readSourceMetrics(repoRoot),
    taskOutcome: { completed: 7, attempted: 7 },
  });
}

test("black on white contrast is 21", () => {
  assert.equal(
    contrastRatio(rgb("rgb(0, 0, 0)"), rgb("rgb(255, 255, 255)")),
    21,
  );
});

test("light muted on canvas stays below 4.5 without rounding", () => {
  const ratio = contrastRatio(rgb("#8E8E93"), rgb("#F2F2F7"));
  assert.equal(ratio < 4.5, true);
  assert.equal(textMeetsContrast(ratio, 17, 400), false);
  assert.equal(Number(ratio.toFixed(2)) < 4.5, true);
});

test("a ratio just under 4.5 fails even if rounding would show 4.50", () => {
  assert.equal(textMeetsContrast(4.499999, 17, 400), false);
  assert.equal(textMeetsContrast(4.5, 17, 400), true);
});

test("large text uses the 3.0 threshold", () => {
  assert.equal(isLargeText(24, 400), true);
  assert.equal(isLargeText(18.67, 700), true);
  assert.equal(isLargeText(18.66, 700), false);
  assert.equal(isLargeText(22, 600), false);
  assert.equal(isLargeText(17, 600), false);
  assert.equal(contrastNeed(34, 400), 3);
  assert.equal(contrastNeed(17, 400), 4.5);
  assert.equal(textMeetsContrast(3.26, 34, 400), true);
  assert.equal(textMeetsContrast(3.26, 17, 600), false);
});

test("compare marks equal measured dimensions same", () => {
  const report = mockReport();
  const deltas = compareReports(report, report);
  assert.equal(deltas.length, 18);
  for (const delta of deltas) {
    if (
      delta.before.status === "unmeasured" ||
      delta.after.status === "unmeasured"
    ) {
      assert.equal(delta.change, "incomparable");
    } else {
      assert.equal(delta.change, "same");
    }
  }
});

test("compare marks higher contrast better and lower contrast worse", () => {
  const before = mockReport();
  const afterBetter = mockReport();
  const afterWorse = mockReport();
  const beforeContrast = before.dimensions.find(
    (item) => item?.id === "textContrast",
  );
  const betterContrast = afterBetter.dimensions.find(
    (item) => item?.id === "textContrast",
  );
  const worseContrast = afterWorse.dimensions.find(
    (item) => item?.id === "textContrast",
  );
  assert.ok(beforeContrast && betterContrast && worseContrast);
  if (!beforeContrast || !betterContrast || !worseContrast) return;
  assert.equal(typeof beforeContrast.value, "number");
  if (typeof beforeContrast.value !== "number") return;
  betterContrast.value = beforeContrast.value + 1;
  worseContrast.value = beforeContrast.value - 1;
  const better = compareReports(before, afterBetter).find(
    (item) => item.id === "textContrast",
  );
  const worse = compareReports(before, afterWorse).find(
    (item) => item.id === "textContrast",
  );
  assert.equal(better?.change, "better");
  assert.equal(worse?.change, "worse");
});

test("compare marks a larger type step better", () => {
  const before = mockReport();
  const after = mockReport();
  const beforeScale = before.dimensions.find(
    (item) => item?.id === "typeScale",
  );
  const afterScale = after.dimensions.find((item) => item?.id === "typeScale");
  assert.ok(beforeScale && afterScale);
  if (!beforeScale || !afterScale) return;
  assert.equal(typeof beforeScale.value, "number");
  if (typeof beforeScale.value !== "number") return;
  afterScale.value = beforeScale.value + 0.1;
  const delta = compareReports(before, after).find(
    (item) => item.id === "typeScale",
  );
  assert.equal(delta?.change, "better");
});

test("compare marks fewer occlusions better", () => {
  const before = mockReport();
  const after = mockReport();
  const beforeOcc = before.dimensions.find((item) => item?.id === "occlusion");
  const afterOcc = after.dimensions.find((item) => item?.id === "occlusion");
  assert.ok(beforeOcc && afterOcc);
  if (!beforeOcc || !afterOcc) return;
  beforeOcc.value = 2;
  beforeOcc.status = "fail";
  afterOcc.value = 0;
  afterOcc.status = "pass";
  const delta = compareReports(before, after).find(
    (item) => item.id === "occlusion",
  );
  assert.equal(delta?.change, "better");
});

test("assembled report contains every dimension and no score field", () => {
  const report = mockReport();
  assert.deepEqual(
    report.dimensions.map((item) => item?.id),
    DIMENSION_IDS,
  );
  assert.equal(report.dimensions.length, 18);
  assert.equal(reportHasScoreField(report), false);
  assert.equal("score" in report, false);
  assert.equal(validateReport(report).length, 0);
  const outcome = report.dimensions.find((item) => item?.id === "taskOutcome");
  assert.equal(outcome?.status, "pass");
  assert.equal(outcome?.value, 1);
  assert.equal(outcome?.formula, "completed tasks / attempted tasks");
  for (const dimension of report.dimensions) {
    assert.ok(dimension);
    assert.equal(typeof dimension.formula, "string");
    assert.ok((dimension.formula ?? "").length > 0);
  }
});

test("choice load uses Hick entropy log2(n)", () => {
  const report = mockReport({ live: { maxChoiceCount: 8 } });
  const choice = report.dimensions.find((item) => item?.id === "choiceLoad");
  assert.equal(choice?.formula, "log2(n)");
  assert.equal(choice?.value, 3);
});

test("readTaskOutcome accepts a complete count and rejects missing or broken files", () => {
  const dir = mkdtempSync(join(tmpdir(), "task-outcome-"));
  const missing = join(dir, "missing.json");
  const broken = join(dir, "broken.json");
  const empty = join(dir, "empty.json");
  const zero = join(dir, "zero.json");
  const good = join(dir, "good.json");
  writeFileSync(broken, "{");
  writeFileSync(empty, JSON.stringify({ completed: 7 }));
  writeFileSync(zero, JSON.stringify({ completed: 0, attempted: 0 }));
  writeFileSync(good, JSON.stringify({ completed: 7, attempted: 7 }));
  assert.equal(readTaskOutcome(missing), null);
  assert.equal(readTaskOutcome(broken), null);
  assert.equal(readTaskOutcome(empty), null);
  assert.equal(readTaskOutcome(zero), null);
  assert.deepEqual(readTaskOutcome(good), { completed: 7, attempted: 7 });
  rmSync(dir, { recursive: true, force: true });
});

test("taskOutcome stays unmeasured without a drive and fails below 7/7", () => {
  const unmeasured = assembleReport({
    measuredAt: "2026-12-20T00:00:00.000Z",
    screens: mockScreens(),
    live: mockLive(),
    source: readSourceMetrics(repoRoot),
    taskOutcome: null,
  }).dimensions.find((item) => item?.id === "taskOutcome");
  const partial = assembleReport({
    measuredAt: "2026-12-20T00:00:00.000Z",
    screens: mockScreens(),
    live: mockLive(),
    source: readSourceMetrics(repoRoot),
    taskOutcome: { completed: 6, attempted: 7 },
  }).dimensions.find((item) => item?.id === "taskOutcome");
  assert.equal(unmeasured?.status, "unmeasured");
  assert.equal(unmeasured?.value, null);
  assert.equal(partial?.status, "fail");
  assert.equal(partial?.value, 6 / 7);
});

test("color, weight, and sample helpers cover remaining branches", () => {
  assert.equal(parseCssColor(1), null);
  assert.deepEqual(parseCssColor("transparent"), { r: 0, g: 0, b: 0, a: 0 });
  assert.deepEqual(parseCssColor("rgba(1, 2, 3, 0.5)"), {
    r: 1,
    g: 2,
    b: 3,
    a: 0.5,
  });
  assert.equal(parseCssColor("not-a-color"), null);
  assert.equal(fontWeightNumber("bold"), 700);
  assert.equal(fontWeightNumber("normal"), 400);
  assert.equal(fontWeightNumber("nope"), 400);
  assert.equal(fontWeightNumber("500"), 500);
  requireCjkFont();
  assert.equal(knownTasks().length, 3);
  const measured = measureSample({
    url: "http://127.0.0.1/home",
    texts: [
      {
        text: "Hi",
        color: "rgb(0, 0, 0)",
        background: { r: 255, g: 255, b: 255, a: 1 },
        fontSize: 17,
        fontWeight: 400,
      },
      {
        text: "skip",
        color: "not-a-color",
        background: "rgb(255, 255, 255)",
        fontSize: 17,
        fontWeight: 400,
      },
    ],
    controls: [
      {
        name: "",
        role: "button",
        tag: "button",
        width: 20,
        height: 20,
        x: 0,
        y: 0,
        inDock: false,
        ariaSelected: "maybe",
        background: "rgb(255, 255, 255)",
        parentBackground: "rgb(0, 0, 0)",
        borderColor: "rgb(0, 0, 0)",
        borderWidth: 1,
      },
      {
        name: "Save",
        role: "button",
        tag: "div",
        width: 48,
        height: 48,
        x: 10,
        y: 10,
        inDock: true,
        ariaSelected: "true",
        background: "rgba(255, 255, 255, 0.2)",
        parentBackground: null,
        borderColor: null,
        borderWidth: 0,
      },
    ],
    dockButtons: [{ name: "儲存", bottomGap: 64 }],
    dockBox: { x: 0, y: 700, width: 390, height: 80 },
    choiceCount: 2,
    emptyCopyVisible: false,
  });
  assert.equal(measured.failingTextCount >= 0, true);
  assert.equal(measured.unnamedControlCount, 1);
  assert.equal(measured.choicesMissingSelected, 1);
  assert.equal(measured.occludedControlCount >= 0, true);
});

test("validateReport and compareDimension cover missing and shifted reports", () => {
  assert.deepEqual(validateReport(null), ["report is missing"]);
  assert.match(
    validateReport({
      score: 1,
      dimensions: [],
      screens: [],
      viewport: {},
    }).join("\n"),
    /score field/,
  );
  assert.match(validateReport({}).join("\n"), /dimensions is missing/);
  assert.equal(
    compareDimension(null, {
      id: "textContrast",
      unit: "ratio",
      status: "pass",
      value: 5,
      evidence: "fixture",
    }),
    "incomparable",
  );
  assert.equal(
    compareDimension(
      {
        id: "textContrast",
        unit: "ratio",
        status: "fail",
        value: 1,
        evidence: "fixture",
      },
      {
        id: "textContrast",
        unit: "ratio",
        status: "pass",
        value: 1,
        evidence: "fixture",
      },
    ),
    "better",
  );
  assert.equal(
    compareDimension(
      {
        id: "occlusion",
        unit: "count",
        status: "pass",
        value: null,
        evidence: "fixture",
      },
      {
        id: "occlusion",
        unit: "count",
        status: "fail",
        value: null,
        evidence: "fixture",
      },
    ),
    "worse",
  );
});

test("a report missing a formula fails validation", () => {
  const report = mockReport();
  const first = report.dimensions[0];
  assert.ok(first);
  report.dimensions[0] = { ...first, formula: "" };
  assert.match(validateReport(report).join("\n"), /no formula/);
});
