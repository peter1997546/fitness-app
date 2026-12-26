import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { findSdkmanager, readJavaMajor } from "./probe.mjs";
import { sdkmanagerInvocation } from "./plan.mjs";

/**
 * @typedef {import("./plan.mjs").Pins} Pins
 * @typedef {import("./plan.mjs").PlatformAlias} PlatformAlias
 * @typedef {import("./plan.mjs").SdkRoot} SdkRoot
 * @typedef {import("./plan.mjs").ToolchainSnapshot} ToolchainSnapshot
 */

/**
 * @typedef {object} JdkPlan
 * @property {string} use
 * @property {boolean} download
 */

/**
 * @typedef {object} SdkPlan
 * @property {string | null} rootId
 * @property {string[]} install
 * @property {boolean} fetchCmdlineTools
 * @property {boolean} ensurePlatformAlias
 * @property {string | null} error
 */

/**
 * @param {string} url
 * @param {string} dest
 * @param {number} [redirects]
 * @returns {Promise<void>}
 */
function downloadToFile(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith("http:") ? http : https;
    const request = lib.get(
      url,
      { headers: { "user-agent": "fitness-app-build" } },
      (response) => {
        const status = response.statusCode || 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          if (redirects >= 5) {
            reject(new Error(`Too many redirects for ${url}`));
            return;
          }
          const next = new URL(response.headers.location, url).href;
          resolve(downloadToFile(next, dest, redirects + 1));
          return;
        }
        if (status !== 200) {
          response.resume();
          reject(new Error(`Download failed with status ${status} for ${url}`));
          return;
        }
        const file = fs.createWriteStream(dest);
        response.pipe(file);
        file.on("finish", () => file.close(() => resolve()));
        file.on("error", reject);
      },
    );
    request.on("error", reject);
  });
}

/**
 * @param {string} url
 * @param {string} dest
 */
export async function downloadFile(url, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const partial = `${dest}.partial`;
  await downloadToFile(url, partial);
  fs.renameSync(partial, dest);
}

/**
 * @param {string} zipPath
 * @param {string} dest
 */
export function extractZip(zipPath, dest) {
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const tar = spawnSync("tar", ["-xf", zipPath, "-C", dest], {
    stdio: "inherit",
  });
  if (tar.status === 0) return;
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const helper = path.join(path.dirname(dest), "expand-archive.ps1");
  fs.writeFileSync(
    helper,
    "param([string]$Zip, [string]$Dest)\nExpand-Archive -LiteralPath $Zip -DestinationPath $Dest -Force\n",
    "utf8",
  );
  const ps = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      helper,
      zipPath,
      dest,
    ],
    { stdio: "inherit" },
  );
  if (ps.status !== 0) {
    throw new Error(`Could not extract ${zipPath}.`);
  }
}

/**
 * @param {string} dir
 * @param {string} name
 * @returns {string | null}
 */
function findFile(dir, name) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      /** @type {string | null} */
      const found = findFile(full, name);
      if (found) return found;
    } else if (entry.name.toLowerCase() === name.toLowerCase()) {
      return full;
    }
  }
  return null;
}

function javaExeName() {
  return process.platform === "win32" ? "java.exe" : "java";
}

/**
 * @param {string} repoRoot
 * @param {Pins} pins
 * @param {JdkPlan} jdkPlan
 * @param {ToolchainSnapshot} snapshot
 * @returns {Promise<string>}
 */
export async function ensureJdk(repoRoot, pins, jdkPlan, snapshot) {
  if (!jdkPlan.download) {
    const chosen =
      jdkPlan.use === "system" ? snapshot.jdk?.system : snapshot.jdk?.bundled;
    if (!chosen?.home)
      throw new Error(
        "JDK 17 was selected, but its home directory is missing.",
      );
    console.log(`Using JDK ${pins.jdkMajor} at ${chosen.home}.`);
    return chosen.home;
  }
  const toolchain = path.join(repoRoot, pins.toolchainDir);
  const zipPath = path.join(toolchain, "downloads", "jdk.zip");
  const extract = path.join(toolchain, "downloads", "jdk-extract");
  const dest = path.join(toolchain, "jdk");
  console.log(`Downloading JDK ${pins.jdkMajor}.`);
  await downloadFile(pins.jdk.winX64ZipUrl, zipPath);
  extractZip(zipPath, extract);
  const exe = findFile(extract, javaExeName());
  if (!exe) throw new Error("The JDK archive has no java executable.");
  const home = path.dirname(path.dirname(exe));
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(toolchain, { recursive: true });
  fs.renameSync(home, dest);
  if (path.resolve(home) !== path.resolve(extract)) {
    fs.rmSync(extract, { recursive: true, force: true });
  }
  fs.rmSync(zipPath, { force: true });
  const major = readJavaMajor(path.join(dest, "bin", javaExeName()));
  if (major !== pins.jdkMajor) {
    fs.rmSync(dest, { recursive: true, force: true });
    throw new Error(
      `The downloaded JDK reports major ${major}, not ${pins.jdkMajor}.`,
    );
  }
  console.log(`Installed JDK ${pins.jdkMajor} at ${dest}.`);
  return dest;
}

/**
 * @param {string} sdkmanager
 * @param {string[]} extraArgs
 * @param {string} jdkHome
 * @param {string} sdkRoot
 */
