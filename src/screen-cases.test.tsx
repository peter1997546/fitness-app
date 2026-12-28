import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { createElement } from "react";
import { putFile, readFile } from "../scripts/unit/mocks/expo-file-system.mjs";
import { routerCalls } from "../scripts/unit/mocks/expo-router.mjs";
import {
  byTestId,
  changePlaceholder,
  changeText,
  flushUpdates,
  press,
  pressLabel,
  renderApp,
  resetUnitEnv,
  submitPlaceholder,
  textOf,
} from "../scripts/unit/render";
import {
  program,
  seedState,
  withGymMovement,
  withLoggedSet,
  withPhoto,
  withPlan,
  withRankedGym,
  withSavedPlan,
} from "../scripts/unit/seed";
import { adoptPlan } from "./domain/session";
import DayScreen from "./app/day/[dayId]";
import GymScreen from "./app/gyms/[gymId]";
import ImportRp from "./app/import-rp";
import LogScreen from "./app/log/[dayId]/[blockId]";
import Manual from "./app/manual";
import MovementScreen from "./app/movements/[movementId]";
import Movements from "./app/movements/index";
import Plans from "./app/plans";
import { placedWeek } from "./domain/placed-week";

void test("day screen names the current gym", async () => {
  await resetUnitEnv();
  const state = withGymMovement();
  await seedState(state);
  const day = state.plan?.week.days[0];
  if (!day) throw new Error("day");
  globalThis.__routeParams = { dayId: day.id };
  const tree = await renderApp(createElement(DayScreen));
  assert.equal(textOf(tree).includes("這次在 北館"), true);
});

void test("log screen records a set, shows history, and saves", async () => {
  await resetUnitEnv();
  const state = withLoggedSet();
  await seedState(state);
  const day = state.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("plan");
  globalThis.__routeParams = { dayId: day.id, blockId: block.id };
  const tree = await renderApp(createElement(LogScreen));
  assert.equal(textOf(tree).includes("選動作"), true);
  pressLabel(tree, "高位下拉");
  assert.equal(textOf(tree).includes("換動作"), true);
  changeText(tree, "set-weight-0", "55");
  changeText(tree, "set-reps-0", "7");
  assert.equal(byTestId(tree, "set-weight-0").props["value"], "55");
  assert.equal(byTestId(tree, "set-reps-0").props["value"], "7");
  press(tree, "save-log");
  await flushUpdates();
  assert.equal(byTestId(tree, "set-weight-0").props["value"], "55");
  assert.equal(byTestId(tree, "set-reps-0").props["value"], "7");
  assert.equal(textOf(tree).includes("已儲存"), true);
  assert.equal(textOf(tree).includes("歷史紀錄"), true);
  pressLabel(tree, "換動作");
  pressLabel(tree, "高位下拉");
  press(tree, "reset-peak");
  await flushUpdates();
  assert.equal(byTestId(tree, "set-weight-0").props["value"], "");
  assert.equal(byTestId(tree, "set-reps-0").props["value"], "");
});

void test("movement detail can add and the library can rank gym members", async () => {
  await resetUnitEnv();
  const state = withLoggedSet();
  await seedState(state);
  const movement = state.movements.find(
    (item) => item.name === "高位下拉" && item.gymIds.length > 0,
  );
  if (!movement) throw new Error("movement");
  globalThis.__routeParams = { movementId: movement.id };
  const detail = await renderApp(createElement(MovementScreen));
  globalThis.__imagePermission = () => ({ granted: false });
  pressLabel(detail, "加入照片");
  await flushUpdates();
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { movementId: movement.id };
  putFile("file://cache/pick.jpg", new Uint8Array([1, 2, 3]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/pick.jpg" }],
  });
  const withPhotoTree = await renderApp(createElement(MovementScreen));
  pressLabel(withPhotoTree, "加入照片");
  await flushUpdates();
  assert.equal(textOf(withPhotoTree).includes("刪除"), true);
  await resetUnitEnv();
  await seedState(state);
  const library = await renderApp(createElement(Movements));
  pressLabel(library, "背闊");
  pressLabel(library, "垂直拉");
  pressLabel(library, "北館");
  pressLabel(library, "編輯");
  await flushUpdates();
  assert.deepEqual(routerCalls().at(-1), [
    "push",
    {
      pathname: "/movements/[movementId]",
      params: { movementId: movement.id },
    },
  ]);
});

