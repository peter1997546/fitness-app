import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import {
  assertSafeGitCommands,
  gitFetchArgs,
  loadPins,
  nodeMeetsMinimum,
  parseAheadBehind,
  planGitUpdate,
} from "./plan.mjs";

/**
 * @typedef {import("./plan.mjs").GitFacts} GitFacts
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot =
  process.env["UPDATE_REPO_ROOT"] || path.resolve(here, "..", "..");

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  console.error(message);
  process.exit(1);
}

/**
 * @param {NodeJS.ErrnoException} error
 * @returns {string}
 */
function gitErrorMessage(error) {
  if ("code" in error && error.code === "ENOENT")
    return "git was not found on PATH.";
  return error.message;
}

/**
 * @param {string[]} args
 * @param {boolean} allowFailure
 * @returns {{ ok: boolean, stdout: string, stderr: string }}
 */
function git(args, allowFailure) {
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  if (result.error) {
    const message = gitErrorMessage(result.error);
    if (allowFailure) return { ok: false, stdout: "", stderr: message };
    fail(message);
  }
  const ok = result.status === 0;
  if (!ok && !allowFailure) {
    fail(
      (
        result.stderr ||
        result.stdout ||
        `git ${args.join(" ")} failed.`
      ).trim(),
    );
  }
  return {
    ok,
    stdout: result.stdout || "",
    stderr: result.stderr || "",
  };
}

/**
 * @returns {GitFacts}
 */
function readFacts() {
  const inside = git(["rev-parse", "--is-inside-work-tree"], true);
  if (!inside.ok || inside.stdout.trim() !== "true") {
    return {
      isRepo: false,
      detail: (inside.stderr || "not a git repository").trim(),
    };
  }
  const branch = git(
    ["rev-parse", "--abbrev-ref", "HEAD"],
    false,
  ).stdout.trim();
  const detached = branch === "HEAD";
  const head = detached
    ? git(["rev-parse", "--short", "HEAD"], false).stdout.trim()
    : branch;
  const dirtyPorcelain = git(["status", "--porcelain"], false).stdout;
  const upstreamResult = git(
    ["rev-parse", "--abbrev-ref", "@{upstream}"],
    true,
  );
  const upstream = upstreamResult.ok ? upstreamResult.stdout.trim() : null;
  let ahead = /** @type {number | null} */ (null);
  let behind = /** @type {number | null} */ (null);
  if (upstream) {
    const counts = git(
      ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
      false,
    );
    const parsed = parseAheadBehind(counts.stdout);
    if (!parsed)
      fail(
        `Could not read ahead and behind counts from ${counts.stdout.trim()}.`,
      );
    const countsParsed = parsed ?? { ahead: 0, behind: 0 };
    ahead = countsParsed.ahead;
    behind = countsParsed.behind;
  }
  return {
    isRepo: true,
    detached,
    head,
    branch: detached ? null : branch,
    upstream,
    ahead,
    behind,
    dirtyPorcelain,
  };
}

function main() {
  const pins = loadPins(
    fs.readFileSync(path.join(repoRoot, "scripts", "apk", "pins.json"), "utf8"),
  );
  if (!nodeMeetsMinimum(process.versions.node, pins.nodeMajorMin)) {
    fail(`Node ${process.versions.node} is below ${pins.nodeMajorMin}.`);
  }
  const facts = readFacts();
  const first = planGitUpdate(facts);
  if (first.action === "stop") {
    console.log(first.message);
    process.exit(1);
  }
  const fetched = git(gitFetchArgs(facts.isRepo ? facts.upstream : null), true);
  if (!fetched.ok) {
    fail((fetched.stderr || "git fetch failed.").trim());
  }
  const refreshed = planGitUpdate(readFacts());
  console.log(refreshed.message);
  if (!refreshed.mayPull) {
    process.exit(refreshed.action === "stop" ? 1 : 0);
  }
  assertSafeGitCommands(refreshed.commands);
  for (const args of refreshed.commands) {
    git(args, false);
  }
}

const calledDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (calledDirectly) main();
