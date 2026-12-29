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
  relatedTests,
  repoRoot,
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

test("relational, arithmetic, and condition mutants skip types and jsx", () => {
  const source = [
    "const rel = left < right && right >= 0;",
    "const math = count + 1 - step * 2 / 2 % 2;",
    "const flip = -count;",
    "if (!ready) run();",
    "const pick = flag ? 1 : 0;",
    "const names: Array<string> = [];",
    "const view = <Text>+</Text>;",
    'const hidden = "left < right + 1";',
    "// left > right",
  ].join("\n");
  const mutants = mutantsFor(source, "file.tsx");
  assert.deepEqual(
    mutants.map((mutant) => `${mutant.from}->${mutant.to}`),
    [
      "<-><=",
      "&&->||",
      ">=->>",
      "+->-",
      "-->+",
      "*->/",
      "/->*",
      "%->*",
      "-->+",
      "!->",
      "!ready->ready",
      "flag->!(flag)",
    ],
  );
  const typed = mutantsFor(
    "export function id<T>(value: T): T { return value; }\n",
    "file.ts",
  );
  assert.deepEqual(typed, []);
});

test("nullish, optional, loose inequality, assignment, and boolean return mutants skip strings comments types and jsx", () => {
  const source = [
    'const hidden = "left ?? right";',
    "// obj?.prop",
    "/* dock != null */",
    "const tick = `count += 1`;",
    "const view = <Text>return true</Text>;",
    "type Maybe = { n?: number };",
    "const a = left ?? right;",
    "const b = obj?.prop;",
    "const c = arr?.[0];",
    "const d = fn?.();",
    "const e = dock != null;",
    "count += 1;",
    "count -= 1;",
    "function yes() { return true; }",
    "function no() { return false; }",
    "function bare() { return; }",
    "function id(value) { return value; }",
  ].join("\n");
  const mutants = mutantsFor(source, "file.tsx");
  assert.deepEqual(
    mutants.map((mutant) => `${mutant.from}->${mutant.to}`),
    [
      "??->&&",
      "?.->.",
      "?.->.",
      "?.->.",
      "!=->==",
      "+=->-=",
      "-=->+=",
      "true->false",
      "false->true",
    ],
  );
  const first = mutants[0];
  if (!first) throw new Error("mutant");
  assert.equal(applyMutant(source, first).includes("left && right"), true);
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

test("mutation measurement scores a temp tree without touching src", async () => {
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
    const report = await measureMutation({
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
    const survived = await measureMutation({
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

test("a failing mutation baseline run throws", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-fail-"));
  fs.mkdirSync(path.join(dir, "src"));
  try {
    await assert.rejects(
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

test("the mutation checker writes a baseline and reports a pass", async () => {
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
      await main(["--write-baseline"], {
        measure: async () => report,
        baselineFile,
      }),
      0,
    );
    assert.equal(
      await main([], {
        measure: async () => report,
        gatesFile,
        baselineFile,
      }),
      0,
    );
    assert.equal(
      await main([], {
        measure: async () => ({ ...report, killed: 1, score: 10 }),
        gatesFile,
        baselineFile,
      }),
      1,
    );
    await assert.rejects(
      () =>
        main([], {
          measure: async () => report,
          gatesFile,
          baselineFile: path.join(dir, "missing.json"),
        }),
      /Missing/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("related tests include colocated files and importers", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-related-"));
  const srcDir = path.join(dir, "src");
  fs.mkdirSync(srcDir);
  try {
    fs.writeFileSync(
      path.join(srcDir, "flag.ts"),
      "export const same = (left: number, right: number) => left === right;\n",
    );
    fs.writeFileSync(
      path.join(srcDir, "flag.test.ts"),
      'import { same } from "./flag";\nexport { same };\n',
    );
    fs.writeFileSync(
      path.join(srcDir, "use.ts"),
      'import { same } from "./flag";\nexport const ok = same(1, 1);\n',
    );
    fs.writeFileSync(
      path.join(srcDir, "use.test.ts"),
      'import { ok } from "./use";\nexport { ok };\n',
    );
    fs.writeFileSync(path.join(srcDir, "bare.ts"), "export const n = 1;\n");
    const related = relatedTests(dir);
    assert.deepEqual(related.get("src/flag.ts"), {
      colocated: "src/flag.test.ts",
      tests: ["src/flag.test.ts", "src/use.test.ts"],
    });
    assert.deepEqual(related.get("src/use.ts"), {
      colocated: "src/use.test.ts",
      tests: ["src/use.test.ts"],
    });
    assert.deepEqual(related.get("src/bare.ts"), {
      colocated: null,
      tests: [],
    });
    assert.equal(relatedTests(path.join(dir, "missing")).size, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the default mutation run scores a tiny tree with related tests", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-default-"));
  try {
    fs.cpSync(path.join(repoRoot, "scripts"), path.join(dir, "scripts"), {
      recursive: true,
    });
    fs.symlinkSync(
      path.join(repoRoot, "node_modules"),
      path.join(dir, "node_modules"),
    );
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export function same(left: number, right: number) {\n  return left === right;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      [
        'import assert from "node:assert/strict";',
        'import test from "node:test";',
        'import { same } from "./flag.ts";',
        'test("same", () => {',
        "  assert.equal(same(1, 1), true);",
        "  assert.equal(same(1, 2), false);",
        "});",
        "",
      ].join("\n"),
    );
    const report = await measureMutation({ root: dir });
    assert.equal(report.planned, 1);
    assert.equal(report.killed, 1);
    assert.equal(report.survived, 0);
    assert.equal(
      fs.readFileSync(path.join(dir, "src", "flag.ts"), "utf8").includes("==="),
      true,
    );
    assert.equal(runTests(dir, ["src/flag.test.ts"]), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a default mutation baseline fails when tests cannot run", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-default-fail-"));
  fs.mkdirSync(path.join(dir, "src"));
  try {
    await assert.rejects(
      () => measureMutation({ root: dir }),
      /baseline tests failed/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a mutant with no related tests falls back to the full suite", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-fallback-"));
  try {
    fs.cpSync(path.join(repoRoot, "scripts"), path.join(dir, "scripts"), {
      recursive: true,
    });
    fs.symlinkSync(
      path.join(repoRoot, "node_modules"),
      path.join(dir, "node_modules"),
    );
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export function same(left: number, right: number) {\n  return left === right;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      [
        'import assert from "node:assert/strict";',
        'import test from "node:test";',
        'test("same", async () => {',
        '  const { same } = await import("./flag.ts");',
        "  assert.equal(same(1, 1), true);",
        "  assert.equal(same(1, 2), false);",
        "});",
        "",
      ].join("\n"),
    );
    assert.deepEqual(relatedTests(dir).get("src/flag.ts"), {
      colocated: "src/flag.test.ts",
      tests: ["src/flag.test.ts"],
    });
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export function same(left: number, right: number) {\n  return left === right;\n}\n",
    );
    fs.unlinkSync(path.join(dir, "src", "flag.test.ts"));
    fs.writeFileSync(
      path.join(dir, "src", "cover.test.ts"),
      [
        'import assert from "node:assert/strict";',
        'import test from "node:test";',
        'test("same", async () => {',
        '  const { same } = await import("./flag.ts");',
        "  assert.equal(same(1, 1), true);",
        "  assert.equal(same(1, 2), false);",
        "});",
        "",
      ].join("\n"),
    );
    assert.deepEqual(relatedTests(dir).get("src/flag.ts"), {
      colocated: null,
      tests: [],
    });
    const report = await measureMutation({ root: dir });
    assert.equal(report.killed, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("related tests follow tsx files and side-effect imports", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-tsx-"));
  const srcDir = path.join(dir, "src");
  fs.mkdirSync(path.join(srcDir, "box"), { recursive: true });
  try {
    fs.writeFileSync(
      path.join(srcDir, "view.tsx"),
      "export const n = 1 === 1 ? 1 : 0;\n",
    );
    fs.writeFileSync(
      path.join(srcDir, "view.test.tsx"),
      'import { n } from "./view";\nexport { n };\n',
    );
    fs.writeFileSync(
      path.join(srcDir, "box", "index.ts"),
      "export const n = 1;\n",
    );
    fs.writeFileSync(
      path.join(srcDir, "load.ts"),
      'import "./box";\nexport const n = 1;\n',
    );
    fs.writeFileSync(
      path.join(srcDir, "load.test.ts"),
      'import { n } from "./load";\nexport { n };\n',
    );
    const related = relatedTests(dir);
    assert.equal(related.get("src/view.tsx")?.colocated, "src/view.test.tsx");
    assert.deepEqual(related.get("src/box/index.ts")?.tests, [
      "src/load.test.ts",
    ]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a related mutant can survive", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-survive-"));
  try {
    fs.cpSync(path.join(repoRoot, "scripts"), path.join(dir, "scripts"), {
      recursive: true,
    });
    fs.symlinkSync(
      path.join(repoRoot, "node_modules"),
      path.join(dir, "node_modules"),
    );
    fs.mkdirSync(path.join(dir, "src"));
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export const same = true === true;\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      [
        'import assert from "node:assert/strict";',
        'import test from "node:test";',
        'import { same } from "./flag.ts";',
        'test("same", () => {',
        '  assert.equal(typeof same, "boolean");',
        "});",
        "",
      ].join("\n"),
    );
    const report = await measureMutation({ root: dir });
    assert.equal(report.survived, 1);
    assert.equal(report.killed, 0);
    assert.equal(report.survivors.length, 1);
    assert.equal(report.survivors[0]?.path, "src/flag.ts");
    assert.equal(report.survivors[0]?.from, "===");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
