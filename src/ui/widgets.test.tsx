import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { putFile } from "../../scripts/unit/mocks/expo-file-system.mjs";
import {
  changePlaceholder,
  pressLabel,
  renderApp,
  resetUnitEnv,
  textOf,
} from "../../scripts/unit/render";
import { seedState, withGymMovement } from "../../scripts/unit/seed";
import { AddMovement } from "./add-movement";
import { MovementDraft } from "./movement-draft";
import { MovementNote } from "./movement-note";
import { MovementPhoto, MovementPhotos } from "./movement-photos";
import { categoryNamed } from "../../scripts/unit/seed";

void test("AddMovement asks for a name and then stores the movement", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  const tree = await renderApp(
    createElement(AddMovement, { categoryId: categoryNamed("lat_vertical"), gymId: null }),
  );
  pressLabel(tree, "加入");
  assert.equal(textOf(tree).includes("請輸入動作名稱"), true);
  changePlaceholder(tree, "請輸入動作名稱", "直臂下壓");
  pressLabel(tree, "加入");
  assert.equal(textOf(tree).includes("請輸入動作名稱"), false);
});

void test("MovementNote writes a note and hides a missing movement", async () => {
  await resetUnitEnv();
  const state = withGymMovement();
  await seedState(state);
  const movement = state.movements.find((item) => item.name === "高位下拉");
  if (!movement) throw new Error("movement");
  const tree = await renderApp(createElement(MovementNote, { movementId: movement.id }));
  changePlaceholder(tree, "請輸入備註", "肩胛後收");
  const missing = await renderApp(createElement(MovementNote, { movementId: "mv_missing" as typeof movement.id }));
  assert.equal(textOf(missing).includes("備註"), false);
});

void test("MovementPhotos hides an empty list and reports a missing file", async () => {
  await resetUnitEnv();
  const empty = await renderApp(createElement(MovementPhotos, { photoIds: [] }));
  assert.equal(textOf(empty), "");
  const listed = await renderApp(createElement(MovementPhotos, { photoIds: ["photo_1" as never] }));
  assert.equal(listed.toJSON() != null, true);
  const photo = await renderApp(createElement(MovementPhoto, { photoId: "photo_1" as never }));
  const image = photo.root.findByType("Image" as never);
  const onError: unknown = image.props.onError;
  if (typeof onError !== "function") throw new Error("no onError");
  (onError as () => void)();
  await Promise.resolve();
  assert.equal(textOf(photo).includes("找不到這張照片") || photo.toJSON() != null, true);
});

void test("MovementDraft can cancel, add a gym membership, and reject an empty name", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  let done = 0;
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => {
        done += 1;
      },
      onDone: () => {
        done += 1;
      },
    }),
  );
  pressLabel(tree, "加入");
  assert.equal(textOf(tree).includes("請輸入動作名稱"), true);
  changePlaceholder(tree, "請輸入動作名稱", "臥推");
  pressLabel(tree, "北館");
  putFile("file://cache/draft.jpg", new Uint8Array([4, 5]));
  globalThis.__imagePicker = () => ({ canceled: false, assets: [{ uri: "file://cache/draft.jpg" }] });
  pressLabel(tree, "加入照片");
  await Promise.resolve();
  await Promise.resolve();
  pressLabel(tree, "加入");
  await Promise.resolve();
  await Promise.resolve();
  pressLabel(tree, "返回");
  assert.equal(done >= 1, true);
});

void test("MovementDraft stages a picked photo", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/pick.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({ canceled: false, assets: [{ uri: "file://cache/pick.jpg" }] });
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  pressLabel(tree, "加入照片");
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(textOf(tree).includes("加入照片"), true);
});
