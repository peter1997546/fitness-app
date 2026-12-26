import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { apkProblem, zipEntryNames } from "./check-apk-artifact.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const checker = path.join(repoRoot, "scripts/check-apk-artifact.mjs");
const rpZip = path.join(
  repoRoot,
  ".cursor/skills/verify-fitness-app/scripts/fixtures/rp-fitness-backup.zip",
);

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function storedZip(name, data) {
  const nameBytes = Buffer.from(name, "utf8");
  const payload = Buffer.from(data);
  const crc = crc32(payload);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(payload.length, 18);
  local.writeUInt32LE(payload.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(payload.length, 20);
  central.writeUInt32LE(payload.length, 24);
  central.writeUInt16LE(nameBytes.length, 28);
  const localPart = Buffer.concat([local, nameBytes, payload]);
  const centralPart = Buffer.concat([central, nameBytes]);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(centralPart.length, 12);
  eocd.writeUInt32LE(localPart.length, 16);
  return Buffer.concat([localPart, centralPart, eocd]);
}

function runChecker(apkPath) {
  return spawnSync(process.execPath, [checker, apkPath], {
    encoding: "utf8",
  });
}

test("a zip whose only entry is manifest.json is not an APK", () => {
  const bytes = fs.readFileSync(rpZip);
  assert.deepEqual(zipEntryNames(bytes), ["manifest.json"]);
  assert.match(
    apkProblem(bytes, "backup.zip") ?? "",
    /zip archive without AndroidManifest.xml/,
  );
});

test("a zip that contains AndroidManifest.xml is accepted as an APK", () => {
  const bytes = storedZip("AndroidManifest.xml", "manifest");
  assert.deepEqual(zipEntryNames(bytes), ["AndroidManifest.xml"]);
  assert.equal(apkProblem(bytes, "app.apk"), null);
});

test("the checker command fails a non-APK zip and passes a zip with AndroidManifest.xml", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-check-"));
  const zipPath = path.join(dir, "backup.apk");
  const apkPath = path.join(dir, "app.apk");
  fs.copyFileSync(rpZip, zipPath);
  fs.writeFileSync(apkPath, storedZip("AndroidManifest.xml", "manifest"));
  const zipRun = runChecker(zipPath);
  const apkRun = runChecker(apkPath);
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(zipRun.status, 1);
  assert.match(zipRun.stderr, /without AndroidManifest.xml/);
  assert.equal(apkRun.status, 0);
  assert.match(apkRun.stdout, /apk /);
});
