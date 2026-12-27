import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  measureScriptsCoverage,
  missingRequiredFiles,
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
