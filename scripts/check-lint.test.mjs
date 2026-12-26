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

const lintRoots = [
  "src/",
  "scripts/",
  "plugins/",
  "eslint.config.mjs",
  ".cursor/skills/verify-fitness-app/scripts/",
  ".cursor/skills/verify-training-save/scripts/",
];

/**
 * @param {string} command
 * @param {string[]} args
 * @param {string} cwd
 */
function run(command, args, cwd) {
  return spawnSync(command, args, { cwd, encoding: "utf8" });
}

function lintArgs() {
  const pkg = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
  const parts = pkg.scripts.lint.split(/\s+/);
  assert.equal(parts[0], "eslint");
  return parts.slice(1);
}

test("lint scans src, scripts, plugins, the eslint config, and both verify drivers", () => {
  const result = run(eslint, ["-f", "json", ...lintArgs()], repoRoot);
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  const report = JSON.parse(result.stdout);
  const files = report.map(
    /** @param {{ filePath: string }} entry */ (entry) =>
      entry.filePath
        .slice(repoRoot.length + 1)
        .split("\\")
        .join("/"),
  );
  for (const root of lintRoots) {
    assert.equal(
      files.some(
        /** @param {string} file */ (file) =>
          file === root || file.startsWith(root),
      ),
      true,
      root,
    );
  }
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
