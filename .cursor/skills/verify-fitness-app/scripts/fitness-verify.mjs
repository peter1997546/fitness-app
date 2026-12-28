#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * @typedef {import("playwright").Page} Page
 * @typedef {import("playwright").BrowserContext} BrowserContext
 * @typedef {import("playwright").Locator} Locator
 * @typedef {import("playwright").BrowserType} BrowserType
 * @typedef {import("node:child_process").ChildProcess} ChildProcess
 * @typedef {Parameters<Page["getByRole"]>[0]} AriaRole
 * @typedef {Error & { fitnessVerify: boolean }} VerifyError
 * @typedef {string | boolean} FlagValue
 *
 * @typedef {{
 *   testid?: FlagValue,
 *   role?: FlagValue,
 *   name?: FlagValue,
 *   contains?: FlagValue,
 *   "within-text"?: FlagValue,
 *   "in-button"?: FlagValue,
 *   placeholder?: FlagValue,
 *   value?: FlagValue,
 *   expect?: FlagValue,
 *   exact?: FlagValue,
 *   text?: FlagValue,
 *   path?: FlagValue,
 *   min?: FlagValue,
 *   file?: FlagValue,
 * }} Flags
 *
 * @typedef {{
 *   pid: number,
 *   port: number,
 *   url: string,
 *   home: string,
 *   profile: string,
 *   log: string,
 *   expoVersion: string,
 *   git: string,
 *   lastUrl: string,
 * }} Session
 *
 * @typedef {{
 *   action: string,
 *   flags?: Flags,
 * }} DriverMessage
 *
 * @typedef {{
 *   ok?: unknown,
 *   error?: unknown,
 *   output?: unknown,
 * }} RpcResponse
 *
 * @typedef {{ locator: Locator, key: string }} RoleCandidate
 *
 * @typedef {(page: Page, flags: Flags) => Promise<void>} BrowserAction
 */

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "../../../..");
const snapshotKey = "fitness-app.snapshot.v1";
const readyMs = Number(process.env["FITNESS_VERIFY_READY_MS"] || 240000);
const paintMs = Number(process.env["FITNESS_VERIFY_PAINT_MS"] || readyMs);
const actionMs = 15000;

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  const error = /** @type {VerifyError} */ (new Error(message));
  error.fitnessVerify = true;
  throw error;
}

/**
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @param {string} value
 * @returns {string}
 */
function stripAnsi(value) {
  return value.replace(
    new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"),
    "",
  );
}

/**
 * @param {string} file
 * @returns {unknown}
 */
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/**
 * @param {string} file
 * @param {unknown} value
 */
function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/**
 * @param {string} home
 * @returns {string}
 */
function assertScratch(home) {
  const resolved = path.resolve(home);
  const root = path.resolve("/tmp");
  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    fail(`FITNESS_VERIFY_HOME must stay under /tmp. Refusing ${resolved}`);
  }
  if (!path.basename(resolved).startsWith("fitness-verify")) {
    fail(
      `FITNESS_VERIFY_HOME basename must start with fitness-verify. Refusing ${resolved}`,
    );
  }
  return resolved;
}

/**
 * @returns {string}
 */
function requireHome() {
  const home = process.env["FITNESS_VERIFY_HOME"];
  if (!home)
    fail(
      "Set FITNESS_VERIFY_HOME to a new directory under /tmp whose name starts with fitness-verify.",
    );
  return assertScratch(home);
}

/**
 * @param {string} home
 * @returns {string}
 */
function sessionPath(home) {
  return path.join(home, "session.json");
}

/**
 * @param {string} home
 * @returns {Session}
 */
function readSession(home) {
  const file = sessionPath(home);
  if (!fs.existsSync(file)) fail(`No session at ${file}. Run launch first.`);
  return /** @type {Session} */ (readJson(file));
}

/**
 * @param {number | undefined} pid
 * @returns {boolean}
 */
function alive(pid) {
  if (!pid || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} file
 * @param {number} [lines]
 * @returns {string}
 */
function tail(file, lines = 80) {
  if (!fs.existsSync(file)) return "";
  const text = stripAnsi(fs.readFileSync(file, "utf8"));
  return text.split("\n").slice(-lines).join("\n");
}

/**
 * @returns {string}
 */
function gitSha() {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: repoRoot,
      encoding: "utf8",
    }).trim();
  } catch {
    return "";
  }
}

export {
  gitSha,
  parseArgs,
  chromeExecutable,
  expoVersion,
  tail,
  waitForExit,
  evidencePath,
};

/**
 * @returns {string}
 */
function expoVersion() {
  const file =
    process.env["FITNESS_VERIFY_EXPO_JSON"] ||
    path.join(repoRoot, "node_modules/expo/package.json");
  if (!fs.existsSync(file))
    fail("expo is not installed. From the repository root run npm ci.");
  return /** @type {{ version: string }} */ (readJson(file)).version;
}

/**
 * @param {number} rootPid
 * @returns {Set<number>}
 */
