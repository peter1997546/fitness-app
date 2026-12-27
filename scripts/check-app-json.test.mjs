import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { appJsonProblems } from "./check-app-json.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..");
const script = join(here, "check-app-json.mjs");

/** @param {string[]} args */
function run(args) {
  return spawnSync(process.execPath, [script, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
  });
}

test("the repo app.json has the required Expo keys", () => {
  const result = run([]);
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
});

test("a broken app.json fails the check", () => {
  const dir = mkdtempSync(join(tmpdir(), "app-json-"));
  const file = join(dir, "app.json");
  writeFileSync(
    file,
    `${JSON.stringify({ expo: { name: "fitness-app" } }, null, 2)}\n`,
  );
  const result = run([file]);
  const text = `${result.stdout}${result.stderr}`;
  assert.notEqual(result.status, 0, text);
  assert.match(text, /missing expo\.slug/);
});

test("appJsonProblems reports a missing expo object", () => {
  assert.deepEqual(appJsonProblems("{}\n"), ["app.json: missing expo"]);
});

test("appJsonProblems reports invalid JSON and a non-object root", () => {
  assert.deepEqual(appJsonProblems("{"), ["app.json: invalid JSON"]);
  assert.deepEqual(appJsonProblems("[]\n"), [
    "app.json: root must be an object",
  ]);
});

test("a missing app.json file fails the check", () => {
  const result = run(["/tmp/fitness-app-missing-app.json"]);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /missing/);
});
