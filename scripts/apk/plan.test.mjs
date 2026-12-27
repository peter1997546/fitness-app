import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import {
  assertSafeGitCommands,
  chooseReleaseApk,
  chooseSdk,
  claimBuildRoot,
  declaredNdkVersion,
  emittedNativeObject,
  fittingNativeRoots,
  gitFetchArgs,
  gradleReleaseArgs,
  loadPins,
  localPropertiesText,
  missingTools,
  nativeBuildReport,
  nativeFixtures,
  nativeObjectPaths,
  ndkVersionInCatalog,
  nodeMeetsMinimum,
  packagesFromInventory,
  parseAheadBehind,
  parseJdkMajor,
  parseNodeVersion,
  planAbi,
  planGitUpdate,
  planNpmCi,
  planToolchain,
  quoteCmd,
  requiredSdkPackages,
  windowsBatchCommand,
  windowsCmdLaunch,
  withDiskFilenames,
  shouldFetchBeforeUpdate,
  sdkmanagerInvocation,
} from "./plan.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");
const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));
const alias = pins.android.platformAlias;

/**
 * @typedef {import("./plan.mjs").SdkRoot} SdkRoot
 * @typedef {import("./plan.mjs").ToolchainSnapshot} ToolchainSnapshot
 * @typedef {import("./plan.mjs").GitRepoFacts} GitRepoFacts
 */

/**
 * @param {Partial<SdkRoot>} [overrides]
 * @returns {SdkRoot}
 */
function root(overrides) {
  return {
    id: "toolchain",
    packages: [],
    writable: true,
    hasCmdlineTools: false,
    hasPlatformAlias: false,
    ...overrides,
  };
}

/**
 * @param {string | null} ndkVersion
 */
function readyPackages(ndkVersion) {
  return requiredSdkPackages(pins.android, ndkVersion);
}

/**
 * @param {Partial<ToolchainSnapshot>} [overrides]
 * @returns {ToolchainSnapshot}
 */
function snapshot(overrides) {
  return {
    node: { system: null, bundled: null },
    jdk: { system: null, bundled: null },
    sdkRoots: [root()],
    ndkVersion: null,
    npm: {
      nodeModulesMtimeMs: null,
      lockfileMtimeMs: 10,
      expoCliPresent: false,
    },
    ...overrides,
  };
}

/**
 * @param {Partial<GitRepoFacts>} [overrides]
 * @returns {GitRepoFacts}
 */
function gitFacts(overrides) {
  return {
    isRepo: true,
    detached: false,
    head: "main",
    branch: "main",
    upstream: "origin/main",
    ahead: 0,
    behind: 0,
    dirtyPorcelain: "",
    ...overrides,
  };
}

test("pins name the APK path, the default ABI, and platforms;android-37.0", () => {
  assert.equal(pins.apkRelativePath, "dist/fitness-app.apk");
  assert.equal(pins.abiDefault, "arm64-v8a");
  assert.equal(pins.android.platform, "platforms;android-37.0");
  assert.equal(pins.nodeMajorMin, 22);
  assert.equal(pins.jdkMajor, 17);
  assert.equal(pins.toolchainDir, ".toolchain");
  assert.equal(pins.android.cmakeObjectPathMax, 250);
});

test("loadPins rejects the unversioned android-37 package id", () => {
  const broken = structuredClone(pins);
  broken.android.platform = "platforms;android-37";
  assert.throws(() => loadPins(broken), /platforms;android-37\.0/);
});

test("loadPins rejects missing keys, a matching alias, a short object path, and a default ABI outside the choices", () => {
  assert.throws(() => loadPins({}), /missing nodeMajorMin/);
  assert.equal(loadPins(JSON.stringify(pins)).jdkMajor, 17);
  assert.throws(() => loadPins(null), /missing nodeMajorMin/);
  const alias = structuredClone(pins);
  alias.android.platformAlias.target = alias.android.platformAlias.name;
  assert.throws(() => loadPins(alias), /different directory/);
  const shortPath = structuredClone(pins);
  shortPath.android.cmakeObjectPathMax = 64;
  assert.throws(() => loadPins(shortPath), /at least 128/);
  const abi = structuredClone(pins);
  abi.abiDefault = "not-an-abi";
  assert.throws(() => loadPins(abi), /default ABI/);
  assert.throws(
    () => gradleReleaseArgs("arm64-v8a", null),
    /cmakeObjectPathMax/,
  );
  assert.throws(() => assertSafeGitCommands("merge"), /must be a list/);
  assert.throws(
    () => assertSafeGitCommands([["merge", "--ff-only", "reset"]]),
    /Refusing git command/,
  );
});