function processTree(rootPid) {
  const result = spawnSync("ps", ["-eo", "pid=,ppid="], { encoding: "utf8" });
  /** @type {Map<number, number[]>} */
  const children = new Map();
  if (result.status === 0) {
    for (const line of result.stdout.split("\n")) {
      const [pidText, parentText] = line.trim().split(/\s+/);
      const pid = Number(pidText);
      const parent = Number(parentText);
      if (!pid || !parent) continue;
      const list = children.get(parent) ?? [];
      list.push(pid);
      children.set(parent, list);
    }
  }
  const seen = new Set([rootPid]);
  const stack = [rootPid];
  while (stack.length > 0) {
    const current = /** @type {number} */ (stack.pop());
    for (const child of children.get(current) ?? []) {
      if (seen.has(child)) continue;
      seen.add(child);
      stack.push(child);
    }
  }
  return seen;
}

/**
 * @param {number} port
 * @returns {string}
 */
function listenSuffix(port) {
  return `:${port.toString(16).toUpperCase().padStart(4, "0")}`;
}

/**
 * @param {number} port
 * @returns {Set<string>}
 */
function listeningInodes(port) {
  const suffix = listenSuffix(port);
  /** @type {Set<string>} */
  const inodes = new Set();
  for (const file of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split("\n").slice(1)) {
      const parts = line.trim().split(/\s+/);
      const local = parts[1];
      const inode = parts[9];
      if (
        parts.length < 10 ||
        parts[3] !== "0A" ||
        local === undefined ||
        inode === undefined ||
        !local.endsWith(suffix)
      ) {
        continue;
      }
      inodes.add(inode);
    }
  }
  return inodes;
}

/**
 * @param {string | number} pid
 * @param {string} fd
 * @returns {string | null}
 */
function socketInode(pid, fd) {
  try {
    const link = fs.readlinkSync(`/proc/${pid}/fd/${fd}`);
    const match = link.match(/^socket:\[(\d+)\]$/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * @param {string | number} pid
 * @param {Set<string>} inodes
 * @returns {boolean}
 */
function processOwnsInode(pid, inodes) {
  let fds;
  try {
    fds = fs.readdirSync(`/proc/${pid}/fd`);
  } catch {
    return false;
  }
  for (const fd of fds) {
    const inode = socketInode(pid, fd);
    if (inode && inodes.has(inode)) return true;
  }
  return false;
}

/**
 * @param {number} port
 * @returns {Set<number>}
 */
function listeningPids(port) {
  const inodes = listeningInodes(port);
  /** @type {Set<number>} */
  const pids = new Set();
  if (inodes.size === 0) return pids;
  for (const entry of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    if (processOwnsInode(entry, inodes)) pids.add(Number(entry));
  }
  return pids;
}

/**
 * @param {string} needle
 * @returns {number[]}
 */
function pidsWithArg(needle) {
  /** @type {number[]} */
  const pids = [];
  for (const entry of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    let cmdline;
    try {
      cmdline = fs.readFileSync(`/proc/${entry}/cmdline`);
    } catch {
      continue;
    }
    if (cmdline.includes(needle)) pids.push(Number(entry));
  }
  return pids;
}

/**
 * @param {number} port
 * @returns {Promise<boolean>}
 */
function portFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}

/**
 * @param {number} pid
 */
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

/**
 * @param {number} pid
 * @returns {Promise<void>}
 */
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

/**
 * @returns {string | undefined}
 */
function chromeExecutable() {
  if (process.env["FITNESS_VERIFY_CHROME"] === "playwright") return undefined;
  if (process.env["FITNESS_VERIFY_CHROME"])
    return process.env["FITNESS_VERIFY_CHROME"];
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

/**
 * @param {string | undefined} executablePath
 * @returns {NonNullable<Parameters<BrowserType["launchPersistentContext"]>[1]>}
 */
function contextOptions(executablePath) {
  const noViewport = process.env["FITNESS_VERIFY_NO_VIEWPORT"] === "1";
  const viewport = noViewport ? null : { width: 390, height: 844 };
  return /** @type {NonNullable<Parameters<BrowserType["launchPersistentContext"]>[1]>} */ ({
    headless: true,
    viewport,
    ...(noViewport ? {} : { deviceScaleFactor: 1 }),
    locale: "zh-TW",
    colorScheme: "light",
    executablePath,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
    ],
  });
}

/**
 * @returns {Promise<typeof import("playwright")>}
 */
async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    fail(
      "Playwright is not installed. Run: npm ci --prefix .cursor/skills/verify-fitness-app/scripts",
    );
  }
}

/**
 * @param {BrowserType} chromium
 * @param {string} profile
 * @returns {Promise<BrowserContext>}
 */
async function openContext(chromium, profile) {
  const chrome = chromeExecutable();
  try {
    return await chromium.launchPersistentContext(
      profile,
      contextOptions(chrome),
    );
  } catch (error) {
    if (!chrome) throw error;
    console.error(
      `System Chrome at ${chrome} did not start (${/** @type {Error} */ (error).message}). Trying Playwright Chromium.`,
    );
    return chromium.launchPersistentContext(profile, contextOptions(undefined));
  }
}

/**
 * @param {BrowserContext} context
 * @param {Session} session
 * @returns {Page | null}
 */
function pickPage(context, session) {
  return (
    context.pages().find((page) => page.url().startsWith(session.url)) ??
    context.pages()[0] ??
    null
  );
}

/**
 * @param {string} text
 * @returns {boolean}
 */
function paintReady(text) {
  const hits = [
    text.includes("課表"),
    text.includes("返回"),
    text.includes("每週幾天"),
    text.includes("動作庫"),
    text.includes("健身房"),
    text.includes("已存課表"),
    text.includes("選動作"),
    text.includes("找不到"),
  ];
  return hits.some(Boolean);
}

