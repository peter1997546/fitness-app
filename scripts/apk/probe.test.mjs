import assert from "node:assert/strict";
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
