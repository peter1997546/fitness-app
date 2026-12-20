import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  branchPercent,
  evaluateGates,
  loadBaseline,
  loadGates,
} from "./branch-coverage-gates.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const gates = loadGates();
const baseline = loadBaseline();

test("the committed baseline meets the drop gate against itself", () => {
  assert.deepEqual(
    evaluateGates({ report: baseline, previous: baseline, gates }),
    [],
  );
});

test("a drop of exactly maxDrop stays inside the allowance", () => {
  const previous = { covered: 800, total: 1000 };
  const current = { covered: 797.5, total: 1000 };
  assert.equal(gates.maxDrop, 0.25);
  assert.deepEqual(evaluateGates({ report: current, previous, gates }), []);
});

function firstFailingAdd() {
  const before = branchPercent(baseline.covered, baseline.total);
  for (let added = 1; added < baseline.total; added += 1) {
    const current = branchPercent(baseline.covered, baseline.total + added);
    if (before !== null && current !== null && before - current > gates.maxDrop)
      return added;
  }
  throw new Error("no failing add");
}

function firstFailingLoss() {
  const before = branchPercent(baseline.covered, baseline.total);
  for (let lost = 1; lost <= baseline.covered; lost += 1) {
    const current = branchPercent(baseline.covered - lost, baseline.total);
    if (before !== null && current !== null && before - current > gates.maxDrop)
      return lost;
  }
  throw new Error("no failing loss");
}

test("adding uncovered branches up to maxDrop stays inside the allowance", () => {
  const added = firstFailingAdd() - 1;
  const current = { covered: baseline.covered, total: baseline.total + added };
  assert.deepEqual(
    evaluateGates({ report: current, previous: baseline, gates }),
    [],
  );
});

test("adding enough uncovered branches fails the drop gate", () => {
  const current = {
    covered: baseline.covered,
    total: baseline.total + firstFailingAdd(),
  };
  const failures = evaluateGates({
    report: current,
    previous: baseline,
    gates,
  });
  assert.match(failures.join("\n"), /branch coverage dropped/);
});

test("losing covered branches up to maxDrop stays inside the allowance", () => {
  const lost = firstFailingLoss() - 1;
  const current = { covered: baseline.covered - lost, total: baseline.total };
  assert.deepEqual(
    evaluateGates({ report: current, previous: baseline, gates }),
    [],
  );
});

test("losing enough covered branches fails the drop gate", () => {
  const current = {
    covered: baseline.covered - firstFailingLoss(),
    total: baseline.total,
  };
  const failures = evaluateGates({
    report: current,
    previous: baseline,
    gates,
  });
  assert.match(failures.join("\n"), /branch coverage dropped/);
});

test("the current tree matches the committed baseline", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/check-branch-coverage.mjs"],
    {
      cwd: repoRoot,
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /check:branch-coverage gates pass/);
  assert.match(
    result.stdout,
    new RegExp(`${baseline.covered}\\t${baseline.total}\\t`),
  );
});