void test("ranked gym members can move and photos can be reordered or deleted", async () => {
  await resetUnitEnv();
  const ranked = withRankedGym();
  await seedState(ranked);
  const gym = ranked.gyms[0];
  if (!gym) throw new Error("gym");
  globalThis.__routeParams = { gymId: gym.id };
  const gymTree = await renderApp(createElement(GymScreen));
  pressLabel(gymTree, "背闊");
  pressLabel(gymTree, "垂直拉");
  pressLabel(gymTree, "下移");
  pressLabel(gymTree, "上移");
  pressLabel(gymTree, "已在這間");

  await resetUnitEnv();
  await seedState(ranked);
  const library = await renderApp(createElement(Movements));
  pressLabel(library, "背闊");
  pressLabel(library, "垂直拉");
  const first = ranked.movements.find((item) => item.name === "高位下拉");
  const second = ranked.movements.find((item) => item.name === "窄握下拉");
  if (!first || !second) throw new Error("ranked");
  const beforeFirst =
    textOf(library).indexOf(first.name) < textOf(library).indexOf(second.name);
  const down = library.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("rank-down-"),
  )[0];
  if (!down) throw new Error("rank down");
  press(library, String(down.props["testID"]));
  const afterDownFirst =
    textOf(library).indexOf(first.name) < textOf(library).indexOf(second.name);
  assert.equal(afterDownFirst, !beforeFirst);
  const up = library.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("rank-up-"),
  )[0];
  if (!up) throw new Error("rank up");
  press(library, String(up.props["testID"]));
  const afterUpFirst =
    textOf(library).indexOf(first.name) < textOf(library).indexOf(second.name);
  assert.equal(afterUpFirst, beforeFirst);

  await resetUnitEnv();
  const photos = withPhoto();
  await seedState(photos);
  const movement = photos.movements.find((item) => item.photoIds.length >= 2);
  if (!movement) throw new Error("photos");
  globalThis.__routeParams = { movementId: movement.id };
  const detail = await renderApp(createElement(MovementScreen));
  assert.equal(textOf(detail).includes("刪除"), true);
  pressLabel(detail, "下移");
  pressLabel(detail, "上移");
  const photosBefore = detail.root.findAllByType("Image").length;
  if (photosBefore < 2) throw new Error("photos");
  pressLabel(detail, "刪除");
  await flushUpdates();
  assert.equal(detail.root.findAllByType("Image").length, photosBefore - 1);
  pressLabel(detail, "刪除");
  await flushUpdates();
  assert.equal(detail.root.findAllByType("Image").length, 0);
  assert.equal(textOf(detail).includes("刪除"), false);
});

void test("library compose cancels and finishes a new movement", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  const tree = await renderApp(createElement(Movements));
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  pressLabel(tree, "加入動作");
  assert.equal(textOf(tree).includes("加入動作"), true);
  press(tree, "screen-back");
  assert.equal(textOf(tree).includes("垂直拉"), true);
  assert.equal(textOf(tree).includes("高位下拉"), true);
  pressLabel(tree, "加入動作");
  changePlaceholder(tree, "請輸入動作名稱", "直臂下壓");
  pressLabel(tree, "加入");
  await flushUpdates();
  assert.equal(textOf(tree).includes("直臂下壓"), true);
  assert.equal(textOf(tree).includes("垂直拉"), true);
});

void test("movement detail without a gym offers to add one", async () => {
  await resetUnitEnv();
  const state = withPlan(4);
  await seedState(state);
  const movement = state.movements[0];
  if (!movement) throw new Error("movement");
  globalThis.__routeParams = { movementId: movement.id };
  const tree = await renderApp(createElement(MovementScreen));
  assert.equal(textOf(tree).includes("還沒有健身房"), true);
  pressLabel(tree, "新增健身房");
  await flushUpdates();
  assert.deepEqual(routerCalls().at(-1), ["push", { pathname: "/gyms" }]);
});

void test("gym detail deletes after confirm and can cancel rename", async () => {
  await resetUnitEnv();
  const state = withGymMovement();
  await seedState(state);
  const gym = state.gyms[0];
  if (!gym) throw new Error("gym");
  globalThis.__routeParams = { gymId: gym.id };
  const tree = await renderApp(createElement(GymScreen));
  pressLabel(tree, "改名");
  pressLabel(tree, "取消");
  pressLabel(tree, "刪除");
  pressLabel(tree, "取消");
  pressLabel(tree, "刪除");
  pressLabel(tree, "刪除");
  await flushUpdates();
  assert.equal(textOf(tree).includes("找不到這間健身房"), true);
});

