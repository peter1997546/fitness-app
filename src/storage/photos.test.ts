import assert from "node:assert/strict";
import { test } from "node:test";
import { putFile, readFile, resetFileSystem } from "../../scripts/unit/mocks/expo-file-system.mjs";
import { deletePhoto, photoUri, writePhoto } from "./photos";

test("photoUri points at the document photos folder", () => {
  resetFileSystem();
  assert.equal(photoUri("photo_1" as never), "file://document/photos/photo_1.jpg");
});

test("writePhoto copies the source and deletePhoto removes it", async () => {
  resetFileSystem();
  putFile("file://cache/in.jpg", new Uint8Array([1, 2, 3]));
  await writePhoto("photo_1" as never, "file://cache/in.jpg");
  assert.deepEqual(Array.from(readFile("file://document/photos/photo_1.jpg") ?? []), [1, 2, 3]);
  await deletePhoto("photo_1" as never);
  assert.equal(readFile("file://document/photos/photo_1.jpg"), null);
  await deletePhoto("photo_1" as never);
});
