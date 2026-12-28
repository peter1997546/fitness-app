import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { DIMENSION_IDS } from "./measure-uiux.mjs";
import { evaluateGates, loadGates } from "./uiux-gates.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
/**
 * @typedef {{
 *   dimensions: Array<{ id: string, value: number | null, status?: string }>,
 * }} UiuxReport
 */

const baseline = /** @type {UiuxReport} */ (
  JSON.parse(readFileSync(join(repoRoot, "scripts/uiux-baseline.json"), "utf8"))
);
const gates = loadGates();

/**
 * @param {unknown} report
 * @returns {UiuxReport}
 */
function cloneReport(report) {
  return JSON.parse(JSON.stringify(report));
}

/**
 * @param {{ dimensions: Array<{ id: string, value: number | null }> }} report
 * @param {string} id
 * @param {number} value
 */
function setValue(report, id, value) {
  const dimension = report.dimensions.find((item) => item.id === id);
  assert.ok(dimension);
  dimension.value = value;
}

test("every dimension has a gate", () => {
  assert.deepEqual(Object.keys(gates.dimensions), DIMENSION_IDS);
});

test("the committed baseline meets every repo floor and ceiling", () => {
  assert.deepEqual(evaluateGates({ report: baseline, gates }), []);
});

test("touchSize 24.703125 stays above the WCAG 24 floor", () => {
  const report = cloneReport(baseline);
  setValue(report, "touchSize", 24.703125);
  assert.deepEqual(evaluateGates({ report, gates }), []);
});

test("touchSize under 24 fails the repo floor", () => {
  const report = cloneReport(baseline);
  setValue(report, "touchSize", 23.9);
  assert.match(
    evaluateGates({ report, gates }).join("\n"),
    /touchSize 23.9 is under the repo floor 24/,
  );
});

test("a PR that lowers text contrast fails the drop gate", () => {
  const after = cloneReport(baseline);
  const beforeContrast = baseline.dimensions.find(
    (item) => item.id === "textContrast",
  );
  assert.ok(beforeContrast);
  const beforeValue = beforeContrast.value;
  if (typeof beforeValue !== "number") {
    assert.fail("textContrast is unmeasured");
  }
  setValue(after, "textContrast", beforeValue - 0.01);
  const failures = evaluateGates({ report: after, previous: baseline, gates });
  assert.match(failures.join("\n"), /textContrast dropped/);
});

test("a PR that adds one control on the densest screen stays inside the drop allowance", () => {
  const after = cloneReport(baseline);
  setValue(after, "density", 14);
  setValue(after, "choiceLoad", Math.log2(14));
  assert.deepEqual(
    evaluateGates({ report: after, previous: baseline, gates }),
    [],
  );
});

test("a PR that adds two controls on the densest screen fails the drop gate", () => {
  const after = cloneReport(baseline);
  setValue(after, "density", 15);
  const failures = evaluateGates({ report: after, previous: baseline, gates });
  assert.match(failures.join("\n"), /density dropped/);
});

test("taskOutcome 7/7 meets the repo floor", () => {
  const report = cloneReport(baseline);
  setValue(report, "taskOutcome", 1);
  assert.deepEqual(evaluateGates({ report, gates }), []);
});

test("taskOutcome below 7/7 fails the repo floor", () => {
  const report = cloneReport(baseline);
  setValue(report, "taskOutcome", 6 / 7);
  assert.match(
    evaluateGates({ report, gates }).join("\n"),
    /taskOutcome 0.8571428571428571 is under the repo floor 1/,
  );
});

test("a PR that drops taskOutcome fails the drop gate", () => {
  const previous = cloneReport(baseline);
  setValue(previous, "taskOutcome", 1);
  const after = cloneReport(previous);
  setValue(after, "taskOutcome", 6 / 7);
  const failures = evaluateGates({ report: after, previous, gates });
  assert.match(failures.join("\n"), /taskOutcome dropped/);
});

test("errorRecovery under 16 fails the repo floor", () => {
  const report = cloneReport(baseline);
  setValue(report, "errorRecovery", 15);
  assert.match(
    evaluateGates({ report, gates }).join("\n"),
    /errorRecovery 15 is under the repo floor 16/,
  );
});

test("emptyState under 9 fails the repo floor", () => {
  const report = cloneReport(baseline);
  setValue(report, "emptyState", 8);
  assert.match(
    evaluateGates({ report, gates }).join("\n"),
    /emptyState 8 is under the repo floor 9/,
  );
});

test("a PR that drops errorRecovery fails the drop gate", () => {
  const after = cloneReport(baseline);
  setValue(after, "errorRecovery", 15);
  const failures = evaluateGates({ report: after, previous: baseline, gates });
  assert.match(failures.join("\n"), /errorRecovery dropped/);
});

test("a PR that drops emptyState fails the drop gate", () => {
  const after = cloneReport(baseline);
  setValue(after, "emptyState", 8);
  const failures = evaluateGates({ report: after, previous: baseline, gates });
  assert.match(failures.join("\n"), /emptyState dropped/);
});
