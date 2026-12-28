import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  measureScriptsCoverage,
  mergeCoverageFinal,
  mergeFileCoverage,
  missingRequiredFiles,
  readFinal,
} from "./measure-scripts-coverage.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const c8Bin = join(repoRoot, "node_modules", "c8", "bin", "c8.js");

function writeFixture() {
  const dir = mkdtempSync(join(tmpdir(), "scripts-coverage-fixture-"));
  writeFileSync(
    join(dir, "imported.mjs"),
    "export function imported() {\n  return 1;\n}\n",
  );
  writeFileSync(
    join(dir, "unloaded.mjs"),
    "export function unloaded() {\n  return 2;\n}\n",
  );
  writeFileSync(
    join(dir, "child.mjs"),
    "function cliOnly() {\n  console.log('cli-only-ran');\n}\ncliOnly();\n",
  );
  writeFileSync(join(dir, "nested.mjs"), "console.log('nested-c8-target');\n");
  writeFileSync(
    join(dir, "run.mjs"),
    `import { spawnSync } from "node:child_process";
import { imported } from "./imported.mjs";

imported();
const child = spawnSync(process.execPath, ["child.mjs"], {
  cwd: process.cwd(),
  encoding: "utf8",
});
if (child.status !== 0) throw new Error(child.stderr || "child failed");
const nested = spawnSync(
  process.execPath,
  [
    ${JSON.stringify(c8Bin)},
    "--temp-directory",
    "nested-c8-v8",
    "--reporter=json-summary",
    "--reports-dir=nested-c8-report",
    process.execPath,
    "nested.mjs",
  ],
  { cwd: process.cwd(), encoding: "utf8", env: process.env },
);
if (nested.status !== 0) throw new Error(nested.stderr || nested.stdout);
`,
  );
  return dir;
}

/**
 * @param {{ files: Array<{ path: string, lines: { covered: number, total: number }, functions: { covered: number, total: number } }> }} report
 * @param {string} name
 */
function fileNamed(report, name) {
  const match = report.files.find((file) => file.path === name);
  assert.ok(match, `${name} is missing from the coverage report`);
  return match;
}

test("unloaded files count as uncovered and spawned children stay visible", () => {
  const dir = writeFixture();
  const report = measureScriptsCoverage({
    cwd: dir,
    command: process.execPath,
    args: ["run.mjs"],
    include: ["**/*.mjs"],
    exclude: [],
  });
  const unloaded = fileNamed(report, "unloaded.mjs");
  const child = fileNamed(report, "child.mjs");
  const imported = fileNamed(report, "imported.mjs");
  assert.equal(unloaded.lines.covered, 0);
  assert.ok(unloaded.lines.total > 0);
  assert.ok(child.lines.covered > 0);
  assert.ok(imported.lines.covered > 0);
});

test("coverage:scripts merges hits from each measured command", () => {
  const dir = mkdtempSync(join(tmpdir(), "scripts-coverage-steps-"));
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({
      name: "coverage-steps-fixture",
      private: true,
      scripts: {
        "test:scripts": "node hit-scripts.mjs",
        "test:unit": "node hit-unit.mjs",
        "verify:training-save": "node hit-verify.mjs",
      },
    }),
  );
  writeFileSync(
    join(dir, "target.mjs"),
    "export function fromScripts() {\n  return 1;\n}\nexport function fromUnit() {\n  return 2;\n}\nexport function fromVerify() {\n  return 3;\n}\n",
  );
  writeFileSync(
    join(dir, "hit-scripts.mjs"),
    'import { fromScripts } from "./target.mjs";\nfromScripts();\n',
  );
  writeFileSync(
    join(dir, "hit-unit.mjs"),
    'import { fromUnit } from "./target.mjs";\nfromUnit();\n',
  );
  writeFileSync(
    join(dir, "hit-verify.mjs"),
    'import { fromVerify } from "./target.mjs";\nfromVerify();\n',
  );
  const report = measureScriptsCoverage({
    cwd: dir,
    command: "npm",
    args: ["run", "coverage:scripts"],
    include: ["target.mjs"],
    exclude: [],
  });
  const target = fileNamed(report, "target.mjs");
  assert.equal(target.lines.covered, target.lines.total);
  assert.equal(target.functions.covered, target.functions.total);
});

