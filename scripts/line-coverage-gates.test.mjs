import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  evaluateGates,
  loadBaseline,
  loadGates,
} from "./line-coverage-gates.mjs";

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

test("adding 21 uncovered lines stays inside the allowance", () => {
  const current = { covered: baseline.covered, total: baseline.total + 21 };
  assert.deepEqual(
    evaluateGates({ report: current, previous: baseline, gates }),
    [],
  );
});

test("adding 22 uncovered lines fails the drop gate", () => {
  const current = { covered: baseline.covered, total: baseline.total + 22 };
  const failures = evaluateGates({
    report: current,
    previous: baseline,
    gates,
  });
  assert.match(failures.join("\n"), /line coverage dropped/);
});

test("losing 20 covered lines stays inside the allowance", () => {
  const current = { covered: baseline.covered - 20, total: baseline.total };
  assert.deepEqual(
    evaluateGates({ report: current, previous: baseline, gates }),
    [],
  );
});

test("losing 21 covered lines fails the drop gate", () => {
  const current = { covered: baseline.covered - 21, total: baseline.total };
  const failures = evaluateGates({
    report: current,
    previous: baseline,
    gates,
  });
  assert.match(failures.join("\n"), /line coverage dropped/);
});

test("the current tree matches the committed baseline", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/check-line-coverage.mjs"],
    {
      cwd: repoRoot,
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /check:line-coverage gates pass/);
  assert.match(
    result.stdout,
    new RegExp(`${baseline.covered}\\t${baseline.total}\\t`),
  );
});
