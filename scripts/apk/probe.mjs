import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  packagesFromInventory,
  parseJdkMajor,
  parseNodeVersion,
} from "./plan.mjs";

function javaName() {
  return process.platform === "win32" ? "java.exe" : "java";
}

function nodeName() {
  return process.platform === "win32" ? "node.exe" : "node";
}

export function readNodeVersion(exe) {
  if (!exe || !fs.existsSync(exe)) return null;
  const result = spawnSync(exe, ["-p", "process.versions.node"], {
    encoding: "utf8",
  });
  if (result.status !== 0) return null;
  const parsed = parseNodeVersion(result.stdout);
  return parsed ? parsed.raw : null;
}

export function readJavaMajor(exe) {
  if (!exe || !fs.existsSync(exe)) return null;
  const result = spawnSync(exe, ["-version"], { encoding: "utf8" });
  return parseJdkMajor(`${result.stdout}\n${result.stderr}`);
}

function dirNames(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function canWrite(dir) {
  const probe = path.join(dir, `.write-probe-${process.pid}`);
  try {
    fs.writeFileSync(probe, "");
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

export function cmdlineToolsPresent(root) {
  const base = path.join(root, "cmdline-tools");
  if (!fs.existsSync(base)) return false;
  for (const name of dirNames(base)) {
    const bin = path.join(base, name, "bin");
    if (
      fs.existsSync(path.join(bin, "sdkmanager.bat")) ||
      fs.existsSync(path.join(bin, "sdkmanager"))
    ) {
      return true;
    }
  }
  return false;
}

export function findSdkmanager(root) {
  const base = path.join(root, "cmdline-tools");
  if (!fs.existsSync(base)) return null;
  const names = dirNames(base);
  const ordered = [
    ...names.filter((name) => name === "latest"),
    ...names.filter((name) => name !== "latest"),
  ];
  const fileName =
    process.platform === "win32" ? "sdkmanager.bat" : "sdkmanager";
  for (const name of ordered) {
    const candidate = path.join(base, name, "bin", fileName);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function inventory(root, pins, writable) {
  const exists = fs.existsSync(root);
  const platforms = exists ? dirNames(path.join(root, "platforms")) : [];
  const buildTools = exists ? dirNames(path.join(root, "build-tools")) : [];
  const ndks = exists ? dirNames(path.join(root, "ndk")) : [];
  const cmakes = exists ? dirNames(path.join(root, "cmake")) : [];
  const platformTools =
    exists && fs.existsSync(path.join(root, "platform-tools"));
  return {
    packages: packagesFromInventory(
      {
        platforms,
        buildTools,
        ndks,
        cmakes,
        platformTools,
      },
      pins.android,
    ),
    hasCmdlineTools: exists && cmdlineToolsPresent(root),
    hasPlatformAlias: platforms.includes(pins.android.platformAlias.name),
    writable,
  };
}

function addRoot(list, id, rootPath, pins, writable) {
  if (!rootPath) return;
  const resolved = path.resolve(rootPath);
  if (list.some((item) => item.path === resolved)) return;
  list.push({
    id,
    path: resolved,
    ...inventory(resolved, pins, writable),
  });
}

function mtime(file) {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return null;
  }
}

function probeSystemNode() {
  const result = spawnSync(nodeName(), ["-p", "process.versions.node"], {
    encoding: "utf8",
  });
  if (result.status !== 0) return null;
  const parsed = parseNodeVersion(result.stdout);
  if (!parsed) return null;
  return { version: parsed.raw, path: nodeName() };
}

function probeSystemJdk(requiredMajor) {
  const found = [];
  if (process.env.JAVA_HOME) {
    const exe = path.join(process.env.JAVA_HOME, "bin", javaName());
    const major = readJavaMajor(exe);
    if (major != null) found.push({ major, home: process.env.JAVA_HOME });
  }
  const which = spawnSync(
    process.platform === "win32" ? "where.exe" : "which",
    ["java"],
    { encoding: "utf8" },
  );
  if (which.status === 0) {
    for (const line of which.stdout.split(/\r?\n/)) {
      const exe = line.trim();
      if (!exe) continue;
      const major = readJavaMajor(exe);
      if (major == null) continue;
      found.push({ major, home: path.dirname(path.dirname(exe)) });
    }
  }
  return found.find((item) => item.major === requiredMajor) || found[0] || null;
}

export function probeToolchain(repoRoot, pins, ndkVersion) {
  const toolchain = path.join(repoRoot, pins.toolchainDir);
  const bundledNodeExe = path.join(toolchain, "node", nodeName());
  const bundledNodeVersion = readNodeVersion(bundledNodeExe);
  const bundledJdkHome = path.join(toolchain, "jdk");
  const bundledJava = path.join(bundledJdkHome, "bin", javaName());
  const bundledJavaMajor = readJavaMajor(bundledJava);
  const sdkRoots = [];
  if (process.env.ANDROID_HOME && fs.existsSync(process.env.ANDROID_HOME)) {
    addRoot(
      sdkRoots,
      "android-home",
      process.env.ANDROID_HOME,
      pins,
      canWrite(process.env.ANDROID_HOME),
    );
  }
  if (
    process.env.ANDROID_SDK_ROOT &&
    fs.existsSync(process.env.ANDROID_SDK_ROOT)
  ) {
    addRoot(
      sdkRoots,
      "android-sdk-root",
      process.env.ANDROID_SDK_ROOT,
      pins,
      canWrite(process.env.ANDROID_SDK_ROOT),
    );
  }
  if (process.env.LOCALAPPDATA) {
    const studio = path.join(process.env.LOCALAPPDATA, "Android", "Sdk");
    if (fs.existsSync(studio)) {
      addRoot(sdkRoots, "studio", studio, pins, canWrite(studio));
    }
  }
  const toolchainSdk = path.join(toolchain, "android-sdk");
  addRoot(sdkRoots, "toolchain", toolchainSdk, pins, true);
  return {
    node: {
      system: probeSystemNode(),
      bundled: bundledNodeVersion
        ? { version: bundledNodeVersion, path: bundledNodeExe }
        : null,
    },
    jdk: {
      system: probeSystemJdk(pins.jdkMajor),
      bundled:
        bundledJavaMajor == null
          ? null
          : { major: bundledJavaMajor, home: bundledJdkHome },
    },
    sdkRoots,
    ndkVersion,
    npm: {
      nodeModulesMtimeMs: mtime(path.join(repoRoot, "node_modules")),
      lockfileMtimeMs: mtime(path.join(repoRoot, "package-lock.json")),
      expoCliPresent: fs.existsSync(
        path.join(repoRoot, "node_modules", "expo", "bin", "cli"),
      ),
    },
  };
}
