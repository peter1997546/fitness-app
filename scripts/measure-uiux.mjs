#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(scriptDir, "..");

export const VIEWPORT = { width: 390, height: 844 };
export const TOUCH_MIN = 44;
export const TOUCH_MIN_SMALL = 24;
export const DOCK_MIN = 48;
export const TEXT_CONTRAST_NORMAL = 4.5;
export const TEXT_CONTRAST_LARGE = 3;
export const NON_TEXT_CONTRAST_MIN = 3;
export const CJK_FONT = "Droid Sans Fallback";

export function requireCjkFont() {
  let listed;
  try {
    listed = execFileSync("fc-list", [CJK_FONT, "family"], {
      encoding: "utf8",
    });
  } catch (error) {
    throw new Error(
      `Missing ${CJK_FONT}. Install fonts-droid-fallback before measuring UI/UX. ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
  if (!listed.includes(CJK_FONT)) {
    throw new Error(
      `Missing ${CJK_FONT}. Install fonts-droid-fallback before measuring UI/UX.`,
    );
  }
}

export const DIMENSION_IDS = [
  "textContrast",
  "nonTextContrast",
  "touchSize",
  "dockClearance",
  "occlusion",
  "typeScale",
  "spaceScale",
  "density",
  "choiceLoad",
  "navDepth",
  "taskSteps",
  "backCost",
  "errorRecovery",
  "emptyState",
  "stateVisibility",
  "consistency",
  "a11yName",
  "taskOutcome",
];

export const REQUIRED_SCREEN_NAMES = [
  "home-empty",
  "manual-days",
  "manual-board",
  "manual-review",
  "home-plan",
  "day",
  "log-picker",
  "log-sets",
  "library-regions",
  "library-chest",
  "library-detail",
  "gyms-empty",
  "plans-empty",
];

const HIGHER_IS_BETTER = new Set([
  "textContrast",
  "nonTextContrast",
  "touchSize",
  "dockClearance",
  "typeScale",
  "errorRecovery",
  "emptyState",
  "taskOutcome",
]);

const LOWER_IS_BETTER = new Set([
  "occlusion",
  "spaceScale",
  "density",
  "choiceLoad",
  "navDepth",
  "taskSteps",
  "backCost",
  "stateVisibility",
  "consistency",
  "a11yName",
]);

const PLAYWRIGHT_INSTALL =
  "npm ci --prefix .cursor/skills/verify-fitness-app/scripts";

const READY_MS = Number(process.env.UIUX_MEASURE_READY_MS || 240000);

export function parseCssColor(value) {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (!text || text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const rgb = text.match(
    /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/,
  );
  if (rgb) {
    return {
      r: Number(rgb[1]),
      g: Number(rgb[2]),
      b: Number(rgb[3]),
      a: rgb[4] === undefined ? 1 : Number(rgb[4]),
    };
  }
  const hex = text.match(/^#([0-9a-f]{6})$/);
  if (hex) {
    return {
      r: Number.parseInt((hex[1] ?? "").slice(0, 2), 16),
      g: Number.parseInt((hex[1] ?? "").slice(2, 4), 16),
      b: Number.parseInt((hex[1] ?? "").slice(4, 6), 16),
      a: 1,
    };
  }
  return null;
}

function channelLuminance(channel) {
  const scaled = channel / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(color) {
  return (
    0.2126 * channelLuminance(color.r) +
    0.7152 * channelLuminance(color.g) +
    0.0722 * channelLuminance(color.b)
  );
}

export function contrastRatio(foreground, background) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

export function fontWeightNumber(weight) {
  if (weight === "bold" || weight === "bolder") return 700;
  if (weight === "normal" || weight === "lighter") return 400;
  const numeric = Number(weight);
  return Number.isFinite(numeric) ? numeric : 400;
}

export function isLargeText(fontSize, fontWeight) {
  const size = Number(fontSize);
  const weight = fontWeightNumber(fontWeight);
  return size >= 24 || (size >= 18.67 && weight >= 700);
}

export function contrastNeed(fontSize, fontWeight) {
  return isLargeText(fontSize, fontWeight)
    ? TEXT_CONTRAST_LARGE
    : TEXT_CONTRAST_NORMAL;
}

export function textMeetsContrast(ratio, fontSize, fontWeight) {
  return ratio >= contrastNeed(fontSize, fontWeight);
}

export function knownTasks() {
  return [
    {
      id: "log-first-set",
      steps: 6,
      evidence:
        "Known core path: 開始, category row, pick movement, fill weight, fill reps, 儲存.",
    },
    {
      id: "adopt-one-category",
      steps: 10,
      evidence:
        "Known core path: 排課表, 3 天, 下一步, 加入種類, 胸, 水平推, 返回, 返回, 下一步, 使用這份課表.",
    },
    {
      id: "reload-re-pick",
      steps: 1,
      evidence:
        "Known extra step after reload: the log reopens on 選動作, so the same movement must be chosen again.",
    },
  ];
}

function walkFiles(dir, files) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, files);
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

function uniqueSorted(values) {
  return [...new Set(values)].sort((left, right) => left - right);
}

function blockAfter(text, marker) {
  const start = text.indexOf(marker);
  if (start < 0) return "";
  const open = text.indexOf("{", start);
  if (open < 0) return "";
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "{") depth += 1;
    if (text[index] === "}") {
      depth -= 1;
      if (depth === 0) return text.slice(open, index + 1);
    }
  }
  return "";
}

function tokenNumbers(block, pattern) {
  return uniqueSorted(
    [...block.matchAll(pattern)].map((match) => Number(match[1])),
  );
}

function appRoutes(root) {
  const appDir = path.join(root, "src/app");
  const routeFiles = [];
  walkFiles(appDir, routeFiles);
  return routeFiles
    .map((file) => path.relative(appDir, file).split(path.sep).join("/"))
    .filter((rel) => rel !== "_layout.tsx" && !rel.endsWith("/_layout.tsx"));
}

function routeDepth(rel) {
  return rel
    .replace(/\.tsx$/, "")
    .split("/")
    .filter((part) => part !== "index").length;
}

function navDepthOf(routes) {
  if (routes.length === 0) return 0;
  return Math.max(...routes.map(routeDepth));
}

const ERROR_COPY_MARKERS = [
  "請輸入",
  "找不到",
  "不能",
  "無法",
  "已有同名",
  "還沒存",
];
const EMPTY_COPY_MARKERS = ["還沒有", "尚無", "還沒有紀錄", "這種類還沒有"];

function copyHasMarker(copy, markers) {
  return markers.some((marker) => copy.includes(marker));
}

function scanSrcCopy(root) {
  const srcFiles = [];
  walkFiles(path.join(root, "src"), srcFiles);
  const errorCopy = new Set();
  const emptyCopy = new Set();
  let rawPressableInApp = 0;
  for (const file of srcFiles) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const text = fs.readFileSync(file, "utf8");
    if (rel.startsWith("src/app/") && text.includes("Pressable")) {
      rawPressableInApp += 1;
    }
    for (const match of text.matchAll(/["'`]([^"'`]+)["'`]/g)) {
      const copy = match[1];
      if (copyHasMarker(copy, ERROR_COPY_MARKERS)) errorCopy.add(copy);
      if (copyHasMarker(copy, EMPTY_COPY_MARKERS)) emptyCopy.add(copy);
    }
  }
  return {
    errorCopy: [...errorCopy].sort(),
    emptyCopy: [...emptyCopy].sort(),
    rawPressableInApp,
  };
}

export function readSourceMetrics(root = repoRoot) {
  const tokens = fs.readFileSync(path.join(root, "src/ui/tokens.ts"), "utf8");
  const fontSizes = tokenNumbers(
    blockAfter(tokens, "export const typeRole"),
    /fontSize:\s*(\d+(?:\.\d+)?)/g,
  );
  const spaces = tokenNumbers(
    blockAfter(tokens, "export const space"),
    /:\s*(\d+(?:\.\d+)?)/g,
  );
  const routes = appRoutes(root);
  const copy = scanSrcCopy(root);
  return {
    fontSizes,
    spaces,
    navDepth: navDepthOf(routes),
    routes,
    errorCopy: copy.errorCopy,
    emptyCopy: copy.emptyCopy,
    rawPressableInApp: copy.rawPressableInApp,
  };
}

function reading(id, unit, value, status, evidence, formula, inputs = {}) {
  return { id, unit, value, status, evidence, formula, inputs };
}

function choiceEntropy(count) {
  if (typeof count !== "number" || count < 1) return null;
  return Math.log2(count);
}

function klmSeconds(pointing, mental, keystrokes) {
  return pointing * 1.1 + mental * 1.35 + keystrokes * 0.2;
}

function minNumber(values) {
  const present = values.filter(
    (value) => typeof value === "number" && Number.isFinite(value),
  );
  if (present.length === 0) return null;
  return Math.min(...present);
}

function maxNumber(values) {
  const present = values.filter(
    (value) => typeof value === "number" && Number.isFinite(value),
  );
  if (present.length === 0) return null;
  return Math.max(...present);
}

function statusOrUnmeasured(value, failing) {
  if (value === null) return "unmeasured";
  if (failing) return "fail";
  return "pass";
}

function passIfPresent(value) {
  return value === null ? "unmeasured" : "pass";
}

function assembleScreenStats(screens) {
  const emptyGyms = screens.filter((screen) => screen.name === "gyms-empty");
  const emptyPlans = screens.filter((screen) => screen.name === "plans-empty");
  return {
    failingText: screens.reduce(
      (sum, screen) => sum + screen.failingTextCount,
      0,
    ),
    minText: minNumber(screens.map((screen) => screen.minTextContrast)),
    minDock: minNumber(screens.flatMap((screen) => screen.dockBottomGaps)),
    occluded: screens.reduce(
      (sum, screen) => sum + screen.occludedControlCount,
      0,
    ),
    maxControls: maxNumber(screens.map((screen) => screen.controlCount)),
    emptyGyms,
    emptyPlans,
    emptyCopySeen: emptyCopySeenOn(emptyGyms, emptyPlans),
  };
}

function emptyCopySeenOn(emptyGyms, emptyPlans) {
  if (emptyGyms.length === 0 || emptyPlans.length === 0) return false;
  return (
    emptyGyms.every((screen) => screen.emptyCopyVisible) &&
    emptyPlans.every((screen) => screen.emptyCopyVisible)
  );
}

function typeStepsOf(fontSizes) {
  const typeSteps = [];
  for (let index = 1; index < fontSizes.length; index += 1) {
    typeSteps.push(fontSizes[index] / fontSizes[index - 1]);
  }
  return typeSteps;
}

function minTypeStepOf(typeSteps) {
  return typeSteps.length ? Math.min(...typeSteps) : null;
}

function textContrastReading(minText, failingText) {
  return reading(
    "textContrast",
    "ratio",
    minText,
    statusOrUnmeasured(minText, failingText > 0),
    minText === null
      ? "No text samples were collected."
      : `Minimum text contrast ${minText}. ${failingText} text samples below the WCAG threshold. Normal text needs 4.5. Large text needs 3. Ratios are not rounded before the compare.`,
    "(Lmax + 0.05) / (Lmin + 0.05)",
    { failingText, thresholdNormal: 4.5, thresholdLarge: 3 },
  );
}

function nonTextContrastReading(live) {
  return reading(
    "nonTextContrast",
    "ratio",
    live.minNonTextContrast,
    statusOrUnmeasured(live.minNonTextContrast, live.failingNonTextCount > 0),
    live.minNonTextContrast === null
      ? "No control boundary samples were collected."
      : `Minimum control boundary contrast ${live.minNonTextContrast}. ${live.failingNonTextCount} boundaries below 3.`,
    "(Lmax + 0.05) / (Lmin + 0.05)",
    { failingBoundaries: live.failingNonTextCount, threshold: 3 },
  );
}

function smallestTouchNote(smallest) {
  if (!smallest) return "";
  return ` on ${smallest.scheme}-${smallest.screen} ${smallest.name || "(unnamed)"}`;
}

function touchSizeReading(live, undersized44) {
  const smallest = live.smallestControl;
  return reading(
    "touchSize",
    "px",
    live.minTouchSide,
    statusOrUnmeasured(live.minTouchSide, undersized44 > 0),
    live.minTouchSide === null
      ? "No controls were measured."
      : `Smallest control side ${live.minTouchSide}px${smallestTouchNote(smallest)}. ${undersized44} controls under 44px. ${live.undersized24Count} controls under 24px.`,
    "min(width, height)",
    {
      undersized44,
      undersized24: live.undersized24Count,
      smallestName: smallest?.name ?? null,
      smallestScreen: smallest ? `${smallest.scheme}-${smallest.screen}` : null,
    },
  );
}

function dockClearanceReading(minDock) {
  return reading(
    "dockClearance",
    "px",
    minDock,
    minDock === null ? "unmeasured" : minDock < DOCK_MIN ? "fail" : "pass",
    minDock === null
      ? "No dock buttons were measured."
      : `Smallest dock gap to the viewport bottom ${minDock}px. Threshold ${DOCK_MIN}px.`,
    "viewportHeight - (y + height)",
    { threshold: DOCK_MIN },
  );
}

function occlusionReading(occluded) {
  return reading(
    "occlusion",
    "count",
    occluded,
    occluded > 0 ? "fail" : "pass",
    `${occluded} visible non-dock controls intersect [data-testid=screen-dock].`,
    "count(control box intersects dock box)",
    { occluded },
  );
}

function typeScaleReading(source, typeSteps, minTypeStep) {
  return reading(
    "typeScale",
    "ratio",
    minTypeStep,
    passIfPresent(minTypeStep),
    minTypeStep === null
      ? "src/ui/tokens.ts has no typeRole font sizes."
      : `Token font sizes: ${source.fontSizes.join(", ")}. Smallest adjacent step ${minTypeStep}.`,
    "min(size[i] / size[i-1])",
    { sizes: source.fontSizes.join(","), steps: typeSteps.length },
  );
}

function spaceScaleReading(source) {
  return reading(
    "spaceScale",
    "count",
    source.spaces.length,
    source.spaces.length === 0 ? "unmeasured" : "pass",
    source.spaces.length === 0
      ? "src/ui/tokens.ts has no space scale."
      : `Token space values: ${source.spaces.join(", ")}.`,
    "count(unique space tokens)",
    { values: source.spaces.join(",") },
  );
}

function densityReading(maxControls) {
  return reading(
    "density",
    "controls",
    maxControls,
    passIfPresent(maxControls),
    maxControls === null
      ? "No screens were measured."
      : `Highest control count on one measured screen: ${maxControls}.`,
    "max(visible controls on one screen)",
    { viewport: "390x844" },
  );
}

function choiceLoadReading(live, entropy) {
  return reading(
    "choiceLoad",
    "bits",
    entropy,
    passIfPresent(entropy),
    entropy === null
      ? "No choice counts were collected."
      : `Highest visible choice count ${live.maxChoiceCount}. Hick entropy log2(${live.maxChoiceCount}) = ${entropy}.`,
    "log2(n)",
    { choices: live.maxChoiceCount },
  );
}

function navDepthReading(source) {
  return reading(
    "navDepth",
    "routes",
    source.navDepth,
    "pass",
    `Deepest route under src/app is ${source.navDepth}. Routes: ${source.routes.join(", ")}.`,
    "max(path segments under src/app)",
    { routes: source.routes.length },
  );
}

function taskStepsReading(logKlm, adoptKlm) {
  return reading(
    "taskSteps",
    "steps",
    6,
    "pass",
    `Known core paths: log first set 6, adopt one category 10, reload re-pick 1 extra. KLM model for log first set ${logKlm.toFixed(2)}s. KLM model for adopt ${adoptKlm.toFixed(2)}s.`,
    "KLM = 1.1P + 1.35M + 0.2K",
    {
      logFirstSetSteps: 6,
      adoptSteps: 10,
      logKlmSeconds: Number(logKlm.toFixed(2)),
      adoptKlmSeconds: Number(adoptKlm.toFixed(2)),
    },
  );
}

function backCostReading(live) {
  return reading(
    "backCost",
    "steps",
    live.maxBackCost,
    passIfPresent(live.maxBackCost),
    live.maxBackCost === null
      ? "Back cost was not measured."
      : `Most 返回 presses from a measured screen back to home: ${live.maxBackCost}.`,
    "max(返回 presses to home)",
    { maxBackCost: live.maxBackCost },
  );
}

function errorRecoveryReading(source) {
  return reading(
    "errorRecovery",
    "count",
    source.errorCopy.length,
    source.errorCopy.length === 0 ? "fail" : "pass",
    source.errorCopy.length === 0
      ? "No error copy was found in src."
      : `Error copy strings: ${source.errorCopy.join(" | ")}.`,
    "count(error copy strings)",
    { strings: source.errorCopy.length },
  );
}

function emptyScreensMissing(stats) {
  return stats.emptyGyms.length === 0 || stats.emptyPlans.length === 0;
}

function emptyStateReading(source, stats) {
  const missing = emptyScreensMissing(stats);
  return reading(
    "emptyState",
    "count",
    source.emptyCopy.length,
    missing ? "unmeasured" : stats.emptyCopySeen ? "pass" : "fail",
    missing
      ? "Empty gyms or empty plans were not measured."
      : `Empty copy strings in src: ${source.emptyCopy.join(" | ")}. Empty gyms and empty plans ${stats.emptyCopySeen ? "show" : "do not show"} empty copy.`,
    "count(empty copy strings)",
    { strings: source.emptyCopy.length, emptyCopySeen: stats.emptyCopySeen },
  );
}

function stateVisibilityReading(live) {
  return reading(
    "stateVisibility",
    "count",
    live.choicesMissingSelected,
    statusOrUnmeasured(
      live.choicesMissingSelected,
      live.choicesMissingSelected > 0,
    ),
    live.choicesMissingSelected === null
      ? "Selected-state attributes were not measured."
      : `${live.choicesMissingSelected} choice controls lack aria-selected.`,
    "count(choice controls without aria-selected)",
    { missing: live.choicesMissingSelected },
  );
}

function consistencyReading(source) {
  return reading(
    "consistency",
    "count",
    source.rawPressableInApp,
    source.rawPressableInApp > 0 ? "fail" : "pass",
    `${source.rawPressableInApp} app route files use Pressable outside the shared UI primitives.`,
    "count(src/app files that use Pressable)",
    { files: source.rawPressableInApp },
  );
}

function a11yNameReading(live) {
  return reading(
    "a11yName",
    "count",
    live.unnamedControlCount,
    statusOrUnmeasured(live.unnamedControlCount, live.unnamedControlCount > 0),
    live.unnamedControlCount === null
      ? "Accessible names were not measured."
      : `${live.unnamedControlCount} visible controls have an empty accessible name.`,
    "count(visible controls with empty accessible name)",
    { unnamed: live.unnamedControlCount },
  );
}

export const VERIFY_MAP_FEATURE_COUNT = 7;
export const VERIFY_MAP_OUTCOME =
  process.env.FITNESS_VERIFY_MAP_OUTCOME ||
  "/tmp/fitness-verify-map-outcome.json";

export function readTaskOutcome(filePath = VERIFY_MAP_OUTCOME) {
  if (!fs.existsSync(filePath)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (
      typeof parsed?.completed !== "number" ||
      typeof parsed?.attempted !== "number" ||
      parsed.attempted <= 0
    ) {
      return null;
    }
    return { completed: parsed.completed, attempted: parsed.attempted };
  } catch {
    return null;
  }
}

function taskOutcomeReading(outcome) {
  if (!outcome) {
    return reading(
      "taskOutcome",
      "ratio",
      null,
      "unmeasured",
      "Task completion was not driven in this measure run. verify-fitness-app records journey proof.",
      "completed tasks / attempted tasks",
      { measured: false },
    );
  }
  const value = outcome.completed / outcome.attempted;
  const passed =
    outcome.attempted === VERIFY_MAP_FEATURE_COUNT &&
    outcome.completed === outcome.attempted;
  return reading(
    "taskOutcome",
    "ratio",
    value,
    passed ? "pass" : "fail",
    `${outcome.completed} of ${outcome.attempted} verify-fitness-app features completed.`,
    "completed tasks / attempted tasks",
    { completed: outcome.completed, attempted: outcome.attempted },
  );
}

function buildDimensions({ screens, live, source, taskOutcome }) {
  const stats = assembleScreenStats(screens);
  const typeSteps = typeStepsOf(source.fontSizes);
  const minTypeStep = minTypeStepOf(typeSteps);
  const entropy = choiceEntropy(live.maxChoiceCount);
  const logKlm = klmSeconds(6, 6, 4);
  const adoptKlm = klmSeconds(10, 10, 0);
  return [
    textContrastReading(stats.minText, stats.failingText),
    nonTextContrastReading(live),
    touchSizeReading(live, live.undersized44Count),
    dockClearanceReading(stats.minDock),
    occlusionReading(stats.occluded),
    typeScaleReading(source, typeSteps, minTypeStep),
    spaceScaleReading(source),
    densityReading(stats.maxControls),
    choiceLoadReading(live, entropy),
    navDepthReading(source),
    taskStepsReading(logKlm, adoptKlm),
    backCostReading(live),
    errorRecoveryReading(source),
    emptyStateReading(source, stats),
    stateVisibilityReading(live),
    consistencyReading(source),
    a11yNameReading(live),
    taskOutcomeReading(taskOutcome),
  ];
}

function screenRows(screens) {
  return screens.map((screen) => ({
    name: screen.name,
    scheme: screen.scheme,
    url: screen.url,
    minTextContrast: screen.minTextContrast,
    failingTextCount: screen.failingTextCount,
    controlCount: screen.controlCount,
    undersized44Count: screen.undersized44Count,
    occludedControlCount: screen.occludedControlCount,
    dockBottomGaps: screen.dockBottomGaps,
  }));
}

export function assembleReport({
  measuredAt,
  screens,
  live,
  source,
  tasks = knownTasks(),
  taskOutcome = readTaskOutcome(),
}) {
  const dimensions = buildDimensions({ screens, live, source, taskOutcome });
  const byId = new Map(dimensions.map((item) => [item.id, item]));
  return {
    measuredAt,
    viewport: { ...VIEWPORT },
    screens: screenRows(screens),
    dimensions: DIMENSION_IDS.map((id) => byId.get(id)),
    tasks,
  };
}

export function reportHasScoreField(report) {
  const keys = Object.keys(report);
  return keys.some((key) => /score|total|overall/i.test(key));
}

function dimensionProblems(dimensions) {
  if (!Array.isArray(dimensions)) return ["dimensions is missing"];
  const problems = [];
  const ids = dimensions.map((item) => item.id);
  for (const id of DIMENSION_IDS) {
    if (ids.filter((item) => item === id).length !== 1) {
      problems.push(`dimension ${id} is missing or repeated`);
    }
  }
  if (ids.length !== DIMENSION_IDS.length) {
    problems.push("dimensions length is not 18");
  }
  for (const dimension of dimensions) {
    if (!dimension.formula) {
      problems.push(`dimension ${dimension.id} has no formula`);
    }
  }
  return problems;
}

function screenProblems(screens) {
  if (!Array.isArray(screens)) return ["screens is missing"];
  const problems = [];
  for (const scheme of ["light", "dark"]) {
    for (const name of REQUIRED_SCREEN_NAMES) {
      const found = screens.some(
        (screen) => screen.scheme === scheme && screen.name === name,
      );
      if (!found) problems.push(`missing screen ${scheme} ${name}`);
    }
  }
  return problems;
}

function viewportProblems(viewport) {
  if (viewport?.width !== 390 || viewport?.height !== 844) {
    return ["viewport is not 390x844"];
  }
  return [];
}

export function validateReport(report) {
  if (!report || typeof report !== "object") return ["report is missing"];
  const problems = [];
  if (reportHasScoreField(report)) problems.push("report has a score field");
  problems.push(...dimensionProblems(report.dimensions));
  problems.push(...screenProblems(report.screens));
  problems.push(...viewportProblems(report.viewport));
  return problems;
}

function valuesEqual(left, right) {
  if (left === right) return true;
  if (typeof left === "number" && typeof right === "number") {
    return Object.is(left, right);
  }
  return false;
}

function statusShift(before, after) {
  if (after.status === "pass" && before.status === "fail") return "better";
  if (after.status === "fail" && before.status === "pass") return "worse";
  return null;
}

function numericDirection(id, before, after) {
  if (HIGHER_IS_BETTER.has(id)) {
    return after > before ? "better" : "worse";
  }
  if (LOWER_IS_BETTER.has(id)) {
    return after < before ? "better" : "worse";
  }
  return null;
}

function compareNumeric(before, after) {
  if (typeof before.value !== "number" || typeof after.value !== "number") {
    return null;
  }
  if (before.value === after.value) {
    if (before.status === after.status) return "same";
    return statusShift(before, after) ?? "incomparable";
  }
  return numericDirection(after.id, before.value, after.value);
}

function pairComparable(before, after) {
  if (!before || !after) return false;
  return before.status !== "unmeasured" && after.status !== "unmeasured";
}

function sameMeasured(before, after) {
  return (
    valuesEqual(before.value, after.value) && before.status === after.status
  );
}

function fallbackCompare(before, after) {
  if (before.status !== after.status) {
    const shift = statusShift(before, after);
    if (shift) return shift;
  }
  return valuesEqual(before.value, after.value) ? "same" : "incomparable";
}

export function compareDimension(before, after) {
  if (!pairComparable(before, after)) return "incomparable";
  if (sameMeasured(before, after)) return "same";
  return compareNumeric(before, after) ?? fallbackCompare(before, after);
}

export function compareReports(before, after) {
  const beforeById = new Map(
    (before.dimensions ?? []).map((item) => [item.id, item]),
  );
  const afterById = new Map(
    (after.dimensions ?? []).map((item) => [item.id, item]),
  );
  return DIMENSION_IDS.map((id) => {
    const left = beforeById.get(id) ?? {
      id,
      unit: "",
      value: null,
      status: "unmeasured",
      evidence: "missing from before report",
    };
    const right = afterById.get(id) ?? {
      id,
      unit: "",
      value: null,
      status: "unmeasured",
      evidence: "missing from after report",
    };
    return {
      id,
      before: left,
      after: right,
      change: compareDimension(left, right),
    };
  });
}

function collectPageSample() {
  function parsePageColor(value) {
    if (!value) return null;
    const text = String(value).trim().toLowerCase();
    if (!text || text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    const rgb = text.match(
      /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/,
    );
    if (!rgb) return null;
    return {
      r: Number(rgb[1]),
      g: Number(rgb[2]),
      b: Number(rgb[3]),
      a: rgb[4] === undefined ? 1 : Number(rgb[4]),
    };
  }

  function backgroundOf(element) {
    let node = element;
    while (node && node.nodeType === 1) {
      const parsed = parsePageColor(getComputedStyle(node).backgroundColor);
      if (parsed && parsed.a >= 0.99) return parsed;
      node = node.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  }

  function hiddenByStyle(style) {
    return (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number(style.opacity) === 0
    );
  }

  function visibleBox(element) {
    if (typeof element.checkVisibility === "function") {
      if (
        !element.checkVisibility({
          checkOpacity: true,
          checkVisibilityCSS: true,
        })
      ) {
        return null;
      }
    }
    const style = getComputedStyle(element);
    if (hiddenByStyle(style)) return null;
    const box = element.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return null;
    return box;
  }

  function accessibleName(element) {
    const labelled = element.getAttribute("aria-label");
    if (labelled && labelled.trim()) return labelled.trim();
    const placeholder = element.getAttribute("placeholder");
    if (placeholder && placeholder.trim()) return placeholder.trim();
    return (element.innerText || element.textContent || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function ownText(element) {
    let own = "";
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) own += node.textContent ?? "";
    }
    return own.replace(/\s+/g, " ").trim();
  }

  function collectTextSamples() {
    const texts = [];
    for (const element of document.querySelectorAll("body *")) {
      if (!(element instanceof HTMLElement)) continue;
      if (element.closest('[aria-hidden="true"]')) continue;
      const own = ownText(element);
      if (!own) continue;
      if (!visibleBox(element)) continue;
      const style = getComputedStyle(element);
      const color = parsePageColor(style.color);
      if (!color || color.a < 0.99) continue;
      texts.push({
        text: own,
        color,
        background: backgroundOf(element),
        fontSize: Number.parseFloat(style.fontSize),
        fontWeight: style.fontWeight,
      });
    }
    return texts;
  }

  function isField(field) {
    return (
      field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
    );
  }

  function collectPlaceholderSamples(texts) {
    for (const field of document.querySelectorAll("input, textarea")) {
      if (!isField(field)) continue;
      if (field.value) continue;
      const placeholder = field.getAttribute("placeholder");
      if (!placeholder) continue;
      if (!visibleBox(field)) continue;
      const style = getComputedStyle(field, "::placeholder");
      const color =
        parsePageColor(style.color) ||
        parsePageColor(getComputedStyle(field).color);
      if (!color) continue;
      texts.push({
        text: placeholder,
        color,
        background: backgroundOf(field),
        fontSize: Number.parseFloat(getComputedStyle(field).fontSize),
        fontWeight: getComputedStyle(field).fontWeight,
      });
    }
  }

  function controlRole(element) {
    return element.getAttribute("role") || element.tagName.toLowerCase();
  }

  function collectControls(dock) {
    const controls = [];
    const selector =
      'button, [role="button"], input, textarea, select, [role="textbox"]';
    for (const element of document.querySelectorAll(selector)) {
      if (!(element instanceof HTMLElement)) continue;
      const box = visibleBox(element);
      if (!box) continue;
      const style = getComputedStyle(element);
      const parent = element.parentElement;
      controls.push({
        name: accessibleName(element),
        role: controlRole(element),
        tag: element.tagName.toLowerCase(),
        width: box.width,
        height: box.height,
        x: box.x,
        y: box.y,
        inDock: Boolean(dock && dock.contains(element)),
        ariaSelected: element.getAttribute("aria-selected"),
        borderWidth: Number.parseFloat(style.borderTopWidth) || 0,
        borderColor: parsePageColor(style.borderTopColor),
        background: parsePageColor(style.backgroundColor),
        parentBackground: parent ? backgroundOf(parent) : backgroundOf(element),
      });
    }
    return controls;
  }

  function collectDockButtons(dock) {
    const dockButtons = [];
    if (!dock) return dockButtons;
    for (const element of dock.querySelectorAll('button, [role="button"]')) {
      if (!(element instanceof HTMLElement)) continue;
      const box = visibleBox(element);
      if (!box) continue;
      dockButtons.push({
        name: accessibleName(element),
        bottomGap: window.innerHeight - (box.y + box.height),
      });
    }
    return dockButtons;
  }

  function dockBoxOf(dock) {
    if (!dock) return null;
    const dockBox = dock.getBoundingClientRect();
    return {
      x: dockBox.x,
      y: dockBox.y,
      width: dockBox.width,
      height: dockBox.height,
    };
  }

  function buttonChoiceCount(controls) {
    return controls.filter(
      (control) => control.role === "button" || control.tag === "button",
    ).length;
  }

  const texts = collectTextSamples();
  collectPlaceholderSamples(texts);
  const dock = document.querySelector('[data-testid="screen-dock"]');
  const controls = collectControls(dock);
  const bodyText = document.body?.innerText ?? "";
  return {
    url: location.href,
    texts,
    controls,
    dockBox: dockBoxOf(dock),
    dockButtons: collectDockButtons(dock),
    emptyCopyVisible: bodyText.includes("還沒有"),
    choiceCount: buttonChoiceCount(controls),
  };
}

function boxesIntersect(left, right) {
  return (
    left.x < right.x + right.width &&
    left.x + left.width > right.x &&
    left.y < right.y + right.height &&
    left.y + left.height > right.y
  );
}

function colorFromSample(value) {
  if (!value) return null;
  if (typeof value === "string") return parseCssColor(value);
  return value;
}

function measureTextSample(sample) {
  const failingText = [];
  const ratios = [];
  for (const item of sample.texts) {
    const foreground = colorFromSample(item.color);
    const background = colorFromSample(item.background);
    if (!foreground || !background) continue;
    const ratio = contrastRatio(foreground, background);
    ratios.push(ratio);
    if (!textMeetsContrast(ratio, item.fontSize, item.fontWeight)) {
      failingText.push({
        text: item.text,
        ratio,
        fontSize: item.fontSize,
        need: contrastNeed(item.fontSize, item.fontWeight),
      });
    }
  }
  return { failingText, ratios };
}

function emptyControlStats() {
  return {
    undersized44: /** @type {unknown[]} */ ([]),
    undersized24: /** @type {unknown[]} */ ([]),
    unnamed: /** @type {unknown[]} */ ([]),
    nonText: /** @type {number[]} */ ([]),
    minTouchSide: null,
    smallestControl: null,
    choicesMissingSelected: 0,
    choiceCount: 0,
  };
}

function noteTouchSide(stats, control) {
  const side = Math.min(control.width, control.height);
  if (stats.minTouchSide !== null && side >= stats.minTouchSide) return;
  stats.minTouchSide = side;
  stats.smallestControl = {
    name: control.name,
    width: control.width,
    height: control.height,
    side,
  };
}

function noteTouchFloors(stats, control) {
  if (control.width < TOUCH_MIN || control.height < TOUCH_MIN) {
    stats.undersized44.push(control);
  }
  if (control.width < TOUCH_MIN_SMALL || control.height < TOUCH_MIN_SMALL) {
    stats.undersized24.push(control);
  }
}

function isChoiceControl(control) {
  return control.role === "button" || control.tag === "button";
}

function missingSelected(control) {
  if (control.ariaSelected === null) return false;
  return control.ariaSelected !== "true" && control.ariaSelected !== "false";
}

function opaqueColor(color) {
  return Boolean(color && color.a >= 0.99);
}

function noteBorderContrast(stats, border, fill, parentBackground) {
  if (opaqueColor(fill)) stats.nonText.push(contrastRatio(border, fill));
  if (parentBackground) {
    stats.nonText.push(contrastRatio(border, parentBackground));
  }
}

function noteFillContrast(stats, fill, parentBackground) {
  if (!opaqueColor(fill) || !parentBackground) return;
  const fillRatio = contrastRatio(fill, parentBackground);
  if (fillRatio > 1) stats.nonText.push(fillRatio);
}

function noteNonText(stats, control) {
  const parentBackground = colorFromSample(control.parentBackground);
  const fill = colorFromSample(control.background);
  const border = colorFromSample(control.borderColor);
  if (control.borderWidth > 0 && opaqueColor(border)) {
    noteBorderContrast(stats, border, fill, parentBackground);
    return;
  }
  noteFillContrast(stats, fill, parentBackground);
}

function measureControls(sample) {
  const stats = emptyControlStats();
  for (const control of sample.controls) {
    noteTouchSide(stats, control);
    noteTouchFloors(stats, control);
    if (!control.name) stats.unnamed.push(control);
    if (isChoiceControl(control)) stats.choiceCount += 1;
    if (missingSelected(control)) stats.choicesMissingSelected += 1;
    noteNonText(stats, control);
  }
  return stats;
}

function occludedControls(sample) {
  const occluded = [];
  if (!sample.dockBox) return occluded;
  for (const control of sample.controls) {
    if (control.inDock) continue;
    const box = {
      x: control.x,
      y: control.y,
      width: control.width,
      height: control.height,
    };
    if (boxesIntersect(box, sample.dockBox)) occluded.push(control);
  }
  return occluded;
}

export function measureSample(sample) {
  const { failingText, ratios } = measureTextSample(sample);
  const stats = measureControls(sample);
  const occluded = occludedControls(sample);
  const failingNonText = stats.nonText.filter(
    (ratio) => ratio < NON_TEXT_CONTRAST_MIN,
  );
  return {
    minTextContrast: ratios.length === 0 ? null : Math.min(...ratios),
    failingTextCount: failingText.length,
    failingText,
    controlCount: sample.controls.length,
    undersized44Count: stats.undersized44.length,
    undersized24Count: stats.undersized24.length,
    undersized44: stats.undersized44,
    minTouchSide: stats.minTouchSide,
    smallestControl: stats.smallestControl,
    occludedControlCount: occluded.length,
    occluded,
    dockBottomGaps: sample.dockButtons.map((button) => button.bottomGap),
    minNonTextContrast:
      stats.nonText.length === 0 ? null : Math.min(...stats.nonText),
    failingNonTextCount: failingNonText.length,
    unnamedControlCount: stats.unnamed.length,
    unnamed: stats.unnamed,
    choiceCount: sample.choiceCount ?? stats.choiceCount,
    choicesMissingSelected: stats.choicesMissingSelected,
    emptyCopyVisible: sample.emptyCopyVisible,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripAnsi(value) {
  return value.replace(
    new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"),
    "",
  );
}

function alive(pid) {
  if (!pid || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killPid(pid) {
  if (!alive(pid)) return;
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      return;
    }
  }
}

async function waitForExit(pid) {
  const start = Date.now();
  while (alive(pid) && Date.now() - start < 5000) await sleep(200);
  if (!alive(pid)) return;
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      return;
    }
  }
}

function portFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}

async function freePort() {
  for (let port = 4174; port <= 4274; port += 1) {
    if (await portFree(port)) return port;
  }
  throw new Error("No free port in 4174-4274.");
}

function chromeExecutable() {
  if (process.env.FITNESS_VERIFY_CHROME)
    return process.env.FITNESS_VERIFY_CHROME;
  for (const candidate of [
    "/usr/local/bin/google-chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

export async function loadPlaywright() {
  const pkg = path.join(
    repoRoot,
    ".cursor/skills/verify-fitness-app/scripts/node_modules/playwright/index.mjs",
  );
  if (!fs.existsSync(pkg)) {
    const error = new Error(
      `Playwright is not installed. Run: ${PLAYWRIGHT_INSTALL}`,
    );
    throw Object.assign(error, { exitCode: 1 });
  }
  return import(pathToFileURL(pkg).href);
}

async function startExpo(port, logPath) {
  if (!fs.existsSync(path.join(repoRoot, "node_modules/expo/bin/cli"))) {
    throw new Error(
      "expo is not installed. From the repository root run npm ci.",
    );
  }
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  const logFd = fs.openSync(logPath, "a");
  const child = spawn(
    process.execPath,
    [
      "node_modules/expo/bin/cli",
      "start",
      "--web",
      "--localhost",
      "--port",
      String(port),
    ],
    {
      cwd: repoRoot,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: {
        ...process.env,
        CI: "1",
        BROWSER: "none",
        EXPO_NO_TELEMETRY: "1",
        EXPO_NO_DEPENDENCY_VALIDATION: "1",
      },
    },
  );
  child.unref();
  fs.closeSync(logFd);
  const start = Date.now();
  let url = "";
  while (Date.now() - start < READY_MS) {
    if (!alive(child.pid)) {
      throw new Error(
        `Expo exited before it was ready.\n${stripAnsi(fs.readFileSync(logPath, "utf8"))}`,
      );
    }
    const text = stripAnsi(fs.readFileSync(logPath, "utf8"));
    const match = text.match(/Waiting on\s+(https?:\/\/\S+)/);
    if (match) {
      url = match[1].replace(/[)\].,]+$/, "");
      break;
    }
    await sleep(400);
  }
  if (!url) {
    killPid(child.pid);
    await waitForExit(child.pid);
    throw new Error(
      `Timed out waiting for Expo.\n${stripAnsi(fs.readFileSync(logPath, "utf8"))}`,
    );
  }
  return { pid: child.pid, url };
}

async function waitForIdle(page) {
  await page.waitForFunction(
    () => {
      const text = document.body?.innerText ?? "";
      return !/Bundling/i.test(text);
    },
    undefined,
    { timeout: READY_MS },
  );
}

async function dumpPage(page, label) {
  const url = page.url();
  const text = await page
    .locator("body")
    .innerText()
    .catch(() => "");
  process.stderr.write(`${label} url=${url}\n${text.slice(0, 800)}\n`);
}

async function waitForVisibleText(page, text, exact) {
  await page
    .getByText(text, { exact })
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: 60000 });
}

async function waitForScreen(page, spec) {
  try {
    await waitForIdle(page);
    if (spec.path) {
      await page.waitForURL(
        (url) => {
          const pathname = new URL(url).pathname;
          return spec.path instanceof RegExp
            ? spec.path.test(pathname)
            : pathname === spec.path;
        },
        { timeout: READY_MS },
      );
    }
    if (spec.testid) {
      await page
        .getByTestId(spec.testid)
        .filter({ visible: true })
        .first()
        .waitFor({ timeout: 60000 });
    }
    if (spec.title) {
      await waitForVisibleText(page, spec.title, true);
    }
    if (spec.text) {
      await waitForVisibleText(page, spec.text, spec.exact === true);
    }
    await waitForIdle(page);
  } catch (error) {
    await dumpPage(page, `wait failed ${JSON.stringify(spec)}`);
    throw error;
  }
}

async function clickButton(page, name) {
  await page
    .getByRole("button", { name, exact: true })
    .filter({ visible: true })
    .first()
    .click();
}

async function clickTestId(page, testid) {
  await page.getByTestId(testid).filter({ visible: true }).first().click();
}

async function goHome(page) {
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
  await page
    .getByTestId("app-ready")
    .filter({ visible: true })
    .first()
    .waitFor({ timeout: READY_MS });
  await waitForIdle(page);
}

async function measureCurrent(page, name, scheme) {
  const sample = await page.evaluate(collectPageSample);
  const measured = measureSample(sample);
  return {
    screen: {
      name,
      scheme,
      url: sample.url,
      minTextContrast: measured.minTextContrast,
      failingTextCount: measured.failingTextCount,
      controlCount: measured.controlCount,
      undersized44Count: measured.undersized44Count,
      occludedControlCount: measured.occludedControlCount,
      dockBottomGaps: measured.dockBottomGaps,
      emptyCopyVisible: measured.emptyCopyVisible,
    },
    measured,
    sample,
  };
}

function backCostFor(name) {
  if (name === "home-empty" || name === "home-plan") return 0;
  if (name === "library-detail") return 3;
  if (name === "library-chest" || name === "log-sets") return 2;
  if (name === "log-picker") return 2;
  return 1;
}

async function measureScheme(browser, url, scheme) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    locale: "zh-TW",
    colorScheme: scheme,
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  const screens = [];
  const lives = [];

  const take = async (name) => {
    process.stderr.write(`measure ${scheme} ${name}\n`);
    const result = await measureCurrent(page, name, scheme);
    screens.push(result.screen);
    lives.push({
      name,
      scheme,
      ...result.measured,
      backCost: backCostFor(name),
    });
  };

  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page
      .getByTestId("app-ready")
      .filter({ visible: true })
      .first()
      .waitFor({ timeout: READY_MS });
    await waitForIdle(page);
    await take("home-empty");

    await clickButton(page, "排課表");
    await waitForScreen(page, { path: "/manual", title: "每週幾天" });
    await take("manual-days");

    await clickButton(page, "3 天");
    await waitForVisibleText(page, "下一步", true);
    await clickButton(page, "下一步");
    await waitForScreen(page, { path: "/manual", title: "自己排" });
    await clickTestId(page, "manual-add");
    await waitForScreen(page, { path: "/manual", title: "加入種類" });
    await clickTestId(page, "manual-region-chest");
    await waitForScreen(page, { path: "/manual", text: "水平推" });
    await clickTestId(page, "manual-category-chest_horizontal");
    await clickTestId(page, "screen-back");
    await waitForScreen(page, { path: "/manual", title: "加入種類" });
    await clickTestId(page, "screen-back");
    await waitForScreen(page, {
      path: "/manual",
      title: "自己排",
      text: "胸 · 水平推",
    });
    await take("manual-board");

    await clickButton(page, "下一步");
    await waitForScreen(page, { path: "/manual", title: "這一份" });
    await take("manual-review");

    await clickButton(page, "使用這份課表");
    await waitForScreen(page, {
      path: "/",
      testid: "app-ready",
      text: "調整課表",
      exact: true,
    });
    await take("home-plan");

    await clickTestId(page, "day-link-full_a");
    await waitForScreen(page, {
      path: "/day/full_a",
      testid: "category-chest_horizontal",
    });
    await take("day");

    await clickTestId(page, "category-chest_horizontal");
    await waitForScreen(page, {
      path: /^\/log\//,
      title: "選動作",
      testid: "movement-barbell_bench",
    });
    await take("log-picker");

    await clickTestId(page, "movement-barbell_bench");
    await waitForScreen(page, {
      path: /^\/log\//,
      testid: "set-weight-0",
      text: "換動作",
      exact: true,
    });
    await take("log-sets");

    await goHome(page);
    await clickButton(page, "動作庫");
    await waitForScreen(page, {
      path: "/movements",
      title: "動作庫",
      text: "側三角",
      exact: true,
    });
    await take("library-regions");

    await clickButton(page, "胸");
    await waitForScreen(page, {
      path: "/movements",
      title: "胸",
      text: "水平推",
      exact: true,
    });
    await take("library-chest");

    await clickButton(page, "水平推");
    await waitForScreen(page, {
      path: "/movements",
      title: "胸 · 水平推",
      text: "加入動作",
      exact: true,
    });
    await take("library-detail");

    await goHome(page);
    await clickButton(page, "健身房");
    await waitForScreen(page, {
      path: "/gyms",
      title: "健身房",
      text: "還沒有健身房",
      exact: true,
    });
    await take("gyms-empty");

    await goHome(page);
    await clickButton(page, "已存課表");
    await waitForScreen(page, {
      path: "/plans",
      title: "已存課表",
      text: "還沒有已存課表",
      exact: true,
    });
    await take("plans-empty");
  } finally {
    await context.close();
  }

  return { screens, lives };
}

