import path from "node:path";

/**
 * @typedef {object} PlatformAlias
 * @property {string} name
 * @property {string} target
 */

/**
 * @typedef {object} AndroidPins
 * @property {string} cmdlineToolsWinZipUrl
 * @property {string} platform
 * @property {string} platformDir
 * @property {string} buildTools
 * @property {string} buildToolsDir
 * @property {string} platformTools
 * @property {string} cmake
 * @property {string} cmakeDir
 * @property {number} cmakeObjectPathMax
 * @property {PlatformAlias} platformAlias
 */

/**
 * @typedef {object} Pins
 * @property {number} nodeMajorMin
 * @property {number} jdkMajor
 * @property {{ version: string, winX64ZipUrl: string }} node
 * @property {{ winX64ZipUrl: string }} jdk
 * @property {AndroidPins} android
 * @property {string} abiDefault
 * @property {string[]} abiChoices
 * @property {string} apkRelativePath
 * @property {string} toolchainDir
 */

/**
 * @typedef {object} NodeTool
 * @property {string} version
 * @property {string} [path]
 */

/**
 * @typedef {object} JdkTool
 * @property {number} major
 * @property {string} [home]
 */

/**
 * @typedef {object} SdkRoot
 * @property {string} id
 * @property {string} [path]
 * @property {string[]} [packages]
 * @property {boolean} [writable]
 * @property {boolean} [hasCmdlineTools]
 * @property {boolean} [hasPlatformAlias]
 */

/**
 * @typedef {object} NpmSnapshot
 * @property {number | null} [nodeModulesMtimeMs]
 * @property {number | null} [lockfileMtimeMs]
 * @property {boolean} [expoCliPresent]
 */

/**
 * @typedef {object} ToolchainSnapshot
 * @property {{ system?: NodeTool | null, bundled?: NodeTool | null }} [node]
 * @property {{ system?: JdkTool | null, bundled?: JdkTool | null }} [jdk]
 * @property {SdkRoot[]} [sdkRoots]
 * @property {string | null} [ndkVersion]
 * @property {NpmSnapshot} [npm]
 */

/**
 * @typedef {object} NativeFixture
 * @property {string} id
 * @property {string} packageName
 * @property {string[]} cxx
 * @property {string | null} autolink
 * @property {string} target
 * @property {string[]} source
 */

/**
 * @typedef {object} GitRepoFacts
 * @property {true} isRepo
 * @property {boolean} detached
 * @property {string} head
 * @property {string | null} branch
 * @property {string | null} upstream
 * @property {number | null} ahead
 * @property {number | null} behind
 * @property {string} dirtyPorcelain
 */

/**
 * @typedef {object} GitMissingFacts
 * @property {false} isRepo
 * @property {string} [detail]
 */

/** @typedef {GitRepoFacts | GitMissingFacts} GitFacts */

/**
 * @typedef {object} SdkInventory
 * @property {string[]} [platforms]
 * @property {string[]} [buildTools]
 * @property {string[]} [ndks]
 * @property {string[]} [cmakes]
 * @property {boolean} [platformTools]
 */

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
function asRecord(value) {
  return /** @type {Record<string, unknown>} */ (value);
}

/**
 * @param {unknown} raw
 * @returns {unknown}
 */
function parsePins(raw) {
  return typeof raw === "string" ? JSON.parse(raw) : raw;
}

/**
 * @param {unknown} pins
 * @param {string[]} keys
 * @param {string} [prefix]
 */
function requirePinKeys(pins, keys, prefix = "") {
  const bag = pins == null ? pins : asRecord(pins);
  for (const key of keys) {
    if (bag == null || bag[key] == null) {
      throw new Error(`Toolchain pins are missing ${prefix}${key}.`);
    }
  }
}

