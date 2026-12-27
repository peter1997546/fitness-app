import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const TOKEN_FILE = "src/ui/tokens.ts";

const SIDES = ["Top", "Bottom", "Left", "Right", "Horizontal", "Vertical"];

const BOX = ["padding", "margin", "gap", "rowGap", "columnGap"];

const PLAIN = [
  "fontSize",
  "letterSpacing",
  "borderRadius",
  "minHeight",
  "minWidth",
  "shadowOpacity",
  "shadowRadius",
  "elevation",
  "borderWidth",
];

const NUMBER = String.raw`(?:\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d[\d_]*)?|\.\d[\d_]*(?:[eE][+-]?\d[\d_]*)?)`;

function propertyNames() {
  const names = [...PLAIN];
  for (const box of BOX) {
    names.push(box);
    for (const side of SIDES) {
      names.push(`${box}${side}`);
    }
  }
  names.sort((left, right) => right.length - left.length);
  return names;
}

function numericStylePattern() {
  const props = propertyNames().join("|");
  return new RegExp(String.raw`\b(?:${props})\s*[:=]\s*\{?\s*-?${NUMBER}`, "g");
}

const HEX = /#[0-9A-Fa-f]{3,8}/g;

/**
 * @param {string} root
 * @param {string} file
 */
function toPosix(root, file) {
  return relative(root, file).split(sep).join("/");
}

/**
 * @param {string} dir
 * @param {string[]} files
 */
function walk(dir, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
      continue;
    }
    if (
      entry.isFile() &&
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))
    ) {
      files.push(full);
    }
  }
}

/**
 * @param {string} text
 * @param {number} index
 */
function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
    }
  }
  return line;
}

/**
 * @param {string} rel
 * @param {string} text
 */
function problemsIn(rel, text) {
  /** @type {string[]} */
  const problems = [];
  if (text.includes("rgb(")) {
    problems.push(`${rel}: rgb(`);
  }
  if (text.includes("rgba(")) {
    problems.push(`${rel}: rgba(`);
  }
  for (const match of text.matchAll(HEX)) {
    problems.push(
      `${rel}:${lineAt(text, /** @type {number} */ (match.index))}: hex ${match[0]}`,
    );
  }
  for (const match of text.matchAll(numericStylePattern())) {
    problems.push(
      `${rel}:${lineAt(text, /** @type {number} */ (match.index))}: ${match[0]}`,
    );
  }
  return problems;
}

/** @param {string} root */
export function lintUiTokens(root) {
  const src = join(root, "src");
  if (!existsSync(src)) {
    return [];
  }
  /** @type {string[]} */
  const files = [];
  walk(src, files);
  /** @type {string[]} */
  const problems = [];
  for (const file of files) {
    const rel = toPosix(root, file);
    if (rel === TOKEN_FILE) {
      continue;
    }
    problems.push(...problemsIn(rel, readFileSync(file, "utf8")));
  }
  return problems;
}