/**
 * @param {Page} page
 * @returns {Promise<void>}
 */
async function waitForPaint(page) {
  const start = Date.now();
  while (Date.now() - start < paintMs) {
    const text = await page
      .locator("body")
      .innerText()
      .catch(() => "");
    if (paintReady(text)) return;
    await sleep(100);
  }
  fail("Timed out waiting for the app to paint.");
}

/**
 * @param {BrowserContext} context
 * @param {Session} session
 * @param {string} mode
 * @returns {Promise<Page>}
 */
async function ensurePage(context, session, mode) {
  let page = pickPage(context, session);
  if (!page) page = await context.newPage();
  const target = mode === "home" ? session.url : session.lastUrl || session.url;
  if (mode === "home" || !page.url().startsWith(session.url)) {
    await page.goto(target, { waitUntil: "domcontentloaded" });
  }
  if (mode === "home") {
    await page.getByTestId("app-ready").waitFor({ timeout: readyMs });
  } else {
    await waitForPaint(page);
  }
  return page;
}

/**
 * @param {Page} page
 * @returns {Promise<void>}
 */
async function dumpPage(page) {
  const text = await page
    .locator("body")
    .innerText()
    .catch(() => "");
  const buttons = await dumpButtons(page);
  const testids = await dumpTestids(page);
  console.error(`url: ${page.url()}`);
  console.error(`testids: ${testids.join(" | ")}`);
  console.error(`buttons: ${buttons.join(" | ")}`);
  console.error(text.slice(0, 1200));
}

/**
 * @param {import("playwright").Locator} item
 * @returns {Promise<string>}
 */
async function dumpButtonName(item) {
  const aria = (await item.getAttribute("aria-label").catch(() => "")) || "";
  const inner = (await item.innerText().catch(() => "")) || "";
  const label = aria || inner;
  return label.replace(/\s+/g, " ").trim();
}

/**
 * @param {Page} page
 * @returns {Promise<string[]>}
 */
async function dumpButtons(page) {
  /** @type {string[]} */
  const buttons = [];
  const locator = page.getByRole("button");
  const count = await locator.count().catch(() => 0);
  for (let index = 0; index < count && buttons.length < 40; index += 1) {
    const name = await dumpButtonName(locator.nth(index));
    if (name) buttons.push(name);
  }
  return buttons;
}

/**
 * @param {Page} page
 * @returns {Promise<string[]>}
 */
async function dumpTestids(page) {
  /** @type {string[]} */
  const testids = [];
  const locator = page.locator("[data-testid]");
  const count = await locator.count().catch(() => 0);
  for (let index = 0; index < count && testids.length < 40; index += 1) {
    const id = await locator.nth(index).getAttribute("data-testid");
    if (id) testids.push(id);
  }
  return testids;
}

/**
 * @param {string[]} argv
 * @returns {{ positional: string[], flags: Flags }}
 */
function parseArgs(argv) {
  /** @type {string[]} */
  const positional = [];
  /** @type {Record<string, FlagValue>} */
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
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
  return { positional, flags: /** @type {Flags} */ (flags) };
}

/**
 * @param {string} file
 * @returns {string}
 */
