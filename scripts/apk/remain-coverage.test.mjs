import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ensureJdk, ensureSdk } from "./fetch.mjs";
import {
  cmdlineToolsPresent,
  findSdkmanager,
  probeToolchain,
} from "./probe.mjs";
import {
  assertSafeGitCommands,
  claimBuildRoot,
  declaredNdkVersion,
  emittedNativeObject,
  nativeObjectPaths,
  ndkVersionInCatalog,
  parseJdkMajor,
  planAbi,
  planGitUpdate,
  shortBuildRoots,
  withDiskFilenames,
  nativeFixtures,
} from "./plan.mjs";
import { loadPins } from "./plan.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));

/**
 * @param {http.RequestListener} listener
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
function listen(listener) {
  const server = http.createServer(listener);
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("server address"));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise((done, failClose) => {
            server.close((error) => (error ? failClose(error) : done()));
          }),
      });
    });
  });
}

/**
 * @param {string} source
 * @param {NodeJS.ProcessEnv} [extra]
 */
function runModule(source, extra = {}) {
  return spawnSync(process.execPath, ["--input-type=module", "-e", source], {
    encoding: "utf8",
    env: { ...process.env, ...extra },
  });
}

test("plan helpers cover remaining JDK, ABI, git, and native filename branches", () => {
  assert.equal(parseJdkMajor('JAVA_VERSION=""'), null);
  assert.equal(parseJdkMajor('java version "x.1"'), null);
  assert.equal(parseJdkMajor('java version "1"'), 1);
  assert.equal(planAbi("nope", pins).ok, true);
  assert.equal(planAbi("nope", pins).abi, pins.abiDefault);
  assert.equal(ndkVersionInCatalog(""), null);
  assert.equal(
    declaredNdkVersion({ androidFiles: null, versionCatalog: "" }).error !==
      null,
    true,
  );
  assert.equal(
    planGitUpdate({ isRepo: false }).message.includes("not a git"),
    true,
  );
  assert.throws(() => assertSafeGitCommands([[]]), /Refusing/);
  assert.throws(() => assertSafeGitCommands(["merge"]), /Refusing/);
  assert.deepEqual(shortBuildRoots("/tmp/checkout"), []);
  assert.equal(
    claimBuildRoot("C:\\home", ["C:\\fa", "C:\\fb"], () => "other"),
    null,
  );
  const fixtures = nativeFixtures();
  const fixture = fixtures[0];
  assert.ok(fixture);
  const kept = withDiskFilenames(fixtures, {
    [fixture.packageName]: ["readme.txt", "short.cpp", "n.cc", "x.cxx"],
  });
  assert.equal(kept.length, fixtures.length);
  const paths = nativeObjectPaths("C:\\fa", "arm64-v8a", fixture);
  assert.equal(typeof emittedNativeObject(paths, 10), "string");
  assert.equal(typeof emittedNativeObject(paths, 10000), "string");
  const mid = emittedNativeObject(paths, paths.plain.length - 5);
  assert.equal(typeof mid, "string");
});