test("node 22 and newer is enough, and node 21 is not", () => {
  assert.equal(nodeMeetsMinimum("v22.0.0", 22), true);
  assert.equal(nodeMeetsMinimum("22.23.5", 22), true);
  assert.equal(nodeMeetsMinimum("v24.3.0", 22), true);
  assert.equal(nodeMeetsMinimum("v21.7.3", 22), false);
  assert.equal(parseNodeVersion("not-node"), null);
});

test("JDK major comes from the java version string", () => {
  assert.equal(parseJdkMajor('openjdk version "17.0.21" 2026-10-20'), 17);
  assert.equal(parseJdkMajor('java version "1.8.0_402"'), 8);
  assert.equal(parseJdkMajor('java version "21.0.1" 2023-10-17 LTS'), 21);
  assert.equal(parseJdkMajor('JAVA_VERSION="17.0.21"'), 17);
  assert.equal(parseJdkMajor(""), null);
});

test("the default ABI is arm64-v8a and one override is accepted", () => {
  assert.equal(planAbi([], pins).abi, "arm64-v8a");
  assert.deepEqual(gradleReleaseArgs(planAbi([], pins).abi, pins.android), [
    "assembleRelease",
    "-PreactNativeArchitectures=arm64-v8a",
    "-Pexpo.android.cmakeObjectPathMax=250",
  ]);
  for (const abi of ["armeabi-v7a", "x86", "x86_64"]) {
    const plan = planAbi([abi], pins);
    assert.equal(plan.ok, true);
    assert.equal(plan.abi, abi);
    assert.deepEqual(gradleReleaseArgs(abi, pins.android), [
      "assembleRelease",
      `-PreactNativeArchitectures=${abi}`,
      "-Pexpo.android.cmakeObjectPathMax=250",
    ]);
  }
});

test("an unknown ABI is rejected and names the default", () => {
  const plan = planAbi(["armeabi"], pins);
  assert.equal(plan.ok, false);
  assert.match(plan.message ?? "", /arm64-v8a/);
  assert.equal(planAbi(["arm64-v8a", "x86"], pins).ok, false);
});

test("npm ci runs when node_modules is missing or older than the lockfile", () => {
  assert.equal(
    planNpmCi({ nodeModulesMtimeMs: null, lockfileMtimeMs: 5 }).run,
    true,
  );
  assert.match(
    planNpmCi({ nodeModulesMtimeMs: null, lockfileMtimeMs: 5 }).reason ?? "",
    /missing/,
  );
  assert.equal(
    planNpmCi({
      nodeModulesMtimeMs: 4,
      lockfileMtimeMs: 5,
      expoCliPresent: true,
    }).run,
    true,
  );
  assert.match(
    planNpmCi({
      nodeModulesMtimeMs: 4,
      lockfileMtimeMs: 5,
      expoCliPresent: true,
    }).reason ?? "",
    /older than package-lock.json/,
  );
  assert.equal(
    planNpmCi({
      nodeModulesMtimeMs: 5,
      lockfileMtimeMs: 5,
      expoCliPresent: true,
    }).run,
    false,
  );
  assert.equal(
    planNpmCi({
      nodeModulesMtimeMs: 9,
      lockfileMtimeMs: 5,
      expoCliPresent: true,
    }).run,
    false,
  );
  assert.match(
    planNpmCi({ nodeModulesMtimeMs: 1, lockfileMtimeMs: null }).error ?? "",
    /package-lock.json/,
  );
});

test("npm ci runs when node_modules is current but expo is missing", () => {
  const plan = planNpmCi({
    nodeModulesMtimeMs: 9,
    lockfileMtimeMs: 5,
    expoCliPresent: false,
  });
  assert.equal(plan.run, true);
  assert.match(plan.reason ?? "", /expo/);
});

