import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mutantsFor, relatedTests } from "./measure-mutation.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.join(scriptDir, "..");

/**
 * @param {string} text
 */
export function sha256(text) {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * @param {string} filePath
 */
function hashFile(filePath) {
  return sha256(fs.readFileSync(filePath, "utf8"));
}

/**
 * @param {string} dir
 * @param {string[]} acc
 */
function walkFiles(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, acc);
    else acc.push(full);
  }
  return acc;
}

/**
 * @param {string} root
 */
export function runnerHash(root = repoRoot) {
  const files = [
    path.join(root, "scripts", "measure-mutation.mjs"),
    path.join(root, "scripts", "mutation-plan.mjs"),
    path.join(root, "scripts", "check-mutation.mjs"),
    ...walkFiles(path.join(root, "scripts", "unit")).sort(),
  ];
  const hash = createHash("sha256");
  for (const file of files) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) continue;
    hash.update(path.relative(root, file).split(path.sep).join("/"));
    hash.update(fs.readFileSync(file));
  }
  return hash.digest("hex");
}

/**
 * @param {string} root
 * @param {string[]} tests
 */
export function relatedHash(root, tests) {
  const hash = createHash("sha256");
  for (const rel of [...tests].sort()) {
    hash.update(rel);
    const filePath = path.join(root, rel);
    if (fs.existsSync(filePath)) hash.update(fs.readFileSync(filePath));
  }
  return hash.digest("hex");
}

/**
 * @param {string} root
 */
export function currentFileState(root) {
  const related = relatedTests(root);
  /** @type {Record<string, { source: string, related: string, mutants: number, tests: string[] }>} */
  const files = {};
  for (const [rel, info] of related) {
    const sourcePath = path.join(root, rel);
    const mutants = mutantsFor(fs.readFileSync(sourcePath, "utf8"), rel).length;
    if (!mutants) continue;
    files[rel] = {
      source: hashFile(sourcePath),
      related: relatedHash(root, info.tests),
      mutants,
      tests: info.tests,
    };
  }
  return files;
}

/**
 * @param {{ source: string, related: string, mutants: number }} now
 * @param {{ source?: string, related?: string, mutants?: number } | undefined} before
 */
function fileReasons(now, before) {
  /** @type {string[]} */
  const reasons = [];
  if (!before) {
    reasons.push("file-added");
    return reasons;
  }
  if (before.source !== now.source) reasons.push("source-changed");
  if (before.related !== now.related) reasons.push("related-changed");
  if (before.mutants !== now.mutants) reasons.push("mutant-count-changed");
  return reasons;
}

/**
 * @param {Record<string, { source: string, related: string, mutants: number, tests: string[] }>} current
 * @param {string} reason
 */
function allAffected(current, reason) {
  return Object.keys(current)
    .sort()
    .map((rel) => ({ path: rel, reasons: [reason] }));
}

/**
 * @param {{
 *   root?: string,
 *   cache?: {
 *     runner?: string,
 *     files?: Record<string, { source?: string, related?: string, killed?: number, survived?: number, mutants?: number }>,
 *   } | null,
 * }} [options]
 */
export function planMutation(options = {}) {
  const root = options.root ?? repoRoot;
  const cache = options.cache ?? null;
  const current = currentFileState(root);
  const runner = runnerHash(root);
  const cacheFiles = cache?.files;
  if (!cacheFiles) {
    return {
      mode: "full",
      runner,
      affected: allAffected(current, "cache-missing"),
      skipped: [],
      removed: [],
      files: current,
    };
  }
  if (cache.runner !== runner) {
    return {
      mode: "full",
      runner,
      affected: allAffected(current, "runner-changed"),
      skipped: [],
      removed: removedFiles(cacheFiles, current),
      files: current,
    };
  }
  return planCachedFiles(current, runner, cacheFiles);
}

/**
 * @param {Record<string, unknown>} cacheFiles
 * @param {Record<string, unknown>} current
 */
function removedFiles(cacheFiles, current) {
  return Object.keys(cacheFiles)
    .filter((rel) => !current[rel])
    .sort();
}

/**
 * @param {Record<string, { source: string, related: string, mutants: number, tests: string[] }>} current
 * @param {string} runner
 * @param {Record<string, { source?: string, related?: string, mutants?: number }>} cacheFiles
 */
function planCachedFiles(current, runner, cacheFiles) {
  /** @type {Array<{ path: string, reasons: string[] }>} */
  const affected = [];
  /** @type {string[]} */
  const skipped = [];
  for (const rel of Object.keys(current).sort()) {
    const now =
      /** @type {{ source: string, related: string, mutants: number, tests: string[] }} */ (
        current[rel]
      );
    const reasons = fileReasons(now, cacheFiles[rel]);
    if (reasons.length) affected.push({ path: rel, reasons });
    else skipped.push(rel);
  }
  const removed = removedFiles(cacheFiles, current);
  return {
    mode: !affected.length && !removed.length ? "reuse" : "incremental",
    runner,
    affected,
    skipped,
    removed,
    files: current,
  };
}

/**
 * @param {{
 *   killed: number,
 *   survived: number,
 *   files?: Record<string, { killed: number, survived: number, mutants: number }>,
 * }} fresh
 * @param {{
 *   files?: Record<string, { source?: string, related?: string, killed?: number, survived?: number, mutants?: number }>,
 * }} cache
 * @param {ReturnType<typeof planMutation>} plan
 */
export function mergeMutationReport(fresh, cache, plan) {
  /** @type {Record<string, { source: string, related: string, killed: number, survived: number, mutants: number }>} */
  const files = {};
  let killed = 0;
  let survived = 0;
  for (const rel of Object.keys(plan.files).sort()) {
    const state = plan.files[rel];
    if (!state) throw new Error(`mutation plan missing ${rel}`);
    const scored = fresh.files?.[rel];
    const cached = cache.files?.[rel];
    const row = scored ?? cached;
    if (
      !row ||
      typeof row.killed !== "number" ||
      typeof row.survived !== "number"
    ) {
      throw new Error(`mutation cache missing score for ${rel}`);
    }
    files[rel] = {
      source: state.source,
      related: state.related,
      killed: row.killed,
      survived: row.survived,
      mutants: state.mutants,
    };
    killed += row.killed;
    survived += row.survived;
  }
  const total = killed + survived;
  const score = total ? (100 * killed) / total : 100;
  return {
    killed,
    survived,
    total,
    score,
    planned: total,
    runner: plan.runner,
    files,
  };
}