test("win32 platform branches pick batch names and short build roots", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-win-"));
  try {
    const result = runModule(
      `
      Object.defineProperty(process, "platform", { value: "win32" });
      const build = await import(${JSON.stringify(path.join(here, "build-apk.mjs"))});
      const probe = await import(${JSON.stringify(path.join(here, "probe.mjs"))});
      const fetch = await import(${JSON.stringify(path.join(here, "fetch.mjs"))});
      console.log(build.gradleBinary(${JSON.stringify(root)}));
      console.log(build.chooseBuildRoot(${JSON.stringify(root)}, "arm64-v8a", 250));
      console.log(probe.findSdkmanager(${JSON.stringify(root)}));
      console.log(typeof fetch.linkPlatformAlias);
      `,
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /gradlew\.bat/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("build-apk fail paths exit and a fixture main writes the release APK", async () => {
  const missing = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { run, fail, copyReleaseApk, prebuildAndroid } from ${JSON.stringify(path.join(here, "build-apk.mjs"))};
run("missing-command-xyz", [], { stdio: "ignore" });`,
    ],
    { encoding: "utf8" },
  );
  assert.notEqual(missing.status, 0);
  const badExit = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { run } from ${JSON.stringify(path.join(here, "build-apk.mjs"))};
run(process.execPath, ["-e", "process.exit(3)"], { stdio: "ignore" });`,
    ],
    { encoding: "utf8" },
  );
  assert.notEqual(badExit.status, 0);

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-main-"));
  try {
    fs.writeFileSync(path.join(root, "package-lock.json"), "{}\n");
    const nodeModules = path.join(root, "node_modules");
    const expoCli = path.join(nodeModules, "expo", "bin", "cli");
    fs.mkdirSync(path.dirname(expoCli), { recursive: true });
    fs.writeFileSync(
      expoCli,
      `import fs from "node:fs";
import path from "node:path";
const android = path.join(process.cwd(), "android", "app");
fs.mkdirSync(android, { recursive: true });
fs.writeFileSync(path.join(android, "build.gradle"), "ndkVersion = \\"27.1.12297006\\"\\n");
`,
    );
    const later = Date.now() / 1000 + 10;
    fs.utimesSync(nodeModules, later, later);
    const jdkHome = path.join(root, ".toolchain", "jdk");
    fs.mkdirSync(path.join(jdkHome, "bin"), { recursive: true });
    fs.writeFileSync(
      path.join(jdkHome, "bin", "java"),
      "#!/bin/sh\necho 'openjdk version \"17.0.1\"' >&2\n",
    );
    fs.chmodSync(path.join(jdkHome, "bin", "java"), 0o755);
    const sdk = path.join(root, "sdk");
    for (const dir of [
      ["platforms", "android-37.0"],
      ["platforms", "android-37"],
      ["build-tools", "37.0.0"],
      ["platform-tools"],
      ["cmake", "3.22.1"],
      ["ndk", "27.1.12297006"],
      ["cmdline-tools", "latest", "bin"],
    ]) {
      fs.mkdirSync(path.join(sdk, ...dir), { recursive: true });
    }
    fs.writeFileSync(
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager"),
      "#!/bin/sh\nexit 0\n",
    );
    fs.chmodSync(
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager"),
      0o755,
    );
    const built = spawnSync(
      process.execPath,
      [path.join(here, "build-apk.mjs")],
      {
        cwd: root,
        encoding: "utf8",
        env: {
          ...process.env,
          BUILD_APK_ROOT: root,
          ANDROID_HOME: sdk,
          JAVA_HOME: jdkHome,
        },
      },
    );
    // prebuild writes android; gradle is still missing so main should fail later
    // unless we add gradlew after a first probe. Create gradlew before spawn.
    assert.notEqual(built.status, 0);

    fs.mkdirSync(path.join(root, "android"), { recursive: true });
    const gradle = path.join(root, "android", "gradlew");
    fs.writeFileSync(
      gradle,
      `#!/bin/sh
mkdir -p app/build/outputs/apk/release
echo apk > app/build/outputs/apk/release/app-release.apk
`,
    );
    fs.chmodSync(gradle, 0o755);
    const ok = spawnSync(process.execPath, [path.join(here, "build-apk.mjs")], {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        BUILD_APK_ROOT: root,
        ANDROID_HOME: sdk,
        JAVA_HOME: jdkHome,
      },
    });
    assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`);
    assert.equal(fs.existsSync(path.join(root, pins.apkRelativePath)), true);

    const lowNode = spawnSync(
      process.execPath,
      [path.join(here, "build-apk.mjs")],
      {
        cwd: root,
        encoding: "utf8",
        env: {
          ...process.env,
          BUILD_APK_ROOT: root,
          BUILD_APK_NODE: "v16.0.0",
        },
      },
    );
    assert.notEqual(lowNode.status, 0);

    const noLock = fs.mkdtempSync(path.join(os.tmpdir(), "apk-nolock-"));
    const noLockRun = spawnSync(
      process.execPath,
      [path.join(here, "build-apk.mjs")],
      {
        cwd: noLock,
        encoding: "utf8",
        env: { ...process.env, BUILD_APK_ROOT: noLock },
      },
    );
    fs.rmSync(noLock, { recursive: true, force: true });
    assert.notEqual(noLockRun.status, 0);

    const releaseMissing = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { copyReleaseApk } from ${JSON.stringify(path.join(here, "build-apk.mjs"))};
copyReleaseApk(${JSON.stringify(root)}, ${JSON.stringify(root)}, ${JSON.stringify(pins)});`,
      ],
      { encoding: "utf8" },
    );
    assert.equal(releaseMissing.status, 0, releaseMissing.stderr);

    const emptyRelease = path.join(root, "empty-release");
    fs.mkdirSync(
      path.join(
        emptyRelease,
        "android",
        "app",
        "build",
        "outputs",
        "apk",
        "release",
      ),
      { recursive: true },
    );
    const noApk = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { copyReleaseApk } from ${JSON.stringify(path.join(here, "build-apk.mjs"))};
copyReleaseApk(${JSON.stringify(emptyRelease)}, ${JSON.stringify(root)}, ${JSON.stringify(pins)});`,
      ],
      { encoding: "utf8" },
    );
    assert.notEqual(noApk.status, 0);

    const noExpo = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { prebuildAndroid } from ${JSON.stringify(path.join(here, "build-apk.mjs"))};
prebuildAndroid(${JSON.stringify(path.join(root, "no-expo"))}, process.env);`,
      ],
      { encoding: "utf8" },
    );
    assert.notEqual(noExpo.status, 0);

    const npmRoot = path.join(root, "npm-ci");
    fs.mkdirSync(npmRoot);
    fs.writeFileSync(
      path.join(npmRoot, "package.json"),
      JSON.stringify({ name: "x", version: "1.0.0" }),
    );
    fs.writeFileSync(
      path.join(npmRoot, "package-lock.json"),
      JSON.stringify({
        name: "x",
        version: "1.0.0",
        lockfileVersion: 3,
        requires: true,
        packages: { "": { name: "x", version: "1.0.0" } },
      }),
    );
    const npmCi = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { runNpmCi } from ${JSON.stringify(path.join(here, "build-apk.mjs"))};