test("a fast-forward is the only git mutation, and a dirty or diverged tree stops", () => {
  const cleanBehind = planGitUpdate(gitFacts({ behind: 3 }));
  assert.equal(cleanBehind.mayPull, true);
  assert.deepEqual(cleanBehind.commands, [
    ["merge", "--ff-only", "@{upstream}"],
  ]);
  assert.equal(shouldFetchBeforeUpdate(cleanBehind), true);
  assertSafeGitCommands(cleanBehind.commands);
  assert.match(cleanBehind.message, /Behind 3/);

  const dirty = planGitUpdate(
    gitFacts({ dirtyPorcelain: " M README.md\n?? notes.txt\n", behind: 2 }),
  );
  assert.equal(dirty.mayPull, false);
  assert.deepEqual(dirty.commands, []);
  assert.equal(shouldFetchBeforeUpdate(dirty), false);
  assert.match(dirty.message, / M README.md/);
  assert.match(dirty.message, /\?\? notes.txt/);

  const diverged = planGitUpdate(gitFacts({ ahead: 2, behind: 1 }));
  assert.equal(diverged.action, "stop");
  assert.match(diverged.message, /ahead 2, behind 1/);
  assert.match(diverged.message, /origin\/main/);
  assert.equal(shouldFetchBeforeUpdate(diverged), false);

  const both = planGitUpdate(
    gitFacts({
      dirtyPorcelain: " M src/app/index.tsx",
      ahead: 1,
      behind: 4,
    }),
  );
  assert.match(both.message, /src\/app\/index.tsx/);
  assert.match(both.message, /ahead 1, behind 4/);
  assert.deepEqual(both.commands, []);
});

test("a current branch, a branch with only local commits, and a missing upstream do not merge", () => {
  const current = planGitUpdate(gitFacts({}));
  assert.equal(current.action, "up-to-date");
  assert.deepEqual(current.commands, []);
  assert.match(current.message, /up to date with origin\/main/);
  assert.equal(shouldFetchBeforeUpdate(current), true);

  const ahead = planGitUpdate(gitFacts({ ahead: 2, behind: 0 }));
  assert.equal(ahead.mayPull, false);
  assert.match(ahead.message, /ahead of origin\/main by 2/);
  assert.deepEqual(ahead.commands, []);

  const noUpstream = planGitUpdate(
    gitFacts({ upstream: null, ahead: null, behind: null }),
  );
  assert.match(noUpstream.message, /main has no upstream/);
  assert.equal(shouldFetchBeforeUpdate(noUpstream), false);

  const detached = planGitUpdate(
    gitFacts({
      detached: true,
      branch: null,
      head: "abc1234",
      upstream: null,
      ahead: null,
      behind: null,
    }),
  );
  assert.match(detached.message, /detached HEAD at abc1234/);

  const missingRepo = planGitUpdate({
    isRepo: false,
    detail: "fatal: not a git repository",
  });
  assert.match(missingRepo.message, /not a git repository/);
  assert.deepEqual(missingRepo.commands, []);
});

test("git update commands cannot reset, clean, or discard", () => {
  assert.throws(() => assertSafeGitCommands([["reset", "--hard"]]), /Refusing/);
  assert.throws(() => assertSafeGitCommands([["clean", "-fd"]]), /Refusing/);
  assert.throws(
    () => assertSafeGitCommands([["checkout", "--", "."]]),
    /Refusing/,
  );
  assert.throws(
    () => assertSafeGitCommands([["merge", "origin/main"]]),
    /Refusing/,
  );
  assert.deepEqual(gitFetchArgs("origin/main"), ["fetch", "origin"]);
  assert.deepEqual(gitFetchArgs(null), ["fetch"]);
  assert.deepEqual(parseAheadBehind("2\t5"), { ahead: 2, behind: 5 });
});

