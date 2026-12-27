import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

test("check-unit-coverage accepts the current product tree", () => {
  const result = spawnSync(
    process.execPath,
    ["scripts/check-unit-coverage.mjs"],
    {
      cwd: repoRoot,
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /check:unit-coverage gates pass/);
  assert.match(result.stdout, /product lines /);
});