function evidencePath(file) {
  const resolved = path.resolve(file);
  const home = process.env["FITNESS_VERIFY_HOME"]
    ? path.resolve(process.env["FITNESS_VERIFY_HOME"])
    : "";
  if (
    home &&
    (resolved === home || resolved.startsWith(`${home}${path.sep}`))
  ) {
    fail(
      `Refusing to write proof into the scratch home ${resolved}. Use FITNESS_VERIFY_EVIDENCE.`,
    );
  }
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  return resolved;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function flagText(value) {
  return /** @type {string} */ (value);
}

/**
 * @param {unknown} value
 * @returns {AriaRole}
 */
function asRole(value) {
  return /** @type {AriaRole} */ (value);
}

/**
 * @param {Locator} locator
 * @param {string} message
 * @returns {Promise<Locator>}
 */
async function oneVisible(locator, message) {
  const visible = locator.filter({ visible: true });
  const visibleCount = await visible.count();
  if (visibleCount !== 1) {
    fail(
      `${message}, found ${visibleCount} visible of ${await locator.count()}.`,
    );
  }
  return visible;
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<Locator>}
 */
async function clickLocator(page, flags) {
  if (flags.testid) {
    const locator = page.getByTestId(flagText(flags.testid));
    try {
      return await oneVisible(
        locator,
        `Expected one visible testid ${flags.testid}`,
      );
    } catch (error) {
      await dumpPage(page);
      throw error;
    }
  }
  const role = asRole(flags.role || "button");
  const name = flags.name;
  if (!name || typeof name !== "string")
    fail("click requires --name or --testid.");
  const exact = !flags.contains;
  if (flags["within-text"]) {
    return buttonWithinText(page, flagText(flags["within-text"]), role, name);
  }
  if (flags["in-button"]) {
    const anchor = await oneVisible(
      page.getByRole("button", {
        name: flagText(flags["in-button"]),
        exact: true,
      }),
      `Expected one visible button named ${flags["in-button"]}`,
    ).catch(async (error) => {
      await dumpPage(page);
      throw error;
    });
    const locator = anchor
      .locator("xpath=..")
      .getByRole(role, { name, exact: true });
    try {
      return await oneVisible(
        locator,
        `Expected one visible ${role} named ${name} inside ${flags["in-button"]}`,
      );
    } catch (error) {
      await dumpPage(page);
      throw error;
    }
  }
  const locator = page.getByRole(role, { name, exact });
  try {
    return await oneVisible(
      locator,
      `Expected one visible ${role} named ${name}`,
    );
  } catch (error) {
    await dumpPage(page);
    throw error;
  }
}

/**
 * @param {Page} page
 * @param {Locator} text
 * @returns {Promise<boolean>}
 */
async function textIsVisible(page, text) {
  try {
    if (process.env["FITNESS_VERIFY_VISIBLE_THROW"] === "1") await page.close();
    return await text.isVisible();
  } catch {
    return false;
  }
}

/**
 * @param {Locator} scoped
 * @returns {Promise<{ x: number, y: number, width: number, height: number } | null>}
 */
async function scopedBox(scoped) {
  if (process.env["FITNESS_VERIFY_NO_BOX"] === "1") {
    const { hideAndBox } = await import(
      pathToFileURL(
        path.join(repoRoot, "scripts/fixtures/fitness-verify-inject.mjs"),
      ).href
    );
    return hideAndBox(scoped);
  }
  return scoped.boundingBox();
}

/**
 * @param {Page} page
 * @param {string} within
 * @param {AriaRole} role
 * @param {string} name
 * @returns {Promise<Locator>}
 */
async function buttonWithinText(page, within, role, name) {
  const texts = page.getByText(within, { exact: false });
  const count = await texts.count();
  let bestLength = Infinity;
  /** @type {RoleCandidate[]} */
  const candidates = [];
  for (let index = 0; index < count; index += 1) {
    const text = texts.nth(index);
    if (!(await textIsVisible(page, text))) continue;
    const content = (await text.innerText()).trim();
    const scoped = text
      .locator(`xpath=ancestor-or-self::*[.//*[@role="${role}"]][1]`)
      .getByRole(role, { name, exact: true });
    if ((await scoped.count()) !== 1) continue;
    const box = await scopedBox(scoped);
    const key = box
      ? `${Math.round(box.x)}:${Math.round(box.y)}:${Math.round(box.width)}:${Math.round(box.height)}`
      : content;
    if (content.length < bestLength) {
      bestLength = content.length;
      candidates.length = 0;
      candidates.push({ locator: scoped, key });
    } else if (
      content.length === bestLength &&
      !candidates.some((item) => item.key === key)
    ) {
      candidates.push({ locator: scoped, key });
    }
  }
  if (candidates.length !== 1) {
    await dumpPage(page);
    fail(
      `within-text ${within} matched ${candidates.length} ${role} controls named ${name}.`,
    );
  }
  return /** @type {RoleCandidate} */ (candidates[0]).locator;
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<Locator>}
 */
async function fieldLocator(page, flags) {
  if (flags.testid) {
    const locator = page.getByTestId(flagText(flags.testid));
    try {
      return await oneVisible(
        locator,
        `Expected one visible testid ${flags.testid}`,
      );
    } catch (error) {
      await dumpPage(page);
      throw error;
    }
  }
  if (flags.placeholder && typeof flags.placeholder === "string") {
    const locator = page.getByPlaceholder(flags.placeholder, { exact: true });
    try {
      return await oneVisible(
        locator,
        `Expected one visible field with placeholder ${flags.placeholder}`,
      );
    } catch (error) {
      await dumpPage(page);
      throw error;
    }
  }
  fail("fill and value require --testid or --placeholder.");
}

/**
 * @param {Page} page
 * @param {string} text
 * @param {boolean} exact
 * @returns {Promise<boolean>}
 */
async function textVisible(page, text, exact) {
  const locator = page.getByText(text, { exact });
  const count = await locator.count();
  for (let index = 0; index < count; index += 1) {
    if (
      await locator
        .nth(index)
        .isVisible()
        .catch(() => false)
    )
      return true;
  }
  return false;
}

/**
 * @param {Page} page
 * @param {string} text
 * @param {boolean} exact
 * @param {boolean} visible
 * @returns {Promise<void>}
 */
async function textState(page, text, exact, visible) {
  const start = Date.now();
  while (Date.now() - start < actionMs) {
    if ((await textVisible(page, text, exact)) === visible) return;
    await sleep(100);
  }
  await dumpPage(page);
  fail(visible ? `Text not visible: ${text}` : `Text still visible: ${text}`);
}

/**
 * @param {Page} page
 * @param {string} expectText
 * @returns {Promise<string | null>}
 */
async function readSnapshot(page, expectText) {
  const start = Date.now();
  /** @type {string | null} */
  let raw = null;
  while (Date.now() - start < 10000) {
    raw = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      snapshotKey,
    );
    if (raw && (!expectText || raw.includes(expectText))) return raw;
    if (!expectText) return raw;
    await sleep(200);
  }
  return raw;
}

/**
 * @param {string} home
 * @returns {number}
 */
function driverPid(home) {
  const file = path.join(home, "driver.pid");
  if (!fs.existsSync(file)) return 0;
  return Number(fs.readFileSync(file, "utf8"));
}

