import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const loader = join(repoRoot, "scripts/coverage-load-file.mjs");

/** @param {NodeJS.ProcessEnv} [extra] */
function coverageEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env["NODE_TEST_CONTEXT"];
  if (!("COVERAGE_LOAD_FILE" in extra)) delete env["COVERAGE_LOAD_FILE"];
  return env;
}

/** @param {NodeJS.ProcessEnv} extra */
function run(extra = {}) {
  return spawnSync(
    process.execPath,
    ["--import", "./scripts/unit/register.mjs", "--test", loader],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: coverageEnv(extra),
    },
  );
}

test("coverage-load-file refuses a missing COVERAGE_LOAD_FILE", () => {
  const result = run();
  assert.notEqual(result.status, 0);
  assert.match(
    `${result.stdout}${result.stderr}`,
    /COVERAGE_LOAD_FILE is missing/,
  );
});

test("coverage-load-file imports the module named by COVERAGE_LOAD_FILE", () => {
  const dir = mkdtempSync(join(tmpdir(), "coverage-load-"));
  const file = join(dir, "loaded.mjs");
  const marker = join(dir, "loaded.txt");
  writeFileSync(
    file,
    `import { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(marker)}, "loaded\\n");\nexport const loaded = true;\n`,
  );
  const result = run({
    COVERAGE_LOAD_FILE: pathToFileURL(file).href,
  });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.equal(readFileSync(marker, "utf8"), "loaded\n");
});
