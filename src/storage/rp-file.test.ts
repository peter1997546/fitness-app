import assert from "node:assert/strict";
import { test } from "node:test";
import {
  putFile,
  resetFileSystem,
} from "../../scripts/unit/mocks/expo-file-system.mjs";
import { openRpBackup } from "./rp-file";

void test("openRpBackup reads a local file handle", async () => {
  resetFileSystem();
  putFile("file://cache/backup.zip", new Uint8Array([9, 8, 7, 6]));
  const opened = await openRpBackup("file://cache/backup.zip");
  assert.equal(opened.reader.size, 4);
  assert.deepEqual(Array.from(opened.reader.read(1, 2)), [8, 7]);
  opened.close();
});

void test("openRpBackup falls back to fetch when the handle cannot open", async () => {
  resetFileSystem();
  const original = globalThis.fetch;
  globalThis.fetch = () =>
    Promise.resolve(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));
  try {
    const opened = await openRpBackup("file://missing.zip");
    assert.equal(opened.reader.size, 3);
    assert.deepEqual(Array.from(opened.reader.read(0, 3)), [1, 2, 3]);
    opened.close();
  } finally {
    globalThis.fetch = original;
  }
});

void test("openRpBackup rejects a handle whose size is missing", async () => {
  resetFileSystem();
  putFile("file://cache/backup.zip", new Uint8Array([9, 8, 7, 6]));
  globalThis.__fileSizeNull = true;
  const original = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(null, { status: 404 }));
  try {
    await assert.rejects(() => openRpBackup("file://cache/backup.zip"), /file/);
  } finally {
    globalThis.__fileSizeNull = false;
    globalThis.fetch = original;
  }
});

void test("openRpBackup throws when fetch fails", async () => {
  resetFileSystem();
  const original = globalThis.fetch;
  globalThis.fetch = () => Promise.resolve(new Response(null, { status: 404 }));
  try {
    await assert.rejects(() => openRpBackup("file://missing.zip"), /file/);
  } finally {
    globalThis.fetch = original;
  }
});
