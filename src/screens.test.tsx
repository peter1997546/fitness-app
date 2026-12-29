import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { crc32 } from "node:zlib";
import { putFile, readFile } from "../scripts/unit/mocks/expo-file-system.mjs";
import { routerCalls } from "../scripts/unit/mocks/expo-router.mjs";
import {
  byTestId,
  changePlaceholder,
  changeText,
  flushUpdates,
  press,
  pressInside,
  pressLabel,
  renderApp,
  resetUnitEnv,
  textOf,
} from "../scripts/unit/render";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { parseSnapshot } from "./domain/snapshot";
import {
  program,
  seedState,
  SNAPSHOT_KEY,
  withGymMovement,
  withLoggedSet,
  withPlan,
  withRankedGym,
  withSavedPlan,
} from "../scripts/unit/seed";
import RootLayout from "./app/_layout";
import DayScreen from "./app/day/[dayId]";
import GymScreen from "./app/gyms/[gymId]";
import Gyms from "./app/gyms/index";
import ImportRp from "./app/import-rp";
import Home from "./app/index";
import LogScreen from "./app/log/[dayId]/[blockId]";
import Manual from "./app/manual";
import MovementScreen from "./app/movements/[movementId]";
import Movements from "./app/movements/index";
import Plans from "./app/plans";

void test("root layout mounts the stack", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(RootLayout));
  assert.equal(tree.root.findAllByType("GestureHandlerRootView").length, 1);
  assert.equal(tree.root.findAllByType("SafeAreaProvider").length, 1);
  assert.equal(tree.root.findAllByType("Stack").length, 1);
  await resetUnitEnv();
  globalThis.__colorScheme = "dark";
  const dark = await renderApp(createElement(RootLayout));
  const bar = dark.root.findByType("StatusBar");
  assert.equal(bar.props["style"], "light");
});

void test("home without a plan opens manual, library, gyms, plans, and import", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Home));
  pressLabel(tree, "排課表");
  press(tree, "load-six-day");
  pressLabel(tree, "動作庫");
  pressLabel(tree, "健身房");
  pressLabel(tree, "已存課表");
  pressLabel(tree, "讀入 RP 備份");
  assert.deepEqual(routerCalls(), [
    ["push", { pathname: "/manual" }],
    ["push", { pathname: "/manual", params: { load: "six" } }],
    ["push", { pathname: "/movements" }],
    ["push", { pathname: "/gyms" }],
    ["push", { pathname: "/plans" }],
    ["push", { pathname: "/import-rp" }],
  ]);
});

void test("home with a plan starts a day and shows the current gym", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  const tree = await renderApp(createElement(Home));
  assert.equal(textOf(tree).includes("這次在 北館"), true);
  const homeDays = withGymMovement().plan?.week.days ?? [];
  for (const [index, item] of homeDays.entries()) {
    assert.equal(textOf(tree).includes(`第${String(index + 1)}天`), true);
    assert.equal(textOf(tree).includes(item.label), true);
  }
  assert.equal(textOf(tree).includes("第0天"), false);
  assert.equal(
    textOf(tree).includes(`第${String(homeDays.length + 1)}天`),
    false,
  );
  const day = withGymMovement().plan?.week.days[0];
  if (!day) throw new Error("day");
  press(tree, `day-link-${day.id}`);
  pressLabel(tree, "調整課表");
  press(tree, "load-six-day");
  pressLabel(tree, "動作庫");
  pressLabel(tree, "健身房");
  pressLabel(tree, "已存課表");
  pressLabel(tree, "讀入 RP 備份");
  assert.deepEqual(routerCalls(), [
    ["push", { pathname: "/day/[dayId]", params: { dayId: day.id } }],
    ["push", { pathname: "/manual" }],
    ["push", { pathname: "/manual", params: { load: "six" } }],
    ["push", { pathname: "/movements" }],
    ["push", { pathname: "/gyms" }],
    ["push", { pathname: "/plans" }],
    ["push", { pathname: "/import-rp" }],
  ]);
});

