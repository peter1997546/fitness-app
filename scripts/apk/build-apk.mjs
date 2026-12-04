import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  chooseReleaseApk,
  declaredNdkVersion,
  gradleReleaseArgs,
  loadPins,
  localPropertiesText,
  nodeMeetsMinimum,
  planAbi,
  planToolchain,
  windowsBatchCommand,
  windowsCmdLaunch,
} from "./plan.mjs";
import { probeToolchain } from "./probe.mjs";
import { ensureJdk, ensureSdk } from "./fetch.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(command, args, options) {
  const batch = process.platform === "win32" && /\.(bat|cmd)$/i.test(command);
  const launch = batch ? windowsCmdLaunch(windowsBatchCommand(command, args)) : null;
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

function toolEnv(jdkHome, sdkRoot) {
  const nodeDir = path.dirname(process.execPath);
  const parts = [nodeDir];
  if (jdkHome) parts.push(path.join(jdkHome, "bin"));
  if (sdkRoot) {
    parts.push(path.join(sdkRoot, "platform-tools"));
    parts.push(path.join(sdkRoot, "cmdline-tools", "latest", "bin"));
  }
  if (process.env.PATH) parts.push(process.env.PATH);
  const env = { ...process.env, PATH: parts.join(path.delimiter) };
  if (jdkHome) env.JAVA_HOME = jdkHome;
  if (sdkRoot) {
    env.ANDROID_HOME = sdkRoot;
    env.ANDROID_SDK_ROOT = sdkRoot;
  }
  return env;
}

export function snapshotFiles(files) {
  return files.map((file) => {
    if (!fs.existsSync(file)) return { file, existed: false, bytes: null };
    return { file, existed: true, bytes: fs.readFileSync(file) };
  });
}

export function restoreFiles(snapshots) {
  for (const item of snapshots) {
    if (!item.existed) {
      fs.rmSync(item.file, { force: true });
      continue;
    }
    fs.writeFileSync(item.file, item.bytes);
  }
}

function walkAndroid(dir, visit) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "build" || entry.name === ".gradle") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkAndroid(full, visit);
    else visit(full);
  }
}

function readDeclaredNdk() {
  const androidFiles = [];
  walkAndroid(path.join(repoRoot, "android"), (file) => {
    const base = path.basename(file);
    if (base.endsWith(".gradle") || base.endsWith(".gradle.kts") || base === "gradle.properties") {
      androidFiles.push({ text: fs.readFileSync(file, "utf8") });
    }
  });
  const catalogPath = path.join(
    repoRoot,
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

async function main() {
  const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));
  if (!nodeMeetsMinimum(process.versions.node, pins.nodeMajorMin)) {
    fail(`Node ${process.versions.node} is below ${pins.nodeMajorMin}.`);
  }
  const abiPlan = planAbi(process.argv.slice(2), pins);
  if (!abiPlan.ok) fail(abiPlan.message);
  console.log(`Building a release APK for ${abiPlan.abi}.`);
  console.log(`The APK will be copied to ${pins.apkRelativePath}.`);

  let snapshot = probeToolchain(repoRoot, pins, null);
  let plan = planToolchain(snapshot, pins);
  if (plan.npm.error) fail(plan.npm.error);
  if (plan.sdk.error) fail(plan.sdk.error);

  const jdkHome = await ensureJdk(repoRoot, pins, plan.jdk, snapshot);
  const env = toolEnv(jdkHome, null);
  if (plan.npm.run) {
    console.log(`Running npm ci because ${plan.npm.reason}.`);
    const npm = path.join(
      path.dirname(process.execPath),
      process.platform === "win32" ? "npm.cmd" : "npm",
    );
    run(npm, ["ci"], { cwd: repoRoot, env, stdio: "inherit" });
  } else {
    console.log("Skipping npm ci. node_modules is current.");
  }

  const expoCli = path.join(repoRoot, "node_modules", "expo", "bin", "cli");
  if (!fs.existsSync(expoCli)) fail("expo is not installed. npm ci did not create node_modules/expo.");
  const preserved = snapshotFiles([
    path.join(repoRoot, "package.json"),
    path.join(repoRoot, "package-lock.json"),
  ]);
  run(process.execPath, [expoCli, "prebuild", "--platform", "android", "--clean", "--no-install"], {
    cwd: repoRoot,
    env: { ...env, CI: "1", EXPO_NO_TELEMETRY: "1" },
    stdio: "inherit",
  });
  restoreFiles(preserved);

  const declared = readDeclaredNdk();
  if (declared.error) fail(declared.error);
  snapshot = probeToolchain(repoRoot, pins, declared.version);
  plan = planToolchain(snapshot, pins);
  if (plan.sdk.error) fail(plan.sdk.error);
  const sdkRoot = await ensureSdk(repoRoot, pins, plan.sdk, snapshot, jdkHome);
  const propertiesPath = path.join(repoRoot, "android", "local.properties");
  fs.writeFileSync(propertiesPath, localPropertiesText(sdkRoot));

  const gradleEnv = toolEnv(jdkHome, sdkRoot);
  const gradlew = path.join(
    repoRoot,
    "android",
    process.platform === "win32" ? "gradlew.bat" : "gradlew",
  );
  run(gradlew, gradleReleaseArgs(abiPlan.abi), {
    cwd: path.join(repoRoot, "android"),
    env: gradleEnv,
    stdio: "inherit",
  });

  const releaseDir = path.join(repoRoot, "android", "app", "build", "outputs", "apk", "release");
  if (!fs.existsSync(releaseDir)) fail(`Gradle did not write ${releaseDir}.`);
  const chosen = chooseReleaseApk(fs.readdirSync(releaseDir));
  if (!chosen) fail(`No single release APK was found in ${releaseDir}.`);
  const dest = path.join(repoRoot, pins.apkRelativePath);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(path.join(releaseDir, chosen), dest);
  console.log(`Wrote ${dest}.`);
}

const calledDirectly = process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (calledDirectly) {
  main().catch((error) => {
    console.error(error && error.message ? error.message : error);
    process.exit(1);
  });
}
