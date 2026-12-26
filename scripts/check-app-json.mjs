#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const requiredExpoKeys = ["name", "slug"];

/**
 * @param {string} text
 * @param {string} label
 * @returns {{ error: string[] } | { value: Record<string, unknown> }}
 */
function parseJsonObject(text, label) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: [`${label}: invalid JSON`] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: [`${label}: root must be an object`] };
  }
  return { value: /** @type {Record<string, unknown>} */ (parsed) };
}

/**
 * @param {Record<string, unknown>} parsed
 * @param {string} label
 * @returns {{ error: string[] } | { value: Record<string, unknown> }}
 */
function expoObject(parsed, label) {
  const expo = parsed["expo"];
  if (!expo || typeof expo !== "object" || Array.isArray(expo)) {
    return { error: [`${label}: missing expo`] };
  }
  return { value: /** @type {Record<string, unknown>} */ (expo) };
}

/**
 * @param {Record<string, unknown>} expo
 * @param {string} key
 */
function missingExpoKey(expo, key) {
  return typeof expo[key] !== "string" || expo[key].trim() === "";
}

/**
 * @param {string} text
 * @param {string} [label]
 * @returns {string[]}
 */
export function appJsonProblems(text, label = "app.json") {
  const parsed = parseJsonObject(text, label);
  if ("error" in parsed) return parsed.error;
  const expo = expoObject(parsed.value, label);
  if ("error" in expo) return expo.error;
  const problems = [];
  for (const key of requiredExpoKeys) {
    if (missingExpoKey(expo.value, key)) {
      problems.push(`${label}: missing expo.${key}`);
    }
  }
  return problems;
}

/**
 * @param {string} file
 * @returns {string | null}
 */
function readAppJson(file) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

/**
 * @param {string[]} argv
 */
function main(argv) {
  const file = argv[0] ?? join(repoRoot, "app.json");
  const text = readAppJson(file);
  if (text === null) {
    console.error(`app.json: missing ${file}`);
    process.exit(1);
  }
  const problems = appJsonProblems(text);
  if (problems.length) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
}

const invoked =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) main(process.argv.slice(2));