test("a fresh machine downloads node, JDK 17, and the SDK packages, without an NDK yet", () => {
  const plan = planToolchain(snapshot(), pins);
  assert.deepEqual(missingTools(plan), [
    "node",
    "jdk",
    "cmdline-tools",
    "platforms;android-37.0",
    "build-tools;37.0.0",
    "platform-tools",
    "cmake;3.22.1",
  ]);
  assert.equal(plan.sdk.rootId, "toolchain");
  assert.equal(plan.sdk.install.includes("platforms;android-37"), false);
  assert.equal(plan.npm.run, true);
});

test("a second run with valid tools downloads nothing", () => {
  const ndk = "27.1.12297006";
  const plan = planToolchain(
    snapshot({
      node: { system: { version: "22.14.0" }, bundled: { version: "22.23.5" } },
      jdk: { system: { major: 17 }, bundled: { major: 17 } },
      ndkVersion: ndk,
      npm: {
        nodeModulesMtimeMs: 50,
        lockfileMtimeMs: 40,
        expoCliPresent: true,
      },
      sdkRoots: [
        root({
          id: "studio",
          packages: readyPackages(ndk),
          writable: true,
          hasCmdlineTools: true,
          hasPlatformAlias: true,
        }),
        root({ id: "toolchain" }),
      ],
    }),
    pins,
  );
  assert.deepEqual(missingTools(plan), []);
  assert.equal(plan.node.use, "system");
  assert.equal(plan.jdk.use, "system");
  assert.equal(plan.sdk.rootId, "studio");
  assert.equal(plan.sdk.ensurePlatformAlias, false);
  assert.equal(plan.npm.run, false);
});

test("node 21 and JDK 21 are replaced, and a bundled valid copy is reused", () => {
  const tooOld = planToolchain(
    snapshot({
      node: { system: { version: "21.7.3" }, bundled: null },
      jdk: { system: { major: 21 }, bundled: null },
    }),
    pins,
  );
  assert.equal(tooOld.node.download, true);
  assert.equal(tooOld.jdk.download, true);

  const bundled = planToolchain(
    snapshot({
      node: {
        system: { version: "18.20.0" },
        bundled: { version: "v22.23.5" },
      },
      jdk: { system: { major: 11 }, bundled: { major: 17 } },
    }),
    pins,
  );
  assert.deepEqual(bundled.node, { use: "bundled", download: false });
  assert.equal(bundled.jdk.use, "bundled");
  assert.equal(bundled.jdk.download, false);
});

test("a partial writable SDK installs only what is missing, including the NDK", () => {
  const ndk = "27.1.12297006";
  const plan = planToolchain(
    snapshot({
      node: { system: { version: "22.23.5" }, bundled: null },
      jdk: { system: { major: 17 }, bundled: null },
      ndkVersion: ndk,
      sdkRoots: [
        root({
          id: "studio",
          packages: [
            "platforms;android-37.0",
            "build-tools;37.0.0",
            "platform-tools",
          ],
          writable: true,
          hasCmdlineTools: true,
          hasPlatformAlias: true,
        }),
        root({ id: "toolchain" }),
      ],
    }),
    pins,
  );
  assert.equal(plan.sdk.rootId, "studio");
  assert.deepEqual(plan.sdk.install, ["cmake;3.22.1", `ndk;${ndk}`]);
  assert.equal(plan.sdk.fetchCmdlineTools, false);
});

test("a read-only partial SDK is left alone and the toolchain receives the packages", () => {
  const ndk = "27.1.12297006";
  const plan = planToolchain(
    snapshot({
      ndkVersion: ndk,
      sdkRoots: [
        root({
          id: "android-home",
          packages: ["platform-tools"],
          writable: false,
          hasCmdlineTools: true,
          hasPlatformAlias: false,
        }),
        root({ id: "toolchain" }),
      ],
    }),
    pins,
  );
  assert.equal(plan.sdk.rootId, "toolchain");
  assert.deepEqual(plan.sdk.install, readyPackages(ndk));
  assert.equal(plan.sdk.fetchCmdlineTools, true);
});