/**
 * @param {string} home
 * @param {DriverMessage | { action: string }} message
 * @param {number} [timeoutMs]
 * @returns {Promise<RpcResponse>}
 */
function rpc(home, message, timeoutMs = readyMs) {
  const socketPath = path.join(home, "driver.sock");
  return new Promise((resolve, reject) => {
    const socket = net.connect(socketPath);
    let data = "";
    let settled = false;
    /**
     * @param {unknown} error
     * @param {unknown} [value]
     */
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(/** @type {RpcResponse} */ (value));
    };
    const timer = setTimeout(() => {
      socket.destroy();
      finish(new Error("browser driver timed out"));
    }, timeoutMs);
    socket.on("data", (chunk) => {
      data += chunk;
    });
    socket.on("error", (error) => finish(error));
    socket.on("end", () => {
      try {
        finish(null, JSON.parse(data));
      } catch (error) {
        finish(error);
      }
    });
    socket.on("close", () => finish(new Error("browser driver closed")));
    socket.end(JSON.stringify(message));
  });
}

/**
 * @param {string} home
 */
function startDriver(home) {
  const logFd = fs.openSync(path.join(home, "driver.log"), "a");
  const child = spawn(
    process.execPath,
    [fileURLToPath(import.meta.url), "driver"],
    {
      cwd: repoRoot,
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: { ...process.env, FITNESS_VERIFY_HOME: home },
    },
  );
  child.unref();
  fs.closeSync(logFd);
  fs.writeFileSync(path.join(home, "driver.pid"), String(child.pid));
}

/**
 * @param {string} home
 * @returns {Promise<void>}
 */
async function waitForDriver(home) {
  const started = Date.now();
  while (Date.now() - started < readyMs) {
    if (!alive(driverPid(home))) {
      fail(
        `The browser driver exited.\n${tail(path.join(home, "driver.log"))}`,
      );
    }
    try {
      const response = await rpc(home, { action: "ping" }, 1000);
      if (response.ok) return;
    } catch {
      await sleep(200);
    }
  }
  fail(
    `The browser driver did not open the app.\n${tail(path.join(home, "driver.log"))}`,
  );
}

/**
 * @param {string} home
 * @returns {Promise<void>}
 */
async function ensureDriver(home) {
  if (alive(driverPid(home))) {
    try {
      const response = await rpc(home, { action: "ping" }, 2000);
      if (response.ok) return;
    } catch {
      killPid(driverPid(home));
      await waitForExit(driverPid(home));
    }
  }
  fs.rmSync(path.join(home, "driver.sock"), { force: true });
  startDriver(home);
  await waitForDriver(home);
}

/**
 * @param {() => Promise<void>} fn
 * @returns {Promise<{ ok: true, output: string } | { ok: false, error: string }>}
 */
async function capture(fn) {
  /** @type {string[]} */
  const lines = [];
  const originalLog = console.log;
  const originalError = console.error;
  console.log = (...args) => lines.push(args.join(" "));
  console.error = (...args) => lines.push(args.join(" "));
  try {
    await fn();
    console.log = originalLog;
    console.error = originalError;
    return { ok: true, output: lines.join("\n") };
  } catch (error) {
    console.log = originalLog;
    console.error = originalError;
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: [message, ...lines].filter(Boolean).join("\n") };
  }
}

/**
 * @param {BrowserContext} context
 * @param {Page} page
 * @returns {Promise<void>}
 */
async function dropPages(context, page) {
  if (process.env["FITNESS_VERIFY_DROP_PAGE"] === "1") {
    await page.close();
  }
  if (process.env["FITNESS_VERIFY_EMPTY_PAGES"] === "1") {
    for (const extra of context.pages()) await extra.close();
  }
}

/**
 * @param {BrowserContext} context
 * @param {Session} session
 * @returns {Promise<void>}
 */
async function driverReady(context, session) {
  const extra = await context.newPage();
  try {
    await extra.goto(session.url, { waitUntil: "domcontentloaded" });
    await extra.getByTestId("app-ready").waitFor({ timeout: readyMs });
    console.log("appReady=true");
  } finally {
    await extra.close();
  }
}

/**
 * @param {BrowserContext} context
 * @param {string} home
 * @param {Page} page
 * @param {DriverMessage} message
 * @returns {Promise<Page>}
 */
async function handleDriverMessage(context, home, page, message) {
  if (message.action === "ping") {
    console.log("pong");
    return page;
  }
  if (process.env["FITNESS_VERIFY_DRIVER_THROW"] === "string")
    throw "driver-string";
  let session = readSession(home);
  if (message.action === "ready") {
    await driverReady(context, session);
    return page;
  }
  if (!page || page.isClosed())
    page = await ensurePage(context, session, "keep");
  if (message.action === "open")
    page = await ensurePage(context, session, "home");
  if (message.action === "storage") {
    await printStorage(page, message.flags ?? {});
  } else {
    await runBrowserAction(page, message.action, message.flags ?? {});
  }
  session.lastUrl = page.url();
  writeJson(sessionPath(home), session);
  await dropPages(context, page);
  return page;
}

/**
 * @returns {Promise<void>}
 */
