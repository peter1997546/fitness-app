import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  currentFileState,
  mergeMutationReport,
  planMutation,
  relatedHash,
  runnerHash,
} from "./mutation-plan.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * @param {string} dir
 */
function writeTree(dir) {
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.mkdirSync(path.join(dir, "scripts", "unit"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "scripts", "measure-mutation.mjs"),
    "export {};\n",
  );
  fs.writeFileSync(
    path.join(dir, "scripts", "mutation-plan.mjs"),
    "export {};\n",
  );
  fs.writeFileSync(
    path.join(dir, "scripts", "check-mutation.mjs"),
    "export {};\n",
  );
  fs.writeFileSync(
    path.join(dir, "scripts", "unit", "register.mjs"),
    "export {};\n",
  );
  fs.writeFileSync(
    path.join(dir, "src", "flag.ts"),
    "export const same = left === right;\n",
  );
  fs.writeFileSync(
    path.join(dir, "src", "flag.test.ts"),
    'import { same } from "./flag";\nexport { same };\n',
  );
  fs.writeFileSync(
    path.join(dir, "src", "other.ts"),
    "export const n = a && b;\n",
  );
  fs.writeFileSync(
    path.join(dir, "src", "other.test.ts"),
    'import { n } from "./other";\nexport { n };\n',
  );
}

/**
 * @param {string} dir
 */
function cacheFromTree(dir) {
  const plan = planMutation({ root: dir, cache: null });
  /** @type {Record<string, { source: string, related: string, killed: number, survived: number, mutants: number }>} */
  const files = {};
  for (const [rel, state] of Object.entries(plan.files)) {
    files[rel] = {
      source: state.source,
      related: state.related,
      killed: 1,
      survived: 0,
      mutants: state.mutants,
    };
  }
  return {
    runner: plan.runner,
    files,
    killed: 2,
    survived: 0,
    total: 2,
    score: 100,
  };
}

test("an unchanged tree reuses every cached mutation file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-plan-reuse-"));
  try {
    writeTree(dir);
    const cache = cacheFromTree(dir);
    const plan = planMutation({ root: dir, cache });
    assert.equal(plan.mode, "reuse");
    assert.deepEqual(plan.affected, []);
    assert.deepEqual(plan.skipped, ["src/flag.ts", "src/other.ts"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a source edit marks only that file source-changed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-plan-source-"));
  try {
    writeTree(dir);
    const cache = cacheFromTree(dir);
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export const same = left !== right;\n",
    );
    const plan = planMutation({ root: dir, cache });
    assert.equal(plan.mode, "incremental");
    assert.deepEqual(plan.affected, [
      { path: "src/flag.ts", reasons: ["source-changed"] },
    ]);
    assert.deepEqual(plan.skipped, ["src/other.ts"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a test edit marks every source file that test covers", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-plan-test-"));
  try {
    writeTree(dir);
    fs.writeFileSync(
      path.join(dir, "src", "use.ts"),
      'import { same } from "./flag";\nexport const ok = same;\n',
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      'import { same } from "./flag";\nimport { ok } from "./use";\nexport { same, ok };\n',
    );
    const cache = cacheFromTree(dir);
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      'import { same } from "./flag";\nimport { ok } from "./use";\nexport { same, ok };\n// changed\n',
    );
    const plan = planMutation({ root: dir, cache });
    assert.equal(
      plan.affected.some((row) => row.path === "src/flag.ts"),
      true,
    );
    assert.equal(
      plan.affected
        .find((row) => row.path === "src/flag.ts")
        ?.reasons.includes("related-changed"),
      true,
    );
    assert.equal(plan.skipped.includes("src/other.ts"), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a runner edit forces a full mutation plan", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-plan-runner-"));
  try {
    writeTree(dir);
    const cache = cacheFromTree(dir);
    fs.writeFileSync(
      path.join(dir, "scripts", "measure-mutation.mjs"),
      "export const changed = true;\n",
    );
    const plan = planMutation({ root: dir, cache });
    assert.equal(plan.mode, "full");
    assert.equal(plan.affected.length, 2);
    assert.deepEqual(plan.skipped, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("a missing cache forces a full mutation plan", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-plan-miss-"));
  try {
    writeTree(dir);
    const plan = planMutation({ root: dir, cache: null });
    assert.equal(plan.mode, "full");
    assert.equal(plan.affected.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("merge keeps cached scores for skipped files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-plan-merge-"));
  try {
    writeTree(dir);
    const cache = cacheFromTree(dir);
    fs.writeFileSync(
      path.join(dir, "src", "flag.ts"),
      "export const same = left === right;\n// edit\n",
    );
    const plan = planMutation({ root: dir, cache });
    const merged = mergeMutationReport(
      {
        killed: 0,
        survived: 1,
        files: {
          "src/flag.ts": { killed: 0, survived: 1, mutants: 1 },
        },
      },
      cache,
      plan,
    );
    assert.equal(merged.killed, 1);
    assert.equal(merged.survived, 1);
    const other = merged.files["src/other.ts"];
    const flag = merged.files["src/flag.ts"];
    if (!other || !flag) throw new Error("merged files");
    assert.equal(other.killed, 1);
    assert.equal(flag.survived, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("plan-mutation prints the affected paths and reasons", () => {
  const result = spawnSync("node", ["scripts/plan-mutation.mjs"], {
    cwd: path.join(here, ".."),
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /^mode\taffected\tskipped\tremoved$/m);
  assert.match(result.stdout, /^path\treasons$/m);
});

test("hash helpers stay stable for the same bytes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-plan-hash-"));
  try {
    writeTree(dir);
    assert.equal(runnerHash(dir), runnerHash(dir));
    const state = currentFileState(dir);
    const flag = state["src/flag.ts"];
    if (!flag) throw new Error("flag state");
    assert.equal(relatedHash(dir, flag.tests), flag.related);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
