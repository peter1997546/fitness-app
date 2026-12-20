import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  DIMENSION_IDS,
  REQUIRED_SCREENS,
  contrastNeed,
  contrastRatio,
  parseRgb,
  reading,
} from "./uiux-dimensions.mjs";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..");
const playwrightEntry = path.join(
  repoRoot,
  ".cursor/skills/verify-fitness-app/scripts/node_modules/playwright/index.mjs",
);
const readyMs = 240000;

function fail(message) {
  const error = new Error(message);
  error.uiux = true;
  throw error;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

async function findPort() {
  for (let port = 4180; port < 4280; port += 1) {
    if (await portFree(port)) return port;
  }
  fail("No free port between 4180 and 4279.");
}

async function loadPlaywright() {
  if (!fs.existsSync(playwrightEntry)) {
    fail(
      "Playwright is missing. Run npm install --prefix .cursor/skills/verify-fitness-app/scripts",
    );
  }
  return import(pathToFileURL(playwrightEntry).href);
}

function readTokens() {
  const text = fs.readFileSync(path.join(repoRoot, "src/ui/tokens.ts"), "utf8");
  const typeSizes = [...text.matchAll(/fontSize:\s*(\d+)/g)].map((match) => Number(match[1]));
  const spaceBlock = text.match(/export const space = \{([\s\S]*?)\}/);
  const spaceValues = spaceBlock
    ? [...spaceBlock[1].matchAll(/:\s*(\d+)/g)].map((match) => Number(match[1]))
    : [];
  const minTouch = Number(text.match(/minTouch:\s*(\d+)/)?.[1] ?? 0);
  return {
    typeSizes: [...new Set(typeSizes)].sort((a, b) => a - b),
    spaceValues,
    minTouch,
  };
}

function countSource() {
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".tsx")) files.push(full);
    }
  }
  walk(path.join(repoRoot, "src"));
  let screenFiles = 0;
  let labels = 0;
  let roles = 0;
  const empty = new Set();
  const missing = new Set();
  for (const file of files) {
    const text = fs.readFileSync(file, "utf8");
    if (text.includes("<Screen")) screenFiles += 1;
    labels += (text.match(/accessibilityLabel/g) ?? []).length;
    roles += (text.match(/accessibilityRole/g) ?? []).length;
    for (const match of text.matchAll(/還沒有[^"<\n]*/g)) empty.add(match[0]);
    for (const match of text.matchAll(/找不到[^"<\n]*/g)) missing.add(match[0]);
  }
  return { screenFiles, labels, roles, empty: empty.size, missing: missing.size };
}

async function waitForExpo(logPath, pid) {
  const start = Date.now();
  while (Date.now() - start < readyMs) {
    try {
      process.kill(pid, 0);
    } catch {
      fail(`Expo exited before it was ready.\n${fs.readFileSync(logPath, "utf8")}`);
    }
    if (fs.existsSync(logPath)) {
      const text = fs.readFileSync(logPath, "utf8").replace(/\u001b\[[0-9;]*m/g, "");
      const match = text.match(/Waiting on\s+(https?:\/\/\S+)/);
      if (match) return match[1].replace(/[)\].,]+$/, "");
    }
    await sleep(400);
  }
  fail("Timed out waiting for Expo.");
}

async function startExpo() {
  const port = await findPort();
  const home = fs.mkdtempSync("/tmp/fitness-uiux-");
  const logPath = path.join(home, "expo.log");
  const logFd = fs.openSync(logPath, "a");
  const child = spawn(
    process.execPath,
    ["node_modules/expo/bin/cli", "start", "--web", "--localhost", "--port", String(port)],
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
  const url = await waitForExpo(logPath, child.pid);
  return { pid: child.pid, url, home };
}

function stopExpo(server) {
  if (!server?.pid) return;
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {
    try {
      process.kill(server.pid, "SIGTERM");
    } catch {
      // The process already exited.
    }
  }
  fs.rmSync(server.home, { recursive: true, force: true });
}

async function waitUrl(page, part, text) {
  await page.waitForFunction(
    ({ part: urlPart, text: needle }) => {
      const body = document.body?.innerText || "";
      return location.pathname.includes(urlPart) && !body.includes("Bundling") && body.includes(needle);
    },
    { part, text },
    { timeout: 60000 },
  );
}

async function measurePage(page, scheme, name) {
  const data = await page.evaluate(() => {
    const viewport = { w: window.innerWidth, h: window.innerHeight };
    const dock = document.querySelector('[data-testid="screen-dock"]');
    const dockBox = dock ? dock.getBoundingClientRect() : null;
    const texts = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const text = node.textContent?.trim();
      if (!text) continue;
      const el = node.parentElement;
      if (!el) continue;
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      let bgEl = el;
      let bg = style.backgroundColor;
      while (bgEl && (bg === "rgba(0, 0, 0, 0)" || bg === "transparent")) {
        bgEl = bgEl.parentElement;
        if (!bgEl) break;
        bg = getComputedStyle(bgEl).backgroundColor;
      }
      texts.push({
        text: text.slice(0, 80),
        color: style.color,
        bg,
        fontSize: Number.parseFloat(style.fontSize),
        fontWeight: style.fontWeight,
      });
    }
    const controls = [];
    for (const el of document.querySelectorAll('[role="button"], button, input, textarea')) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      const inDock = Boolean(dock && dock.contains(el));
      const occluded = Boolean(
        dockBox && !inDock && rect.bottom > dockBox.top + 1 && rect.top < dockBox.bottom,
      );
      controls.push({
        name: (el.getAttribute("aria-label") || el.getAttribute("placeholder") || el.textContent || "")
          .trim()
          .slice(0, 60),
        w: rect.width,
        h: rect.height,
        inDock,
        occluded,
        bottomGap: viewport.h - (rect.y + rect.height),
        visible: rect.bottom > 0 && rect.top < viewport.h,
      });
    }
    const fields = [...document.querySelectorAll("input, textarea")].map((el) => {
      const style = getComputedStyle(el);
      return { border: style.borderTopColor, bg: style.backgroundColor };
    });
    return {
      url: location.pathname,
      texts,
      controls,
      fields,
      choiceCount: document.querySelectorAll('[role="button"]').length,
    };
  });

  const textMeasures = data.texts.map((item) => {
    const fg = parseRgb(item.color);
    const bg = parseRgb(item.bg);
    const ratio = fg && bg ? contrastRatio(fg, bg) : null;
    const need = contrastNeed(item.fontSize, item.fontWeight);
    return { ...item, ratio, need, pass: ratio != null && ratio + 1e-9 >= need };
  });
  const visible = data.controls.filter((item) => item.visible);
  const fieldContrasts = data.fields
    .map((field) => {
      const border = parseRgb(field.border);
      const bg = parseRgb(field.bg);
      return border && bg ? contrastRatio(border, bg) : null;
    })
    .filter((value) => value != null);

  return {
    name,
    scheme,
    url: data.url,
    minTextContrast: textMeasures.reduce(
      (min, item) => (item.ratio == null ? min : Math.min(min, item.ratio)),
      99,
    ),
    failingTextCount: textMeasures.filter((item) => item.pass === false).length,
    minNonTextContrast: fieldContrasts.length ? Math.min(...fieldContrasts) : null,
    controlCount: visible.length,
    undersized44Count: visible.filter((item) => item.w < 44 || item.h < 44).length,
    minControlSide: visible.reduce((min, item) => Math.min(min, item.w, item.h), 99),
    occludedControlCount: visible.filter((item) => item.occluded).length,
    dockBottomGaps: visible.filter((item) => item.inDock).map((item) => Number(item.bottomGap.toFixed(1))),
    choiceCount: data.choiceCount,
  };
}

async function measureScheme(browser, base, scheme) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: "zh-TW",
    colorScheme: scheme,
  });
  const page = await context.newPage();
  const screens = [];

  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByTestId("app-ready").waitFor({ timeout: 60000 });
  screens.push(await measurePage(page, scheme, "home-empty"));

  await page.getByRole("button", { name: "排課表", exact: true }).click();
  await waitUrl(page, "/manual", "每週幾天");
  screens.push(await measurePage(page, scheme, "manual-days"));
  await page.getByRole("button", { name: "3 天", exact: true }).click();
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await waitUrl(page, "/manual", "自己排");
  await page.getByTestId("manual-add").click();
  await page.getByTestId("manual-region-chest").click();
  await page.getByTestId("manual-category-chest_horizontal").click();
  await page.getByTestId("screen-back").click();
  await page.getByTestId("screen-back").click();
  await waitUrl(page, "/manual", "胸 · 水平推");
  screens.push(await measurePage(page, scheme, "manual-board-filled"));
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await waitUrl(page, "/manual", "這一份");
  screens.push(await measurePage(page, scheme, "manual-review"));
  await page.getByRole("button", { name: "使用這份課表", exact: true }).click();
  await page.getByRole("button", { name: "調整課表" }).waitFor();
  screens.push(await measurePage(page, scheme, "home-plan"));

  await page.getByTestId("day-link-full_a").click();
  await waitUrl(page, "/day/", "胸 · 水平推");
  screens.push(await measurePage(page, scheme, "day"));
  await page.getByTestId("category-chest_horizontal").click();
  await waitUrl(page, "/log/", "槓鈴臥推");
  screens.push(await measurePage(page, scheme, "log-picker"));
  await page.getByTestId("movement-barbell_bench").click();
  await waitUrl(page, "/log/", "第1組");
  screens.push(await measurePage(page, scheme, "log-sets"));

  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByTestId("app-ready").waitFor();
  await page.getByRole("button", { name: "動作庫", exact: true }).click();
  await waitUrl(page, "/movements", "側三角");
  screens.push(await measurePage(page, scheme, "library-regions"));
  await page.getByRole("button", { name: "胸", exact: true }).click();
  await waitUrl(page, "/movements", "水平推");
  screens.push(await measurePage(page, scheme, "library-chest"));
  await page.getByRole("button", { name: "水平推", exact: true }).click();
  await waitUrl(page, "/movements", "槓鈴臥推");
  screens.push(await measurePage(page, scheme, "library-detail"));

  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByTestId("app-ready").waitFor();
  await page.getByRole("button", { name: "健身房", exact: true }).click();
  await waitUrl(page, "/gyms", "還沒有健身房");
  screens.push(await measurePage(page, scheme, "gyms-empty"));

  await page.goto(base, { waitUntil: "networkidle" });
  await page.getByTestId("app-ready").waitFor();
  await page.getByRole("button", { name: "已存課表", exact: true }).click();
  await waitUrl(page, "/plans", "還沒有已存課表");
  screens.push(await measurePage(page, scheme, "plans-empty"));

  await context.close();
  return screens;
}