test("a complete SDK without the android-37 alias gets a link and no download", () => {
  const ndk = "27.1.12297006";
  const plan = planToolchain(
    snapshot({
      ndkVersion: ndk,
      sdkRoots: [
        root({
          id: "studio",
          packages: readyPackages(ndk),
          writable: true,
          hasCmdlineTools: true,
          hasPlatformAlias: false,
        }),
      ],
    }),
    pins,
  );
  assert.deepEqual(plan.sdk.install, []);
  assert.equal(plan.sdk.fetchCmdlineTools, false);
  assert.equal(plan.sdk.ensurePlatformAlias, true);
  assert.equal(missingTools(plan).includes("cmdline-tools"), false);
});

test("there is no install target when every SDK root is read-only and incomplete", () => {
  const plan = chooseSdk(
    [
      root({
        id: "android-home",
        writable: false,
        packages: ["platform-tools"],
      }),
    ],
    readyPackages("27.1.12297006"),
    alias,
  );
  assert.match(plan.error ?? "", /user-writable/);
  assert.equal(plan.rootId, null);
});

test("inventory directories map to package ids, and android-37 alone does not count", () => {
  const packages = packagesFromInventory(
    {
      platforms: ["android-37", "android-36"],
      buildTools: ["37.0.0", "36.0.0"],
      platformTools: true,
      cmakes: ["3.22.1"],
      ndks: ["27.1.12297006"],
    },
    pins.android,
  );
  assert.deepEqual(packages, [
    "build-tools;37.0.0",
    "platform-tools",
    "cmake;3.22.1",
    "ndk;27.1.12297006",
  ]);
  const withPlatform = packagesFromInventory(
    {
      platforms: ["android-37.0"],
      buildTools: [],
      platformTools: false,
      cmakes: [],
      ndks: [],
    },
    pins.android,
  );
  assert.deepEqual(withPlatform, ["platforms;android-37.0"]);
});

test("the NDK version comes from the generated project, or from the React Native catalog", () => {
  const catalog = 'ndkVersion = "27.1.12297006"\n';
  assert.equal(ndkVersionInCatalog(catalog), "27.1.12297006");
  const generated = declaredNdkVersion({
    androidFiles: [{ text: "ndkVersion rootProject.ext.ndkVersion\n" }],
    versionCatalog: catalog,
  });
  assert.equal(generated.version, "27.1.12297006");
  assert.equal(generated.error, null);

  const literal = declaredNdkVersion({
    androidFiles: [{ text: 'ndkVersion = "28.2.13676358"\n' }],
    versionCatalog: catalog,
  });
  assert.equal(literal.version, "28.2.13676358");

  const commented = declaredNdkVersion({
    androidFiles: [
      {
        text: '// ndkVersion = "1.2.3"\nndkVersion rootProject.ext.ndkVersion\n',
      },
    ],
    versionCatalog: catalog,
  });
  assert.equal(commented.version, "27.1.12297006");

  const conflict = declaredNdkVersion({
    androidFiles: [
      { text: 'ndkVersion = "27.1.12297006"\n' },
      { text: "android.ndkVersion=28.2.13676358\n" },
    ],
    versionCatalog: catalog,
  });
  assert.equal(conflict.version, null);
  assert.match(conflict.error ?? "", /more than one NDK version/);

  const missing = declaredNdkVersion({ androidFiles: [], versionCatalog: "" });
  assert.match(missing.error ?? "", /does not declare an NDK version/);
});

test("sdkmanager receives y on the JVM stdin and the exact platform package", () => {
  const launch = sdkmanagerInvocation({
    sdkmanager: "C:\\Users\\A B\\cmdline-tools\\latest\\bin\\sdkmanager.bat",
    javaExe: "C:\\Users\\A B\\jdk\\bin\\java.exe",
    sdkRoot: "C:\\Users\\A B\\sdk",
    extraArgs: [
      "--install",
      "platforms;android-37.0",
      "build-tools;37.0.0",
      "ndk;27.1.12297006",
    ],
  });
  assert.equal(launch.command, "C:\\Users\\A B\\jdk\\bin\\java.exe");
  assert.deepEqual(launch.args, [
    "-Dcom.android.sdklib.toolsdir=C:\\Users\\A B\\cmdline-tools\\latest",
    "-classpath",
    "C:\\Users\\A B\\cmdline-tools\\latest\\lib\\sdkmanager-classpath.jar",
    "com.android.sdklib.tool.sdkmanager.SdkManagerCli",
    "--sdk_root=C:\\Users\\A B\\sdk",
    "--install",
    "platforms;android-37.0",
    "build-tools;37.0.0",
    "ndk;27.1.12297006",
  ]);
  assert.equal(
    launch.input.split("\n").filter((line) => line === "y").length >= 8,
    true,
  );
  assert.equal(launch.args.includes("platforms;android-37"), false);
  assert.equal(quoteCmd("plain"), "plain");
  const batch = windowsBatchCommand(
    "C:\\Users\\A B\\gradlew.bat",
    gradleReleaseArgs("arm64-v8a", pins.android),
  );
  assert.equal(
    batch,
    '""C:\\Users\\A B\\gradlew.bat" assembleRelease -PreactNativeArchitectures=arm64-v8a -Pexpo.android.cmakeObjectPathMax=250"',
  );
});