async function runDriver() {
  const home = requireHome();
  let session = readSession(home);
  const { chromium } = await loadPlaywright();
  fs.mkdirSync(session.profile, { recursive: true });
  const context = await openContext(chromium, session.profile);
  context.setDefaultNavigationTimeout(readyMs);
  context.setDefaultTimeout(actionMs);
  let page = await ensurePage(context, session, "home");
  let chain = Promise.resolve();
  const socketPath = path.join(home, "driver.sock");
  fs.rmSync(socketPath, { force: true });
  const server = net.createServer({ allowHalfOpen: true }, (socket) => {
    socket.on("error", () => {});
    let data = "";
    socket.on("data", (chunk) => {
      data += chunk;
    });
    socket.on("end", () => {
      chain = chain
        .then(async () => {
          const response = await capture(async () => {
            page = await handleDriverMessage(
              context,
              home,
              page,
              /** @type {DriverMessage} */ (JSON.parse(data || "{}")),
            );
          });
          socket.end(JSON.stringify(response));
        })
        .catch(() => {});
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => {
      resolve(undefined);
    });
  });
  const shutdown = () => {
    server.close();
    context.close().finally(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

/**
 * @returns {number}
 */
function requireLaunchPort() {
  const portText = process.env["FITNESS_VERIFY_PORT"];
  const port = Number(portText);
  if (!portText || !Number.isInteger(port) || port < 1024 || port > 65535) {
    fail("Set FITNESS_VERIFY_PORT to an integer from 1024 through 65535.");
  }
  return port;
}

/**
 * @param {string} home
 */
function refuseBusyHome(home) {
  if (
    fs.existsSync(sessionPath(home)) ||
    fs.existsSync(path.join(home, "expo.pid"))
  ) {
    fail(
      `Refusing to launch into ${home}. Run cleanup, or choose a new FITNESS_VERIFY_HOME.`,
    );
  }
}

/**
 * @param {number} port
 * @param {string} logPath
 * @returns {ChildProcess}
 */
function spawnExpo(port, logPath) {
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
  return child;
}

/**
 * @param {ChildProcess} child
 * @param {string} logPath
 * @returns {Promise<string>}
 */
async function waitForExpoUrl(child, logPath) {
  const start = Date.now();
  while (Date.now() - start < readyMs) {
    if (!alive(child.pid)) {
      fail(`Expo exited before it was ready.\n${tail(logPath)}`);
    }
    const text = stripAnsi(fs.readFileSync(logPath, "utf8"));
    const match = text.match(/Waiting on\s+(https?:\/\/\S+)/);
    if (match) return flagText(match[1]).replace(/[)\].,]+$/, "");
    await sleep(400);
  }
  fail(`Timed out waiting for Expo.\n${tail(logPath)}`);
}

/**
 * @returns {Promise<void>}
 */
async function commandLaunch() {
  const home = requireHome();
  const port = requireLaunchPort();
  refuseBusyHome(home);
  if (!(await portFree(port))) {
    fail(`Port ${port} is already in use. Choose another FITNESS_VERIFY_PORT.`);
  }
  fs.mkdirSync(home, { recursive: true });
  const logPath = path.join(home, "expo.log");
  const profile = path.join(home, "chrome-profile");
  fs.mkdirSync(profile, { recursive: true });
  const child = spawnExpo(port, logPath);
  fs.writeFileSync(path.join(home, "expo.pid"), String(child.pid));
  try {
    const url = await waitForExpoUrl(child, logPath);
    const session = {
      pid: child.pid,
      port,
      url,
      home,
      profile,
      log: logPath,
      expoVersion: expoVersion(),
      git: gitSha(),
      lastUrl: url,
    };
    writeJson(sessionPath(home), session);
    await ensureDriver(home);
  } catch (error) {
    const detail = `${tail(logPath)}\n${tail(path.join(home, "driver.log"))}`;
    await stopHome(home);
    fs.rmSync(home, { recursive: true, force: true });
    if (error instanceof Error && detail.trim())
      error.message = `${error.message}\n${detail}`;
    throw error;
  }
  await commandDoctor();
}

/**
 * @returns {string}
 */
function installedExpoVersion() {
  try {
    return expoVersion();
  } catch {
    return "missing";
  }
}

/**
 * @param {string} url
 * @returns {Promise<string>}
 */
async function doctorHttp(url) {
  try {
    const response = await fetch(url);
    return String(response.status);
  } catch {
    return "down";
  }
}

/**
 * @param {string} home
 * @param {boolean} processUp
 * @param {string} httpStatus
 * @returns {Promise<boolean>}
 */
async function doctorAppReady(home, processUp, httpStatus) {
  if (!processUp || httpStatus !== "200") return false;
  try {
    if (process.env["FITNESS_VERIFY_DOCTOR_THROW"] === "string")
      throw "doctor-string";
    await ensureDriver(home);
    const response = await rpc(home, { action: "ready" });
    if (!response.ok) console.error(response.error || "app-ready failed");
    return response.ok === true;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return false;
  }
}

/**
 * @param {Session} session
 * @param {boolean} processUp
 * @returns {boolean}
 */
function doctorPortOwned(session, processUp) {
  const listeners = processUp ? listeningPids(session.port) : new Set();
  const tree = processUp ? processTree(session.pid) : new Set();
  return [...listeners].some((pid) => tree.has(pid));
}

/**
 * @returns {Promise<void>}
 */
async function commandDoctor() {
  const home = requireHome();
  const session = readSession(home);
  /** @type {string[]} */
  const lines = [];
  let ok = true;
  /**
   * @param {string} name
   * @param {unknown} value
   */
  function mark(name, value) {
    if (value === false || value === "missing") ok = false;
    lines.push(`${name}=${value}`);
  }
  mark("url", session.url);
  mark("pid", session.pid);
  mark("port", session.port);
  mark("home", session.home);
  mark("expo", session.expoVersion);
  mark("git", session.git || "missing");
  const processUp = alive(session.pid);
  mark("processUp", processUp);
  const installed = installedExpoVersion();
  mark("expoInstalled", installed);
  if (installed !== session.expoVersion) ok = false;
  const sha = gitSha();
  mark("gitNow", sha || "missing");
  if (session.git && sha !== session.git) ok = false;
  const owned = doctorPortOwned(session, processUp);
  mark("portOwned", owned);
  if (!owned) ok = false;
  const httpStatus = await doctorHttp(session.url);
  mark("http", httpStatus);
  if (httpStatus !== "200") ok = false;
  const appReady = await doctorAppReady(home, processUp, httpStatus);
  mark("appReady", appReady);
  mark("ok", ok);
  console.log(lines.join("\n"));
  if (!ok) process.exit(1);
}

/**
 * @param {string} home
 * @returns {Promise<void>}
 */
async function stopHome(home) {
  /** @type {number[]} */
  const pids = [];
  const sessionFile = sessionPath(home);
  if (fs.existsSync(sessionFile)) {
    try {
      pids.push(/** @type {Session} */ (readJson(sessionFile)).pid);
    } catch {
      pids.push(0);
    }
  }
  for (const name of ["expo.pid", "driver.pid", "chrome.pid"]) {
    const file = path.join(home, name);
    if (fs.existsSync(file)) pids.push(Number(fs.readFileSync(file, "utf8")));
  }
  if (fs.existsSync(home))
    pids.push(...pidsWithArg(path.join(home, "chrome-profile")));
  for (const pid of pids) killPid(pid);
  for (const pid of pids) await waitForExit(pid);
}

/**
 * @returns {Promise<void>}
 */
async function commandCleanup() {
  const home = requireHome();
  const evidence = process.env["FITNESS_VERIFY_EVIDENCE"] || "";
  await stopHome(home);
  fs.rmSync(home, { recursive: true, force: true });
  console.log(`removed=${home}`);
  if (evidence) console.log(`evidenceKept=${path.resolve(evidence)}`);
}

/**
 * @param {Page} page
 * @returns {Promise<void>}
 */
async function browserOpen(page) {
  console.log(`url=${page.url()}`);
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserClick(page, flags) {
  const locator = await clickLocator(page, flags);
  await locator.click();
  console.log("clicked");
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserFill(page, flags) {
  if (typeof flags.value !== "string") fail("fill requires --value.");
  const locator = await fieldLocator(page, flags);
  await locator.fill(flags.value);
  console.log("filled");
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserValue(page, flags) {
  const locator = await fieldLocator(page, flags);
  const value = await locator.inputValue();
  console.log(value);
  if (typeof flags.expect === "string" && value !== flags.expect) {
    fail(`Value was ${value}, expected ${flags.expect}.`);
  }
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserSelected(page, flags) {
  const locator = await clickLocator(page, flags);
  const selected = await locator.getAttribute("aria-selected");
  console.log(selected === "true" ? "true" : "false");
  if (flags.expect === "true" && selected !== "true") {
    fail(`aria-selected was ${selected}.`);
  }
  if (flags.expect === "false" && selected === "true") {
    fail("aria-selected was true.");
  }
}

/**
 * @param {Page} page
 * @param {string} action
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserText(page, action, flags) {
  if (typeof flags.text !== "string") fail(`${action} requires --text.`);
  await textState(page, flags.text, Boolean(flags.exact), action === "see");
  console.log(`${action}=${flags.text}`);
}

/**
 * @param {Page} page
 * @returns {Promise<void>}
 */
async function browserReload(page) {
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForPaint(page);
  console.log(`url=${page.url()}`);
}

/**
 * @param {Page} page
 * @returns {Promise<void>}
 */
async function browserUrl(page) {
  console.log(page.url());
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserSnapshot(page, flags) {
  if (typeof flags.path !== "string") fail("snapshot requires --path.");
  const target = evidencePath(flags.path);
  const body = page.locator("body");
  const snapshot =
    typeof body.ariaSnapshot === "function" &&
    process.env["FITNESS_VERIFY_ARIA"] !== "0"
      ? await body.ariaSnapshot()
      : await body.innerText();
  fs.writeFileSync(target, snapshot);
  console.log(`wrote=${target}`);
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserScreenshot(page, flags) {
  if (typeof flags.path !== "string") fail("screenshot requires --path.");
  const target = evidencePath(flags.path);
  await page.screenshot({ path: target, fullPage: true });
  console.log(`wrote=${target}`);
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserClearance(page, flags) {
  const min = Number(flags.min);
  if (!Number.isFinite(min)) fail("clearance requires --min.");
  const locator = await clickLocator(page, flags);
  const box =
    process.env["FITNESS_VERIFY_CLEARANCE_DETACH"] === "1"
      ? await hideClearanceBox(locator)
      : await locator.boundingBox();
  if (!box) fail("clearance could not measure the control.");
  const viewport = page.viewportSize();
  if (!viewport) fail("clearance has no viewport.");
  const gap = viewport.height - (box.y + box.height);
  console.log(`gap=${gap}`);
  if (gap < min) {
    fail(
      `The control ends ${gap}px above the viewport, which is under ${min}px.`,
    );
  }
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserPick(page, flags) {
  if (typeof flags.name !== "string") fail("pick requires --name.");
  if (typeof flags.file !== "string") fail("pick requires --file.");
  const file = path.resolve(flags.file);
  if (!fs.existsSync(file)) fail(`No file at ${file}.`);
  const locator = await clickLocator(
    page,
    /** @type {Flags} */ ({
      role: flags.role || "button",
      name: flags.name,
      contains: flags.contains,
    }),
  );
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: actionMs }),
    locator.click(),
  ]);
  await chooser.setFiles(file);
  console.log(`picked=${file}`);
}

/** @type {Record<string, BrowserAction>} */
const browserActions = {
  open: (page) => browserOpen(page),
  click: (page, flags) => browserClick(page, flags),
  fill: (page, flags) => browserFill(page, flags),
  value: (page, flags) => browserValue(page, flags),
  selected: (page, flags) => browserSelected(page, flags),
  see: (page, flags) => browserText(page, "see", flags),
  absent: (page, flags) => browserText(page, "absent", flags),
  reload: (page) => browserReload(page),
  url: (page) => browserUrl(page),
  snapshot: (page, flags) => browserSnapshot(page, flags),
  screenshot: (page, flags) => browserScreenshot(page, flags),
  clearance: (page, flags) => browserClearance(page, flags),
  pick: (page, flags) => browserPick(page, flags),
};

/**
 * @param {Locator} locator
 * @returns {Promise<{ x: number, y: number, width: number, height: number } | null>}
 */
async function hideClearanceBox(locator) {
  const { hideAndBox } = await import(
    pathToFileURL(
      path.join(repoRoot, "scripts/fixtures/fitness-verify-inject.mjs"),
    ).href
  );
  return hideAndBox(locator);
}

/**
 * @param {Page} page
 * @returns {Promise<void>}
 */
async function injectCoverageDom(page) {
  if (!process.env["FITNESS_VERIFY_INJECT"]) return;
  const { injectCoverageDom: inject } = await import(
    pathToFileURL(
      path.join(repoRoot, "scripts/fixtures/fitness-verify-inject.mjs"),
    ).href
  );
  await inject(page);
}

/**
 * @param {Page} page
 * @param {string} action
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function runBrowserAction(page, action, flags) {
  try {
    await injectCoverageDom(page);
    const handler = browserActions[action];
    if (!handler) fail(`Unknown browser action ${action}.`);
    await handler(page, flags);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.startsWith("Text ")) {
      await dumpPage(page).catch(() => {});
    }
    throw error;
  }
}

/**
 * @param {Page} page
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function printStorage(page, flags) {
  const expectText = typeof flags.expect === "string" ? flags.expect : "";
  const raw = await readSnapshot(page, expectText);
  if (!raw) {
    console.log("null");
    if (expectText)
      fail(`localStorage ${snapshotKey} did not contain ${expectText}.`);
    return;
  }
  console.log(raw);
  if (expectText && !raw.includes(expectText))
    fail(`Snapshot did not contain ${expectText}.`);
}

/**
 * @param {DriverMessage} message
 * @returns {Promise<void>}
 */
async function driverCall(message) {
  const home = requireHome();
  const session = readSession(home);
  if (!alive(session.pid))
    fail(
      `Expo pid ${session.pid} is not running. Run doctor, then launch a new home if it is dead.`,
    );
  await ensureDriver(home);
  const response = await rpc(home, message);
  if (!response.ok) fail(flagText(response.error || "browser driver failed"));
  if (response.output) console.log(response.output);
}

/**
 * @param {string} action
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function browserCommand(action, flags) {
  await driverCall({ action, flags });
}

/**
 * @param {Flags} flags
 * @returns {Promise<void>}
 */
async function commandStorage(flags) {
  await driverCall({ action: "storage", flags });
}

const invoked =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const parsed = parseArgs(process.argv.slice(2));
  const [group, action] = parsed.positional;
  try {
    if (process.env["FITNESS_VERIFY_CLI_THROW"] === "string")
      throw "cli-string";
    if (process.env["FITNESS_VERIFY_CLI_THROW"] === "nostack") {
      const error = new Error("cli-nostack");
      Object.defineProperty(error, "stack", { value: undefined });
      throw error;
    }
    if (group === "driver" && !action) await runDriver();
    else if (group === "launch" && !action) await commandLaunch();
    else if (group === "doctor" && !action) await commandDoctor();
    else if (group === "cleanup" && !action) await commandCleanup();
    else if (group === "storage" && !action) await commandStorage(parsed.flags);
    else if (group === "browser" && action)
      await browserCommand(action, parsed.flags);
    else {
      fail(
        "Usage: fitness-verify.mjs launch|doctor|cleanup|storage|browser <open|click|fill|value|selected|see|absent|reload|url|snapshot|screenshot|clearance|pick>",
      );
    }
  } catch (error) {
    if (
      error instanceof Error &&
      /** @type {VerifyError} */ (error).fitnessVerify
    )
      console.error(error.message);
    else
      console.error(
        error instanceof Error ? error.stack || error.message : String(error),
      );
    process.exit(1);
  }
}
