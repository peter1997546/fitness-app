import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  branchPercent,
  evaluateGates as evaluateBranchGates,
  loadBaseline as loadBranchBaseline,
  loadGates as loadBranchGates,
} from "./branch-coverage-gates.mjs";
import {
  evaluateGates as evaluateCoverageGates,
  functionPercent,
  loadGates as loadCoverageGates,
} from "./coverage-gates.mjs";
import {
  evaluateGates as evaluateLineGates,
  linePercent,
  loadBaseline as loadLineBaseline,
  loadGates as loadLineGates,
} from "./line-coverage-gates.mjs";
import {
  evaluateGates as evaluateMutationGates,
  loadGates as loadMutationGates,
} from "./mutation-gates.mjs";
import {
  evaluateGates as evaluateScriptsGates,
  loadGates as loadScriptsGates,
} from "./scripts-coverage-gates.mjs";

/**
 * @param {string} name
 * @param {unknown} value
 */
function writeJson(name, value) {
  const dir = mkdtempSync(join(tmpdir(), "gates-error-"));
  const file = join(dir, name);
  writeFileSync(file, `${JSON.stringify(value)}\n`);
  return file;
}

test("coverage gate loaders reject missing files and bad shapes", () => {
  assert.throws(() => loadCoverageGates(writeJson("g.json", null)), /missing/);
  assert.throws(
    () => loadCoverageGates(writeJson("g.json", { metric: "lines" })),
    /metric must be functions/,
  );
  assert.throws(
    () =>
      loadCoverageGates(
        writeJson("g.json", { metric: "functions", maxDrop: -1, exclude: [] }),
      ),
    /maxDrop must be a number/,
  );
  assert.throws(
    () =>
      loadCoverageGates(
        writeJson("g.json", { metric: "functions", maxDrop: 0, exclude: {} }),
      ),
    /exclude must be an array/,
  );
  assert.equal(functionPercent("1", 2), null);
  assert.equal(functionPercent(1, 0), null);
  assert.deepEqual(
    evaluateCoverageGates({ report: {}, gates: { maxDrop: 0 } }),
    ["function coverage is unmeasured"],
  );
  assert.deepEqual(
    evaluateCoverageGates({
      report: { covered: 1, total: 1 },
      previous: { covered: 1, total: 0 },
      gates: { maxDrop: 0 },
    }),
    ["function coverage cannot compare with the previous report"],
  );
});

test("line and branch gate loaders reject bad baselines and unmeasured reports", () => {
  assert.throws(
    () => loadLineGates(writeJson("g.json", [])),
    /metric must be lines/,
  );
  assert.throws(
    () => loadLineGates(writeJson("g.json", { metric: "branches" })),
    /metric must be lines/,
  );
  assert.throws(
    () =>
      loadLineGates(
        writeJson("g.json", { metric: "lines", maxDrop: "x", source: "s" }),
      ),
    /maxDrop must be a number/,
  );
  assert.throws(
    () =>
      loadLineGates(
        writeJson("g.json", { metric: "lines", maxDrop: 0, source: "" }),
      ),
    /source must be a string/,
  );
  assert.throws(() => loadLineBaseline(writeJson("b.json", null)), /missing/);
  assert.throws(
    () => loadLineBaseline(writeJson("b.json", { covered: 1 })),
    /covered and total must be numbers/,
  );
  assert.throws(
    () => loadLineBaseline(writeJson("b.json", { covered: 1, total: 1 })),
    /lines must be a number/,
  );
  assert.equal(linePercent(1, 0), null);

  assert.throws(() => loadBranchGates(writeJson("g.json", null)), /missing/);
  assert.throws(
    () => loadBranchGates(writeJson("g.json", { metric: "lines" })),
    /metric must be branches/,
  );
  assert.throws(
    () =>
      loadBranchGates(
        writeJson("g.json", { metric: "branches", maxDrop: -1, source: "s" }),
      ),
    /maxDrop must be a number/,
  );
  assert.throws(
    () =>
      loadBranchGates(
        writeJson("g.json", { metric: "branches", maxDrop: 0, source: "" }),
      ),
    /source must be a string/,
  );
  assert.throws(
    () => loadBranchBaseline(writeJson("b.json", [])),
    /covered and total must be numbers/,
  );
  assert.throws(
    () => loadBranchBaseline(writeJson("b.json", { total: 1 })),
    /covered and total must be numbers/,
  );
  assert.throws(
    () => loadBranchBaseline(writeJson("b.json", { covered: 1, total: 1 })),
    /branches must be a number/,
  );
  assert.equal(branchPercent(undefined, 1), null);
  assert.deepEqual(
    evaluateLineGates({
      report: { covered: 1, total: 1 },
      previous: { covered: 1, total: 0 },
      gates: { maxDrop: 0 },
    }),
    ["line coverage cannot compare with the previous report"],
  );
  assert.deepEqual(
    evaluateBranchGates({
      report: { covered: 1, total: 1 },
      previous: { covered: 1, total: 0 },
      gates: { maxDrop: 0 },
    }),
    ["branch coverage cannot compare with the previous report"],
  );
});

test("scripts and mutation gate loaders reject bad files", () => {
  assert.throws(() => loadScriptsGates(writeJson("g.json", null)), /missing/);
  assert.throws(
    () =>
      loadScriptsGates(
        writeJson("g.json", {
          lines: -1,
          branches: 0,
          functions: 0,
          source: "s",
        }),
      ),
    /lines must be a number/,
  );
  assert.throws(
    () =>
      loadScriptsGates(
        writeJson("g.json", {
          lines: 0,
          branches: 0,
          functions: 0,
          source: "",
        }),
      ),
    /source must be a string/,
  );
  assert.deepEqual(
    evaluateScriptsGates({
      report: {},
      gates: { lines: 0, branches: 0, functions: 0 },
    }),
    [
      "lines coverage is unmeasured",
      "branches coverage is unmeasured",
      "functions coverage is unmeasured",
    ],
  );
  assert.throws(() => loadMutationGates(writeJson("g.json", 1)), /missing/);
  assert.deepEqual(
    evaluateMutationGates({
      report: { killed: 1, total: 1 },
      previous: { killed: 1, total: 0 },
      gates: { floor: 0, maxDrop: 0 },
    }),
    ["mutation score cannot compare with the previous report"],
  );
});
