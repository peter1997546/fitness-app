import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runTests } from "./measure-mutation.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("a healthy baseline suite under V8 coverage still passes after 30 seconds", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-baseline-"));
  const v8 = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-baseline-v8-"));
  const previous = process.env["NODE_V8_COVERAGE"];
  try {
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.mkdirSync(path.join(dir, "scripts", "unit"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "scripts", "unit", "register.mjs"),
      "export {};\n",
    );
    fs.symlinkSync(
      path.join(repoRoot, "node_modules"),
      path.join(dir, "node_modules"),
    );
    fs.writeFileSync(
      path.join(dir, "src", "slow.test.ts"),
      'import test from "node:test";\ntest("slow pass", async () => {\n  await new Promise((resolve) => setTimeout(resolve, 31000));\n});\n',
    );
    process.env["NODE_V8_COVERAGE"] = v8;
    const started = Date.now();
    const passed = runTests(dir);
    const elapsed = Date.now() - started;
    assert.equal(elapsed >= 30000, true);
    assert.equal(passed, true);
  } finally {
    if (previous === undefined) delete process.env["NODE_V8_COVERAGE"];
    else process.env["NODE_V8_COVERAGE"] = previous;
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(v8, { recursive: true, force: true });
  }
});
