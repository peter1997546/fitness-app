import path from "node:path";

export function loadPins(raw) {
  const pins = typeof raw === "string" ? JSON.parse(raw) : raw;
  const required = [
    "nodeMajorMin",
    "jdkMajor",
    "node",
    "jdk",
    "android",
    "abiDefault",
    "abiChoices",
    "apkRelativePath",
    "toolchainDir",
  ];
  for (const key of required) {
    if (pins == null || pins[key] == null) {
      throw new Error(`Toolchain pins are missing ${key}.`);
    }
  }
  if (!pins.abiChoices.includes(pins.abiDefault)) {
    throw new Error("The default ABI is not in the ABI choices.");
  }
  const androidKeys = [
    "cmdlineToolsWinZipUrl",
    "platform",
    "platformDir",
    "buildTools",
    "buildToolsDir",
    "platformTools",
    "cmake",
    "cmakeDir",
    "platformAlias",
  ];
  for (const key of androidKeys) {
    if (pins.android[key] == null) {
      throw new Error(`Toolchain pins are missing android.${key}.`);
    }
  }
  if (pins.android.platform === "platforms;android-37") {
    throw new Error("The platform package id must be platforms;android-37.0.");
  }
  if (pins.android.platformAlias.name === pins.android.platformAlias.target) {
    throw new Error("The platform alias must point at a different directory.");
  }
  return pins;
}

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

export function nodeMeetsMinimum(text, minMajor) {
  const parsed = parseNodeVersion(text);
  return parsed != null && parsed.major >= minMajor;
}

export function parseJdkMajor(text) {
  const source = String(text);
  const quoted = source.match(/(?:openjdk|java)?\s*version\s*"([^"]+)"/i)
    || source.match(/JAVA_VERSION="([^"]+)"/);
  if (!quoted) return null;
  const parts = quoted[1].split(/[._+-]/).filter(Boolean);
  if (parts.length === 0 || !/^\d+$/.test(parts[0])) return null;
  if (parts[0] === "1" && parts[1] && /^\d+$/.test(parts[1])) {
    return Number(parts[1]);
  }
  return Number(parts[0]);
}

export function parseAheadBehind(text) {
  const match = String(text).trim().match(/^(\d+)\s+(\d+)$/);
  if (!match) return null;
  return { ahead: Number(match[1]), behind: Number(match[2]) };
}

function codeLines(text) {
  return String(text)
    .split(/\r?\n/)
    .filter((line) => {
      const trimmed = line.trim();
      return !trimmed.startsWith("//") && !trimmed.startsWith("#") && !trimmed.startsWith("*");
    })
    .join("\n");
}

export function ndkVersionsInAndroidFile(text) {
  const source = codeLines(text);
  const found = [];
  const patterns = [
    /ndkVersion\s*=\s*["'](\d+(?:\.\d+)+)["']/g,
    /^\s*(?:android\.)?ndkVersion\s*=\s*(\d+(?:\.\d+)+)\s*$/gm,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) {
      found.push(match[1]);
    }
  }
  return found;
}

export function ndkVersionInCatalog(text) {
  if (!text) return null;
  const match = codeLines(text).match(/^\s*ndkVersion\s*=\s*"(\d+(?:\.\d+)+)"/m);
  return match ? match[1] : null;
}

export function declaredNdkVersion({ androidFiles, versionCatalog }) {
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
    return { version: unique[0], error: null };
  }
  const fromCatalog = ndkVersionInCatalog(versionCatalog);
  if (fromCatalog) return { version: fromCatalog, error: null };
  return {
    version: null,
    error: "The Android project does not declare an NDK version.",
  };
}

export function packagesFromInventory(inventory, android) {
  const packages = [];
  for (const name of inventory.platforms || []) {
    if (name === android.platformDir) packages.push(android.platform);
  }
  for (const name of inventory.buildTools || []) {
    if (name === android.buildToolsDir) packages.push(android.buildTools);
  }
  if (inventory.platformTools) packages.push(android.platformTools);
  for (const name of inventory.cmakes || []) {
    if (name === android.cmakeDir) packages.push(android.cmake);
  }
  for (const version of inventory.ndks || []) {
    packages.push(`ndk;${version}`);
  }
  return packages;
}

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

export function planAbi(args, { abiChoices, abiDefault }) {
  const list = Array.isArray(args) ? args : [];
  if (list.length === 0) {
    return { ok: true, abi: abiDefault, message: null };
  }
  if (list.length === 1 && abiChoices.includes(list[0])) {
    return { ok: true, abi: list[0], message: null };
  }
  return {
    ok: false,
    abi: null,
    message: `ABI must be one of ${abiChoices.join(", ")}. The default is ${abiDefault}.`,
  };
}