test("scripts coverage keeps CLI lines after a test imports the same module", () => {
  const dir = mkdtempSync(join(tmpdir(), "scripts-coverage-import-"));
  writeFileSync(
    join(dir, "cli.mjs"),
    `export function helper() {\n  return 1;\n}\nfunction main() {\n  console.log("cli-ran");\n}\nif (process.argv[1] && process.argv[1].endsWith("cli.mjs")) main();\n`,
  );
  writeFileSync(
    join(dir, "run.test.mjs"),
    `import { spawnSync } from "node:child_process";
import test from "node:test";
import { helper } from "./cli.mjs";
test("import and spawn", () => {
  helper();
  const result = spawnSync(process.execPath, ["cli.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });
  if (result.status !== 0) throw new Error(result.stderr || "cli failed");
});
`,
  );
  const report = measureScriptsCoverage({
    cwd: dir,
    command: process.execPath,
    args: ["--test", "run.test.mjs"],
    include: ["cli.mjs"],
    exclude: [],
  });
  const cli = fileNamed(report, "cli.mjs");
  assert.equal(cli.lines.covered, cli.lines.total);
  assert.equal(cli.functions.covered, cli.functions.total);
});

test("missingRequiredFiles reports a required path that the run never measured", () => {
  assert.deepEqual(
    missingRequiredFiles({ files: [{ path: "scripts/apk/plan.mjs" }] }, [
      "scripts/measure-uiux.mjs",
    ]),
    ["scripts/measure-uiux.mjs"],
  );
});

