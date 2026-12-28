import assert from "node:assert/strict";
import { test } from "node:test";
import { act, createElement } from "react";
import { File, putFile } from "../../scripts/unit/mocks/expo-file-system.mjs";
import { routerCalls } from "../../scripts/unit/mocks/expo-router.mjs";
import {
  changePlaceholder,
  flushUpdates,
  pressLabel,
  renderApp,
  resetUnitEnv,
  submitPlaceholder,
  textOf,
} from "../../scripts/unit/render";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  program,
  seedState,
  SNAPSHOT_KEY,
  withGymMovement,
  withPlan,
} from "../../scripts/unit/seed";
import { addGym } from "../domain/gym";
import { parseSnapshot } from "../domain/snapshot";
import { photoUri } from "../storage/photos";
import { AddMovement } from "./add-movement";
import { MovementDraft } from "./movement-draft";
import { MovementNote } from "./movement-note";
import { MovementPhoto, MovementPhotos } from "./movement-photos";
import { categoryNamed } from "../../scripts/unit/seed";

void test("AddMovement asks for a name and then stores the movement", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  const tree = await renderApp(
    createElement(AddMovement, {
      categoryId: categoryNamed("lat_vertical"),
      gymId: null,
    }),
  );
  pressLabel(tree, "加入");
  assert.equal(textOf(tree).includes("請輸入動作名稱"), true);
  changePlaceholder(tree, "請輸入動作名稱", "直臂下壓");
  pressLabel(tree, "加入");
  await flushUpdates();
  assert.equal(textOf(tree).includes("請輸入動作名稱"), false);
  const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!raw) throw new Error("snapshot");
  const stored = parseSnapshot(JSON.parse(raw), program);
  assert.equal(
    stored.movements.some((item) => item.name === "直臂下壓"),
    true,
  );
});

void test("MovementNote writes a note and hides a missing movement", async () => {
  await resetUnitEnv();
  const state = withGymMovement();
  await seedState(state);
  const movement = state.movements.find((item) => item.name === "高位下拉");
  if (!movement) throw new Error("movement");
  const tree = await renderApp(
    createElement(MovementNote, { movementId: movement.id }),
  );
  changePlaceholder(tree, "請輸入備註", "肩胛後收");
  await flushUpdates();
  assert.equal(
    tree.root.findByProps({ placeholder: "請輸入備註" }).props["value"],
    "肩胛後收",
  );
  const noted = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!noted) throw new Error("snapshot");
  assert.equal(
    parseSnapshot(JSON.parse(noted), program).movements.find(
      (item) => item.id === movement.id,
    )?.note,
    "肩胛後收",
  );
  const missing = await renderApp(
    createElement(MovementNote, {
      movementId: "mv_missing" as typeof movement.id,
    }),
  );
  assert.equal(textOf(missing).includes("備註"), false);
});

void test("MovementPhotos hides an empty list and reports a missing file", async () => {
  await resetUnitEnv();
  const empty = await renderApp(
    createElement(MovementPhotos, { photoIds: [] }),
  );
  assert.equal(textOf(empty), "");
  const listed = await renderApp(
    createElement(MovementPhotos, { photoIds: ["photo_1" as never] }),
  );
  const listedImage = listed.root.findByType("Image");
  assert.deepEqual(listedImage.props["source"], {
    uri: photoUri("photo_1" as never),
  });
  const photo = await renderApp(
    createElement(MovementPhoto, { photoId: "photo_1" as never }),
  );
  const image = photo.root.findByType("Image");
  const onError: unknown = image.props["onError"];
  if (typeof onError !== "function") throw new Error("no onError");
  act(() => {
    (onError as () => void)();
  });
  assert.equal(textOf(photo).includes("找不到這張照片"), true);
});

void test("MovementDraft can cancel, add a gym membership, and reject an empty name", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  let cancelled = 0;
  let finished = 0;
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => {
        cancelled += 1;
      },
      onDone: () => {
        finished += 1;
      },
    }),
  );
  assert.equal(textOf(tree).includes("刪除"), false);
  assert.equal(
    tree.root.findAllByProps({ testID: "draft-photo-list" }).length,
    0,
  );
  pressLabel(tree, "加入");
  assert.equal(textOf(tree).includes("請輸入動作名稱"), true);
  changePlaceholder(tree, "請輸入動作名稱", "臥推");
  const gym = tree.root
    .findAllByProps({ accessibilityLabel: "北館" })
    .find((node) => node.props["onPress"] && "aria-selected" in node.props);
  if (!gym) throw new Error("gym");
  assert.equal(gym.props["aria-selected"], false);
  pressLabel(tree, "北館");
  assert.equal(
    tree.root
      .findAllByProps({ accessibilityLabel: "北館" })
      .find((node) => node.props["onPress"] && "aria-selected" in node.props)
      ?.props["aria-selected"],
    true,
  );
  pressLabel(tree, "北館");
  assert.equal(
    tree.root
      .findAllByProps({ accessibilityLabel: "北館" })
      .find((node) => node.props["onPress"] && "aria-selected" in node.props)
      ?.props["aria-selected"],
    false,
  );
  pressLabel(tree, "北館");
  putFile("file://cache/draft.jpg", new Uint8Array([4, 5]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/draft.jpg" }],
  });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 1);
  assert.equal(
    tree.root.findAllByProps({ testID: "draft-photo-list" }).length,
    1,
  );
  pressLabel(tree, "刪除");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 0);
  pressLabel(tree, "加入照片");
  await flushUpdates();
  submitPlaceholder(tree, "請輸入動作名稱");
  await flushUpdates();
  assert.equal(finished, 1);
  const drafted = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!drafted) throw new Error("snapshot");
  const created = parseSnapshot(JSON.parse(drafted), program).movements.find(
    (item) => item.name === "臥推",
  );
  if (!created) throw new Error("movement");
  assert.equal(created.photoIds.length, 1);
  assert.equal(created.gymIds.length, 1);
  pressLabel(tree, "刪除");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 0);
  const afterDelete = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!afterDelete) throw new Error("snapshot");
  assert.equal(
    parseSnapshot(JSON.parse(afterDelete), program).movements.find(
      (item) => item.id === created.id,
    )?.photoIds.length,
    0,
  );
  pressLabel(tree, "返回");
  await flushUpdates();
  assert.equal(cancelled, 1);
});