test("the release APK is copied from app-release.apk and the SDK path uses forward slashes", () => {
  assert.equal(
    chooseReleaseApk(["app-release.apk", "output-metadata.json"]),
    "app-release.apk",
  );
  assert.equal(
    chooseReleaseApk(["app-arm64-v8a-release.apk"]),
    "app-arm64-v8a-release.apk",
  );
  assert.equal(
    chooseReleaseApk(["app-arm64-v8a-release.apk", "app-x86_64-release.apk"]),
    null,
  );
  assert.equal(
    localPropertiesText("C:\\Users\\A B\\.toolchain\\android-sdk"),
    "sdk.dir=C:/Users/A B/.toolchain/android-sdk\n",
  );
});

test("the cmd entry points are LF and the gitignore covers the APK and the toolchain", () => {
  for (const name of ["update.cmd", "build-apk.cmd"]) {
    const text = fs.readFileSync(path.join(repoRoot, name), "utf8");
    assert.equal(text.includes("\r"), false);
    assert.equal(text.endsWith("\n"), true);
    assert.match(text, /run-with-node\.ps1/);
    for (const line of text.split("\n")) {
      assert.equal(line, line.trimEnd());
    }
  }
  const update = fs.readFileSync(path.join(repoRoot, "update.cmd"), "utf8");
  const build = fs.readFileSync(path.join(repoRoot, "build-apk.cmd"), "utf8");
  assert.match(update, /update-repo\.mjs/);
  assert.match(build, /build-apk\.mjs/);
  const ignore = fs.readFileSync(path.join(repoRoot, ".gitignore"), "utf8");
  assert.equal(ignore.split("\n").includes("*.apk"), true);
  assert.equal(ignore.split("\n").includes(".toolchain/"), true);
  const readme = fs.readFileSync(path.join(repoRoot, "README.md"), "utf8");
  assert.match(readme, /update\.cmd/);
  assert.match(readme, /build-apk\.cmd/);
  assert.match(readme, /dist\/fitness-app\.apk/);
  assert.match(readme, /arm64-v8a/);
  assert.match(readme, /MIT License/);
  assert.match(readme, /CODE_OF_CONDUCT\.md/);
});

/**
 * @param {string} source
 * @returns {string}
 */