void test("plans can load a saved plan and ask before replacing an unsaved one", async () => {
  await resetUnitEnv();
  const saved = withSavedPlan("甲", 4);
  const unsaved = adoptPlan(saved, { week: placedWeek(program, 3) });
  await seedState(unsaved);
  const tree = await renderApp(createElement(Plans));
  pressLabel(tree, "甲");
  pressLabel(tree, "載入");
  assert.equal(textOf(tree).includes("目前這份還沒存"), true);
  pressLabel(tree, "取消");
  pressLabel(tree, "載入");
  pressLabel(tree, "仍要載入");
  await flushUpdates();
  assert.deepEqual(routerCalls().at(-1), ["replace", "/"]);
});

void test("plans detail rename submit, rename cancel, and delete cancel", async () => {
  await resetUnitEnv();
  await seedState(withSavedPlan("甲", 4));
  const tree = await renderApp(createElement(Plans));
  pressLabel(tree, "甲");
  pressLabel(tree, "改名");
  changePlaceholder(tree, "請輸入課表名稱", "丙");
  pressLabel(tree, "取消");
  assert.equal(textOf(tree).includes("甲"), true);
  assert.equal(textOf(tree).includes("丙"), false);
  pressLabel(tree, "改名");
  changePlaceholder(tree, "請輸入課表名稱", "乙");
  submitPlaceholder(tree, "請輸入課表名稱");
  await flushUpdates();
  assert.equal(textOf(tree).includes("乙"), true);
  pressLabel(tree, "刪除");
  assert.equal(textOf(tree).includes("刪除這個名稱後，紀錄還在。"), true);
  pressLabel(tree, "取消");
  assert.equal(textOf(tree).includes("乙"), true);
  assert.equal(textOf(tree).includes("刪除這個名稱後，紀錄還在。"), false);
  press(tree, "screen-back");
  assert.equal(textOf(tree).includes("已存課表"), true);
  assert.equal(textOf(tree).includes("乙"), true);
});

void test("manual review can save a named plan", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Manual));
  pressLabel(tree, "4 天");
  pressLabel(tree, "下一步");
  pressLabel(tree, "加入種類");
  pressLabel(tree, "胸");
  pressLabel(tree, "水平推");
  pressLabel(tree, "返回");
  pressLabel(tree, "返回");
  pressLabel(tree, "下一步");
  pressLabel(tree, "儲存課表");
  assert.equal(textOf(tree).includes("請輸入課表名稱"), true);
  changePlaceholder(tree, "請輸入課表名稱", "手排");
  pressLabel(tree, "儲存課表");
  await flushUpdates();
  assert.equal(textOf(tree).includes("請輸入課表名稱"), false);
  assert.deepEqual(routerCalls().at(-1), ["replace", "/"]);
});

void test("manual board edits days, reps, sets, order, and loads the six-day sheet", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Manual));
  press(tree, "load-six-day");
  assert.equal(textOf(tree).includes("自己排"), true);
  assert.equal(textOf(tree).includes("推 A"), true);
  press(tree, "manual-day-pull_a");
  assert.equal(textOf(tree).includes("垂直拉"), true);
  const low = tree.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("rep-low-"),
  )[0];
  const high = tree.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("rep-high-"),
  )[0];
  if (!low || !high) throw new Error("reps");
  const blockId = String(low.props["testID"]).slice("rep-low-".length);
  changeText(tree, `rep-low-${blockId}`, "5");
  changeText(tree, `rep-high-${blockId}`, "8");
  assert.equal(byTestId(tree, `rep-low-${blockId}`).props["value"], "5");
  assert.equal(byTestId(tree, `rep-high-${blockId}`).props["value"], "8");
  const sets = tree.root.findAll((node) =>
    isManualSetsId(node.props["testID"]),
  )[0];
  if (!sets) throw new Error("sets");
  const setsId = String(sets.props["testID"]);
  assert.equal(byTestId(tree, setsId).props["children"], "3 組");
  pressLabel(tree, "多一組");
  assert.equal(byTestId(tree, setsId).props["children"], "4 組");
  pressLabel(tree, "少一組");
  assert.equal(byTestId(tree, setsId).props["children"], "3 組");
  const orderBefore = manualSetOrder(tree);
  const down = tree.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("manual-down-"),
  )[0];
  if (!down) throw new Error("down");
  press(tree, String(down.props["testID"]));
  const orderAfterDown = manualSetOrder(tree);
  assert.notDeepEqual(orderAfterDown, orderBefore);
  const up = tree.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("manual-up-"),
  )[0];
  if (!up) throw new Error("up");
  press(tree, String(up.props["testID"]));
  assert.deepEqual(manualSetOrder(tree), orderBefore);
  const remove = tree.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("manual-remove-"),
  )[0];
  if (!remove) throw new Error("remove");
  press(tree, String(remove.props["testID"]));
  assert.equal(manualSetOrder(tree).length, orderBefore.length - 1);
  pressLabel(tree, "改天數");
  assert.equal(textOf(tree).includes("每週幾天"), true);
});