runNpmCi(${JSON.stringify(npmRoot)}, process.env, {
  npm: { run: true, reason: "node_modules is missing" },
});`,
      ],
      { encoding: "utf8" },
    );
    assert.match(
      `${npmCi.stdout}${npmCi.stderr}`,
      /Running npm ci because node_modules is missing/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("fetch and probe cover missing archives, sdkmanager failures, and extra roots", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-fetch-remain-"));
  try {
    const payload = path.join(root, "payload");
    fs.mkdirSync(payload);
    fs.writeFileSync(path.join(payload, "readme.txt"), "no java\n");
    const zipPath = path.join(root, "jdk.zip");
    assert.equal(
      spawnSync("tar", ["-cf", zipPath, "-C", payload, "readme.txt"]).status,
      0,
    );
    const server = await listen((_request, response) => {
      response.writeHead(200);
      response.end(fs.readFileSync(zipPath));
    });
    try {
      const localPins = structuredClone(pins);
      localPins.jdk.winX64ZipUrl = `${server.url}/jdk.zip`;
      await assert.rejects(
        () =>
          ensureJdk(
            root,
            localPins,
            { use: "download", download: true },
            { jdk: {} },
          ),
        /no java executable/,
      );
    } finally {
      await server.close();
    }

    const jdkPayload = path.join(root, "jdk-payload", "jdk-17", "bin");
    fs.mkdirSync(jdkPayload, { recursive: true });
    fs.writeFileSync(
      path.join(jdkPayload, "java"),
      "#!/bin/sh\necho 'openjdk version \"11.0.1\"' >&2\n",
    );
    fs.chmodSync(path.join(jdkPayload, "java"), 0o755);
    const badZip = path.join(root, "bad-jdk.zip");
    spawnSync("tar", [
      "-cf",
      badZip,
      "-C",
      path.join(root, "jdk-payload"),
      "jdk-17",
    ]);
    const badServer = await listen((_request, response) => {
      response.writeHead(200);
      response.end(fs.readFileSync(badZip));
    });
    try {
      const localPins = structuredClone(pins);
      localPins.jdk.winX64ZipUrl = `${badServer.url}/jdk.zip`;
      await assert.rejects(
        () =>
          ensureJdk(
            path.join(root, "bad-home"),
            localPins,
            { use: "download", download: true },
            { jdk: {} },
          ),
        /reports major/,
      );
    } finally {
      await badServer.close();
    }

    const sdkRoot = path.join(root, "sdk-miss");
    fs.mkdirSync(path.join(sdkRoot, "cmdline-tools", "latest", "bin"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(sdkRoot, "cmdline-tools", "latest", "bin", "sdkmanager.bat"),
      "",
    );
    assert.equal(cmdlineToolsPresent(sdkRoot), true);
    assert.equal(findSdkmanager(sdkRoot), null);
    await assert.rejects(
      () =>
        ensureSdk(
          root,
          pins,
          {
            rootId: "toolchain",
            install: ["platform-tools"],
            fetchCmdlineTools: false,
            ensurePlatformAlias: false,
            error: null,
          },
          { sdkRoots: [{ id: "toolchain", path: sdkRoot }] },
          path.join(root, "jdk"),
        ),
      /sdkmanager was not found/,
    );

    const sdkFail = path.join(root, "sdk-fail");
    fs.mkdirSync(path.join(sdkFail, "cmdline-tools", "latest", "bin"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(sdkFail, "cmdline-tools", "latest", "bin", "sdkmanager"),
      "#!/bin/sh\nexit 0\n",
    );
    fs.chmodSync(
      path.join(sdkFail, "cmdline-tools", "latest", "bin", "sdkmanager"),
      0o755,
    );
    const jdkHome = path.join(root, "jdk-fail");
    fs.mkdirSync(path.join(jdkHome, "bin"), { recursive: true });
    fs.writeFileSync(
      path.join(jdkHome, "bin", "java"),
      "#!/bin/sh\ncat >/dev/null\nexit 7\n",
    );
    fs.chmodSync(path.join(jdkHome, "bin", "java"), 0o755);
    fs.writeFileSync(
      path.join(sdkFail, "cmdline-tools", "latest", "bin", "sdkmanager"),
      "#!/bin/sh\nexit 7\n",
    );
    fs.chmodSync(
      path.join(sdkFail, "cmdline-tools", "latest", "bin", "sdkmanager"),
      0o755,
    );
    await assert.rejects(
      () =>
        ensureSdk(
          root,
          pins,
          {
            rootId: "fail",
            install: ["platform-tools"],
            fetchCmdlineTools: false,
            ensurePlatformAlias: false,
            error: null,
          },
          { sdkRoots: [{ id: "fail", path: sdkFail }] },
          jdkHome,
        ),
      /sdkmanager/,
    );

    const tools = path.join(root, "tools-bad", "cmdline-tools");
    fs.mkdirSync(tools, { recursive: true });
    fs.writeFileSync(path.join(tools, "readme.txt"), "no sdkmanager\n");
    const toolsZip = path.join(root, "tools-bad.zip");
    spawnSync("tar", [
      "-cf",
      toolsZip,
      "-C",
      path.join(root, "tools-bad"),
      "cmdline-tools",
    ]);
    const toolsServer = await listen((_request, response) => {
      response.writeHead(200);
      response.end(fs.readFileSync(toolsZip));
    });
    try {
      const localPins = structuredClone(pins);
      localPins.android.cmdlineToolsWinZipUrl = `${toolsServer.url}/tools.zip`;
      await assert.rejects(
        () =>
          ensureSdk(
            root,
            localPins,
            {
              rootId: "fetched",
              install: [],
              fetchCmdlineTools: true,
              ensurePlatformAlias: false,
              error: null,
            },
            {
              sdkRoots: [
                { id: "fetched", path: path.join(root, "fetched-bad") },
              ],
            },
            jdkHome,
          ),
        /no sdkmanager/,
      );
    } finally {
      await toolsServer.close();
    }

    const snapshot = probeToolchain(root, pins, null);
    assert.equal(Array.isArray(snapshot.sdkRoots), true);
    const noJava = runModule(
      `
      import { probeToolchain } from ${JSON.stringify(path.join(here, "probe.mjs"))};
      import { loadPins } from ${JSON.stringify(path.join(here, "plan.mjs"))};
      import fs from "node:fs";
      const pins = loadPins(fs.readFileSync(${JSON.stringify(path.join(here, "pins.json"))}, "utf8"));
      const snapshot = probeToolchain(${JSON.stringify(root)}, pins, null);
      console.log(JSON.stringify(snapshot.jdk.system));
      `,
      { JAVA_HOME: path.join(root, "missing-jdk"), PATH: root },
    );
    assert.equal(noJava.status, 0, noJava.stderr);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("update-repo reports git command failures from a fake git", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "update-fake-git-"));
  try {
    const apk = path.join(root, "scripts", "apk");
    fs.mkdirSync(apk, { recursive: true });
    fs.copyFileSync(path.join(here, "pins.json"), path.join(apk, "pins.json"));
    const git = path.join(root, "git");
    fs.writeFileSync(
      git,
      `#!/bin/sh
