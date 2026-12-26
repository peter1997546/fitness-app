import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { main, printReport } from "./check-mutation.mjs";
import {
  applyMutant,
  coverageEnv,
  measureMutation,
  mutantsFor,
  runTests,
} from "./measure-mutation.mjs";
import {
  evaluateGates,
  loadBaseline,
  loadGates,
  mutationPercent,
} from "./mutation-gates.mjs";

test("operator mutants skip strings and comments", () => {
  const source = [
    'const label = "a === b";',
    "// x !== y",
    "/* left && right */",
    "const tick = `a || b`;",
    'const escaped = "a \\" === b";',
    "const ok = left === right && flag;",
    "const other = left !== right || flag;",
  ].join("\n");
  const mutants = mutantsFor(source);
  assert.deepEqual(
    mutants.map((mutant) => mutant.from),
    ["===", "&&", "!==", "||"],
  );
  const first = mutants[0];
  if (!first) throw new Error("mutant");
  assert.equal(applyMutant(source, first).includes("left !== right"), true);
});

test("a mutation score below the floor fails", () => {
  const failures = evaluateGates({
    report: { killed: 8, total: 10 },
    previous: { killed: 9, total: 10 },
    gates: { maxDrop: 0.25, floor: 90 },
  });
  assert.match(failures.join("\n"), /below floor/);
});

test("a mutation drop past maxDrop fails", () => {
  const previous = { killed: 90, total: 100 };
  const current = { killed: 89, total: 100 };
  assert.equal(mutationPercent(90, 100), 90);
  const failures = evaluateGates({
    report: current,
    previous,
    gates: { maxDrop: 0.25, floor: 0 },
  });
  assert.match(failures.join("\n"), /mutation score dropped/);
});

test("an unmeasured mutation score fails", () => {
  assert.equal(mutationPercent(1, 0), null);
  assert.match(
    evaluateGates({
      report: {},
      gates: { maxDrop: 0.25, floor: 0 },
    }).join("\n"),
    /unmeasured/,
  );
});

test("a passing mutation score stays inside the gate", () => {
  assert.deepEqual(
    evaluateGates({
      report: { killed: 90, total: 100 },
      previous: { killed: 90, total: 100 },
      gates: { maxDrop: 0.25, floor: 80 },
    }),
    [],
  );
});

test("the committed mutation gates and baseline load", () => {
  const gates = loadGates();
  const baseline = loadBaseline();
  assert.equal(gates.metric, "mutation");
  assert.equal(typeof baseline.score, "number");
});

test("a broken mutation gate file fails to load", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-gates-"));
  const filePath = path.join(dir, "gates.json");
  try {
    fs.writeFileSync(filePath, "null");
    assert.throws(() => loadGates(filePath), /missing/);
    fs.writeFileSync(filePath, JSON.stringify({ metric: "lines" }));
    assert.throws(() => loadGates(filePath), /metric/);
    fs.writeFileSync(
      filePath,
      JSON.stringify({ metric: "mutation", maxDrop: -1 }),
    );
    assert.throws(() => loadGates(filePath), /maxDrop/);
    fs.writeFileSync(
      filePath,
      JSON.stringify({ metric: "mutation", maxDrop: 0.25, floor: -1 }),
    );
    assert.throws(() => loadGates(filePath), /floor/);
    fs.writeFileSync(
      filePath,
      JSON.stringify({
        metric: "mutation",
        maxDrop: 0.25,
        floor: 1,
        source: "",
      }),
    );
    assert.throws(() => loadGates(filePath), /source/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a broken mutation baseline fails to load", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-baseline-"));
  const filePath = path.join(dir, "baseline.json");
  try {
    fs.writeFileSync(filePath, "null");
    assert.throws(() => loadBaseline(filePath), /missing/);
    fs.writeFileSync(filePath, JSON.stringify({ killed: 1 }));
    assert.throws(() => loadBaseline(filePath), /killed, total, and score/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation measurement scores a temp tree without touching src", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-tree-"));
  const srcDir = path.join(dir, "src");
  fs.mkdirSync(srcDir);
  fs.writeFileSync(
    path.join(srcDir, "flag.ts"),
    "export const ok = left === right;\n",
  );
  fs.writeFileSync(path.join(srcDir, "flag.test.ts"), "export {};\n");
  fs.mkdirSync(path.join(srcDir, "nested"));
  fs.writeFileSync(
    path.join(srcDir, "nested", "other.tsx"),
    "export const n = a && b;\n",
  );
  let calls = 0;
  try {
    const report = measureMutation({
      root: dir,
      limit: 1,
      runTests: () => {
        calls += 1;
        return calls === 1;
      },
    });
    assert.equal(report.planned, 2);
    assert.equal(report.total, 1);
    assert.equal(report.killed, 1);
    const survived = measureMutation({
      root: dir,
      limit: 1,
      runTests: () => true,
    });
    assert.equal(survived.survived, 1);
    assert.equal(survived.score, 0);
    assert.equal(
      fs.readFileSync(path.join(srcDir, "flag.ts"), "utf8").includes("==="),
      true,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a failing mutation baseline run throws", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-fail-"));
  fs.mkdirSync(path.join(dir, "src"));
  try {
    assert.throws(
      () =>
        measureMutation({
          root: dir,
          runTests: () => false,
        }),
      /baseline tests failed/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation helpers expose the test environment", () => {
  const previous = process.env["NODE_TEST_CONTEXT"];
  process.env["NODE_TEST_CONTEXT"] = "child";
  try {
    assert.equal(coverageEnv()["NODE_TEST_CONTEXT"], undefined);
  } finally {
    if (previous === undefined) delete process.env["NODE_TEST_CONTEXT"];
    else process.env["NODE_TEST_CONTEXT"] = previous;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-run-"));
  try {
    assert.equal(runTests(dir), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the mutation checker writes a baseline and reports a pass", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-check-"));
  const baselineFile = path.join(dir, "baseline.json");
  const gatesFile = path.join(dir, "gates.json");
  fs.writeFileSync(
    gatesFile,
    JSON.stringify({
      metric: "mutation",
      maxDrop: 0.25,
      floor: 50,
      source: "test",
    }),
  );
  const report = {
    killed: 8,
    survived: 2,
    total: 10,
    score: 80,
    planned: 10,
  };
  try {
    printReport(report, null);
    assert.equal(
      main(["--write-baseline"], {
        measure: () => report,
        baselineFile,
      }),
      0,
    );
    assert.equal(
      main([], {
        measure: () => report,
        gatesFile,
        baselineFile,
      }),
      0,
    );
    assert.equal(
      main([], {
        measure: () => ({ ...report, killed: 1, score: 10 }),
        gatesFile,
        baselineFile,
      }),
      1,
    );
    assert.throws(
      () =>
        main([], {
          measure: () => report,
          gatesFile,
          baselineFile: path.join(dir, "missing.json"),
        }),
      /Missing/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
