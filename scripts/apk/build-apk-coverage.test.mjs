import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  chooseBuildRoot,
  copyReleaseApk,
  cppFiles,
  diskNativeFixtures,
  gradleBinary,
  inspectBuildRoot,
  npmSnapshot,
  readDeclaredNdk,
  requireNativeFit,
  restoreFiles,
  run,
  runNpmCi,
  snapshotFiles,
  syncBuildTree,
  toolEnv,
  walkAndroid,
} from "./build-apk.mjs";
import { loadPins, nativeFixtures } from "./plan.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");
const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));

test("build-apk helpers inspect trees, env, and release outputs", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-build-cov-"));
  try {
    /** @type {string[]} */
    const missing = [];
    walkAndroid(path.join(root, "no-android"), (file) => missing.push(file));
    assert.deepEqual(missing, []);

    const android = path.join(root, "android");
    fs.mkdirSync(path.join(android, "app"), { recursive: true });
    fs.mkdirSync(path.join(android, "build"), { recursive: true });
    fs.mkdirSync(path.join(android, ".gradle"), { recursive: true });
    fs.writeFileSync(
      path.join(android, "app", "build.gradle"),
      "ndkVersion '27.1.12297006'\n",
    );
    fs.writeFileSync(path.join(android, "build", "skip.gradle"), "skip\n");
    /** @type {string[]} */
    const seen = [];
    walkAndroid(android, (file) => seen.push(path.basename(file)));
    assert.deepEqual(seen, ["build.gradle"]);

    assert.equal(inspectBuildRoot(path.join(root, "missing"), root), "missing");
    const ours = path.join(root, "ours");
    fs.mkdirSync(ours);
    fs.writeFileSync(path.join(ours, ".fitness-app-build"), `${root}\n`);
    assert.equal(inspectBuildRoot(ours, root), "ours");
    const other = path.join(root, "other");
    fs.mkdirSync(other);
    assert.equal(inspectBuildRoot(other, root), "other");
    fs.writeFileSync(path.join(other, ".fitness-app-build"), "/elsewhere\n");
    assert.equal(inspectBuildRoot(other, root), "other");

    const pkg = path.join(root, "pkg");
    fs.mkdirSync(path.join(pkg, "src"), { recursive: true });
    fs.mkdirSync(path.join(pkg, "test"), { recursive: true });
    fs.writeFileSync(path.join(pkg, "src", "long-native-name.cpp"), "");
    fs.writeFileSync(path.join(pkg, "src", "readme.txt"), "");
    fs.writeFileSync(path.join(pkg, "test", "skip.cpp"), "");
    assert.deepEqual(cppFiles(path.join(root, "no-pkg")), []);
    assert.deepEqual(cppFiles(pkg), ["src/long-native-name.cpp"]);

    const fixture = nativeFixtures()[0];
    assert.ok(fixture);
    const packageDir = path.join(root, "node_modules", fixture.packageName);
    fs.mkdirSync(path.join(packageDir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(packageDir, "src", "a-very-long-native-filename.cpp"),
      "",
    );
    assert.equal(diskNativeFixtures(root).length, nativeFixtures().length);

    fs.mkdirSync(path.join(root, "android"), { recursive: true });
    const declared = readDeclaredNdk(root);
    assert.equal(
      typeof declared.version === "string" || declared.version === null,
      true,
    );

    assert.equal(chooseBuildRoot(root, pins.abiDefault, 250), root);
    const env = toolEnv("/jdk", "/sdk");
    assert.equal(env["JAVA_HOME"], "/jdk");
    assert.equal(env["ANDROID_HOME"], "/sdk");
    const bare = toolEnv(null, null);
    assert.equal(bare["JAVA_HOME"], process.env["JAVA_HOME"]);
    assert.equal(bare["ANDROID_HOME"], process.env["ANDROID_HOME"]);

    runNpmCi(root, process.env, { npm: { run: false, reason: null } });
    requireNativeFit(root, pins.abiDefault, pins);
    assert.match(gradleBinary(root), /gradlew/);

    const releaseDir = path.join(
      root,
      "android",
      "app",
      "build",
      "outputs",
      "apk",
      "release",
    );
    fs.mkdirSync(releaseDir, { recursive: true });
    fs.writeFileSync(path.join(releaseDir, "app-release.apk"), "apk");
    const checkout = path.join(root, "checkout");
    fs.mkdirSync(checkout);
    copyReleaseApk(root, checkout, pins);
    assert.equal(
      fs.existsSync(path.join(checkout, pins.apkRelativePath)),
      true,
    );

    const snapFile = path.join(root, "keep.txt");
    fs.writeFileSync(snapFile, "keep");
    const missingSnap = path.join(root, "gone.txt");
    const snapshots = snapshotFiles([snapFile, missingSnap]);
    fs.writeFileSync(snapFile, "changed");
    fs.writeFileSync(missingSnap, "new");
    restoreFiles(snapshots);
    assert.equal(fs.readFileSync(snapFile, "utf8"), "keep");
    assert.equal(fs.existsSync(missingSnap), false);

    const syncSrc = path.join(root, "sync-src");
    const syncDest = path.join(root, "sync-dest");
    fs.mkdirSync(path.join(syncSrc, "src"), { recursive: true });
    fs.mkdirSync(path.join(syncSrc, "node_modules"), { recursive: true });
    fs.writeFileSync(path.join(syncSrc, "src", "a.ts"), "a");
    fs.writeFileSync(path.join(syncSrc, "node_modules", "skip.js"), "skip");
    fs.mkdirSync(syncDest, { recursive: true });
    fs.writeFileSync(path.join(syncDest, "old.txt"), "old");
    fs.writeFileSync(
      path.join(syncDest, ".fitness-app-sync.json"),
      `${JSON.stringify(["old.txt"])}\n`,
    );
    syncBuildTree(syncSrc, syncDest);
    assert.equal(
      fs.readFileSync(path.join(syncDest, "src", "a.ts"), "utf8"),
      "a",
    );
    assert.equal(fs.existsSync(path.join(syncDest, "old.txt")), false);
    syncBuildTree(syncSrc, syncDest);
    fs.writeFileSync(path.join(syncSrc, "src", "a.ts"), "b");
    syncBuildTree(syncSrc, syncDest);
    assert.equal(
      fs.readFileSync(path.join(syncDest, "src", "a.ts"), "utf8"),
      "b",
    );

    const npmRoot = path.join(root, "npm-root");
    fs.mkdirSync(npmRoot);
    const snap = npmSnapshot(npmRoot);
    assert.equal(snap.nodeModulesMtimeMs, null);
    assert.equal(snap.expoCliPresent, false);
    run(process.execPath, ["-e", "process.exit(0)"], { stdio: "ignore" });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("build-apk CLI rejects an unknown ABI", () => {
  const result = spawnSync(
    process.execPath,
    [path.join(here, "build-apk.mjs"), "--abi", "not-an-abi"],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, /ABI|abi|not-an-abi/i);
});