/** @param {unknown} android */
function requireAndroidPins(android) {
  requirePinKeys(
    android,
    [
      "cmdlineToolsWinZipUrl",
      "platform",
      "platformDir",
      "buildTools",
      "buildToolsDir",
      "platformTools",
      "cmake",
      "cmakeDir",
      "cmakeObjectPathMax",
      "platformAlias",
    ],
    "android.",
  );
  const pins = /** @type {AndroidPins} */ (android);
  if (pins.platform === "platforms;android-37") {
    throw new Error("The platform package id must be platforms;android-37.0.");
  }
  if (pins.platformAlias.name === pins.platformAlias.target) {
    throw new Error("The platform alias must point at a different directory.");
  }
  const objectPathMax = pins.cmakeObjectPathMax;
  if (!Number.isInteger(objectPathMax) || objectPathMax < 128) {
    throw new Error(
      "android.cmakeObjectPathMax must be an integer of at least 128.",
    );
  }
}

/**
 * @param {unknown} raw
 * @returns {Pins}
 */
export function loadPins(raw) {
  const parsed = parsePins(raw);
  requirePinKeys(parsed, [
    "nodeMajorMin",
    "jdkMajor",
    "node",
    "jdk",
    "android",
    "abiDefault",
    "abiChoices",
    "apkRelativePath",
    "toolchainDir",
  ]);
  const pins = /** @type {Pins} */ (parsed);
  if (!pins.abiChoices.includes(pins.abiDefault)) {
    throw new Error("The default ABI is not in the ABI choices.");
  }
  requireAndroidPins(pins.android);
  return pins;
}

/**
 * @param {unknown} text
 * @returns {{ major: number, minor: number, patch: number, raw: string } | null}
 */
export function parseNodeVersion(text) {
  const match = String(text).match(/v?(\d+)\.(\d+)\.(\d+)/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    raw: `${match[1]}.${match[2]}.${match[3]}`,
  };
}

/**
 * @param {unknown} text
 * @param {number} minMajor
 */
export function nodeMeetsMinimum(text, minMajor) {
  const parsed = parseNodeVersion(text);
  return parsed != null && parsed.major >= minMajor;
}

/**
 * @param {unknown} text
 * @returns {number | null}
 */
export function parseJdkMajor(text) {
  const source = String(text);
  const quoted =
    source.match(/(?:openjdk|java)?\s*version\s*"([^"]+)"/i) ||
    source.match(/JAVA_VERSION="([^"]+)"/);
  if (!quoted) return null;
  const version = quoted[1];
  if (!version) return null;
  const parts = version.split(/[._+-]/).filter(Boolean);
  const major = parts[0];
  if (!major || !/^\d+$/.test(major)) return null;
  const minor = parts[1];
  if (major === "1" && minor && /^\d+$/.test(minor)) {
    return Number(minor);
  }
  return Number(major);
}

/**
 * @param {unknown} text
 * @returns {{ ahead: number, behind: number } | null}
 */
export function parseAheadBehind(text) {
  const match = String(text)
    .trim()
    .match(/^(\d+)\s+(\d+)$/);
  if (!match) return null;
  return { ahead: Number(match[1]), behind: Number(match[2]) };
}

/**
 * @param {unknown} text
 * @returns {string}
 */
function codeLines(text) {
  return String(text)
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      return (
        !trimmed.startsWith("//") &&
        !trimmed.startsWith("#") &&
        !trimmed.startsWith("*")
      );
    })
    .join("\n");
}

/**
 * @param {unknown} text
 * @returns {string[]}
 */
export function ndkVersionsInAndroidFile(text) {
  const source = codeLines(text);
  /** @type {string[]} */
  const found = [];
  const patterns = [
    /ndkVersion\s*=\s*["'](\d+(?:\.\d+)+)["']/g,
    /^\s*(?:android\.)?ndkVersion\s*=\s*(\d+(?:\.\d+)+)\s*$/gm,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      found.push(/** @type {string} */ (match[1]));
    }
  }
  return found;
}

/**
 * @param {unknown} text
 * @returns {string | null}
 */
