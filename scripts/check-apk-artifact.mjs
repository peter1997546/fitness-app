#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const defaultApkPath = path.join(repoRoot, "dist", "fitness-app.apk");
const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const ANDROID_MANIFEST = "AndroidManifest.xml";

/** @param {string} message */
function fail(message) {
  console.error(message);
  process.exit(1);
}

/** @param {Buffer} bytes */
function findEocd(bytes) {
  const min = Math.max(0, bytes.length - 22 - 65535);
  for (let offset = bytes.length - 22; offset >= min; offset -= 1) {
    if (bytes.readUInt32LE(offset) !== EOCD) continue;
    const commentLength = bytes.readUInt16LE(offset + 20);
    if (offset + 22 + commentLength === bytes.length) return offset;
  }
  return -1;
}

/**
 * @param {Buffer} bytes
 * @returns {string[] | null}
 */
export function zipEntryNames(bytes) {
  if (bytes.length < 22) return null;
  const eocd = findEocd(bytes);
  if (eocd < 0) return null;
  const count = bytes.readUInt16LE(eocd + 10);
  let offset = bytes.readUInt32LE(eocd + 16);
  const names = [];
  for (let index = 0; index < count; index += 1) {
    if (offset + 46 > bytes.length) return null;
    if (bytes.readUInt32LE(offset) !== CENTRAL) return null;
    const nameLength = bytes.readUInt16LE(offset + 28);
    const extraLength = bytes.readUInt16LE(offset + 30);
    const commentLength = bytes.readUInt16LE(offset + 32);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > bytes.length) return null;
    names.push(bytes.subarray(nameStart, nameEnd).toString("utf8"));
    offset = nameEnd + extraLength + commentLength;
  }
  return names;
}

/**
 * @param {Buffer} bytes
 * @param {string} apkPath
 * @returns {string | null}
 */
export function apkProblem(bytes, apkPath) {
  if (bytes.length < 4) return `${apkPath} is too small to be an APK`;
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return `${apkPath} is not a zip archive`;
  }
  const names = zipEntryNames(bytes);
  if (!names) return `${apkPath} is not a zip archive`;
  if (!names.includes(ANDROID_MANIFEST)) {
    return `${apkPath} is a zip archive without ${ANDROID_MANIFEST}`;
  }
  return null;
}

/** @param {string} apkPath */
function main(apkPath) {
  if (!fs.existsSync(apkPath)) fail(`missing ${apkPath}`);
  const bytes = fs.readFileSync(apkPath);
  const problem = apkProblem(bytes, apkPath);
  if (problem) fail(problem);
  console.log(`apk ${apkPath} ${bytes.length} bytes`);
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main(process.argv[2] ? path.resolve(process.argv[2]) : defaultApkPath);
}
