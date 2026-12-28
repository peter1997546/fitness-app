import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  coverageMeasureGroups,
  coverageSteps,
  runCoverageGroup,
  runCoverageScripts,
} from "./coverage-scripts.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const runner = join(repoRoot, "scripts/coverage-scripts.mjs");

test("coverage-scripts runs every measured command", () => {
  /** @type {string[]} */
  const seen = [];
  const status = runCoverageScripts((command, args) => {
    seen.push([command, ...args].join(" "));
    return { status: 0 };
  });
  assert.equal(status, 0);
  assert.deepEqual(
    seen,
    coverageSteps.map((step) => [step[0], ...step[1]].join(" ")),
  );
});

test("coverage measure groups keep scripts and the training-save checker together", () => {
  assert.deepEqual(coverageMeasureGroups, [[0, 2], [1]]);
  /** @type {string[]} */
  const seen = [];
  const status = runCoverageGroup([0, 2], (command, args) => {
    seen.push([command, ...args].join(" "));
    return { status: 0 };
  });
  assert.equal(status, 0);
  assert.deepEqual(seen, [
    "npm run test:scripts",
    "npm run verify:training-save",
  ]);
  assert.equal(
    runCoverageGroup([9], () => ({ status: 0 })),
    1,
  );
});

test("coverage-scripts stops on the first failed command", () => {
  const status = runCoverageScripts(() => ({ status: 2 }));
  assert.equal(status, 2);
});

test("coverage-scripts treats a missing status as failure", () => {
  const status = runCoverageScripts(() => ({ status: null }));
  assert.equal(status, 1);
});

test("coverage-scripts CLI exits with the measured command status", () => {
  const dir = mkdtempSync(join(tmpdir(), "coverage-scripts-"));
  const npmPath = join(dir, "npm");
  writeFileSync(npmPath, "#!/bin/sh\nexit 0\n");
  chmodSync(npmPath, 0o755);
  const ok = spawnSync(process.execPath, [runner], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}${delimiter}${process.env["PATH"]}` },
  });
  assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`);
  writeFileSync(npmPath, "#!/bin/sh\nexit 7\n");
  const failed = spawnSync(process.execPath, [runner], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}${delimiter}${process.env["PATH"]}` },
  });
  assert.equal(failed.status, 7, `${failed.stdout}${failed.stderr}`);
  writeFileSync(npmPath, "#!/bin/sh\nexit 0\n");
  const grouped = spawnSync(
    process.execPath,
    [runner, "--group", JSON.stringify([1])],
    {
      cwd: repoRoot,
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}${delimiter}${process.env["PATH"]}` },
    },
  );
  assert.equal(grouped.status, 0, `${grouped.stdout}${grouped.stderr}`);
  const emptyGroup = spawnSync(process.execPath, [runner, "--group"], {
    cwd: repoRoot,
    encoding: "utf8",
    env: { ...process.env, PATH: `${dir}${delimiter}${process.env["PATH"]}` },
  });
  assert.equal(
    emptyGroup.status,
    0,
    `${emptyGroup.stdout}${emptyGroup.stderr}`,
  );
});