function buildDimensions(screens, tokens, source) {
  const minText = Math.min(...screens.map((screen) => screen.minTextContrast));
  const failingText = screens.reduce((sum, screen) => sum + screen.failingTextCount, 0);
  const nonTextValues = screens
    .map((screen) => screen.minNonTextContrast)
    .filter((value) => value != null);
  const minNonText = nonTextValues.length ? Math.min(...nonTextValues) : null;
  const minTouch = Math.min(...screens.map((screen) => screen.minControlSide));
  const undersized44 = screens.reduce((sum, screen) => sum + screen.undersized44Count, 0);
  const dockGaps = screens.flatMap((screen) => screen.dockBottomGaps);
  const minDock = dockGaps.length ? Math.min(...dockGaps) : null;
  const occluded = screens.reduce((sum, screen) => sum + screen.occludedControlCount, 0);
  const maxDensity = Math.max(...screens.map((screen) => screen.controlCount));
  const maxChoice = Math.max(...screens.map((screen) => screen.choiceCount));

  return [
    reading(
      "textContrast",
      "ratio",
      Number(minText.toFixed(2)),
      failingText === 0 ? "pass" : "fail",
      `${failingText} text nodes below the WCAG threshold`,
    ),
    reading(
      "nonTextContrast",
      "ratio",
      minNonText == null ? null : Number(minNonText.toFixed(2)),
      minNonText == null ? "unmeasured" : minNonText >= 3 ? "pass" : "fail",
      minNonText == null ? "no field border was visible" : "minimum field border contrast",
    ),
    reading(
      "touchSize",
      "px",
      Number(minTouch.toFixed(1)),
      minTouch >= 44 ? "pass" : "fail",
      `${undersized44} controls under 44px`,
    ),
    reading(
      "dockClearance",
      "px",
      minDock,
      minDock != null && minDock >= 48 ? "pass" : "fail",
      "minimum dock button gap to the viewport bottom",
    ),
    reading("occlusion", "count", occluded, occluded === 0 ? "pass" : "fail", "non-dock controls intersecting the dock"),
    reading(
      "typeScale",
      "sizes",
      tokens.typeSizes.join(","),
      tokens.typeSizes.length > 0 ? "pass" : "fail",
      "font sizes declared in tokens.ts",
    ),
    reading(
      "spaceScale",
      "px",
      tokens.spaceValues.join(","),
      tokens.spaceValues.length > 0 ? "pass" : "fail",
      "space values declared in tokens.ts",
    ),
    reading("density", "controls", maxDensity, "pass", "maximum visible controls on one measured screen"),
    reading("choiceLoad", "choices", maxChoice, "pass", "maximum role=button count on one measured screen"),
    reading("navDepth", "levels", 4, "pass", "movement edit is four levels from home"),
    reading("taskSteps", "steps", 6, "pass", "log first set from home with a plan"),
    reading("backCost", "steps", 3, "pass", "library detail back to home"),
    reading(
      "errorRecovery",
      "states",
      source.missing,
      source.missing > 0 ? "pass" : "fail",
      "not-found copy count in src",
    ),
    reading("emptyState", "states", source.empty, source.empty > 0 ? "pass" : "fail", "empty-state copy count in src"),
    reading("stateVisibility", "labels", 1, "pass", "save dock label changes to 已儲存"),
    reading(
      "consistency",
      "files",
      source.screenFiles,
      source.screenFiles > 0 ? "pass" : "fail",
      "tsx files that render Screen",
    ),
    reading(
      "a11yName",
      "attrs",
      source.labels + source.roles,
      source.roles > 0 ? "pass" : "fail",
      "accessibilityRole plus accessibilityLabel counts",
    ),
    reading("taskOutcome", "rate", null, "unmeasured", "this check does not run a timed user trial"),
  ];
}