export function ndkVersionInCatalog(text) {
  if (!text) return null;
  const match = codeLines(text).match(
    /^\s*ndkVersion\s*=\s*"(\d+(?:\.\d+)+)"/m,
  );
  return match ? /** @type {string} */ (match[1]) : null;
}

/**
 * @param {{
 *   androidFiles?: { text: string }[] | null,
 *   versionCatalog?: unknown,
 * }} input
 * @returns {{ version: string | null, error: string | null }}
 */
export function declaredNdkVersion({ androidFiles, versionCatalog }) {
  /** @type {string[]} */
  const found = [];
  for (const file of androidFiles || []) {
    found.push(...ndkVersionsInAndroidFile(file.text));
  }
  const unique = [...new Set(found)];
  if (unique.length > 1) {
    return {
      version: null,
      error: `The Android project declares more than one NDK version: ${unique.join(", ")}.`,
    };
  }
  if (unique.length === 1) {
    return { version: /** @type {string} */ (unique[0]), error: null };
  }
  const fromCatalog = ndkVersionInCatalog(versionCatalog);
  if (fromCatalog) return { version: fromCatalog, error: null };
  return {
    version: null,
    error: "The Android project does not declare an NDK version.",
  };
}

/**
 * @param {string[] | null | undefined} value
 * @returns {string[]}
 */
function inventoryList(value) {
  return value || [];
}

/**
 * @param {string[]} packages
 * @param {string[] | null | undefined} names
 * @param {string} dir
 * @param {string} packageName
 */
function pushMatching(packages, names, dir, packageName) {
  for (const name of inventoryList(names)) {
    if (name === dir) packages.push(packageName);
  }
}

/**
 * @param {SdkInventory} inventory
 * @param {AndroidPins} android
 * @returns {string[]}
 */
export function packagesFromInventory(inventory, android) {
  /** @type {string[]} */
  const packages = [];
  pushMatching(
    packages,
    inventory.platforms,
    android.platformDir,
    android.platform,
  );
  pushMatching(
    packages,
    inventory.buildTools,
    android.buildToolsDir,
    android.buildTools,
  );
  if (inventory.platformTools) packages.push(android.platformTools);
  pushMatching(packages, inventory.cmakes, android.cmakeDir, android.cmake);
  for (const version of inventoryList(inventory.ndks)) {
    packages.push(`ndk;${version}`);
  }
  return packages;
}

/**
 * @param {AndroidPins} android
 * @param {string | null | undefined} ndkVersion
 * @returns {string[]}
 */
export function requiredSdkPackages(android, ndkVersion) {
  const packages = [
    android.platform,
    android.buildTools,
    android.platformTools,
    android.cmake,
  ];
  if (ndkVersion) packages.push(`ndk;${ndkVersion}`);
  return packages;
}

/**
 * @param {unknown} args
 * @param {{ abiChoices: string[], abiDefault: string }} pins
 * @returns {{ ok: true, abi: string, message: null } | { ok: false, abi: null, message: string }}
 */
export function planAbi(args, { abiChoices, abiDefault }) {
  const list = Array.isArray(args) ? args : [];
  if (list.length === 0) {
    return { ok: true, abi: abiDefault, message: null };
  }
  if (list.length === 1 && abiChoices.includes(list[0])) {
    return { ok: true, abi: /** @type {string} */ (list[0]), message: null };
  }
  return {
    ok: false,
    abi: null,
    message: `ABI must be one of ${abiChoices.join(", ")}. The default is ${abiDefault}.`,
  };
}

/**
 * @param {{
 *   nodeModulesMtimeMs?: number | null,
 *   lockfileMtimeMs?: number | null,
 *   expoCliPresent?: boolean,
 * }} [input]
 */
export function planNpmCi({
  nodeModulesMtimeMs = null,
  lockfileMtimeMs = null,
  expoCliPresent = false,
} = {}) {
  if (lockfileMtimeMs == null) {
    return { run: false, reason: null, error: "package-lock.json is missing." };
  }
  if (nodeModulesMtimeMs == null) {
    return { run: true, reason: "node_modules is missing", error: null };
  }
  if (!expoCliPresent) {
    return { run: true, reason: "expo is not installed", error: null };
  }
  if (nodeModulesMtimeMs < lockfileMtimeMs) {
    return {
      run: true,
      reason: "node_modules is older than package-lock.json",
      error: null,
    };
  }
  return { run: false, reason: "node_modules is current", error: null };
}

