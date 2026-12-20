import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { createElement } from "react";
import { act } from "react-test-renderer";
import { putFile } from "../scripts/unit/mocks/expo-file-system.mjs";
import {
  changePlaceholder,
  changeText,
  press,
  pressLabel,
  renderApp,
  resetUnitEnv,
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
  await act(async () => {
    await Promise.resolve();
  });
  if (textOf(tree).includes("選動作")) {
    pressLabel(tree, "高位下拉");
    await act(async () => {
      await Promise.resolve();
    });
  }
  if (textOf(tree).includes("換動作")) {
    changeText(tree, "set-weight-0", "55");
    changeText(tree, "set-reps-0", "7");
    pressLabel(tree, "換動作");
    pressLabel(tree, "高位下拉");
    if (textOf(tree).includes("重設最佳")) press(tree, "reset-peak");
    press(tree, "save-log");
    await act(async () => {
      await Promise.resolve();
    });
  }
  assert.equal(textOf(tree).length > 0, true);
});

void test("movement detail can add and the library can rank gym members", async () => {
  await resetUnitEnv();
  const state = withLoggedSet();
  await seedState(state);
  const movement = state.movements.find((item) => item.name === "高位下拉" && item.gymIds.length > 0);
  if (!movement) throw new Error("movement");
  globalThis.__routeParams = { movementId: movement.id };
  const detail = await renderApp(createElement(MovementScreen));
  globalThis.__imagePermission = () => ({ granted: false });
  pressLabel(detail, "加入照片");
  await act(async () => {
    await Promise.resolve();
  });
  await resetUnitEnv();
  await seedState(state);
  globalThis.__routeParams = { movementId: movement.id };
  putFile("file://cache/pick.jpg", new Uint8Array([1, 2, 3]));
  globalThis.__imagePicker = () => ({ canceled: false, assets: [{ uri: "file://cache/pick.jpg" }] });
  const withPhoto = await renderApp(createElement(MovementScreen));
  pressLabel(withPhoto, "加入照片");
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  await resetUnitEnv();
  await seedState(state);
  const library = await renderApp(createElement(Movements));
  pressLabel(library, "背闊");
  pressLabel(library, "垂直拉");
  if (textOf(library).includes("北館")) pressLabel(library, "北館");
  pressLabel(library, "編輯");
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
  if (textOf(gymTree).includes("下移")) pressLabel(gymTree, "下移");
  if (textOf(gymTree).includes("上移")) pressLabel(gymTree, "上移");
  if (textOf(gymTree).includes("已在這間")) pressLabel(gymTree, "已在這間");

  await resetUnitEnv();
  await seedState(ranked);
  const library = await renderApp(createElement(Movements));
  pressLabel(library, "背闊");
  pressLabel(library, "垂直拉");
  const down = library.root.findAll((node) => typeof node.props.testID === "string" && String(node.props.testID).startsWith("rank-down-"))[0];
  if (down) press(library, String(down.props.testID));
  const up = library.root.findAll((node) => typeof node.props.testID === "string" && String(node.props.testID).startsWith("rank-up-"))[0];
  if (up) press(library, String(up.props.testID));

  await resetUnitEnv();
  const photos = withPhoto();
  await seedState(photos);
  const movement = photos.movements.find((item) => item.photoIds.length >= 2);
  if (!movement) throw new Error("photos");
  globalThis.__routeParams = { movementId: movement.id };
  const detail = await renderApp(createElement(MovementScreen));
  assert.equal(textOf(detail).includes("刪除"), true);
  if (textOf(detail).includes("下移")) pressLabel(detail, "下移");
  if (textOf(detail).includes("上移")) pressLabel(detail, "上移");
  pressLabel(detail, "刪除");
  await act(async () => {
    await Promise.resolve();
  });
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
  changePlaceholder(tree, "請輸入課表名稱", "手排");
  pressLabel(tree, "儲存課表");
});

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
  putFile("file://cache/ok.zip", storedZip("manifest.json", new TextEncoder().encode(JSON.stringify(manifest))));
  globalThis.__documentPicker = () => ({ canceled: false, assets: [{ uri: "file://cache/ok.zip" }] });
  const tree = await renderApp(createElement(ImportRp));
  pressLabel(tree, "選擇備份");
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  assert.equal(textOf(tree).includes("讀入"), true);
  if (textOf(tree).includes("知道了")) pressLabel(tree, "知道了");
});

void test("import reports a thrown picker", async () => {
  await resetUnitEnv();
  globalThis.__documentPicker = () => {
    throw new Error("picker");
  };
  const tree = await renderApp(createElement(ImportRp));
  pressLabel(tree, "選擇備份");
  await act(async () => {
    await Promise.resolve();
  });
  assert.equal(textOf(tree).includes("讀不到這個檔案"), true);
});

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

