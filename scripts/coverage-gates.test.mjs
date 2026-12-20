import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateGates, loadGates } from "./coverage-gates.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const gates = loadGates();
const baseline = JSON.parse(readFileSync(join(repoRoot, "scripts/coverage-baseline.json"), "utf8"));

test("the committed baseline meets the drop gate against itself", () => {
  assert.deepEqual(evaluateGates({ report: baseline, previous: baseline, gates }), []);
});

test("a drop of exactly maxDrop stays inside the allowance", () => {
  const previous = { covered: 800, total: 1000, branchCovered: 800, branchTotal: 1000 };
  const current = { covered: 797.5, total: 1000, branchCovered: 800, branchTotal: 1000 };
  assert.equal(gates.maxDrop, 0.25);
  assert.deepEqual(evaluateGates({ report: current, previous, gates }), []);
});

test("losing enough functions to pass maxDrop fails the drop gate", () => {
  const lost = Math.floor((gates.maxDrop / 100) * baseline.total) + 1;
  const current = {
    covered: baseline.covered - lost,
    total: baseline.total,
    branchCovered: baseline.branchCovered,
    branchTotal: baseline.branchTotal,
  };
  const failures = evaluateGates({ report: current, previous: baseline, gates });
  assert.match(failures.join("\n"), /function coverage dropped/);
});

test("losing one function stays inside the allowance", () => {
  const current = {
    covered: baseline.covered - 1,
    total: baseline.total,
    branchCovered: baseline.branchCovered,
    branchTotal: baseline.branchTotal,
  };
  assert.ok((100 / baseline.total) <= gates.maxDrop);
  assert.deepEqual(evaluateGates({ report: current, previous: baseline, gates }), []);
});

test("a branch drop of exactly maxDrop stays inside the allowance", () => {
  const previous = { covered: 800, total: 1000, branchCovered: 800, branchTotal: 1000 };
  const current = { covered: 800, total: 1000, branchCovered: 797.5, branchTotal: 1000 };
  assert.equal(gates.maxDrop, 0.25);
  assert.deepEqual(evaluateGates({ report: current, previous, gates }), []);
});

test("losing enough branches to pass maxDrop fails the drop gate", () => {
  const lost = Math.floor((gates.maxDrop / 100) * baseline.branchTotal) + 1;
  const current = {
    covered: baseline.covered,
    total: baseline.total,
    branchCovered: baseline.branchCovered - lost,
    branchTotal: baseline.branchTotal,
  };
  const failures = evaluateGates({ report: current, previous: baseline, gates });
  assert.match(failures.join("\n"), /branch coverage dropped/);
});

test("the current tree matches the committed baseline", () => {
  const result = spawnSync(process.execPath, ["scripts/check-coverage.mjs"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /check:coverage gates pass/);
  assert.match(result.stdout, new RegExp(`all\\t${baseline.covered}\\t${baseline.total}\\t`));
  assert.match(
    result.stdout,
    new RegExp(`\\t${baseline.branchCovered}\\t${baseline.branchTotal}\\t`),
  );
});