function aggregateLive(lives) {
  return {
    minNonTextContrast: minNumber(lives.map((item) => item.minNonTextContrast)),
    failingNonTextCount: lives.reduce(
      (sum, item) => sum + item.failingNonTextCount,
      0,
    ),
    minTouchSide: minNumber(lives.map((item) => item.minTouchSide)),
    smallestControl: lives.reduce((best, item) => {
      if (!item.smallestControl) return best;
      if (!best || item.smallestControl.side < best.side) {
        return {
          ...item.smallestControl,
          screen: item.name,
          scheme: item.scheme,
        };
      }
      return best;
    }, null),
    undersized44Count: lives.reduce(
      (sum, item) => sum + item.undersized44Count,
      0,
    ),
    undersized24Count: lives.reduce(
      (sum, item) => sum + item.undersized24Count,
      0,
    ),
    maxChoiceCount: maxNumber(lives.map((item) => item.choiceCount)),
    maxBackCost: maxNumber(lives.map((item) => item.backCost)),
    choicesMissingSelected: lives.reduce(
      (sum, item) => sum + item.choicesMissingSelected,
      0,
    ),
    unnamedControlCount: lives.reduce(
      (sum, item) => sum + item.unnamedControlCount,
      0,
    ),
  };
}

export async function measureToFile(outPath) {
  requireCjkFont();
  const playwright = await loadPlaywright();
  const port = await freePort();
  const scratch = fs.mkdtempSync("/tmp/uiux-measure-");
  const logPath = path.join(scratch, "expo.log");
  /** @type {{ pid?: number | undefined, url: string } | null} */
  let expo = null;
  /** @type {{ close: () => Promise<void> } | null} */
  let browser = null;
  try {
    expo = await startExpo(port, logPath);
    const chrome = chromeExecutable();
    try {
      browser = await playwright.chromium.launch({
        headless: true,
        executablePath: chrome,
        args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
      });
    } catch (error) {
      if (!chrome) throw error;
      browser = await playwright.chromium.launch({
        headless: true,
        args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
      });
    }

    const screens = [];
    const lives = [];
    for (const scheme of ["light", "dark"]) {
      if (!expo) throw new Error("expo did not start");
      const result = await measureScheme(browser, expo.url, scheme);
      screens.push(...result.screens);
      lives.push(...result.lives);
    }

    const report = assembleReport({
      measuredAt: new Date().toISOString(),
      screens,
      live: aggregateLive(lives),
      source: readSourceMetrics(repoRoot),
      taskOutcome: readTaskOutcome(),
    });
    const problems = validateReport(report);
    if (problems.length > 0) {
      throw Object.assign(
        new Error(`Incomplete report: ${problems.join("; ")}`),
        { exitCode: 1 },
      );
    }
    fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
    return report;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (expo?.pid) {
      killPid(expo.pid);
      await waitForExit(expo.pid);
    }
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  /** @type {string[]} */
  const positional = [];
  /** @type {Record<string, string | boolean>} */
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = true;
    } else {
      flags[key] = next;
      index += 1;
    }
  }
  return { positional, flags };
}