void test("MovementDraft offers a gym when none exist", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  assert.equal(textOf(tree).includes("還沒有健身房"), true);
  pressLabel(tree, "新增健身房");
  assert.deepEqual(routerCalls().at(-1), ["push", { pathname: "/gyms" }]);
});

void test("MovementDraft leaves an unselected gym off the new movement", async () => {
  await resetUnitEnv();
  const seeded = withGymMovement();
  const second = addGym(seeded, { name: "南館" });
  if (!second.ok) throw new Error(second.reason);
  await seedState(second.state);
  let finished = 0;
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => {
        finished += 1;
      },
    }),
  );
  changePlaceholder(tree, "請輸入動作名稱", "上斜臥推");
  pressLabel(tree, "北館");
  pressLabel(tree, "加入");
  await flushUpdates();
  assert.equal(finished, 1);
  const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!raw) throw new Error("snapshot");
  const stored = parseSnapshot(JSON.parse(raw), program);
  const created = stored.movements.find((item) => item.name === "上斜臥推");
  if (!created) throw new Error("movement");
  assert.deepEqual(created.gymIds, seeded.gyms[0] ? [seeded.gyms[0].id] : []);
  assert.equal(created.gymIds.includes(second.gymId), false);
});

void test("MovementDraft ignores a denied, cancelled, or empty photo pick", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  globalThis.__imagePermission = () => ({ granted: false });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 0);
  globalThis.__imagePermission = () => ({ granted: true });
  globalThis.__imagePicker = () => ({ canceled: true, assets: [] });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 0);
  globalThis.__imagePicker = () => ({ canceled: false, assets: [{}] });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 0);
  globalThis.__imagePicker = () => ({ canceled: false, assets: [] });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 0);
});

void test("MovementDraft reports a photo file it cannot write", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/missing-draft.jpg" }],
  });
  let finished = 0;
  const failing = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => {
        finished += 1;
      },
    }),
  );
  changePlaceholder(failing, "請輸入動作名稱", "飛鳥");
  pressLabel(failing, "加入照片");
  await flushUpdates();
  pressLabel(failing, "加入");
  await flushUpdates();
  assert.equal(textOf(failing).includes("無法加入照片"), true);
  assert.equal(finished, 0);
});

void test("MovementDraft stages a picked photo", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/pick.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/pick.jpg" }],
  });
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  pressLabel(tree, "加入照片");
  await flushUpdates();
  const image = tree.root.findByType("Image");
  assert.deepEqual(image.props["source"], { uri: "file://cache/pick.jpg" });
  assert.equal(tree.root.findAllByProps({ testID: "staged-1" }).length, 1);
  putFile("file://cache/pick-2.jpg", new Uint8Array([2]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/pick-2.jpg" }],
  });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(tree.root.findAllByProps({ testID: "staged-2" }).length, 1);
  pressLabel(tree, "刪除");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 1);
  pressLabel(tree, "刪除");
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 0);
});

void test("MovementDraft drops a saved photo when the file delete fails", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/fail.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/fail.jpg" }],
  });
  let finished = 0;
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => {
        finished += 1;
      },
    }),
  );
  changePlaceholder(tree, "請輸入動作名稱", "臥推");
  pressLabel(tree, "加入照片");
  await flushUpdates();
  submitPlaceholder(tree, "請輸入動作名稱");
  await flushUpdates();
  assert.equal(finished, 1);
  const drafted = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!drafted) throw new Error("snapshot");
  const created = parseSnapshot(JSON.parse(drafted), program).movements.find(
    (item) => item.name === "臥推",
  );
  if (!created) throw new Error("movement");
  assert.equal(created.photoIds.length, 1);
  const originalDelete = Object.getOwnPropertyDescriptor(
    File.prototype,
    "delete",
  );
  File.prototype.delete = () => {
    throw new Error("disk");
  };
  try {
    pressLabel(tree, "刪除");
    await flushUpdates();
  } finally {
    if (originalDelete) {
      Object.defineProperty(File.prototype, "delete", originalDelete);
    }
  }
  assert.equal(tree.root.findAllByType("Image").length, 0);
  const afterDelete = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!afterDelete) throw new Error("snapshot");
  assert.equal(
    parseSnapshot(JSON.parse(afterDelete), program).movements.find(
      (item) => item.id === created.id,
    )?.photoIds.length,
    0,
  );
});
