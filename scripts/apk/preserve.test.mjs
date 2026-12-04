import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { restoreFiles, snapshotFiles } from "./build-apk.mjs";

test("prebuild edits to package files are restored, and a new file is removed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-preserve-"));
  const pkg = path.join(dir, "package.json");
  const lock = path.join(dir, "package-lock.json");
  const created = path.join(dir, "extra.json");
  fs.writeFileSync(pkg, "{\"android\":\"expo start --android\"}\n");
  fs.writeFileSync(lock, "{\"lock\":1}\n");
  const before = snapshotFiles([pkg, lock, created]);

  fs.writeFileSync(pkg, "{\"android\":\"expo run:android\"}\n");
  fs.writeFileSync(lock, "{\"lock\":2}\n");
  fs.writeFileSync(created, "{}\n");
  restoreFiles(before);

  assert.equal(fs.readFileSync(pkg, "utf8"), "{\"android\":\"expo start --android\"}\n");
  assert.equal(fs.readFileSync(lock, "utf8"), "{\"lock\":1}\n");
  assert.equal(fs.existsSync(created), false);
  fs.rmSync(dir, { recursive: true, force: true });
});