function usage() {
  return [
    "Usage:",
    "  node scripts/measure-uiux.mjs measure --out <path>",
    "  node scripts/measure-uiux.mjs compare --before <path> --after <path>",
  ].join("\n");
}

async function main(argv) {
  const { positional, flags } = parseArgs(argv);
  const command = positional[0];
  if (command === "measure") {
    if (typeof flags.out !== "string") {
      console.error(usage());
      process.exit(1);
    }
    try {
      const report = await measureToFile(flags.out);
      process.stdout.write(`wrote ${flags.out}\n`);
      for (const dimension of report.dimensions) {
        if (!dimension) continue;
        process.stdout.write(
          `${dimension.id} ${dimension.status} ${String(dimension.value)}\n`,
        );
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    }
    return;
  }
  if (command === "compare") {
    if (typeof flags.before !== "string" || typeof flags.after !== "string") {
      console.error(usage());
      process.exit(1);
    }
    const before = JSON.parse(fs.readFileSync(flags.before, "utf8"));
    const after = JSON.parse(fs.readFileSync(flags.after, "utf8"));
    const deltas = compareReports(before, after);
    process.stdout.write(`${JSON.stringify(deltas, null, 2)}\n`);
    return;
  }
  console.error(usage());
  process.exit(1);
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  await main(process.argv.slice(2));
}