function runSdkmanager(sdkmanager, extraArgs, jdkHome, sdkRoot) {
  const javaName = process.platform === "win32" ? "java.exe" : "java";
  const launch = sdkmanagerInvocation({
    sdkmanager,
    javaExe: path.join(jdkHome, "bin", javaName),
    sdkRoot,
    extraArgs,
  });
  const env = {
    ...process.env,
    JAVA_HOME: jdkHome,
    ANDROID_HOME: sdkRoot,
    ANDROID_SDK_ROOT: sdkRoot,
  };
  const result = spawnSync(launch.command, launch.args, {
    env,
    input: launch.input,
    stdio: ["pipe", "inherit", "inherit"],
  });
  if (result.error) throw new Error(result.error.message);
  if (result.status !== 0) {
    throw new Error(
      `sdkmanager ${extraArgs.join(" ")} exited with status ${result.status}.`,
    );
  }
}

/**
 * @param {string} extractRoot
 * @param {string} sdkRoot
 */
function placeCmdlineTools(extractRoot, sdkRoot) {
  const marker = process.platform === "win32" ? "sdkmanager.bat" : "sdkmanager";
  const sdkmanager = findFile(extractRoot, marker);
  if (!sdkmanager)
    throw new Error("The command-line tools archive has no sdkmanager.");
  const contentRoot = path.dirname(path.dirname(sdkmanager));
  const dest = path.join(sdkRoot, "cmdline-tools", "latest");
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.renameSync(contentRoot, dest);
}

/**
 * @param {string} sdkRoot
 * @param {PlatformAlias} alias
 * @returns {boolean}
 */
export function linkPlatformAlias(sdkRoot, alias) {
  const platforms = path.join(sdkRoot, "platforms");
  const link = path.join(platforms, alias.name);
  const target = path.join(platforms, alias.target);
  if (!fs.existsSync(target) || fs.existsSync(link)) return false;
  fs.symlinkSync(
    target,
    link,
    process.platform === "win32" ? "junction" : "dir",
  );
  return true;
}

/**
 * @param {ToolchainSnapshot} snapshot
 * @param {SdkPlan} sdkPlan
 * @returns {string}
 */
function selectedSdkRoot(snapshot, sdkPlan) {
  const selected = (snapshot.sdkRoots || []).find(
    (item) => item.id === sdkPlan.rootId,
  );
  if (!selected) throw new Error("The Android SDK plan has no directory.");
  return /** @type {string} */ (selected.path);
}

/**
 * @param {string} repoRoot
 * @param {Pins} pins
 * @param {string} sdkRoot
 */
async function fetchCmdlineTools(repoRoot, pins, sdkRoot) {
  const toolchain = path.join(repoRoot, pins.toolchainDir);
  const zipPath = path.join(toolchain, "downloads", "commandlinetools.zip");
  const extract = path.join(toolchain, "downloads", "commandlinetools-extract");
  console.log("Downloading Android command-line tools.");
  await downloadFile(pins.android.cmdlineToolsWinZipUrl, zipPath);
  extractZip(zipPath, extract);
  placeCmdlineTools(extract, sdkRoot);
  fs.rmSync(extract, { recursive: true, force: true });
  fs.rmSync(zipPath, { force: true });
}

/**
 * @param {string} sdkRoot
 * @param {SdkPlan} sdkPlan
 * @param {string} jdkHome
 */
function installSdkPackages(sdkRoot, sdkPlan, jdkHome) {
  const sdkmanager = findSdkmanager(sdkRoot);
  if (!sdkmanager) {
    throw new Error(`sdkmanager was not found under ${sdkRoot}.`);
  }
  console.log("Accepting Android SDK licenses.");
  runSdkmanager(sdkmanager, ["--licenses"], jdkHome, sdkRoot);
  if (sdkPlan.install.length === 0) return;
  console.log(`Installing Android packages: ${sdkPlan.install.join(", ")}.`);
  runSdkmanager(
    sdkmanager,
    ["--install", ...sdkPlan.install],
    jdkHome,
    sdkRoot,
  );
}

/**
 * @param {string} sdkRoot
 * @param {Pins} pins
 * @param {SdkPlan} sdkPlan
 */
function ensurePlatformAlias(sdkRoot, pins, sdkPlan) {
  if (!sdkPlan.ensurePlatformAlias) return;
  const linked = linkPlatformAlias(sdkRoot, pins.android.platformAlias);
  if (!linked) return;
  console.log(
    `Linking platforms/${pins.android.platformAlias.name} to ${pins.android.platformAlias.target}.`,
  );
}

/**
 * @param {string} repoRoot
 * @param {Pins} pins
 * @param {SdkPlan} sdkPlan
 * @param {ToolchainSnapshot} snapshot
 * @param {string} jdkHome
 * @returns {Promise<string>}
 */
export async function ensureSdk(repoRoot, pins, sdkPlan, snapshot, jdkHome) {
  if (sdkPlan.error) throw new Error(sdkPlan.error);
  const sdkRoot = selectedSdkRoot(snapshot, sdkPlan);
  fs.mkdirSync(sdkRoot, { recursive: true });
  if (sdkPlan.install.length === 0 && !sdkPlan.fetchCmdlineTools) {
    console.log(
      "Skipping Android SDK download. Required packages are present.",
    );
  } else {
    if (sdkPlan.fetchCmdlineTools) {
      await fetchCmdlineTools(repoRoot, pins, sdkRoot);
    }
    installSdkPackages(sdkRoot, sdkPlan, jdkHome);
  }
  ensurePlatformAlias(sdkRoot, pins, sdkPlan);
  return sdkRoot;
}