if [ "$1" = "rev-parse" ] && [ "$2" = "--is-inside-work-tree" ]; then echo true; exit 0; fi
if [ "$1" = "rev-parse" ] && [ "$2" = "--abbrev-ref" ] && [ "$3" = "HEAD" ]; then echo main; exit 0; fi
if [ "$1" = "status" ]; then exit 0; fi
if [ "$1" = "rev-parse" ] && [ "$2" = "--abbrev-ref" ]; then echo origin/main; exit 0; fi
if [ "$1" = "rev-list" ]; then echo garbage; exit 0; fi
echo "git $*" >&2
exit 1
`,
    );
    fs.chmodSync(git, 0o755);
    const parsed = spawnSync(
      process.execPath,
      [path.join(here, "update-repo.mjs")],
      {
        cwd: root,
        encoding: "utf8",
        env: {
          ...process.env,
          UPDATE_REPO_ROOT: root,
          PATH: `${root}${path.delimiter}${process.env["PATH"] || ""}`,
        },
      },
    );
    assert.notEqual(parsed.status, 0);
    assert.match(
      `${parsed.stdout}${parsed.stderr}`,
      /ahead and behind|garbage/,
    );

    fs.writeFileSync(
      git,
      `#!/bin/sh
if [ "$1" = "rev-parse" ] && [ "$2" = "--is-inside-work-tree" ]; then echo true; exit 0; fi
echo stdout-only
exit 2
`,
    );
    const stdoutFail = spawnSync(
      process.execPath,
      [path.join(here, "update-repo.mjs")],
      {
        cwd: root,
        encoding: "utf8",
        env: {
          ...process.env,
          UPDATE_REPO_ROOT: root,
          PATH: `${root}${path.delimiter}${process.env["PATH"] || ""}`,
        },
      },
    );
    assert.notEqual(stdoutFail.status, 0);
    assert.match(`${stdoutFail.stdout}${stdoutFail.stderr}`, /stdout-only/);

    fs.chmodSync(git, 0o644);
    const denied = spawnSync(
      process.execPath,
      [path.join(here, "update-repo.mjs")],
      {
        cwd: root,
        encoding: "utf8",
        env: {
          ...process.env,
          UPDATE_REPO_ROOT: root,
          PATH: root,
        },
      },
    );
    assert.notEqual(denied.status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
