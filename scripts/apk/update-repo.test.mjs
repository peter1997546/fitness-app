import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * @param {string} dest
 */
function copyUpdater(dest) {
  const apk = path.join(dest, "scripts", "apk");
  fs.mkdirSync(apk, { recursive: true });
  fs.copyFileSync(path.join(here, "pins.json"), path.join(apk, "pins.json"));
}

/**
 * @param {string} cwd
 * @param {string[]} args
 */
function git(cwd, args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result;
}

/**
 * @param {string} root
 * @param {NodeJS.ProcessEnv} [env]
 */
function runUpdate(root, env = {}) {
  return spawnSync(process.execPath, [path.join(here, "update-repo.mjs")], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, UPDATE_REPO_ROOT: root, ...env },
  });
}

test("update-repo stops when the copied tree is not a git repository", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "update-repo-none-"));
  try {
    copyUpdater(root);
    const result = runUpdate(root);
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /Update stopped/);
    assert.match(`${result.stdout}${result.stderr}`, /not a git repository/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("update-repo stops when the branch has no upstream", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "update-repo-noup-"));
  try {
    copyUpdater(root);
    git(root, ["init"]);
    git(root, ["config", "user.email", "coverage@example.com"]);
    git(root, ["config", "user.name", "Coverage"]);
    fs.writeFileSync(path.join(root, "README.md"), "fixture\n");
    git(root, ["add", "README.md"]);
    git(root, ["commit", "-m", "init"]);
    const result = runUpdate(root);
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /has no upstream/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("update-repo reports an up to date branch and does not merge", () => {
  const remote = fs.mkdtempSync(path.join(os.tmpdir(), "update-repo-remote-"));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "update-repo-current-"));
  try {
    git(remote, ["init", "--bare"]);
    copyUpdater(root);
    git(root, ["init"]);
    git(root, ["config", "user.email", "coverage@example.com"]);
    git(root, ["config", "user.name", "Coverage"]);
    fs.writeFileSync(path.join(root, "README.md"), "fixture\n");
    git(root, ["add", "README.md", "scripts"]);
    git(root, ["commit", "-m", "init"]);
    git(root, ["branch", "-M", "main"]);
    git(root, ["remote", "add", "origin", remote]);
    git(root, ["push", "-u", "origin", "main"]);
    const result = runUpdate(root);
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
    assert.match(result.stdout, /up to date with origin\/main/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(remote, { recursive: true, force: true });
  }
});

test("update-repo refuses a Node version below the pin", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "update-repo-node-"));
  try {
    copyUpdater(root);
    const pinsPath = path.join(root, "scripts", "apk", "pins.json");
    fs.mkdirSync(path.dirname(pinsPath), { recursive: true });
    const pins = JSON.parse(fs.readFileSync(pinsPath, "utf8"));
    pins.nodeMajorMin = 99;
    fs.writeFileSync(pinsPath, `${JSON.stringify(pins, null, 2)}\n`);
    const result = runUpdate(root);
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /below 99/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