void test("day screen shows blocks and a missing day", async () => {
  await resetUnitEnv();
  const state = withPlan(4);
  await seedState(state);
  const day = state.plan?.week.days[0];
  if (!day) throw new Error("day");
  globalThis.__routeParams = { dayId: day.id };
  const tree = await renderApp(createElement(DayScreen));
  assert.equal(textOf(tree).includes(day.label), true);
  assert.equal(textOf(tree).includes("第1天"), true);
  assert.equal(textOf(tree).includes("第1個"), true);
  const block = day.blocks[0];
  if (!block) throw new Error("block");
  press(tree, `category-${block.categoryId}`);
  assert.deepEqual(routerCalls().at(-1), [
    "push",
    {
      pathname: "/log/[dayId]/[blockId]",
      params: { dayId: day.id, blockId: block.id },
    },
  ]);
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { dayId: ["missing"] };
  const missing = await renderApp(createElement(DayScreen));
  assert.equal(textOf(missing).includes("找不到這一天"), true);
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { dayId: [day.id] };
  const listed = await renderApp(createElement(DayScreen));
  assert.equal(textOf(listed).includes(day.label), true);
  await resetUnitEnv();
  await seedState(state);
  const logBlock = day.blocks[0];
  if (!logBlock) throw new Error("block");
  globalThis.__routeParams = { dayId: [day.id], blockId: [logBlock.id] };
  const listedLog = await renderApp(createElement(LogScreen));
  assert.equal(textOf(listedLog).includes("找不到這一天"), false);
  assert.equal(textOf(listedLog).includes("找不到這個種類"), false);
  await resetUnitEnv();
  const noPlan = await renderApp(createElement(DayScreen));
  assert.equal(textOf(noPlan).includes("找不到這一天"), true);
});

void test("gyms screen adds, selects, and opens a gym", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Gyms));
  pressLabel(tree, "新增");
  assert.equal(textOf(tree).includes("請輸入健身房名稱"), true);
  changePlaceholder(tree, "請輸入健身房名稱", "北館");
  pressLabel(tree, "新增");
  assert.equal(textOf(tree).includes("北館"), true);
  pressLabel(tree, "使用這間");
  assert.equal(textOf(tree).includes("不限健身房"), true);
  pressLabel(tree, "不限健身房");
  assert.equal(textOf(tree).includes("不限健身房"), false);
  pressLabel(tree, "北館");
  await flushUpdates();
  assert.deepEqual(routerCalls().at(-1), [
    "push",
    { pathname: "/gyms/[gymId]", params: { gymId: "gym_1" } },
  ]);
});

