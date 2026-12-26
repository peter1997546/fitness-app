import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {
  npmSnapshot,
  restoreFiles,
  snapshotFiles,
  syncBuildTree,
} from "./build-apk.mjs";
import { planNpmCi } from "./plan.mjs";

test("prebuild edits to package files are restored, and a new file is removed", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-preserve-"));
  const pkg = path.join(dir, "package.json");
  const lock = path.join(dir, "package-lock.json");
  const created = path.join(dir, "extra.json");
  fs.writeFileSync(pkg, '{"android":"expo start --android"}\n');
  fs.writeFileSync(lock, '{"lock":1}\n');
  const before = snapshotFiles([pkg, lock, created]);

  fs.writeFileSync(pkg, '{"android":"expo run:android"}\n');
  fs.writeFileSync(lock, '{"lock":2}\n');
  fs.writeFileSync(created, "{}\n");
  restoreFiles(before);

  assert.equal(
    fs.readFileSync(pkg, "utf8"),
    '{"android":"expo start --android"}\n',
  );
  assert.equal(fs.readFileSync(lock, "utf8"), '{"lock":1}\n');
  assert.equal(fs.existsSync(created), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("npm ci runs when the short build root has node_modules but no expo", () => {
  const buildRoot = fs.mkdtempSync(path.join(os.tmpdir(), "apk-npm-"));
  const lock = path.join(buildRoot, "package-lock.json");
  fs.writeFileSync(lock, "{}\n");
  const lockTime = new Date("2026-01-01T00:00:00Z");
  fs.utimesSync(lock, lockTime, lockTime);
  fs.mkdirSync(path.join(buildRoot, "node_modules"));
  try {
    assert.equal(planNpmCi(npmSnapshot(buildRoot)).run, true);
    fs.mkdirSync(path.join(buildRoot, "node_modules", "expo", "bin"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(buildRoot, "node_modules", "expo", "bin", "cli"),
      "cli\n",
    );
    assert.equal(planNpmCi(npmSnapshot(buildRoot)).run, false);
  } finally {
    fs.rmSync(buildRoot, { recursive: true, force: true });
  }
});

test("the short build tree copies source files and leaves node_modules in place", () => {
  const checkout = fs.mkdtempSync(path.join(os.tmpdir(), "apk-src-"));
  const buildRoot = fs.mkdtempSync(path.join(os.tmpdir(), "apk-build-"));
  fs.mkdirSync(path.join(checkout, "src"));
  fs.writeFileSync(path.join(checkout, "src", "app.txt"), "one\n");
  fs.mkdirSync(path.join(checkout, "node_modules", "expo"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(checkout, "node_modules", "expo", "index.js"),
    "skip\n",
  );
  fs.mkdirSync(path.join(buildRoot, "node_modules", "expo"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(buildRoot, "node_modules", "expo", "index.js"),
    "keep\n",
  );
  try {
    syncBuildTree(checkout, buildRoot);
    assert.equal(
      fs.readFileSync(path.join(buildRoot, "src", "app.txt"), "utf8"),
      "one\n",
    );
    assert.equal(
      fs.existsSync(path.join(buildRoot, "node_modules", "expo", "index.js")),
      true,
    );
    assert.equal(
      fs.readFileSync(
        path.join(buildRoot, "node_modules", "expo", "index.js"),
        "utf8",
      ),
      "keep\n",
    );
    fs.rmSync(path.join(checkout, "src", "app.txt"));
    syncBuildTree(checkout, buildRoot);
    assert.equal(fs.existsSync(path.join(buildRoot, "src", "app.txt")), false);
    assert.equal(
      fs.readFileSync(
        path.join(buildRoot, "node_modules", "expo", "index.js"),
        "utf8",
      ),
      "keep\n",
    );
  } finally {
    fs.rmSync(checkout, { recursive: true, force: true });
    fs.rmSync(buildRoot, { recursive: true, force: true });
  }
});