export function planNpmCi({ nodeModulesMtimeMs = null, lockfileMtimeMs = null } = {}) {
  if (lockfileMtimeMs == null) {
    return { run: false, reason: null, error: "package-lock.json is missing." };
  }
  if (nodeModulesMtimeMs == null) {
    return { run: true, reason: "node_modules is missing", error: null };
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

export function planGitUpdate(facts) {
  const blocks = [];
  if (!facts.isRepo) {
    blocks.push(facts.detail || "not a git repository");
  } else {
    if (facts.detached) {
      blocks.push(`detached HEAD at ${facts.head}`);
    }
    const dirty = typeof facts.dirtyPorcelain === "string"
      ? facts.dirtyPorcelain.replace(/\s+$/, "")
      : "";
    if (dirty.trim()) {
      blocks.push(`working tree is dirty:\n${dirty}`);
    }
    if (!facts.detached && !facts.upstream) {
      blocks.push(`branch ${facts.branch} has no upstream`);
    }
    if (
      facts.upstream
      && Number.isInteger(facts.ahead)
      && Number.isInteger(facts.behind)
      && facts.ahead > 0
      && facts.behind > 0
    ) {
      blocks.push(
        `diverged from ${facts.upstream}: ahead ${facts.ahead}, behind ${facts.behind}`,
      );
    }
  }
  if (blocks.length > 0) {
    return {
      mayPull: false,
      action: "stop",
      commands: [],
      message: `Update stopped.\n${blocks.join("\n")}`,
    };
  }
  if (facts.behind === 0) {
    const aheadNote = facts.ahead > 0
      ? `${facts.branch} is ahead of ${facts.upstream} by ${facts.ahead} and not behind.`
      : `${facts.branch} is up to date with ${facts.upstream}.`;
    return {
      mayPull: false,
      action: "up-to-date",
      commands: [],
      message: `${aheadNote} Nothing to fast-forward.`,
    };
  }
  return {
    mayPull: true,
    action: "fast-forward",
    commands: [["merge", "--ff-only", "@{upstream}"]],
    message: `Fast-forward ${facts.branch} to ${facts.upstream}. Behind ${facts.behind}.`,
  };
}

export function shouldFetchBeforeUpdate(plan) {
  return plan.action !== "stop";
}

export function gitFetchArgs(upstream) {
  if (typeof upstream !== "string" || !upstream.includes("/")) return ["fetch"];
  return ["fetch", upstream.slice(0, upstream.indexOf("/"))];
}

const BANNED_GIT_ARGS = ["reset", "clean", "checkout", "restore", "stash", "rebase", "commit"];

export function assertSafeGitCommands(commands) {
  if (!Array.isArray(commands)) {
    throw new Error("Git update commands must be a list.");
  }
  for (const cmd of commands) {
    if (!Array.isArray(cmd) || cmd.length === 0 || cmd[0] !== "merge" || !cmd.includes("--ff-only")) {
      throw new Error(`Refusing git command: ${Array.isArray(cmd) ? cmd.join(" ") : cmd}`);
    }
    for (const part of cmd) {
      if (BANNED_GIT_ARGS.includes(part)) {
        throw new Error(`Refusing git command: ${cmd.join(" ")}`);
      }
    }
  }
}

function toolOk(tool, accept) {
  return tool != null && accept(tool);
}

function chooseTool(system, bundled, accept) {
  if (toolOk(system, accept)) return { use: "system", download: false };
  if (toolOk(bundled, accept)) return { use: "bundled", download: false };
  return { use: "download", download: true };
}

function missingPackages(root, required) {
  const have = new Set(root.packages || []);
  return required.filter((id) => !have.has(id));
}

function needsAlias(root, alias) {
  return Boolean(alias) && !root.hasPlatformAlias;
}

export function chooseSdk(roots, required, alias) {
  for (const root of roots) {
    if (missingPackages(root, required).length === 0 && !needsAlias(root, alias)) {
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
    return missingPackages(left, required).length - missingPackages(right, required).length;
  });
  const target = ranked[0];
  const install = missingPackages(target, required);
  return {
    rootId: target.id,
    install,
    fetchCmdlineTools: install.length > 0 && !target.hasCmdlineTools,
    ensurePlatformAlias: needsAlias(target, alias),
    error: null,
  };
}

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
  const required = requiredSdkPackages(requirements.android, snapshot.ndkVersion);
  const sdk = chooseSdk(snapshot.sdkRoots || [], required, requirements.android.platformAlias);
  const npm = planNpmCi(snapshot.npm || {});
  return { node, jdk, sdk, npm, requiredSdkPackages: required };
}

export function missingTools(plan) {
  const missing = [];
  if (plan.node.download) missing.push("node");
  if (plan.jdk.download) missing.push("jdk");
  if (plan.sdk.fetchCmdlineTools) missing.push("cmdline-tools");
  missing.push(...plan.sdk.install);
  return missing;
}

export function gradleReleaseArgs(abi) {
  return ["assembleRelease", `-PreactNativeArchitectures=${abi}`];
}

export function chooseReleaseApk(names) {
  if (names.includes("app-release.apk")) return "app-release.apk";
  const apks = names.filter((name) => name.endsWith(".apk"));
  if (apks.length === 1) return apks[0];
  return null;
}

export function localPropertiesText(sdkDir) {
  const normalized = String(sdkDir).replace(/\\/g, "/");
  return `sdk.dir=${normalized}\n`;
}

export function quoteCmd(value) {
  const text = String(value);
  if (text.length === 0 || /[\s"&|<>^]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function windowsBatchCommand(command, args) {
  const line = [quoteCmd(command), ...args.map((arg) => quoteCmd(arg))].join(" ");
  return `"${line}"`;
}

export function windowsCmdLaunch(commandLine) {
  return {
    file: "cmd.exe",
    args: ["/d", "/s", "/c", commandLine],
    windowsVerbatimArguments: true,
  };
}

function pathFor(file) {
  return String(file).includes("\\") ? path.win32 : path.posix;
}

export function sdkmanagerInvocation({ sdkmanager, javaExe, sdkRoot, extraArgs }) {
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