function isManualSetsId(testID: unknown): testID is string {
  return (
    typeof testID === "string" &&
    testID.startsWith("manual-sets-") &&
    !testID.startsWith("manual-sets-down-") &&
    !testID.startsWith("manual-sets-up-")
  );
}

function manualSetOrder(tree: Awaited<ReturnType<typeof renderApp>>): string[] {
  const ids: string[] = [];
  for (const node of tree.root.findAll((item) =>
    isManualSetsId(item.props["testID"]),
  )) {
    if (!isManualSetsId(node.props["testID"])) continue;
    const id = node.props["testID"];
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

void test("import reads a valid backup and reports a skipped photo", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  const manifest = {
    format: 1,
    exercises: [
      {
        id: "press",
        name: "臥推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [
          { muscleId: "chest", milli: 1000 },
          { muscleId: "front_delts", milli: 500 },
          { muscleId: "triceps", milli: 500 },
        ],
        photos: [{ fileName: "missing.jpg", sortOrder: 0 }],
      },
    ],
    gyms: [],
    program: [],
    slots: [],
    logs: [],
    ranks: [],
    savedPrograms: [],
  };
  putFile(
    "file://cache/ok.zip",
    storedZip(
      "manifest.json",
      new TextEncoder().encode(JSON.stringify(manifest)),
    ),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/ok.zip" }],
  });
  const tree = await renderApp(createElement(ImportRp));
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("照片沒讀入：missing.jpg"), true);
  press(tree, "rp-import-notice-dismiss");
  await flushUpdates();
  assert.equal(
    tree.root.findAllByProps({ testID: "rp-import-notice" }).length,
    0,
  );
});

void test("import stages a backup photo that includes bytes", async () => {
  await resetUnitEnv();
  const photo = new Uint8Array([9, 8, 7, 6]);
  const manifest = {
    format: 1,
    exercises: [
      {
        id: "press",
        name: "臥推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [
          { muscleId: "chest", milli: 1000 },
          { muscleId: "front_delts", milli: 500 },
          { muscleId: "triceps", milli: 500 },
        ],
        photos: [{ fileName: "press.jpg", sortOrder: 0 }],
      },
    ],
    gyms: [],
    program: [],
    slots: [],
    logs: [],
    ranks: [],
    savedPrograms: [],
  };
  putFile(
    "file://cache/photo.zip",
    storedZipEntries([
      {
        name: "manifest.json",
        data: new TextEncoder().encode(JSON.stringify(manifest)),
      },
      { name: "photos/press.jpg", data: photo },
    ]),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/photo.zip" }],
  });
  const tree = await renderApp(createElement(ImportRp));
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("讀入 1 個動作"), true);
  assert.equal(textOf(tree).includes("照片沒讀入"), false);
  assert.deepEqual(readFile("file://document/photos/photo_1.jpg"), photo);
  assert.equal(readFile("file://cache/rp-import-photo_1.jpg"), null);
});

void test("import reports a skipped exercise and a skipped gym name", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  const manifest = {
    format: 1,
    exercises: [
      {
        id: "back",
        name: "背孤立",
        tags: [{ muscleId: "back", categoryId: "isolation" }],
        credits: [],
        photos: [],
      },
    ],
    gyms: [{ id: "blank", name: "   ", exerciseIds: [], deprecatedIds: [] }],
    program: [],
    slots: [],
    logs: [],
    ranks: [],
    savedPrograms: [],
  };
  putFile(
    "file://cache/skip.zip",
    storedZip(
      "manifest.json",
      new TextEncoder().encode(JSON.stringify(manifest)),
    ),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/skip.zip" }],
  });
  const tree = await renderApp(createElement(ImportRp));
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("背孤立 這個種類不讀入"), true);
  assert.equal(textOf(tree).includes("健身房名稱不讀入"), true);
  assert.equal(textOf(tree).includes("略過 2 個"), true);
});

