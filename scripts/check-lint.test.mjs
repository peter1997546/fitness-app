import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");
const eslint = join(repoRoot, "node_modules", ".bin", "eslint");
const fixture = join(here, "fixtures", "lint-debugger", "debugger.js");

function run(command, args, cwd) {
  return spawnSync(command, args, { cwd, encoding: "utf8" });
}

test("lint covers the eslint config and the verify driver", () => {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  assert.match(pkg.scripts.lint, /eslint\.config\.mjs/);
  assert.match(
    pkg.scripts.lint,
    /\.cursor\/skills\/verify-fitness-app\/scripts/,
  );
});

test("the repo passes npm run lint", () => {
  const result = run("npm", ["run", "lint"], repoRoot);
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});

test("a fixture that contains debugger fails eslint with no-debugger", () => {
  const result = run(eslint, ["--no-ignore", fixture], repoRoot);
  const text = `${result.stdout}${result.stderr}`;
  assert.notEqual(result.status, 0, text);
  assert.match(text, /no-debugger/);
});
