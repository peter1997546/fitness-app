#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const apkPath = path.join(repoRoot, "dist", "fitness-app.apk");

/** @param {string} message */
function fail(message) {
  console.error(message);
  process.exit(1);
}

if (!fs.existsSync(apkPath)) fail(`missing ${apkPath}`);
const bytes = fs.readFileSync(apkPath);
if (bytes.length < 4) fail(`${apkPath} is too small to be an APK`);
if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
  fail(`${apkPath} is not a zip archive`);
}
console.log(`apk ${apkPath} ${bytes.length} bytes`);