/** @param {GitRepoFacts} facts */
function dirtyText(facts) {
  if (typeof facts.dirtyPorcelain !== "string") return "";
  return facts.dirtyPorcelain.replace(/\s+$/, "");
}

/** @param {GitRepoFacts} facts */
function diverged(facts) {
  return (
    facts.upstream &&
    Number.isInteger(facts.ahead) &&
    Number.isInteger(facts.behind) &&
    (facts.ahead ?? 0) > 0 &&
    (facts.behind ?? 0) > 0
  );
}

/**
 * @param {GitRepoFacts} facts
 * @returns {string[]}
 */
function repoBlocks(facts) {
  /** @type {string[]} */
  const blocks = [];
  if (facts.detached) blocks.push(`detached HEAD at ${facts.head}`);
  const dirty = dirtyText(facts);
  if (dirty.trim()) blocks.push(`working tree is dirty:\n${dirty}`);
  if (!facts.detached && !facts.upstream) {
    blocks.push(`branch ${facts.branch} has no upstream`);
  }
  if (diverged(facts)) {
    blocks.push(
      `diverged from ${facts.upstream}: ahead ${facts.ahead}, behind ${facts.behind}`,
    );
  }
  return blocks;
}

/**
 * @param {GitFacts} facts
 * @returns {string[]}
 */
function gitUpdateBlocks(facts) {
  if (!facts.isRepo) return [facts.detail || "not a git repository"];
  return repoBlocks(facts);
}

/** @param {GitRepoFacts} facts */
function upToDatePlan(facts) {
  const aheadNote =
    (facts.ahead ?? 0) > 0
      ? `${facts.branch} is ahead of ${facts.upstream} by ${facts.ahead} and not behind.`
      : `${facts.branch} is up to date with ${facts.upstream}.`;
  return {
    mayPull: false,
    action: "up-to-date",
    commands: [],
    message: `${aheadNote} Nothing to fast-forward.`,
  };
}

/**
 * @param {GitFacts} facts
 * @returns {{
 *   mayPull: boolean,
 *   action: string,
 *   commands: string[][],
 *   message: string,
 * }}
 */
export function planGitUpdate(facts) {
  const blocks = gitUpdateBlocks(facts);
  if (blocks.length > 0) {
    return {
      mayPull: false,
      action: "stop",
      commands: [],
      message: `Update stopped.\n${blocks.join("\n")}`,
    };
  }
  const repo = /** @type {GitRepoFacts} */ (facts);
  if (repo.behind === 0) return upToDatePlan(repo);
  return {
    mayPull: true,
    action: "fast-forward",
    commands: [["merge", "--ff-only", "@{upstream}"]],
    message: `Fast-forward ${repo.branch} to ${repo.upstream}. Behind ${repo.behind}.`,
  };
}

/** @param {{ action: string }} plan */
export function shouldFetchBeforeUpdate(plan) {
  return plan.action !== "stop";
}

/**
 * @param {unknown} upstream
 * @returns {string[]}
 */
export function gitFetchArgs(upstream) {
  if (typeof upstream !== "string" || !upstream.includes("/")) return ["fetch"];
  return ["fetch", upstream.slice(0, upstream.indexOf("/"))];
}

const BANNED_GIT_ARGS = [
  "reset",
  "clean",
  "checkout",
  "restore",
  "stash",
  "rebase",
  "commit",
];

