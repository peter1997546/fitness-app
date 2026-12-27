import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadPins } from "./plan.mjs";
import {
  cmdlineToolsPresent,
  findSdkmanager,
  probeToolchain,
  readJavaMajor,
  readNodeVersion,
} from "./probe.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));

test("probe reads the current Node version and reports a missing Java binary", () => {
  assert.equal(readNodeVersion(process.execPath), process.versions.node);
  assert.equal(readNodeVersion(null), null);
  assert.equal(readNodeVersion(path.join(os.tmpdir(), "missing-node")), null);
  assert.equal(readJavaMajor(null), null);
  assert.equal(readJavaMajor(path.join(os.tmpdir(), "missing-java")), null);
});

test("probeToolchain inventories the checkout and optional SDK roots", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-probe-"));
  const sdk = path.join(root, "sdk");
  try {
    fs.mkdirSync(path.join(sdk, "cmdline-tools", "latest", "bin"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager"),
      "#!/bin/sh\n",
    );
    fs.mkdirSync(path.join(sdk, "platform-tools"), { recursive: true });
    const snapshot = probeToolchain(root, pins, "27.1.12297006");
    assert.equal(snapshot.node.system?.version, process.versions.node);
    assert.equal(snapshot.ndkVersion, "27.1.12297006");
    assert.equal(cmdlineToolsPresent(sdk), true);
    assert.equal(
      findSdkmanager(sdk),
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager"),
    );
    const withHome = probeToolchain(root, pins, null);
    assert.equal(withHome.ndkVersion, null);
    assert.equal(
      withHome.sdkRoots.some((item) => item.id === "toolchain"),
      true,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("probe reports missing tools, bundled copies, and extra SDK roots", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-probe-extra-"));
  try {
    const badNode = path.join(root, "bad-node");
    fs.writeFileSync(badNode, "#!/bin/sh\nexit 1\n");
    fs.chmodSync(badNode, 0o755);
    assert.equal(readNodeVersion(badNode), null);
    const junkNode = path.join(root, "junk-node");
    fs.writeFileSync(junkNode, "#!/bin/sh\necho not-a-version\n");
    fs.chmodSync(junkNode, 0o755);
    assert.equal(readNodeVersion(junkNode), null);

    const java = path.join(root, "java");
    fs.writeFileSync(
      java,
      "#!/bin/sh\necho 'openjdk version \"17.0.1\"' >&2\n",
    );
    fs.chmodSync(java, 0o755);
    assert.equal(readJavaMajor(java), 17);

    assert.equal(cmdlineToolsPresent(path.join(root, "missing-sdk")), false);
    assert.equal(findSdkmanager(path.join(root, "missing-sdk")), null);
    const otherTools = path.join(root, "other-sdk");
    fs.mkdirSync(path.join(otherTools, "cmdline-tools", "old", "bin"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(otherTools, "cmdline-tools", "old", "bin", "sdkmanager"),
      "#!/bin/sh\n",
    );
    assert.equal(cmdlineToolsPresent(otherTools), true);
    assert.equal(
      findSdkmanager(otherTools),
      path.join(otherTools, "cmdline-tools", "old", "bin", "sdkmanager"),
    );
    fs.mkdirSync(path.join(otherTools, "cmdline-tools", "empty"), {
      recursive: true,
    });
    assert.equal(cmdlineToolsPresent(otherTools), true);

    const bundledNode = path.join(root, pins.toolchainDir, "node", "node");
    fs.mkdirSync(path.dirname(bundledNode), { recursive: true });
    fs.copyFileSync(process.execPath, bundledNode);
    fs.chmodSync(bundledNode, 0o755);
    const bundledJava = path.join(
      root,
      pins.toolchainDir,
      "jdk",
      "bin",
      "java",
    );
    fs.mkdirSync(path.dirname(bundledJava), { recursive: true });
    fs.copyFileSync(java, bundledJava);

    const androidHome = path.join(root, "android-home");
    const androidSdk = path.join(root, "android-sdk-root");
    const studio = path.join(root, "local", "Android", "Sdk");
    fs.mkdirSync(androidHome, { recursive: true });
    fs.mkdirSync(androidSdk, { recursive: true });
    fs.mkdirSync(studio, { recursive: true });
    fs.mkdirSync(path.join(androidHome, "platform-tools"), { recursive: true });

    const script = `
      import { probeToolchain } from ${JSON.stringify(path.join(here, "probe.mjs"))};
      import { loadPins } from ${JSON.stringify(path.join(here, "plan.mjs"))};
      import fs from "node:fs";
      const pins = loadPins(fs.readFileSync(${JSON.stringify(path.join(here, "pins.json"))}, "utf8"));
      const snapshot = probeToolchain(${JSON.stringify(root)}, pins, null);
      console.log(JSON.stringify({
        bundledNode: snapshot.node.bundled?.version ?? null,
        bundledJdk: snapshot.jdk.bundled?.major ?? null,
        systemJdk: snapshot.jdk.system?.major ?? null,
        roots: snapshot.sdkRoots.map((item) => item.id),
      }));
    `;
    const result = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          ANDROID_HOME: androidHome,
          ANDROID_SDK_ROOT: androidSdk,
          LOCALAPPDATA: path.join(root, "local"),
          JAVA_HOME: path.join(root, pins.toolchainDir, "jdk"),
        },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    const parsed = JSON.parse(result.stdout);
    assert.equal(parsed.bundledNode, process.versions.node);
    assert.equal(parsed.bundledJdk, 17);
    assert.equal(parsed.systemJdk, 17);
    assert.deepEqual(parsed.roots, [
      "android-home",
      "android-sdk-root",
      "studio",
      "toolchain",
    ]);

    const locked = path.join(root, "locked");
    fs.mkdirSync(locked);
    fs.chmodSync(locked, 0o555);
    const lockedScript = `
      import { probeToolchain } from ${JSON.stringify(path.join(here, "probe.mjs"))};
      import { loadPins } from ${JSON.stringify(path.join(here, "plan.mjs"))};
      import fs from "node:fs";
      const pins = loadPins(fs.readFileSync(${JSON.stringify(path.join(here, "pins.json"))}, "utf8"));
      const snapshot = probeToolchain(${JSON.stringify(root)}, pins, null);
      const home = snapshot.sdkRoots.find((item) => item.id === "android-home");
      console.log(JSON.stringify({ writable: home?.writable ?? null }));
    `;
    const lockedRun = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", lockedScript],
      {
        encoding: "utf8",
        env: { ...process.env, ANDROID_HOME: locked },
      },
    );
    fs.chmodSync(locked, 0o755);
    assert.equal(lockedRun.status, 0, lockedRun.stderr);
    assert.equal(JSON.parse(lockedRun.stdout).writable, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