void test("gym detail renames, ranks, and deletes", async () => {
  await resetUnitEnv();
  const state = withRankedGym();
  await seedState(state);
  const gym = state.gyms[0];
  if (!gym) throw new Error("gym");
  globalThis.__routeParams = { gymId: [gym.id] };
  const listedGym = await renderApp(createElement(GymScreen));
  assert.equal(textOf(listedGym).includes(gym.name), true);
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { gymId: gym.id };
  const tree = await renderApp(createElement(GymScreen));
  pressLabel(tree, "改名");
  changePlaceholder(tree, "請輸入健身房名稱", "");
  pressLabel(tree, "完成");
  assert.equal(textOf(tree).includes("請輸入健身房名稱"), true);
  changePlaceholder(tree, "請輸入健身房名稱", "南館");
  pressLabel(tree, "完成");
  assert.equal(textOf(tree).includes("南館"), true);
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  const first = state.movements.find(
    (item) => item.name === "高位下拉" && item.gymIds.length > 0,
  );
  const second = state.movements.find(
    (item) => item.name === "窄握下拉" && item.gymIds.length > 0,
  );
  if (!first || !second) throw new Error("ranked");
  const beforeFirst =
    textOf(tree).indexOf(first.name) < textOf(tree).indexOf(second.name);
  assert.equal(
    tree.root.findAllByProps({ accessibilityLabel: "已在這間" }).length,
    2,
  );
  assert.equal(
    tree.root.findAllByProps({ accessibilityLabel: "在這間" }).length,
    5,
  );
  assert.equal(textOf(tree).split("上移").length - 1, 1);
  assert.equal(textOf(tree).split("下移").length - 1, 1);
  const lead = beforeFirst ? first : second;
  const trail = beforeFirst ? second : first;
  assert.equal(
    tree.root.findAllByProps({ testID: `rank-up-${lead.id}` }).length,
    0,
  );
  assert.equal(
    tree.root.findAllByProps({ testID: `rank-down-${lead.id}` }).length,
    1,
  );
  assert.equal(
    tree.root.findAllByProps({ testID: `rank-up-${trail.id}` }).length,
    1,
  );
  assert.equal(
    tree.root.findAllByProps({ testID: `rank-down-${trail.id}` }).length,
    0,
  );
  pressLabel(tree, "下移");
  const afterDownFirst =
    textOf(tree).indexOf(first.name) < textOf(tree).indexOf(second.name);
  assert.equal(afterDownFirst, !beforeFirst);
  assert.equal(
    tree.root.findAllByProps({ accessibilityLabel: "已在這間" }).length,
    2,
  );
  pressLabel(tree, "已在這間");
  await flushUpdates();
  assert.equal(
    tree.root.findAllByProps({ accessibilityLabel: "在這間" }).length,
    6,
  );
  assert.equal(
    tree.root.findAllByProps({ accessibilityLabel: "已在這間" }).length,
    1,
  );
  press(tree, "screen-back");
  await flushUpdates();
  press(tree, "screen-back");
  await flushUpdates();
  assert.equal(textOf(tree).includes("垂直拉"), false);
  assert.equal(textOf(tree).includes("背闊"), true);
  pressLabel(tree, "刪除");
  pressLabel(tree, "刪除");
  await flushUpdates();
  assert.deepEqual(routerCalls().at(-1), ["back"]);
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { gymId: "gym_9" };
  const missing = await renderApp(createElement(GymScreen));
  assert.equal(textOf(missing).includes("找不到這間健身房"), true);
});

void test("movement library walks regions and blocks a logged remove", async () => {
  await resetUnitEnv();
  await seedState(withLoggedSet());
  const tree = await renderApp(createElement(Movements));
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  assert.equal(textOf(tree).includes("高位下拉"), true);
  pressInside(tree, "第1組 40 kg", "移除");
  assert.equal(textOf(tree).includes("已有紀錄，不能移除"), true);
});

void test("movement library add action returns through the region walk", async () => {
  await resetUnitEnv();
  await seedState(withLoggedSet());
  const tree = await renderApp(createElement(Movements));
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  pressLabel(tree, "加入動作");
  assert.equal(textOf(tree).includes("加入動作"), true);
  backTo(tree, "垂直拉");
  backTo(tree, "背闊");
  backTo(tree, "動作庫");
});

function backTo(
  tree: Awaited<ReturnType<typeof renderApp>>,
  label: string,
): void {
  press(tree, "screen-back");
  assert.equal(textOf(tree).includes(label), true);
}

function gymLat(state: ReturnType<typeof withGymMovement>) {
  const movement = state.movements.find(
    (item) => item.name === "高位下拉" && item.gymIds.length > 0,
  );
  if (!movement) throw new Error("movement");
  return movement;
}

void test("movement detail removes the gym membership", async () => {
  await resetUnitEnv();
  const state = withGymMovement();
  await seedState(state);
  const movement = gymLat(state);
  globalThis.__routeParams = { movementId: movement.id };
  const tree = await renderApp(createElement(MovementScreen));
  const gym = state.gyms[0];
  if (!gym) throw new Error("gym");
  pressLabel(tree, "北館");
  await flushUpdates();
  const left = await storedSnapshot();
  assert.deepEqual(
    left.movements.find((item) => item.id === movement.id)?.gymIds,
    [],
  );
});