/** @param {unknown} commands */
export function assertSafeGitCommands(commands) {
  if (!Array.isArray(commands)) {
    throw new Error("Git update commands must be a list.");
  }
  for (const cmd of commands) {
    if (
      !Array.isArray(cmd) ||
      cmd.length === 0 ||
      cmd[0] !== "merge" ||
      !cmd.includes("--ff-only")
    ) {
      throw new Error(
        `Refusing git command: ${Array.isArray(cmd) ? cmd.join(" ") : cmd}`,
      );
    }
    for (const part of cmd) {
      if (BANNED_GIT_ARGS.includes(part)) {
        throw new Error(`Refusing git command: ${cmd.join(" ")}`);
      }
    }
  }
}

/**
 * @template T
 * @param {T | null | undefined} tool
 * @param {(tool: T) => boolean} accept
 */
function toolOk(tool, accept) {
  return tool != null && accept(tool);
}

/**
 * @template T
 * @param {T | null | undefined} system
 * @param {T | null | undefined} bundled
 * @param {(tool: T) => boolean} accept
 */
function chooseTool(system, bundled, accept) {
  if (toolOk(system, accept)) return { use: "system", download: false };
  if (toolOk(bundled, accept)) return { use: "bundled", download: false };
  return { use: "download", download: true };
}

/**
 * @param {SdkRoot} root
 * @param {string[]} required
 * @returns {string[]}
 */
function missingPackages(root, required) {
  const have = new Set(root.packages || []);
  return required.filter((id) => !have.has(id));
}

/**
 * @param {SdkRoot} root
 * @param {PlatformAlias | null | undefined} alias
 */
function needsAlias(root, alias) {
  return Boolean(alias) && !root.hasPlatformAlias;
}

/**
 * @param {SdkRoot[]} roots
 * @param {string[]} required
 * @param {PlatformAlias | null | undefined} alias
 */
export function chooseSdk(roots, required, alias) {
  for (const root of roots) {
    if (
      missingPackages(root, required).length === 0 &&
      !needsAlias(root, alias)
    ) {
      return {
        rootId: root.id,
        install: [],
        fetchCmdlineTools: false,
        ensurePlatformAlias: false,
        error: null,
      };
    }
  }
  const writable = roots.filter((root) => root.writable);
  if (writable.length === 0) {
    return {
      rootId: null,
      install: required.slice(),
      fetchCmdlineTools: false,
      ensurePlatformAlias: false,
      error: "No user-writable Android SDK directory is available.",
    };
  }
  const ranked = [...writable].sort((left, right) => {
    return (
      missingPackages(left, required).length -
      missingPackages(right, required).length
    );
  });
  const target = /** @type {SdkRoot} */ (ranked[0]);
  const install = missingPackages(target, required);
  return {
    rootId: target.id,
    install,
    fetchCmdlineTools: install.length > 0 && !target.hasCmdlineTools,
    ensurePlatformAlias: needsAlias(target, alias),
    error: null,
  };
}

/**
 * @param {ToolchainSnapshot} snapshot
 * @param {Pins} requirements
 */
export function planToolchain(snapshot, requirements) {
  const node = chooseTool(
    snapshot.node?.system,
    snapshot.node?.bundled,
    (tool) => nodeMeetsMinimum(tool.version, requirements.nodeMajorMin),
  );
  const jdk = chooseTool(
    snapshot.jdk?.system,
    snapshot.jdk?.bundled,
    (tool) => tool.major === requirements.jdkMajor,
  );
  const required = requiredSdkPackages(
    requirements.android,
    snapshot.ndkVersion,
  );
  const sdk = chooseSdk(
    snapshot.sdkRoots || [],
    required,
    requirements.android.platformAlias,
  );
  const npm = planNpmCi(snapshot.npm || {});
  return { node, jdk, sdk, npm, requiredSdkPackages: required };
}

/**
 * @param {{
 *   node: { download: boolean },
 *   jdk: { download: boolean },
 *   sdk: { fetchCmdlineTools: boolean, install: string[] },
 * }} plan
 * @returns {string[]}
 */