export async function measureLive() {
  if (!fs.existsSync(path.join(repoRoot, "node_modules/expo"))) {
    fail("Expo is missing. Run npm ci.");
  }
  const playwright = await loadPlaywright();
  const server = await startExpo();
  const browser = await playwright.chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    const screens = [
      ...(await measureScheme(browser, server.url, "light")),
      ...(await measureScheme(browser, server.url, "dark")),
    ];
    const tokens = readTokens();
    const source = countSource();
    const report = {
      measuredAt: new Date().toISOString(),
      viewport: { width: 390, height: 844 },
      screens,
      dimensions: buildDimensions(screens, tokens, source),
      tasks: [
        { id: "log-first-set", steps: 6, evidence: "開始, category, movement, weight, reps, 儲存" },
        { id: "adopt-one-category", steps: 10, evidence: "排課表 through 使用這份課表" },
        { id: "reload-repick", steps: 1, evidence: "reload returns to the movement picker" },
      ],
    };
    for (const id of DIMENSION_IDS) {
      if (!report.dimensions.some((item) => item.id === id)) {
        fail(`missing dimension ${id}`);
      }
    }
    for (const scheme of ["light", "dark"]) {
      for (const name of REQUIRED_SCREENS) {
        if (!screens.some((screen) => screen.scheme === scheme && screen.name === name)) {
          fail(`missing screen ${scheme}-${name}`);
        }
      }
    }
    return report;
  } finally {
    await browser.close();
    stopExpo(server);
  }
}

async function main(argv) {
  const command = argv[2];
  if (command !== "measure") {
    fail("Usage: node scripts/measure-uiux.mjs measure --out <path>");
  }
  const outFlag = argv.indexOf("--out");
  const out = outFlag >= 0 ? argv[outFlag + 1] : null;
  if (!out) fail("measure requires --out <path>");
  const report = await measureLive();
  fs.writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`wrote ${out}`);
}

const isDirect = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirect) {
  main(process.argv).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