void test("movement detail adds, reorders, and deletes photos", async () => {
  await resetUnitEnv();
  const state = withGymMovement();
  await seedState(state);
  const movement = gymLat(state);
  globalThis.__routeParams = { movementId: movement.id };
  const tree = await renderApp(createElement(MovementScreen));
  putFile("file://cache/detail.jpg", new Uint8Array([1, 2, 3]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/detail.jpg" }],
  });
  assert.equal(
    tree.root.findAllByProps({ testID: "movement-photo-list" }).length,
    0,
  );
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(textOf(tree).includes("刪除"), true);
  assert.equal(
    tree.root.findAllByProps({ testID: "movement-photo-list" }).length,
    1,
  );
  assert.equal(textOf(tree).includes("上移"), false);
  assert.equal(textOf(tree).includes("下移"), false);
  putFile("file://cache/detail-2.jpg", new Uint8Array([4, 5, 6]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/detail-2.jpg" }],
  });
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(textOf(tree).split("上移").length - 1, 1);
  assert.equal(textOf(tree).split("下移").length - 1, 1);
  pressLabel(tree, "上移");
  await flushUpdates();
  const beforeDelete = await storedSnapshot();
  pressLabel(tree, "刪除");
  await flushUpdates();
  const afterDelete = await storedSnapshot();
  assert.equal(
    afterDelete.movements.find((item) => item.id === movement.id)?.photoIds
      .length,
    1,
  );
  assert.equal(textOf(tree).includes("找不到這張照片"), false);
  const remainingPhoto = afterDelete.movements.find(
    (item) => item.id === movement.id,
  )?.photoIds[0];
  if (!remainingPhoto) throw new Error("photo");
  const deletedIds = beforeDelete.movements.find(
    (item) => item.id === movement.id,
  )?.photoIds;
  const removedId = deletedIds?.find((id) => id !== remainingPhoto);
  if (!removedId) throw new Error("removed");
  assert.equal(readFile(`file://document/photos/${removedId}.jpg`), null);
  const photographed = await storedSnapshot();
  assert.equal(
    photographed.movements.find((item) => item.id === movement.id)?.photoIds
      .length,
    1,
  );
});

void test("movement detail shows a missing movement", async () => {
  await resetUnitEnv();
  globalThis.__routeParams = { movementId: "nope" };
  const missing = await renderApp(createElement(MovementScreen));
  assert.equal(textOf(missing).includes("找不到這個動作"), true);
});

void test("plans list loads, renames, and deletes a saved plan", async () => {
  await resetUnitEnv();
  const empty = await renderApp(createElement(Plans));
  assert.equal(textOf(empty).includes("還沒有已存課表"), true);
  await resetUnitEnv();
  const state = withSavedPlan("甲", 4);
  await seedState(state);
  const tree = await renderApp(createElement(Plans));
  pressLabel(tree, "甲");
  press(tree, "screen-back");
  assert.equal(textOf(tree).includes("已存課表"), true);
  assert.equal(textOf(tree).includes("甲"), true);
  pressLabel(tree, "甲");
  pressLabel(tree, "改名");
  changePlaceholder(tree, "請輸入課表名稱", "");
  pressLabel(tree, "完成");
  assert.equal(textOf(tree).includes("請輸入課表名稱"), true);
  changePlaceholder(tree, "請輸入課表名稱", "乙");
  pressLabel(tree, "完成");
  assert.equal(textOf(tree).includes("乙"), true);
  pressLabel(tree, "刪除");
  pressLabel(tree, "刪除");
  await flushUpdates();
  assert.equal(textOf(tree).includes("還沒有已存課表"), true);
  await resetUnitEnv();
  await seedState({ ...state, plan: null });
  const idle = await renderApp(createElement(Plans));
  pressLabel(idle, "甲");
  assert.equal(textOf(idle).includes("甲"), true);
  assert.equal(textOf(idle).includes("使用中"), false);
});

