import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { ensureSdk } from "./fetch.mjs";
import { loadPins } from "./plan.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));
const licenseHash = "24333f8a63b6825ea9c5514f83c2829b004d1fee";

/**
 * @param {string} file
 * @param {string} text
 */
function writeExecutable(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  fs.chmodSync(file, 0o755);
}

test("ensureSdk passes y to the JVM and the license file is written", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-sdk-"));
  const sdkRoot = path.join(root, "android-sdk");
  const jdkHome = path.join(root, "jdk");
  try {
    writeExecutable(
      path.join(sdkRoot, "cmdline-tools", "latest", "bin", "sdkmanager"),
      "#!/bin/sh\nexit 0\n",
    );
    writeExecutable(
      path.join(jdkHome, "bin", "java"),
      `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
const stdin = fs.readFileSync(0, "utf8");
const args = process.argv.slice(2);
const accepted = stdin.split(/\\r?\\n/).includes("y");
const sdkArg = args.find((arg) => arg.startsWith("--sdk_root="));
if (!accepted || !sdkArg || !args.includes("com.android.sdklib.tool.sdkmanager.SdkManagerCli")) {
  process.exit(2);
}
const sdk = sdkArg.slice("--sdk_root=".length);
if (args.includes("--licenses")) {
  const file = path.join(sdk, "licenses", "android-sdk-license");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "\\n${licenseHash}\\n");
}
if (args.includes("--install")) {
  const ndk = path.join(sdk, "ndk", "27.1.12297006");
  fs.mkdirSync(ndk, { recursive: true });
  fs.writeFileSync(path.join(ndk, "package.xml"), "<package/>\\n");
}
`,
    );
    const sdkPlan = {
      rootId: "toolchain",
      install: ["ndk;27.1.12297006"],
      fetchCmdlineTools: false,
      ensurePlatformAlias: false,
      error: null,
    };
    const snapshot = { sdkRoots: [{ id: "toolchain", path: sdkRoot }] };
    await ensureSdk(root, pins, sdkPlan, snapshot, jdkHome);
    const license = fs.readFileSync(
      path.join(sdkRoot, "licenses", "android-sdk-license"),
      "utf8",
    );
    assert.match(license, new RegExp(licenseHash));
    assert.equal(
      fs.existsSync(path.join(sdkRoot, "ndk", "27.1.12297006", "package.xml")),
      true,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
