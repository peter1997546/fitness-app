import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("training-save checker internals cover Finding and HarnessError paths", () => {
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      "tsx",
      path.join(
        repoRoot,
        ".cursor/skills/verify-training-save/scripts/check-coverage.ts",
      ),
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  if (result.status !== 0) {
    throw new Error(
      `${result.stdout}${result.stderr}` || "coverage probe failed",
    );
  }
});

test("training-save checker CLI reports Finding, HarnessError, and other throws", () => {
  const checker = path.join(
    repoRoot,
    ".cursor/skills/verify-training-save/scripts/check.ts",
  );
  /** @type {Array<[string, number]>} */
  const cases = [
    ["finding", 1],
    ["harness", 2],
    ["other", 2],
    ["nostack", 2],
  ];
  for (const [probe, code] of cases) {
    const result = spawnSync(process.execPath, ["--import", "tsx", checker], {
      cwd: repoRoot,
      encoding: "utf8",
      env: { ...process.env, VERIFY_TRAINING_SAVE_PROBE: String(probe) },
    });
    if (result.status !== code) {
      throw new Error(
        `${probe} exited ${String(result.status)}: ${result.stdout}${result.stderr}`,
      );
    }
  }
});