void test("manual flow can pick days, place a category, and adopt", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Manual));
  pressLabel(tree, "4 天");
  pressLabel(tree, "下一步");
  assert.equal(textOf(tree).includes("推 A"), false);
  pressLabel(tree, "加入種類");
  pressLabel(tree, "胸");
  pressLabel(tree, "水平推");
  pressLabel(tree, "返回");
  pressLabel(tree, "返回");
  assert.equal(textOf(tree).includes("第1天"), true);
  assert.equal(textOf(tree).includes("第4天"), true);
  assert.equal(textOf(tree).includes("第0天"), false);
  assert.equal(textOf(tree).includes("第1個"), true);
  assert.equal(
    tree.root.findAllByProps({
      accessibilityLabel: "第1個 胸 · 水平推 最少次數",
    }).length > 0,
    true,
  );
  const lowField = tree.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("rep-low-"),
  )[0];
  if (!lowField) throw new Error("rep-low");
  assert.equal(lowField.props["value"], "6");
  assert.equal(
    tree.root.findAllByProps({
      accessibilityLabel: "第1個 胸 · 水平推 最多次數",
    }).length > 0,
    true,
  );
  assert.equal(
    tree.root.findAllByProps({
      accessibilityLabel: "第0個 胸 · 水平推 最多次數",
    }).length,
    0,
  );
  assert.equal(textOf(tree).includes("下移"), false);
  pressLabel(tree, "少一組");
  await flushUpdates();
  assert.equal(textOf(tree).includes("2 組"), true);
  assert.equal(textOf(tree).includes("少一組"), false);
  pressLabel(tree, "下一步");
  assert.equal(textOf(tree).includes("第1天"), true);
  assert.equal(textOf(tree).includes("第4天"), true);
  pressLabel(tree, "使用這份課表");
  await flushUpdates();
  assert.deepEqual(routerCalls().at(-1), ["replace", "/"]);
  const adopted = await storedSnapshot();
  assert.equal(adopted.plan?.week.dayCount, 4);
  assert.equal(
    adopted.plan.week.days.some((item) =>
      item.blocks.some((block) => block.categoryId === "chest_horizontal"),
    ),
    true,
  );
  await resetUnitEnv();
  globalThis.__routeParams = { load: "six" };
  const six = await renderApp(createElement(Manual));
  assert.equal(textOf(six).includes("自己排"), true);
  assert.equal(textOf(six).includes("推 A"), true);
  const sixDraft = await storedSnapshot();
  assert.equal(sixDraft.draft?.dayCount, 6);
  await resetUnitEnv();
  const blank = await renderApp(createElement(Manual));
  assert.equal(textOf(blank).includes("推 A"), false);
  const blankDraft = await AsyncStorage.getItem(SNAPSHOT_KEY);
  assert.equal(blankDraft, null);
});

void test("log screen picks a movement, edits a set, and saves", async () => {
  await resetUnitEnv();
  const state = withGymMovement();
  await seedState(state);
  const day = state.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("plan");
  globalThis.__routeParams = { dayId: day.id, blockId: block.id };
  const tree = await renderApp(createElement(LogScreen));
  assert.equal(textOf(tree).includes("選動作"), true);
  pressLabel(tree, "不限健身房");
  assert.equal(textOf(tree).includes("不限健身房"), false);
  pressLabel(tree, "北館");
  assert.equal(textOf(tree).includes("不限健身房"), true);
  pressLabel(tree, "高位下拉");
  assert.equal(textOf(tree).includes("換動作"), true);
  assert.equal(textOf(tree).includes("第1組"), true);
  assert.equal(textOf(tree).includes(`第${String(block.sets)}組`), true);
  assert.equal(textOf(tree).includes("第0組"), false);
  assert.equal(textOf(tree).includes(`第${String(block.sets + 1)}組`), false);
  assert.equal(
    tree.root.findByProps({ testID: "set-weight-0" }).props[
      "accessibilityLabel"
    ],
    "第1組 重量",
  );
  assert.equal(
    tree.root.findByProps({
      testID: `set-weight-${String(block.sets - 1)}`,
    }).props["accessibilityLabel"],
    `第${String(block.sets)}組 重量`,
  );
  assert.equal(
    tree.root.findByProps({
      testID: `set-reps-${String(block.sets - 1)}`,
    }).props["accessibilityLabel"],
    `第${String(block.sets)}組 次數`,
  );
  assert.equal(
    tree.root.findAllByProps({ accessibilityLabel: "第0組 重量" }).length,
    0,
  );
  assert.equal(textOf(tree).includes("重設最佳"), false);
  await editAndSave(tree);
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { dayId: "missing", blockId: "block_1" };
  const missingDay = await renderApp(createElement(LogScreen));
  assert.equal(textOf(missingDay).includes("找不到這一天"), true);
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { dayId: day.id, blockId: "missing" };
  const missingBlock = await renderApp(createElement(LogScreen));
  assert.equal(textOf(missingBlock).includes("找不到這個種類"), true);
});