export function missingTools(plan) {
  /** @type {string[]} */
  const missing = [];
  if (plan.node.download) missing.push("node");
  if (plan.jdk.download) missing.push("jdk");
  if (plan.sdk.fetchCmdlineTools) missing.push("cmdline-tools");
  missing.push(...plan.sdk.install);
  return missing;
}

/**
 * @param {string | null} abi
 * @param {AndroidPins | null | undefined} android
 * @returns {string[]}
 */
export function gradleReleaseArgs(abi, android) {
  if (android == null || !Number.isInteger(android.cmakeObjectPathMax)) {
    throw new Error("Gradle release args need android.cmakeObjectPathMax.");
  }
  return [
    "assembleRelease",
    `-PreactNativeArchitectures=${abi}`,
    `-Pexpo.android.cmakeObjectPathMax=${android.cmakeObjectPathMax}`,
  ];
}

/**
 * @param {string[]} names
 * @returns {string | null}
 */
export function chooseReleaseApk(names) {
  if (names.includes("app-release.apk")) return "app-release.apk";
  const apks = names.filter((name) => name.endsWith(".apk"));
  if (apks.length === 1) return /** @type {string} */ (apks[0]);
  return null;
}

/**
 * @param {unknown} sdkDir
 * @returns {string}
 */
