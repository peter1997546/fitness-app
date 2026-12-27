import assert from "node:assert/strict";
import { test } from "node:test";
import {
  File,
  putFile,
  readFile,
  resetFileSystem,
  throwNonError,
} from "../../scripts/unit/mocks/expo-file-system.mjs";
import {
  Directory,
  Paths,
} from "../../scripts/unit/mocks/expo-file-system.mjs";
import { deletePhoto, photoUri, writePhoto } from "./photos";

void test("photoUri points at the document photos folder", () => {
  resetFileSystem();
  assert.equal(
    photoUri("photo_1" as never),
    "file://document/photos/photo_1.jpg",
  );
});

void test("writePhoto copies the source and deletePhoto removes it", async () => {
  resetFileSystem();
  putFile("file://cache/in.jpg", new Uint8Array([1, 2, 3]));
  await writePhoto("photo_1" as never, "file://cache/in.jpg");
  assert.equal(new Directory(Paths.document, "photos").exists, true);
  const stored: unknown = readFile("file://document/photos/photo_1.jpg");
  assert.equal(stored instanceof Uint8Array, true);
  assert.deepEqual(Array.from(stored as Uint8Array), [1, 2, 3]);
  await deletePhoto("photo_1" as never);
  assert.equal(readFile("file://document/photos/photo_1.jpg"), null);
  await deletePhoto("photo_1" as never);
});

void test("deletePhoto rejects when the file delete throws", async () => {
  resetFileSystem();
  putFile("file://document/photos/photo_1.jpg", new Uint8Array([1]));
  const original = Object.getOwnPropertyDescriptor(File.prototype, "delete");
  File.prototype.delete = () => {
    throw new Error("disk");
  };
  try {
    await assert.rejects(() => deletePhoto("photo_1" as never), /disk/);
  } finally {
    if (original) Object.defineProperty(File.prototype, "delete", original);
  }
});

void test("deletePhoto wraps a non-error throw", async () => {
  resetFileSystem();
  putFile("file://document/photos/photo_1.jpg", new Uint8Array([1]));
  const original = Object.getOwnPropertyDescriptor(File.prototype, "delete");
  File.prototype.delete = () => {
    throwNonError();
  };
  try {
    await assert.rejects(() => deletePhoto("photo_1" as never), /delete/);
  } finally {
    if (original) Object.defineProperty(File.prototype, "delete", original);
  }
});