test("coverage merge keeps mock hits when a later map is incompatible", () => {
  const mockPath =
    "/repo/.cursor/skills/verify-training-save/scripts/react-mock.mjs";
  const native = {
    statementMap: { 0: { start: { line: 2, column: 0 } } },
    s: { 0: 1 },
    branchMap: { 0: { loc: { start: { line: 2, column: 0 } } } },
    b: { 0: [1] },
    fnMap: { 0: { name: "getItem", loc: { start: { line: 2 } } } },
    f: { 0: 1 },
  };
  const transformed = {
    statementMap: { 0: { start: { line: 9, column: 0 } } },
    s: { 0: 0 },
    branchMap: {},
    b: {},
    fnMap: {},
    f: {},
  };
  const merged = mergeFileCoverage(native, transformed);
  assert.equal(merged.s[0], 1);
  const keptMock = mergeFileCoverage(
    native,
    {
      ...native,
      branchMap: {
        0: { loc: { start: { line: 2, column: 0 } } },
        1: { loc: { start: { line: 3, column: 0 } } },
      },
      b: { 0: [0], 1: [1] },
    },
    "/repo/scripts/unit/mocks/async-storage.mjs",
  );
  assert.equal(Object.keys(keptMock.branchMap).length, 1);
  assert.equal(keptMock.b[0][0], 1);
  const helper = mergeFileCoverage(
    {
      statementMap: { 0: { start: { line: 1, column: 0 } } },
      s: { 0: 0 },
    },
    {
      statementMap: { 0: { start: { line: 4, column: 0 } } },
      s: { 0: 1 },
    },
  );
  assert.equal(helper.s[0], 1);
  const unloaded = mergeFileCoverage(
    {
      statementMap: { 0: { start: { line: 2, column: 2 } } },
      s: { 0: 0 },
      branchMap: { 0: { loc: { start: { line: 1, column: 0 } } } },
      b: { 0: [0] },
      fnMap: { 0: { name: "", loc: { start: { line: 1 } } } },
      f: { 0: 0 },
    },
    {
      statementMap: { 0: { start: { line: 2, column: 2 } } },
      s: { 0: 1 },
      branchMap: {
        0: { loc: { start: { line: 2, column: 2 } } },
        1: { loc: { start: { line: 2, column: 8 } } },
      },
      b: { 0: [1], 1: [1] },
      fnMap: { 0: { name: "kept", loc: { start: { line: 1 } } } },
      f: { 0: 1 },
    },
  );
  assert.equal(
    Object.values(unloaded.b).some((counts) => counts[0] > 0),
    true,
  );
  assert.equal(
    Object.values(unloaded.fnMap).some((fn) => fn.name === "kept"),
    true,
  );
  const relocated = mergeFileCoverage(
    {
      statementMap: {
        0: { start: { line: 2, column: 2 }, end: { line: 2, column: 10 } },
      },
      s: { 0: 1 },
      branchMap: {
        0: { type: "branch", loc: { start: { line: 2, column: 2 } } },
        1: { type: "branch", loc: { start: { line: 4, column: 2 } } },
      },
      b: { 0: [1], 1: [0] },
      fnMap: {
        0: { name: "fromScripts", loc: { start: { line: 1 } } },
        1: { name: "fromUnit", loc: { start: { line: 4 } } },
      },
      f: { 0: 1, 1: 0 },
    },
    {
      statementMap: {
        0: { start: { line: 2, column: 2 }, end: { line: 2, column: 10 } },
      },
      s: { 0: 0 },
      branchMap: {
        0: { type: "branch", loc: { start: { line: 4, column: 2 } } },
      },
      b: { 0: [1] },
      fnMap: {
        0: { name: "fromScripts", loc: { start: { line: 1 } } },
        1: { name: "fromUnit", loc: { start: { line: 4 } } },
      },
      f: { 0: 0, 1: 1 },
    },
  );
  assert.equal(
    Object.values(relocated.f).filter((count) => count > 0).length,
    2,
  );
  assert.equal(
    Object.values(relocated.b).filter((counts) => counts[0] > 0).length,
    2,
  );
  const compatible = mergeCoverageFinal([
    {
      [mockPath]: native,
      "/repo/scripts/unit/<define:import.meta>": transformed,
    },
    {
      [mockPath]: {
        ...native,
        s: { 0: 0 },
        b: { 0: [0] },
        f: { 0: 0 },
      },
    },
  ]);
  assert.equal(compatible[mockPath].s[0], 1);
  const dir = mkdtempSync(join(tmpdir(), "scripts-coverage-meta-"));
  const finalPath = join(dir, "coverage-final.json");
  writeFileSync(
    finalPath,
    JSON.stringify({
      [join(dir, "kept.mjs")]: {
        statementMap: {
          0: { start: { line: 2, column: 2 }, end: { line: 2, column: 10 } },
        },
        s: { 0: 1 },
        branchMap: {
          0: {
            loc: {
              start: { line: 2, column: 2 },
              end: { line: 2, column: 10 },
            },
            locations: [
              { start: { line: 2, column: 2 }, end: { line: 2, column: 10 } },
            ],
          },
        },
        b: { 0: [1] },
        fnMap: { 0: { name: "kept", loc: { start: { line: 1 } } } },
        f: { 0: 1 },
      },
      [join(dir, "<define:import.meta>")]: transformed,
    }),
  );
  writeFileSync(
    join(dir, "kept.mjs"),
    "export function kept() {\n  return 1;\n}\n",
  );
  const report = readFinal(finalPath, dir);
  assert.equal(report.files.length, 1);
  assert.equal(report.files[0]?.path, "kept.mjs");
});

