import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ALLOWED = new Set([
  "src/ui/screen.tsx",
  "src/ui/window-metrics.mjs",
  "src/app/_layout.tsx",
]);

const IMPORT_PATTERN = /from\s+['"]react-native-safe-area-context['"]/;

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
      (entry.name.endsWith(".ts") ||
        entry.name.endsWith(".tsx") ||
        entry.name.endsWith(".mjs"))
    ) {
      files.push(full);
    }
  }
}

/** @param {string} root */
export function lintSafeAreaImports(root) {
  const src = join(root, "src");
  if (!existsSync(src)) return [];
  /** @type {string[]} */
  const files = [];
  walk(src, files);
  /** @type {string[]} */
  const problems = [];
  for (const file of files) {
    const rel = toPosix(root, file);
    const text = readFileSync(file, "utf8");
    if (!IMPORT_PATTERN.test(text)) continue;
    if (!ALLOWED.has(rel))
      problems.push(`${rel}: imports react-native-safe-area-context`);
  }
  return problems;
}

/** @param {string} source */
export function lintScreenFrame(source) {
  /** @type {string[]} */
  const problems = [];
  if (!source.includes("screenPadding(")) {
    problems.push("src/ui/screen.tsx: screenPadding is not applied");
  }
  if (!source.includes("edges={FRAME_EDGES}")) {
    problems.push("src/ui/screen.tsx: SafeAreaView does not use FRAME_EDGES");
  }
  const edges = source.match(/const FRAME_EDGES = \[([^\]]*)\]/);
  if (!edges) {
    problems.push("src/ui/screen.tsx: FRAME_EDGES is missing");
  } else if (/\bbottom\b/.test(String(edges[1]))) {
    problems.push("src/ui/screen.tsx: FRAME_EDGES includes bottom");
  }
  return problems;
}

/** @param {string} source */
function readsHeightMetric(source) {
  return /windowHeight|screenHeight|gapBelowFrame|get\(\s*["']window["']\s*\)/.test(
    source,
  );
}

/** @param {string} source */
function splitsClearanceByPlatform(source) {
  return source.includes('"android"') || source.includes("'android'");
}

/**
 * @param {string} screenSource
 * @param {string} paddingSource
 */
export function lintBottomClearance(screenSource, paddingSource) {
  /** @type {string[]} */
  const problems = [];
  if (readsHeightMetric(paddingSource)) {
    problems.push(
      "src/ui/screen-padding.ts: bottom clearance reads a height metric",
    );
  }
  if (splitsClearanceByPlatform(paddingSource)) {
    problems.push(
      "src/ui/screen-padding.ts: bottom clearance is split by platform",
    );
  }
  if (!paddingSource.includes("Math.max")) {
    problems.push(
      "src/ui/screen-padding.ts: bottom clearance does not keep the larger inset",
    );
  }
  if (readsHeightMetric(screenSource)) {
    problems.push("src/ui/screen.tsx: bottom clearance reads a height metric");
  }
  return problems;
}
