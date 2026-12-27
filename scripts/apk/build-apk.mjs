import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  chooseReleaseApk,
  claimBuildRoot,
  declaredNdkVersion,
  fittingNativeRoots,
  gradleReleaseArgs,
  loadPins,
  localPropertiesText,
  nativeBuildReport,
  nativeFixtures,
  nodeMeetsMinimum,
  planAbi,
  planToolchain,
  windowsBatchCommand,
  windowsCmdLaunch,
  withDiskFilenames,
} from "./plan.mjs";
import { probeToolchain } from "./probe.mjs";
import { ensureJdk, ensureSdk } from "./fetch.mjs";

/**
 * @typedef {import("./plan.mjs").Pins} Pins
 * @typedef {import("./plan.mjs").NativeFixture} NativeFixture
 * @typedef {import("node:child_process").SpawnSyncOptions} SpawnSyncOptions
 */

/**
 * @typedef {object} FileSnapshot
 * @property {string} file
 * @property {boolean} existed
 * @property {Buffer | null} bytes
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot =
  process.env["BUILD_APK_ROOT"] || path.resolve(here, "..", "..");

/**
 * @param {string} message
 * @returns {never}
 */
export function fail(message) {
  console.error(message);
  process.exit(1);
}

/**
 * @param {string} command
 * @param {string[]} args
 * @param {SpawnSyncOptions} options
 */
export function run(command, args, options) {
  const batch = process.platform === "win32" && /\.(bat|cmd)$/i.test(command);
  const launch = batch
    ? windowsCmdLaunch(windowsBatchCommand(command, args))
    : null;
  const result = launch
    ? spawnSync(launch.file, launch.args, {
        ...options,
        windowsVerbatimArguments: launch.windowsVerbatimArguments,
      })
    : spawnSync(command, args, options);
  if (result.error) fail(result.error.message);
  if (result.status !== 0) {
    fail(`${path.basename(command)} exited with status ${result.status}.`);
  }
}

/**
 * @param {string | null | undefined} jdkHome
 * @param {string | null | undefined} sdkRoot
 * @returns {NodeJS.ProcessEnv}
 */
export function toolEnv(jdkHome, sdkRoot) {
  const nodeDir = path.dirname(process.execPath);
  const parts = [nodeDir];
  if (jdkHome) parts.push(path.join(jdkHome, "bin"));
  if (sdkRoot) {
    parts.push(path.join(sdkRoot, "platform-tools"));
    parts.push(path.join(sdkRoot, "cmdline-tools", "latest", "bin"));
  }
  if (process.env["PATH"]) parts.push(process.env["PATH"]);
  const env = /** @type {NodeJS.ProcessEnv} */ ({
    ...process.env,
    PATH: parts.join(path.delimiter),
  });
  if (jdkHome) env["JAVA_HOME"] = jdkHome;
  if (sdkRoot) {
    env["ANDROID_HOME"] = sdkRoot;
    env["ANDROID_SDK_ROOT"] = sdkRoot;
  }
  return env;
}

/**
 * @param {string[]} files
 * @returns {FileSnapshot[]}
 */
export function snapshotFiles(files) {
  return files.map((file) => {
    if (!fs.existsSync(file)) return { file, existed: false, bytes: null };
    return { file, existed: true, bytes: fs.readFileSync(file) };
  });
}

/**
 * @param {FileSnapshot[]} snapshots
 */
export function restoreFiles(snapshots) {
  for (const item of snapshots) {
    if (!item.existed) {
      fs.rmSync(item.file, { force: true });
      continue;
    }
    fs.writeFileSync(item.file, /** @type {Buffer} */ (item.bytes));
  }
}

/**
 * @param {string} dir
 * @param {(file: string) => void} visit
 */
export function walkAndroid(dir, visit) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "build" || entry.name === ".gradle") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkAndroid(full, visit);
    else visit(full);
  }
}

const SKIP_SYNC_DIRS = new Set([
  "node_modules",
  "android",
  "ios",
  "dist",
  ".toolchain",
  ".git",
  ".expo",
  ".cxx",
]);
const BUILD_MARKER = ".fitness-app-build";
const SYNC_MANIFEST = ".fitness-app-sync.json";

/**
 * @param {string} file
 * @returns {number | null}
 */
function mtimeMs(file) {
  return fs.existsSync(file) ? fs.statSync(file).mtimeMs : null;
}

/**
 * @param {string} checkout
 * @param {string} buildRoot
 */
