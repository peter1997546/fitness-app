import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateGates, loadGates } from "./complexity-gates.mjs";
import { measureSource } from "./measure-complexity.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const gates = loadGates();

/** @param {number} complexity */
function reportAt(complexity) {
  return {
    max: complexity,
    count: 1,
    functions: [
      {
        path: "src/example.ts",
        line: 1,
        name: "example",
        complexity,
      },
    ],
  };
}

test("the committed gates load with metric cyclomatic and max 10", () => {
  assert.equal(gates.metric, "cyclomatic");
  assert.equal(gates.max, 10);
});

test("a report whose max is 10 passes", () => {
  assert.deepEqual(evaluateGates({ report: reportAt(10), gates }), []);
});

test("a report with one function at 11 fails", () => {
  const failures = evaluateGates({ report: reportAt(11), gates });
  assert.match(failures.join("\n"), /src\/example\.ts:1 example 11 10/);
});

test("an unmeasured report fails", () => {
  assert.match(
    evaluateGates({ report: null, gates }).join("\n"),
    /complexity is unmeasured/,
  );
  assert.match(
    evaluateGates({ report: { count: 0, functions: [] }, gates }).join("\n"),
    /complexity is unmeasured/,
  );
});

test("loadGates rejects a missing file and a bad shape", () => {
  const dir = mkdtempSync(join(tmpdir(), "complexity-gates-"));
  assert.throws(() => loadGates(join(dir, "missing.json")), /is missing/);
  const badMetric = join(dir, "metric.json");
  writeFileSync(
    badMetric,
    JSON.stringify({
      metric: "cognitive",
      max: 10,
      roots: ["src"],
      source: "x",
    }),
  );
  assert.throws(() => loadGates(badMetric), /metric must be cyclomatic/);
  const badMax = join(dir, "max.json");
  writeFileSync(
    badMax,
    JSON.stringify({
      metric: "cyclomatic",
      max: 0,
      roots: ["src"],
      source: "x",
    }),
  );
  assert.throws(() => loadGates(badMax), /max must be an integer/);
});

test("inline source with complexity 11 is reported", async () => {
  const source = `export function tooBranchy(n) {
  if (n === 1) return 1;
  if (n === 2) return 2;
  if (n === 3) return 3;
  if (n === 4) return 4;
  if (n === 5) return 5;
  if (n === 6) return 6;
  if (n === 7) return 7;
  if (n === 8) return 8;
  if (n === 9) return 9;
  if (n === 10) return 10;
  return 0;
}
`;
  const report = await measureSource(source, "complexity-fixture.mjs");
  const hit = report.functions.find((fn) => fn.name === "tooBranchy");
  assert.ok(hit);
  assert.equal(hit.complexity, 11);
  assert.equal(report.max, 11);
});

test("the current tree stays at or under complexity 10", () => {
  const result = spawnSync(process.execPath, ["scripts/check-complexity.mjs"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /check:complexity gates pass/);
});