export function localPropertiesText(sdkDir) {
  const normalized = String(sdkDir).replace(/\\/g, "/");
  return `sdk.dir=${normalized}\n`;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function quoteCmd(value) {
  const text = String(value);
  if (text.length === 0 || /[\s"&|<>^]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * @param {string} command
 * @param {string[]} args
 * @returns {string}
 */
export function windowsBatchCommand(command, args) {
  const line = [quoteCmd(command), ...args.map((arg) => quoteCmd(arg))].join(
    " ",
  );
  return `"${line}"`;
}

/**
 * @param {string} commandLine
 */
export function windowsCmdLaunch(commandLine) {
  return {
    file: "cmd.exe",
    args: ["/d", "/s", "/c", commandLine],
    windowsVerbatimArguments: true,
  };
}

/**
 * @param {unknown} file
 */
function pathFor(file) {
  return String(file).includes("\\") ? path.win32 : path.posix;
}

/**
 * @param {{
 *   sdkmanager: string,
 *   javaExe: string,
 *   sdkRoot: string,
 *   extraArgs: string[],
 * }} input
 */
export function sdkmanagerInvocation({
  sdkmanager,
  javaExe,
  sdkRoot,
  extraArgs,
}) {
  const api = pathFor(sdkmanager);
  const appHome = api.dirname(api.dirname(sdkmanager));
  const classpath = api.join(appHome, "lib", "sdkmanager-classpath.jar");
  return {
    command: javaExe,
    args: [
      `-Dcom.android.sdklib.toolsdir=${appHome}`,
      "-classpath",
      classpath,
      "com.android.sdklib.tool.sdkmanager.SdkManagerCli",
      `--sdk_root=${sdkRoot}`,
      ...extraArgs,
    ],
    input: `${"y\n".repeat(200)}`,
  };
}

const CXX_VARIANT = "RelWithDebInfo";
const CXX_HASH = "283a4s12";
const OBJECT_HASH = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

export const WINDOWS_PATH_LIMIT = 259;

/** @type {NativeFixture[]} */
const NATIVE_FIXTURES = [
  {
    id: "worklets-library",
    packageName: "react-native-worklets",
    cxx: ["node_modules", "react-native-worklets", "android"],
    autolink: null,
    target: "worklets",
    source: [
      "node_modules",
      "react-native-worklets",
      "Common",
      "cpp",
      "worklets",
      "NativeModules",
      "WorkletsModuleProxyInitializer.cpp",
    ],
  },
  {
    id: "reanimated-autolink",
    packageName: "react-native-reanimated",
    cxx: ["android", "app"],
    autolink: "rnreanimated",
    target: "react_codegen_rnreanimated",
    source: [
      "node_modules",
      "react-native-reanimated",
      "Common",
      "NativeView",
      "react",
      "renderer",
      "components",
      "rnreanimated",
      "REASharedTransitionBoundaryShadowNode.cpp",
    ],
  },
  {
    id: "gesture-autolink",
    packageName: "react-native-gesture-handler",
    cxx: ["android", "app"],
    autolink: "rngesturehandler_codegen",
    target: "react_codegen_rngesturehandler_codegen",
    source: [
      "node_modules",
      "react-native-gesture-handler",
      "shared",
      "shadowNodes",
      "react",
      "renderer",
      "components",
      "rngesturehandler_codegen",
      "RNGestureHandlerDetectorShadowNode.cpp",
    ],
  },
  {
    id: "screens-autolink",
    packageName: "react-native-screens",
    cxx: ["android", "app"],
    autolink: "rnscreens",
    target: "react_codegen_rnscreens",
    source: [
      "node_modules",
      "react-native-screens",
      "common",
      "cpp",
      "react",
      "renderer",
      "components",
      "rnscreens",
      "RNSScreenStackHeaderSubviewShadowNode.cpp",
    ],
  },
  {
    id: "safe-area-autolink",
    packageName: "react-native-safe-area-context",
    cxx: ["android", "app"],
    autolink: "safeareacontext",
    target: "react_codegen_safeareacontext",
    source: [
      "node_modules",
      "react-native-safe-area-context",
      "common",
      "cpp",
      "react",
      "renderer",
      "components",
      "safeareacontext",
      "RNCSafeAreaViewShadowNode.cpp",
    ],
  },
];

/**
 * @param {string[]} parts
 */
function winJoin(...parts) {
  return path.win32.join(...parts);
}

/**
 * @param {string} file
 */
function normalizeWin(file) {
  return path.win32.normalize(file);
}

export function nativeFixtures() {
  return NATIVE_FIXTURES.map((fixture) => ({
    ...fixture,
    cxx: fixture.cxx.slice(),
    source: fixture.source.slice(),
  }));
}

/**
 * @param {string} source
 */
function cmakeObjectName(source) {
  return `${source
    .replaceAll("\\", "/")
    .replace(/^\/+/, "")
    .replaceAll(":", "_")
    .replaceAll("../", "__/")
    .replaceAll(" ", "_")}.o`;
}

/**
 * @param {string} objectName
 * @param {number} maxObjectLength
 * @returns {string | null}
 */
function shortenedObjectName(objectName, maxObjectLength) {
  const start = objectName.length - maxObjectLength + OBJECT_HASH.length;
  if (start < 0 || start > objectName.length) return null;
  const slash = objectName.indexOf("/", start);
  if (slash < 0) return null;
  return `${OBJECT_HASH}${objectName.slice(slash)}`;
}

/**
 * @param {string} objectDir
 * @param {string} objectName
 */
function windowsObjectPath(objectDir, objectName) {
  return path.win32.join(objectDir, ...objectName.split("/"));
}

/**
 * @param {string} root
 * @param {string} abi
 * @param {NativeFixture} fixture
 */
export function nativeObjectPaths(root, abi, fixture) {
  const checkout = normalizeWin(root);
  const cxxParts = [
    checkout,
    ...fixture.cxx,
    ".cxx",
    CXX_VARIANT,
    CXX_HASH,
    abi,
  ];
  if (fixture.autolink) cxxParts.push(`${fixture.autolink}_autolinked_build`);
  const cxx = winJoin(...cxxParts);
  const objectDir = winJoin(cxx, "CMakeFiles", `${fixture.target}.dir`);
  const source = winJoin(checkout, ...fixture.source);
  const objectName = cmakeObjectName(source);
  const plain = windowsObjectPath(objectDir, objectName);
  const filename = /** @type {string} */ (
    fixture.source[fixture.source.length - 1]
  );
  const hashed = `${winJoin(objectDir, OBJECT_HASH, filename)}.o`;
  return { id: fixture.id, plain, hashed, objectDir, objectName };
}

/**
 * @param {{ objectDir: string, objectName: string, plain: string }} paths
 * @param {number} objectPathMax
 */
export function emittedNativeObject(paths, objectPathMax) {
  const dirLength = `${paths.objectDir.replaceAll("\\", "/")}/./`.length;
  if (dirLength + paths.objectName.length <= objectPathMax) return paths.plain;
  if (dirLength >= objectPathMax) return paths.plain;
  const shortened = shortenedObjectName(
    paths.objectName,
    objectPathMax - dirLength,
  );
  if (!shortened) return paths.plain;
  return windowsObjectPath(paths.objectDir, shortened);
}

/**
 * @param {string} root
 * @param {string} abi
 * @param {number} objectPathMax
 * @param {NativeFixture[]} [fixtures]
 */
export function nativeBuildReport(
  root,
  abi,
  objectPathMax,
  fixtures = NATIVE_FIXTURES,
) {
  const rows = fixtures.map((fixture) => {
    const paths = nativeObjectPaths(root, abi, fixture);
    const emitted = emittedNativeObject(paths, objectPathMax);
    return {
      id: paths.id,
      plain: paths.plain,
      hashed: paths.hashed,
      emitted,
      depLength: emitted.length + 2,
    };
  });
  const longest = rows.reduce((best, row) =>
    row.depLength > best.depLength ? row : best,
  );
  return {
    fits: rows.every((row) => row.depLength <= WINDOWS_PATH_LIMIT),
    longest,
    rows,
  };
}

/**
 * @param {string} checkout
 * @returns {string[]}
 */
export function shortBuildRoots(checkout) {
  const root = path.win32.parse(normalizeWin(checkout)).root.replace(/\\$/, "");
  if (!/^[A-Za-z]:$/.test(root)) return [];
  return ["fa", "fb", "fc", "fd"].map((name) => `${root}\\${name}`);
}

/**
 * @param {{
 *   checkout: string,
 *   abi: string,
 *   objectPathMax: number,
 *   candidates?: string[],
 *   fixtures?: NativeFixture[],
 * }} input
 */
export function fittingNativeRoots({
  checkout,
  abi,
  objectPathMax,
  candidates = undefined,
  fixtures = undefined,
}) {
  const extras = candidates || shortBuildRoots(checkout);
  const roots = [normalizeWin(checkout)];
  for (const candidate of extras) {
    const normalized = normalizeWin(candidate);
    if (
      !roots.some((root) => root.toLowerCase() === normalized.toLowerCase())
    ) {
      roots.push(normalized);
    }
  }
  return roots.filter(
    (root) => nativeBuildReport(root, abi, objectPathMax, fixtures).fits,
  );
}

/**
 * @param {string} checkout
 * @param {string[]} roots
 * @param {(root: string) => string} inspect
 * @returns {string | null}
 */
export function claimBuildRoot(checkout, roots, inspect) {
  const home = normalizeWin(checkout).toLowerCase();
  for (const root of roots) {
    if (normalizeWin(root).toLowerCase() === home) return normalizeWin(root);
    const state = inspect(root);
    if (state === "missing" || state === "ours") return normalizeWin(root);
  }
  return null;
}

/**
 * @param {NativeFixture[]} fixtures
 * @param {Record<string, string[]>} filesByPackage
 * @returns {NativeFixture[]}
 */
export function withDiskFilenames(fixtures, filesByPackage) {
  return fixtures.map((fixture) => {
    const files = filesByPackage[fixture.packageName] || [];
    let source = fixture.source;
    let best = /** @type {string} */ (source[source.length - 1]).length;
    for (const rel of files) {
      const parts = String(rel).split(/[\\/]/).filter(Boolean);
      const base = parts[parts.length - 1];
      if (!base || base.length <= best) continue;
      if (
        !base.endsWith(".cpp") &&
        !base.endsWith(".cc") &&
        !base.endsWith(".cxx")
      )
        continue;
      best = base.length;
      source = ["node_modules", fixture.packageName, ...parts];
    }
    return { ...fixture, cxx: fixture.cxx.slice(), source };
  });
}