test("coverage merge fills missing hit maps and rejects a silent c8", () => {
  const merged = mergeFileCoverage(
    { statementMap: { 0: { start: { line: 1, column: 0 } } } },
    { statementMap: { 0: { start: { line: 1, column: 0 } } }, s: { 0: 1 } },
  );
  assert.equal(merged.s[0], 1);
  const located = mergeFileCoverage(
    {
      statementMap: { 0: { start: { line: 2, column: 0 } } },
      fnMap: { 0: { name: "kept", decl: { start: { line: 2 } } } },
    },
    {
      statementMap: { 0: { start: { line: 2, column: 0 } } },
      s: { 0: 1 },
      branchMap: {
        0: {
          type: "branch",
          loc: { start: { line: 2, column: 0 } },
          locations: [{ start: { line: 2, column: 0 } }],
        },
      },
      b: { 0: [1, 0] },
      fnMap: { 0: { name: "kept", loc: { start: { line: 2 } } } },
      f: { 0: 1 },
    },
  );
  assert.equal(located.s[0], 1);
  const empty = mergeFileCoverage(
    { statementMap: { 0: { start: { line: 1, column: 0 } } }, s: { 0: 0 } },
    { statementMap: { 0: { start: { line: 8, column: 0 } } }, s: { 0: 0 } },
  );
  assert.equal(empty.s[0], 0);
  const missingMaps = mergeFileCoverage(
    {},
    { statementMap: { 0: { start: { line: 3, column: 0 } } } },
  );
  assert.equal(missingMaps.s, undefined);
  const compatibleBranches = mergeFileCoverage(
    {
      statementMap: { 0: { start: { line: 1, column: 0 } } },
      s: { 0: 1 },
      branchMap: { 0: { loc: { start: { line: 1, column: 0 } } } },
      b: { 0: [1] },
      fnMap: {},
      f: {},
    },
    {
      statementMap: { 0: { start: { line: 1, column: 0 } } },
      s: { 0: 1 },
      branchMap: { 0: { loc: { start: { line: 1, column: 0 } } } },
      b: { 0: [1, 1], 1: [1] },
      fnMap: {},
      f: {},
    },
  );
  assert.deepEqual(compatibleBranches.b[0], [1, 1]);
  const locatedMissing = mergeFileCoverage(
    {
      statementMap: { 0: { start: { line: 4, column: 0 } } },
      s: { 0: 1 },
      branchMap: {
        0: { type: "if", loc: { start: { line: 4, column: 0 } } },
      },
    },
    {
      statementMap: { 0: { start: { line: 4, column: 0 } } },
      s: { 0: 1 },
      branchMap: {
        1: {
          type: "if",
          loc: { start: { line: 4, column: 0 } },
        },
      },
      b: { 1: [0, 1] },
    },
  );
  assert.equal(
    Object.values(locatedMissing.b).some((counts) => counts.includes(1)),
    true,
  );
  const longerHits = mergeFileCoverage(
    {
      statementMap: { 0: { start: { line: 5, column: 0 } } },
      s: { 0: 1 },
      branchMap: {
        0: { type: "if", loc: { start: { line: 5, column: 0 } } },
      },
      b: { 0: [1, 1] },
    },
    {
      statementMap: { 0: { start: { line: 5, column: 0 } } },
      s: { 0: 1 },
      branchMap: {
        1: { type: "if", loc: { start: { line: 5, column: 0 } } },
      },
      b: { 1: [1] },
    },
  );
  assert.deepEqual(Object.values(longerHits.b)[0], [1, 1]);
  const fake = mkdtempSync(join(tmpdir(), "scripts-coverage-silent-c8-"));
  const fakeC8 = join(fake, "c8.js");
  writeFileSync(fakeC8, "process.exit(0);\n");
  const previous = process.env["SCRIPTS_COVERAGE_C8"];
  process.env["SCRIPTS_COVERAGE_C8"] = fakeC8;
  try {
    assert.throws(
      () =>
        measureScriptsCoverage({
          cwd: fake,
          command: process.execPath,
          args: ["-e", ""],
          include: ["**/*.mjs"],
          exclude: [],
        }),
      /wrote no coverage-final/,
    );
    writeFileSync(
      join(fake, "package.json"),
      JSON.stringify({
        name: "silent-c8",
        private: true,
        scripts: {
          "test:scripts": "node -e ''",
          "test:unit": "node -e ''",
          "verify:training-save": "node -e ''",
        },
      }),
    );
    assert.throws(
      () =>
        measureScriptsCoverage({
          cwd: fake,
          command: "npm",
          args: ["run", "coverage:scripts"],
          include: ["**/*.mjs"],
          exclude: [],
        }),
      /wrote no coverage-final/,
    );
  } finally {
    if (previous === undefined) delete process.env["SCRIPTS_COVERAGE_C8"];
    else process.env["SCRIPTS_COVERAGE_C8"] = previous;
  }
});
