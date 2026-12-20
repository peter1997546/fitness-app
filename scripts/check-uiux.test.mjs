import assert from "node:assert/strict";
import test from "node:test";
import { screenRegressions } from "./check-uiux.mjs";
import {
  DIMENSION_IDS,
  assertReportShape,
  compareReports,
  contrastNeed,
  contrastRatio,
  hardGateFailures,
  reading,
  regressions,
} from "./uiux-dimensions.mjs";

function report(overrides = {}) {
  return {
    measuredAt: "2026-12-20T00:00:00.000Z",
    viewport: { width: 390, height: 844 },
    screens: [
      {
        name: "home-empty",
        scheme: "light",
        url: "/",
        minTextContrast: 2.92,
        failingTextCount: 1,
        undersized44Count: 0,
        occludedControlCount: 0,
        minControlSide: 44,
        dockBottomGaps: [],
      },
    ],
    dimensions: DIMENSION_IDS.map((id) =>
      reading(id, "unit", id === "taskOutcome" ? null : 1, id === "taskOutcome" ? "unmeasured" : "pass", id),
    ),
    tasks: [],
    ...overrides,
  };
}

test("black on white contrast is 21", () => {
  const ratio = contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 });
  assert.equal(Number(ratio.toFixed(2)), 21);
});

test("17px regular text needs 4.5 and 22px bold needs 3", () => {
  assert.equal(contrastNeed(17, "400"), 4.5);
  assert.equal(contrastNeed(22, "600"), 3);
});

test("light muted on canvas stays below 4.5 without rounding", () => {
  const ratio = contrastRatio({ r: 142, g: 142, b: 147 }, { r: 242, g: 242, b: 247 });
  assert.equal(ratio < 4.5, true);
  assert.equal(Number(ratio.toFixed(2)), 2.92);
});

test("a report with every dimension and no score is valid", () => {
  assertReportShape(report());
});

test("a report with a total score is rejected", () => {
  assert.throws(() => assertReportShape({ ...report(), score: 80 }), /total score/);
});

test("compare marks a lower contrast as worse", () => {
  const before = report();
  const after = report({
    dimensions: DIMENSION_IDS.map((id) =>
      reading(
        id,
        "unit",
        id === "textContrast" ? 0.5 : id === "taskOutcome" ? null : 1,
        id === "taskOutcome" ? "unmeasured" : "pass",
        id,
      ),
    ),
  });
  const deltas = compareReports(before, after);
  assert.equal(deltas.find((item) => item.id === "textContrast")?.change, "worse");
  assert.equal(deltas.find((item) => item.id === "taskOutcome")?.change, "incomparable");
  assert.equal(regressions(deltas).length, 1);
});

test("compare of a report with itself is same or incomparable", () => {
  const current = report();
  const deltas = compareReports(current, current);
  assert.ok(deltas.every((item) => item.change === "same" || item.change === "incomparable"));
});

test("a dock gap under 48 fails the hard gate", () => {
  const current = report({
    dimensions: DIMENSION_IDS.map((id) =>
      reading(id, "px", id === "dockClearance" ? 16 : 1, "pass", id),
    ),
    screens: [
      {
        name: "manual-review",
        scheme: "light",
        minControlSide: 44,
        dockBottomGaps: [16],
      },
    ],
  });
  assert.match(hardGateFailures(current).join("\n"), /under 48/);
});

test("more occluded controls on one screen is a regression", () => {
  const before = report();
  const after = report({
    screens: [
      {
        ...before.screens[0],
        occludedControlCount: 2,
      },
    ],
  });
  assert.match(screenRegressions(before, after).join("\n"), /occludedControlCount/);
});