export function syncBuildTree(checkout, buildRoot) {
  /** @type {string[]} */
  const files = [];
  /** @param {string} dir */
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP_SYNC_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) files.push(path.relative(checkout, full));
    }
  }
  walk(checkout);
  const manifestPath = path.join(buildRoot, SYNC_MANIFEST);
  const previous = /** @type {string[]} */ (
    fs.existsSync(manifestPath)
      ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
      : []
  );
  const next = new Set(files);
  for (const rel of previous) {
    if (!next.has(rel)) fs.rmSync(path.join(buildRoot, rel), { force: true });
  }
  for (const rel of files) {
    const src = path.join(checkout, rel);
    const dest = path.join(buildRoot, rel);
    const stat = fs.statSync(src);
    if (fs.existsSync(dest)) {
      const current = fs.statSync(dest);
      if (
        current.size === stat.size &&
        Math.abs(current.mtimeMs - stat.mtimeMs) < 1 &&
        fs.readFileSync(dest).equals(fs.readFileSync(src))
      )
        continue;
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    fs.utimesSync(dest, stat.atime, stat.mtime);
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(files)}\n`);
}

/**
 * @param {string} dir
 * @param {string} checkout
 * @returns {"missing" | "ours" | "other"}
 */
export function inspectBuildRoot(dir, checkout) {
  if (!fs.existsSync(dir)) return "missing";
  const marker = path.join(dir, BUILD_MARKER);
  if (!fs.existsSync(marker)) return "other";
  const recorded = fs.readFileSync(marker, "utf8").trim();
  return path.win32.normalize(recorded).toLowerCase() ===
    path.win32.normalize(checkout).toLowerCase()
    ? "ours"
    : "other";
}

/**
 * @param {string} packageDir
 * @returns {string[]}
 */
export function cppFiles(packageDir) {
  /** @type {string[]} */
  const found = [];
  const skipped = new Set([
    "node_modules",
    "build",
    ".cxx",
    "lib",
    "example",
    "examples",
    "__tests__",
    "test",
    "tests",
    "docs",
  ]);
  /** @param {string} dir */
  function walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skipped.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && /\.(cpp|cc|cxx)$/.test(entry.name)) {
        found.push(path.relative(packageDir, full));
      }
    }
  }
  walk(packageDir);
  return found;
}

/**
 * @param {string} buildRoot
 * @returns {NativeFixture[]}
 */
export function diskNativeFixtures(buildRoot) {
  /** @type {Record<string, string[]>} */
  const filesByPackage = {};
  for (const fixture of nativeFixtures()) {
    const packageDir = path.join(
      buildRoot,
      "node_modules",
      fixture.packageName,
    );
    if (!fs.existsSync(packageDir)) continue;
    filesByPackage[fixture.packageName] = cppFiles(packageDir);
  }
  return withDiskFilenames(nativeFixtures(), filesByPackage);
}

/**
 * @param {string} root
 */
export function readDeclaredNdk(root) {
  /** @type {{ text: string }[]} */
  const androidFiles = [];
  walkAndroid(path.join(root, "android"), (file) => {
    const base = path.basename(file);
    if (
      base.endsWith(".gradle") ||
      base.endsWith(".gradle.kts") ||
      base === "gradle.properties"
    ) {
      androidFiles.push({ text: fs.readFileSync(file, "utf8") });
    }
  });
  const catalogPath = path.join(
    root,
    "node_modules",
    "react-native",
    "gradle",
    "libs.versions.toml",
  );
  const versionCatalog = fs.existsSync(catalogPath)
    ? fs.readFileSync(catalogPath, "utf8")
    : "";
  return declaredNdkVersion({ androidFiles, versionCatalog });
}

/**
 * @param {string} checkout
 * @param {string} abi
 * @param {number} objectPathMax
 * @returns {string}
 */
export function chooseBuildRoot(checkout, abi, objectPathMax) {
  if (process.platform !== "win32") return checkout;
  const fitting = fittingNativeRoots({ checkout, abi, objectPathMax });
  if (fitting.length === 0) {
    const report = nativeBuildReport(checkout, abi, objectPathMax);
    fail(
      `Ninja cannot create the native object for ${report.longest.id} (${report.longest.depLength} characters).`,
    );
  }
  const claimed = claimBuildRoot(checkout, fitting, (dir) =>
    inspectBuildRoot(dir, checkout),
  );
  if (!claimed)
    fail("Every short build directory on this drive is already in use.");
  if (
    path.win32.normalize(claimed).toLowerCase() ===
    path.win32.normalize(checkout).toLowerCase()
  ) {
    return checkout;
  }
  console.log(`The checkout is too long for Ninja. Building in ${claimed}.`);
  if (!fs.existsSync(claimed)) fs.mkdirSync(claimed, { recursive: true });
  fs.writeFileSync(
    path.join(claimed, BUILD_MARKER),
    `${path.resolve(checkout)}\n`,
  );
  syncBuildTree(checkout, claimed);
  return claimed;
}

/**
 * @param {Pins} pins
 */
export function requireBuildInputs(pins) {
  const nodeVersion = process.env["BUILD_APK_NODE"] || process.versions.node;
  if (!nodeMeetsMinimum(nodeVersion, pins.nodeMajorMin)) {
    fail(`Node ${nodeVersion} is below ${pins.nodeMajorMin}.`);
  }
  const abiPlan = planAbi(process.argv.slice(2), pins);
  if (!abiPlan.ok) fail(abiPlan.message);
  return abiPlan;
}

/**
 * @param {string} buildRoot
 */
export function npmSnapshot(buildRoot) {
  return {
    nodeModulesMtimeMs: mtimeMs(path.join(buildRoot, "node_modules")),
    lockfileMtimeMs: mtimeMs(path.join(buildRoot, "package-lock.json")),
    expoCliPresent: fs.existsSync(
      path.join(buildRoot, "node_modules", "expo", "bin", "cli"),
    ),
  };
}

/**
 * @param {string} buildRoot
 * @param {NodeJS.ProcessEnv} env
 * @param {{ npm: { run: boolean, reason: string | null } }} plan
 */
export function runNpmCi(buildRoot, env, plan) {
  if (!plan.npm.run) {
    console.log("Skipping npm ci. node_modules is current.");
    return;
  }
  console.log(`Running npm ci because ${plan.npm.reason}.`);
  const npm = path.join(
    path.dirname(process.execPath),
    process.platform === "win32" ? "npm.cmd" : "npm",
  );
  run(npm, ["ci"], { cwd: buildRoot, env, stdio: "inherit" });
}

/**
 * @param {string} buildRoot
 * @param {string} abi
 * @param {Pins} pins
 */
export function requireNativeFit(buildRoot, abi, pins) {
  const diskReport = nativeBuildReport(
    buildRoot,
    abi,
    pins.android.cmakeObjectPathMax,
    diskNativeFixtures(buildRoot),
  );
  if (process.platform === "win32" && !diskReport.fits) {
    fail(
      `Ninja cannot create the native object for ${diskReport.longest.id} (${diskReport.longest.depLength} characters).`,
    );
  }
}

/**
 * @param {string} buildRoot
 * @param {NodeJS.ProcessEnv} env
 */
export function prebuildAndroid(buildRoot, env) {
  const expoCli = path.join(buildRoot, "node_modules", "expo", "bin", "cli");
  if (!fs.existsSync(expoCli)) {
    fail("expo is not installed. npm ci did not create node_modules/expo.");
  }
  const preserved = snapshotFiles([
    path.join(buildRoot, "package.json"),
    path.join(buildRoot, "package-lock.json"),
  ]);
  run(
    process.execPath,
    [expoCli, "prebuild", "--platform", "android", "--clean", "--no-install"],
    {
      cwd: buildRoot,
      env: { ...env, CI: "1", EXPO_NO_TELEMETRY: "1" },
      stdio: "inherit",
    },
  );
  restoreFiles(preserved);
}

/**
 * @param {string} buildRoot
 * @returns {string}
 */
export function gradleBinary(buildRoot) {
  return path.join(
    buildRoot,
    "android",
    process.platform === "win32" ? "gradlew.bat" : "gradlew",
  );
}

/**
 * @param {string} buildRoot
 * @param {string} checkout
 * @param {Pins} pins
 */
export function copyReleaseApk(buildRoot, checkout, pins) {
  const releaseDir = path.join(
    buildRoot,
    "android",
    "app",
    "build",
    "outputs",
    "apk",
    "release",
  );
  if (!fs.existsSync(releaseDir)) fail(`Gradle did not write ${releaseDir}.`);
  const chosen = chooseReleaseApk(fs.readdirSync(releaseDir));
  if (!chosen) fail(`No single release APK was found in ${releaseDir}.`);
  const dest = path.join(checkout, pins.apkRelativePath);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(releaseDir, chosen), dest);
  console.log(`Wrote ${dest}.`);
}

export async function main() {
  const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));
  const abiPlan = requireBuildInputs(pins);
  const checkout = repoRoot;
  const buildRoot = chooseBuildRoot(
    checkout,
    abiPlan.abi,
    pins.android.cmakeObjectPathMax,
  );
  console.log(`Building a release APK for ${abiPlan.abi}.`);
  console.log(`The APK will be copied to ${pins.apkRelativePath}.`);

  let snapshot = probeToolchain(checkout, pins, null);
  snapshot.npm = npmSnapshot(buildRoot);
  let plan = planToolchain(snapshot, pins);
  if (plan.npm.error) fail(plan.npm.error);

  const jdkHome = await ensureJdk(checkout, pins, plan.jdk, snapshot);
  const env = toolEnv(jdkHome, null);
  runNpmCi(buildRoot, env, plan);
  requireNativeFit(buildRoot, abiPlan.abi, pins);
  prebuildAndroid(buildRoot, env);

  const declared = readDeclaredNdk(buildRoot);
  if (declared.error) fail(declared.error);
  snapshot = probeToolchain(checkout, pins, declared.version);
  plan = planToolchain(snapshot, pins);
  const sdkRoot = await ensureSdk(checkout, pins, plan.sdk, snapshot, jdkHome);
  fs.writeFileSync(
    path.join(buildRoot, "android", "local.properties"),
    localPropertiesText(sdkRoot),
  );

  run(gradleBinary(buildRoot), gradleReleaseArgs(abiPlan.abi, pins.android), {
    cwd: path.join(buildRoot, "android"),
    env: toolEnv(jdkHome, sdkRoot),
    stdio: "inherit",
  });
  copyReleaseApk(buildRoot, checkout, pins);
}

const calledDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (calledDirectly) {
  main().catch((error) => {
    const message =
      error && typeof error === "object" && "message" in error
        ? error.message
        : error;
    console.error(message);
    process.exit(1);
  });
}