void test("import screen reports a cancelled pick and a bad file", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(ImportRp));
  globalThis.__documentPicker = () => ({ canceled: true, assets: [] });
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("讀入 RP 備份"), true);
  assert.equal(
    tree.root.findAllByProps({ testID: "rp-import-notice" }).length,
    0,
  );
  assert.equal(textOf(tree).includes("讀入失敗"), false);
  globalThis.__documentPicker = () => ({ canceled: false, assets: [{}] });
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("讀不到這個檔案"), true);
  press(tree, "rp-import-notice-dismiss");
  globalThis.__documentPicker = () => ({ canceled: false, assets: [] });
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("讀不到這個檔案"), true);
  press(tree, "rp-import-notice-dismiss");
  assert.equal(
    tree.root.findAllByProps({ testID: "rp-import-notice" }).length,
    0,
  );
  const zip = storedZip("manifest.json", new TextEncoder().encode("{"));
  putFile("file://cache/bad.zip", zip);
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/bad.zip" }],
  });
  pressLabel(tree, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(tree).includes("這不是 RP 備份"), true);
  press(tree, "rp-import-notice-dismiss");
  assert.equal(
    tree.root.findAllByProps({ testID: "rp-import-notice" }).length,
    0,
  );
  assert.equal(textOf(tree).includes("知道了"), false);
});

async function editAndSave(tree: Awaited<ReturnType<typeof renderApp>>) {
  changeText(tree, "set-weight-0", "55");
  changeText(tree, "set-reps-0", "7");
  assert.equal(byTestId(tree, "set-weight-0").props["value"], "55");
  assert.equal(byTestId(tree, "set-reps-0").props["value"], "7");
  press(tree, "save-log");
  await flushUpdates();
  assert.equal(textOf(tree).includes("已儲存"), true);
  const saved = await storedSnapshot();
  const row = saved.visits[0]?.slots[0]?.rows[0];
  if (!row) throw new Error("row");
  assert.equal(row.weight, "55");
  assert.equal(row.reps, "7");
}

async function storedSnapshot() {
  const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!raw) throw new Error("snapshot");
  return parseSnapshot(JSON.parse(raw), program);
}

function storedZip(name: string, data: Uint8Array): Uint8Array {
  const nameBytes = Buffer.from(name);
  const crc = crc32(data);
  const local = Buffer.concat([
    u32(0x04034b50),
    u16(20),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    u32(crc),
    u32(data.length),
    u32(data.length),
    u16(nameBytes.length),
    u16(0),
    nameBytes,
    Buffer.from(data),
  ]);
  const central = Buffer.concat([
    u32(0x02014b50),
    u16(20),
    u16(20),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    u32(crc),
    u32(data.length),
    u32(data.length),
    u16(nameBytes.length),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    u32(0),
    u32(0),
    nameBytes,
  ]);
  const eocd = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(1),
    u16(1),
    u32(central.length),
    u32(local.length),
    u16(0),
  ]);
  return new Uint8Array(Buffer.concat([local, central, eocd]));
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