function quoteCmdArg(source) {
  if (source.length === 0) return '""';
  if (!/[ \t"]/.test(source)) return source;
  if (!/["\\]/.test(source)) return `"${source}"`;
  const chars = [];
  let quoteHit = true;
  for (let i = source.length; i > 0; i -= 1) {
    const ch = source[i - 1];
    chars.push(ch);
    if (quoteHit && ch === "\\") chars.push("\\");
    else if (ch === '"') {
      quoteHit = true;
      chars.push("\\");
    } else quoteHit = false;
  }
  chars.reverse();
  return `"${chars.join("")}"`;
}

/**
 * @param {{ file: string, args: string[], windowsVerbatimArguments?: boolean }} launch
 * @returns {string}
 */
function commandSeenByCmd(launch) {
  const argv = [launch.file, ...launch.args];
  const commandLine = launch.windowsVerbatimArguments
    ? argv.join(" ")
    : argv.map(quoteCmdArg).join(" ");
  const marker = " /c ";
  const at = commandLine.toLowerCase().indexOf(marker);
  const rest = commandLine.slice(at + marker.length);
  if (!rest.startsWith('"')) return rest;
  const last = rest.lastIndexOf('"');
  return rest.slice(1, last) + rest.slice(last + 1);
}

const reportedNpm = String.raw`C:\Users\user\Downloads\github-fitness-app\fitness-app\.toolchain\node\npm.cmd`;

test("libuv quoting reproduces the reported npm.cmd error", () => {
  assert.equal(quoteCmdArg('hello"world'), '"hello\\"world"');
  assert.equal(quoteCmdArg('hello""world'), '"hello\\"\\"world"');
  assert.equal(quoteCmdArg("hello\\world"), "hello\\world");
  assert.equal(quoteCmdArg("hello\\\\world"), "hello\\\\world");
  assert.equal(quoteCmdArg('hello\\"world'), '"hello\\\\\\"world"');
  assert.equal(quoteCmdArg('hello\\\\"world'), '"hello\\\\\\\\\\"world"');
  assert.equal(quoteCmdArg("hello world\\"), '"hello world\\\\"');
  const seen = commandSeenByCmd({
    file: "cmd.exe",
    args: ["/d", "/s", "/c", windowsBatchCommand(reportedNpm, ["ci"])],
    windowsVerbatimArguments: false,
  });
  assert.equal(seen, `\\"${reportedNpm} ci\\"`);
});

test("cmd executes the batch file and its arguments", () => {
  const npm = commandSeenByCmd(
    windowsCmdLaunch(windowsBatchCommand(reportedNpm, ["ci"])),
  );
  assert.equal(npm, `${reportedNpm} ci`);
  const gradle = commandSeenByCmd(
    windowsCmdLaunch(
      windowsBatchCommand(
        String.raw`C:\Users\A B\gradlew.bat`,
        gradleReleaseArgs("arm64-v8a", pins.android),
      ),
    ),
  );
  assert.equal(
    gradle,
    String.raw`"C:\Users\A B\gradlew.bat" assembleRelease -PreactNativeArchitectures=arm64-v8a -Pexpo.android.cmakeObjectPathMax=250`,
  );
});

test("batch launches pass the cmd line through windowsCmdLaunch", () => {
  const build = fs.readFileSync(path.join(here, "build-apk.mjs"), "utf8");
  assert.equal(build.includes('spawnSync("cmd.exe"'), false);
  assert.match(build, /windowsCmdLaunch\(/);
  assert.match(
    build,
    /windowsVerbatimArguments: launch\.windowsVerbatimArguments/,
  );
  assert.match(build, /fittingNativeRoots\(/);
  assert.match(build, /gradleReleaseArgs\(abiPlan\.abi, pins\.android\)/);
  assert.match(build, /syncBuildTree\(checkout, claimed\)/);
  const fetchText = fs.readFileSync(path.join(here, "fetch.mjs"), "utf8");
  assert.equal(fetchText.includes('spawnSync("cmd.exe"'), false);
  assert.equal(fetchText.includes("windowsCmdLaunch("), false);
  assert.match(fetchText, /sdkmanagerInvocation\(/);
});

test("a double-clicked cmd window stays open until a keypress", () => {
  for (const name of ["update.cmd", "build-apk.cmd"]) {
    const text = fs.readFileSync(path.join(repoRoot, name), "utf8");
    const powershell = text.indexOf("powershell.exe");
    const save = text.indexOf("set EXITCODE=%ERRORLEVEL%");
    const detect = text.indexOf('findstr /I /C:"%~nx0"');
    const pause = text.indexOf("if not errorlevel 1 pause");
    const exit = text.indexOf("exit /b %EXITCODE%");
    assert.ok(powershell >= 0 && save > powershell);
    assert.ok(detect > save && pause > detect && exit > pause);
  }
});

const reportedCheckout = String.raw`C:\Users\user\Downloads\github-fitness-app\fitness-app`;

test("the reported worklets directory is longer than Ninja can create", () => {
  const worklets = nativeFixtures().find(
    (fixture) => fixture.id === "worklets-library",
  );
  assert.ok(worklets);
  const paths = nativeObjectPaths(reportedCheckout, "arm64-v8a", worklets);
  const marker = String.raw`C_\Users\user\Downloads\github-fitness-app\fitness-app\node_modules\react-native-worklets\Common\cpp`;
  const at = paths.plain.lastIndexOf(marker);
  assert.ok(at > 0);
  const mkdirDir = paths.plain.slice(0, at + marker.length);
  assert.ok(mkdirDir.length > 259);
  assert.equal(emittedNativeObject(paths, 1024), paths.plain);
  const kept = nativeBuildReport(reportedCheckout, "arm64-v8a", 1024);
  assert.equal(kept.fits, false);
});

test("the Actions checkout cannot shorten the gesture handler object", () => {
  const checkout = String.raw`D:\a\fitness-app\fitness-app`;
  const kept = nativeBuildReport(checkout, "arm64-v8a", 250);
  assert.equal(kept.fits, false);
  assert.equal(kept.longest.id, "gesture-autolink");
  const gesture = kept.rows.find((row) => row.id === "gesture-autolink");
  assert.ok(gesture);
  assert.equal(gesture.emitted, gesture.plain);
  assert.ok(gesture.plain.length > 259);
  const roots = fittingNativeRoots({
    checkout,
    abi: "arm64-v8a",
    objectPathMax: pins.android.cmakeObjectPathMax,
  });
  assert.equal(roots[0], String.raw`D:\fa`);
  assert.equal(nativeBuildReport(roots[0], "arm64-v8a", 250).fits, true);
});

test("object path max 250 at the checkout still cannot build gesture handler", () => {
  const kept = nativeBuildReport(reportedCheckout, "arm64-v8a", 250);
  assert.equal(kept.fits, false);
  assert.equal(kept.longest.id, "gesture-autolink");
  const shortenedOnly = fittingNativeRoots({
    checkout: reportedCheckout,
    abi: "arm64-v8a",
    objectPathMax: 1024,
    candidates: [String.raw`C:\fa`],
  });
  assert.deepEqual(shortenedOnly, []);
});

test("the release build moves a long checkout to a short root and keeps object paths under 259", () => {
  const roots = fittingNativeRoots({
    checkout: reportedCheckout,
    abi: "arm64-v8a",
    objectPathMax: pins.android.cmakeObjectPathMax,
  });
  assert.equal(roots[0], String.raw`C:\fa`);
  const report = nativeBuildReport(roots[0], "arm64-v8a", 250);
  assert.equal(report.fits, true);
  for (const row of report.rows) {
    assert.ok(row.depLength <= 259, `${row.id} ${row.depLength}`);
  }
  const gesture = report.rows.find((row) => row.id === "gesture-autolink");
  assert.ok(gesture);
  assert.ok(gesture.plain.length > 250);
  assert.ok(gesture.emitted.length < gesture.plain.length);
  assert.ok(gesture.emitted.length <= 259);
  assert.equal(nativeBuildReport(roots[0], "armeabi-v7a", 250).fits, true);
  const claimed = claimBuildRoot(reportedCheckout, roots, (dir) =>
    path.win32.normalize(dir).toLowerCase() === String.raw`c:\fa`
      ? "other"
      : "missing",
  );
  assert.equal(claimed, String.raw`C:\fb`);
  assert.equal(
    claimBuildRoot(reportedCheckout, [reportedCheckout], () => "other"),
    reportedCheckout,
  );
});

test("a longer source filename replaces the fixture used for the path check", () => {
  const fixtures = nativeFixtures();
  const next = withDiskFilenames(fixtures, {
    "react-native-gesture-handler": [
      "shared/shadowNodes/react/renderer/components/rngesturehandler_codegen/RNGestureHandlerDetectorShadowNodeAndExtraCharacters.cpp",
    ],
  });
  const gesture = next.find((fixture) => fixture.id === "gesture-autolink");
  assert.ok(gesture);
  assert.match(
    /** @type {string} */ (gesture.source.at(-1)),
    /ExtraCharacters\.cpp$/,
  );
  const report = nativeBuildReport(String.raw`C:\fa`, "arm64-v8a", 250, next);
  assert.equal(report.fits, true);
});