void test("manual review asks before overwriting a saved name", async () => {
  await resetUnitEnv();
  const saved = withSavedPlan("手排", 4);
  await seedState({ ...saved, plan: null });
  const tree = await renderApp(createElement(Manual));
  pressLabel(tree, "4 天");
  pressLabel(tree, "下一步");
  pressLabel(tree, "加入種類");
  pressLabel(tree, "胸");
  pressLabel(tree, "水平推");
  pressLabel(tree, "返回");
  pressLabel(tree, "返回");
  pressLabel(tree, "下一步");
  changePlaceholder(tree, "請輸入課表名稱", "手排");
  pressLabel(tree, "儲存課表");
  await flushUpdates();
  assert.equal(textOf(tree).includes("已有同名課表"), true);
  pressLabel(tree, "覆蓋");
  await flushUpdates();
  assert.deepEqual(routerCalls().at(-1), ["replace", "/"]);
});

void test("import rejects a zip with no manifest and a manifest that is not RP", async () => {
  await resetUnitEnv();
  putFile(
    "file://cache/empty.zip",
    storedZip("notes.txt", new TextEncoder().encode("no")),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/empty.zip" }],
  });
  const missing = await renderApp(createElement(ImportRp));
  pressLabel(missing, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(missing).includes("這不是 RP 備份"), true);
  press(missing, "rp-import-notice-dismiss");
  putFile(
    "file://cache/shape.zip",
    storedZip(
      "manifest.json",
      new TextEncoder().encode(JSON.stringify({ format: 2 })),
    ),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/shape.zip" }],
  });
  pressLabel(missing, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(missing).includes("這不是 RP 備份"), true);
});

void test("movement detail ignores a cancelled pick and a missing movement id", async () => {
  await resetUnitEnv();
  const state = withGymMovement();
  await seedState(state);
  const movement = state.movements.find((item) => item.name === "高位下拉");
  if (!movement) throw new Error("movement");
  globalThis.__routeParams = { movementId: [movement.id] };
  globalThis.__imagePicker = () => ({ canceled: true, assets: [] });
  const tree = await renderApp(createElement(MovementScreen));
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(textOf(tree).includes("刪除"), false);
  globalThis.__imagePicker = () => ({ canceled: false, assets: [{}] });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(textOf(tree).includes("高位下拉"), true);
  globalThis.__imagePicker = () => ({ canceled: false, assets: [] });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(textOf(tree).includes("高位下拉"), true);
  await resetUnitEnv();
  await seedState(withPlan(4));
  globalThis.__routeParams = { movementId: movement.id };
  const bare = await renderApp(createElement(MovementScreen));
  assert.equal(textOf(bare).includes("還沒有健身房"), true);
  pressLabel(bare, "新增健身房");
  assert.deepEqual(routerCalls().at(-1), ["push", { pathname: "/gyms" }]);
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { movementId: movement.id };
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/missing.jpg" }],
  });
  const broken = await renderApp(createElement(MovementScreen));
  pressLabel(broken, "加入照片");
  await flushUpdates();
  assert.equal(textOf(broken).includes("無法加入照片"), true);
  await resetUnitEnv();
  globalThis.__routeParams = { movementId: [] };
  const empty = await renderApp(createElement(MovementScreen));
  assert.equal(textOf(empty).includes("找不到這個動作"), true);
});

void test("import reports a thrown picker", async () => {
  await resetUnitEnv();
  globalThis.__documentPicker = () => {
    throw new Error("picker");
  };
  const tree = await renderApp(createElement(ImportRp));
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("讀不到這個檔案"), true);
});

void test("import reports a backup file it cannot open", async () => {
  await resetUnitEnv();
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://missing.zip" }],
  });
  const tree = await renderApp(createElement(ImportRp));
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("讀不到這個檔案"), true);
});

function storedZip(name: string, data: Uint8Array): Uint8Array {
  return storedZipEntries([{ name, data }]);
}

function storedZipEntries(
  entries: readonly { name: string; data: Uint8Array }[],
): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name);
    const crc = crc32(entry.data);
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(entry.data.length),
      u32(entry.data.length),
      u16(nameBytes.length),
      u16(0),
      nameBytes,
      Buffer.from(entry.data),
    ]);
    locals.push(local);
    centrals.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(crc),
        u32(entry.data.length),
        u32(entry.data.length),
        u16(nameBytes.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        nameBytes,
      ]),
    );
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const eocd = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(central.length),
    u32(offset),
    u16(0),
  ]);
  return new Uint8Array(Buffer.concat([...locals, central, eocd]));
}

function u16(value: number) {
  const bytes = Buffer.alloc(2);
  bytes.writeUInt16LE(value);
  return bytes;
}

function u32(value: number) {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}
