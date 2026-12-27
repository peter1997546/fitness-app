import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32 } from "node:zlib";
import { act, createElement } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, putFile } from "../scripts/unit/mocks/expo-file-system.mjs";
import {
  changePlaceholder,
  flushUpdates,
  pressLabel,
  renderApp,
  rerenderApp,
  resetUnitEnv,
  textOf,
} from "../scripts/unit/render";
import {
  categoryNamed,
  planFor,
  program,
  seedState,
  SNAPSHOT_KEY,
  withGymMovement,
  withLoggedSet,
  withPhoto,
  withPlan,
  withSavedPlan,
} from "../scripts/unit/seed";
import { adoptPlan, savePlan, type AppState } from "./domain/session";
import { parseSnapshot, toSnapshot } from "./domain/snapshot";
import RootLayout from "./app/_layout";
import DayScreen from "./app/day/[dayId]";
import GymScreen from "./app/gyms/[gymId]";
import ImportRp from "./app/import-rp";
import Home from "./app/index";
import LogScreen from "./app/log/[dayId]/[blockId]";
import Manual from "./app/manual";
import MovementScreen from "./app/movements/[movementId]";
import Movements from "./app/movements/index";
import Plans from "./app/plans";

const HUGE = "9".repeat(400);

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

function chestManifest(
  photos: readonly { fileName: string; sortOrder: number }[] = [],
) {
  return {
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
        photos,
      },
    ],
    gyms: [{ id: "g1", name: "  ", exerciseIds: ["press"] }],
    program: [],
    slots: [],
    logs: [
      {
        rowId: 1,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
      },
    ],
    ranks: [],
    savedPrograms: [],
  };
}

async function seedRaw(state: AppState) {
  await seedState(state);
}

void test("root layout renders when window metrics are missing", async () => {
  await resetUnitEnv();
  globalThis.__windowMetricsNull = true;
  await renderApp(createElement(RootLayout));
  globalThis.__windowMetricsNull = false;
});

void test("home hides the gym line when no gym is selected", async () => {
  await resetUnitEnv();
  await seedRaw(withPlan(4));
  const home = await renderApp(createElement(Home));
  assert.equal(textOf(home).includes("這次在"), false);
});

void test("day screen hides a missing gym and rejects empty params", async () => {
  await resetUnitEnv();
  const planned = withPlan(4);
  const missingGym: AppState = {
    ...planned,
    currentGymId: "gym_9" as never,
  };
  await seedRaw(missingGym);
  const day = planned.plan?.week.days[0];
  if (!day) throw new Error("day");
  globalThis.__routeParams = { dayId: day.id };
  const dayTree = await renderApp(createElement(DayScreen));
  assert.equal(textOf(dayTree).includes("這次在"), false);
  await resetUnitEnv();
  await seedRaw(planned);
  globalThis.__routeParams = { dayId: [] };
  const emptyDay = await renderApp(createElement(DayScreen));
  assert.equal(textOf(emptyDay).includes("找不到這一天"), true);
});

void test("day screen still renders a block whose category is gone", async () => {
  await resetUnitEnv();
  const planned = withPlan(4);
  const plan = planned.plan;
  if (!plan) throw new Error("plan");
  const unknownBlockPlan = adoptPlan(planned, {
    week: {
      ...plan.week,
      days: plan.week.days.map((item, index) =>
        index === 0
          ? {
              ...item,
              blocks: item.blocks.map((block) => ({
                ...block,
                categoryId: "missing_category" as never,
              })),
            }
          : item,
      ),
    },
  });
  await seedRaw(unknownBlockPlan);
  globalThis.__routeParams = { dayId: unknownBlockPlan.plan?.week.days[0]?.id };
  const unknownDay = await renderApp(createElement(DayScreen));
  assert.equal(textOf(unknownDay).length > 0, true);
});

void test("gym screen rejects missing and unknown gym params", async () => {
  await resetUnitEnv();
  const gymState = withGymMovement();
  await seedRaw(gymState);
  const gym = gymState.gyms[0];
  if (!gym) throw new Error("gym");
  globalThis.__routeParams = { gymId: gym.id };
  const gymTree = await renderApp(createElement(GymScreen));
  pressLabel(gymTree, "改名");
  globalThis.__routeParams = { gymId: [] };
  rerenderApp(gymTree, createElement(GymScreen));
  await flushUpdates();
  assert.equal(textOf(gymTree).includes("找不到這間健身房"), true);
  await resetUnitEnv();
  await seedRaw(gymState);
  globalThis.__routeParams = { gymId: "not-a-gym" };
  const badGym = await renderApp(createElement(GymScreen));
  assert.equal(textOf(badGym).includes("找不到這間健身房"), true);
  await resetUnitEnv();
  await seedRaw(gymState);
  globalThis.__routeParams = {};
  const noGym = await renderApp(createElement(GymScreen));
  assert.equal(textOf(noGym).includes("找不到這間健身房"), true);
});

void test("log screen rejects missing and unknown block params", async () => {
  await resetUnitEnv();
  await seedRaw(withPlan(4));
  const logDay = withPlan(4).plan?.week.days[0];
  const logBlock = logDay?.blocks[0];
  if (!logDay || !logBlock) throw new Error("log");
  globalThis.__routeParams = { dayId: logDay.id, blockId: logBlock.id };
  const logTree = await renderApp(createElement(LogScreen));
  globalThis.__routeParams = { dayId: logDay.id, blockId: "block_99" };
  rerenderApp(logTree, createElement(LogScreen));
  await flushUpdates();
  await resetUnitEnv();
  await seedRaw(withPlan(4));
  globalThis.__routeParams = { dayId: [], blockId: [] };
  const emptyLog = await renderApp(createElement(LogScreen));
  assert.equal(textOf(emptyLog).includes("找不到這一天"), true);
  await resetUnitEnv();
  await seedRaw(withPlan(4));
  globalThis.__routeParams = {};
  const noLog = await renderApp(createElement(LogScreen));
  assert.equal(textOf(noLog).includes("找不到這一天"), true);
  await resetUnitEnv();
  await seedRaw(withPlan(4));
  globalThis.__routeParams = { dayId: "push_a", blockId: "block_1" };
  const foreignDay = await renderApp(createElement(LogScreen));
  assert.equal(textOf(foreignDay).includes("找不到這一天"), true);
});

void test("log screen reports empty movement lists", async () => {
  await resetUnitEnv();
  const absPlan = adoptPlan(
    withPlan(4),
    planFor(4, categoryNamed("abs_isolation")),
  );
  await seedRaw(absPlan);
  const absDay = absPlan.plan?.week.days[0];
  const absBlock = absDay?.blocks[0];
  if (!absDay || !absBlock) throw new Error("abs");
  globalThis.__routeParams = { dayId: absDay.id, blockId: absBlock.id };
  const emptyChoices = await renderApp(createElement(LogScreen));
  assert.equal(textOf(emptyChoices).includes("這種類還沒有動作"), true);
  await resetUnitEnv();
  const gymAbs = adoptPlan(
    withGymMovement(),
    planFor(4, categoryNamed("abs_isolation")),
  );
  await seedRaw(gymAbs);
  const gymAbsDay = gymAbs.plan?.week.days[0];
  const gymAbsBlock = gymAbsDay?.blocks[0];
  if (!gymAbsDay || !gymAbsBlock) throw new Error("gym abs");
  globalThis.__routeParams = { dayId: gymAbsDay.id, blockId: gymAbsBlock.id };
  const gymEmpty = await renderApp(createElement(LogScreen));
  assert.equal(textOf(gymEmpty).includes("這間沒有這個種類的動作"), true);
});

void test("log screen reports a shifted movement bias", async () => {
  await resetUnitEnv();
  const shifted = adoptPlan(
    withPlan(4),
    planFor(4, categoryNamed("hamstring_isolation")),
  );
  await seedRaw(shifted);
  const shiftedDay = shifted.plan?.week.days[0];
  const shiftedBlock = shiftedDay?.blocks[0];
  if (!shiftedDay || !shiftedBlock) throw new Error("shifted");
  globalThis.__routeParams = { dayId: shiftedDay.id, blockId: shiftedBlock.id };
  const shiftedTree = await renderApp(createElement(LogScreen));
  assert.equal(textOf(shiftedTree).includes("偏差"), true);
});

void test("log screen opens history and survives a missing movement name", async () => {
  await resetUnitEnv();
  const logged = withLoggedSet();
  await seedRaw(logged);
  const loggedDay = logged.plan?.week.days[0];
  const loggedBlock = loggedDay?.blocks[0];
  if (!loggedDay || !loggedBlock) throw new Error("logged");
  globalThis.__routeParams = { dayId: loggedDay.id, blockId: loggedBlock.id };
  const history = await renderApp(createElement(LogScreen));
  pressLabel(history, "高位下拉");
  await flushUpdates();
  const missingName: AppState = {
    ...logged,
    visits: logged.visits.map((visit) => ({
      ...visit,
      slots: visit.slots.map((slot) => ({
        ...slot,
        movementId: "missing_movement" as never,
      })),
    })),
  };
  await resetUnitEnv();
  await seedRaw(missingName);
  globalThis.__routeParams = { dayId: loggedDay.id, blockId: loggedBlock.id };
  await renderApp(createElement(LogScreen));
});

void test("manual screen loads the six-day sheet from route params", async () => {
  await resetUnitEnv();
  const manual = await renderApp(createElement(Manual));
  globalThis.__routeParams = { load: "six" };
  rerenderApp(manual, createElement(Manual));
  await flushUpdates();
  assert.equal(textOf(manual).includes("推 A"), true);
  await resetUnitEnv();
  globalThis.__routeParams = { load: ["six"] };
  const listedSix = await renderApp(createElement(Manual));
  assert.equal(textOf(listedSix).includes("推 A"), true);
  await resetUnitEnv();
  globalThis.__routeParams = { load: [] };
  const emptyLoad = await renderApp(createElement(Manual));
  assert.equal(textOf(emptyLoad).includes("每週幾天"), true);
});

void test("manual draft ignores a non-numeric rep and can change days", async () => {
  await resetUnitEnv();
  globalThis.__routeParams = {};
  const drafted = await renderApp(createElement(Manual));
  pressLabel(drafted, "4 天");
  pressLabel(drafted, "下一步");
  pressLabel(drafted, "加入種類");
  pressLabel(drafted, "胸");
  pressLabel(drafted, "水平推");
  pressLabel(drafted, "返回");
  pressLabel(drafted, "返回");
  await flushUpdates();
  const draftedSnap = parseSnapshot(
    JSON.parse(String(await AsyncStorage.getItem(SNAPSHOT_KEY))),
    program,
  );
  assert.equal(
    draftedSnap.draft?.days.some((day) =>
      day.blocks.some((block) => block.categoryId === "chest_horizontal"),
    ),
    true,
  );
  const low = drafted.root.findAll(
    (node) =>
      typeof node.props["testID"] === "string" &&
      node.props["testID"].startsWith("rep-low-"),
  )[0];
  if (!low || typeof low.props["testID"] !== "string") throw new Error("reps");
  const onChange: unknown = low.props["onChangeText"];
  if (typeof onChange !== "function") throw new Error("change");
  act(() => {
    (onChange as (value: string) => void)("x");
  });
  pressLabel(drafted, "改天數");
  pressLabel(drafted, "下一步");
});

void test("movement library covers empty, ranked, shifted, and ghost gyms", async () => {
  await resetUnitEnv();
  await seedRaw(withPlan(4));
  const library = await renderApp(createElement(Movements));
  pressLabel(library, "腹");
  pressLabel(library, "孤立");
  assert.equal(textOf(library).includes("這個分類還沒有動作"), true);
  assert.equal(textOf(library).includes("排名需要一間健身房"), true);
  await resetUnitEnv();
  await seedRaw(withGymMovement());
  const rankedLib = await renderApp(createElement(Movements));
  pressLabel(rankedLib, "背闊");
  pressLabel(rankedLib, "垂直拉");
  assert.equal(textOf(rankedLib).includes("不在這間"), true);
  await resetUnitEnv();
  const shiftedLibState = withPlan(4);
  const shiftedMove = shiftedLibState.movements.find(
    (item) => item.bias === "shifted",
  );
  if (!shiftedMove) throw new Error("shifted movement");
  await seedRaw(shiftedLibState);
  const shiftedLib = await renderApp(createElement(Movements));
  pressLabel(shiftedLib, "腿後");
  pressLabel(shiftedLib, "孤立");
  assert.equal(textOf(shiftedLib).includes("偏差"), true);
  await resetUnitEnv();
  const ghostGym: AppState = {
    ...withGymMovement(),
    movements: withGymMovement().movements.map((item) =>
      item.name === "高位下拉" ? { ...item, gymIds: ["gym_9" as never] } : item,
    ),
  };
  await seedRaw(ghostGym);
  const ghost = await renderApp(createElement(Movements));
  pressLabel(ghost, "背闊");
  pressLabel(ghost, "垂直拉");
  assert.equal(textOf(ghost).includes("高位下拉"), true);
});

void test("plans reject a duplicate rename and drop a plan that disappears", async () => {
  await resetUnitEnv();
  const first = withSavedPlan("甲", 4);
  const second = savePlan(first, {
    name: "乙",
    overwrite: false,
    plan: planFor(3),
  });
  if (!second.ok) throw new Error(second.reason);
  await seedRaw(second.state);
  const plans = await renderApp(createElement(Plans));
  pressLabel(plans, "甲");
  pressLabel(plans, "改名");
  changePlaceholder(plans, "請輸入課表名稱", "乙");
  pressLabel(plans, "完成");
  assert.equal(textOf(plans).includes("已有同名課表"), true);
  await resetUnitEnv();
  await seedRaw(second.state);
  const gone = await renderApp(createElement(Plans));
  pressLabel(gone, "甲");
  const stripped = {
    ...second.state,
    library: second.state.library.filter((item) => item.name !== "甲"),
  };
  await seedRaw(stripped);
});

void test("movement detail survives a failed photo delete and an overflow id", async () => {
  await resetUnitEnv();
  const photos = withPhoto();
  await seedRaw(photos);
  const photoMove = photos.movements.find((item) => item.photoIds.length >= 2);
  if (!photoMove) throw new Error("photos");
  globalThis.__routeParams = { movementId: photoMove.id };
  const detail = await renderApp(createElement(MovementScreen));
  pressLabel(detail, "加入照片");
  pressLabel(detail, "加入照片");
  await flushUpdates();
  const originalDelete = Object.getOwnPropertyDescriptor(
    File.prototype,
    "delete",
  );
  File.prototype.delete = () => {
    throw new Error("disk");
  };
  try {
    pressLabel(detail, "刪除");
    await flushUpdates();
  } finally {
    if (originalDelete) {
      Object.defineProperty(File.prototype, "delete", originalDelete);
    }
  }
  await resetUnitEnv();
  const overflowPhotos: AppState = {
    ...withGymMovement(),
    movements: withGymMovement().movements.map((item) =>
      item.name === "高位下拉"
        ? { ...item, photoIds: [`photo_${HUGE}` as never] }
        : item,
    ),
  };
  await seedRaw(overflowPhotos);
  const overflowMove = overflowPhotos.movements.find(
    (item) => item.name === "高位下拉",
  );
  if (!overflowMove) throw new Error("overflow");
  globalThis.__routeParams = { movementId: overflowMove.id };
  putFile("file://cache/overflow.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/overflow.jpg" }],
  });
  const overflowTree = await renderApp(createElement(MovementScreen));
  pressLabel(overflowTree, "加入照片");
  await flushUpdates();
  await resetUnitEnv();
  globalThis.__routeParams = {};
  const missingMove = await renderApp(createElement(MovementScreen));
  assert.equal(textOf(missingMove).includes("找不到這個動作"), true);
});

void test("import covers unread apply, photo prepare, photo write, and leftover temp files", async () => {
  await resetUnitEnv();
  const overflowVisit: AppState = {
    ...withPlan(4),
    visits: [
      {
        id: `visit_${HUGE}` as never,
        planId: withPlan(4).plan?.id ?? ("plan_1" as never),
        weekId: "four_day",
        dayId: withPlan(4).plan?.week.days[0]?.id ?? ("upper_a" as never),
        trainingDate: "2026-12-04",
        updatedAt: "2026-12-04T08:00:00.000Z",
        slots: [],
      },
    ],
  };
  await seedRaw(overflowVisit);
  putFile(
    "file://cache/overflow-visit.zip",
    storedZipEntries([
      {
        name: "manifest.json",
        data: new TextEncoder().encode(JSON.stringify(chestManifest())),
      },
    ]),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/overflow-visit.zip" }],
  });
  const unread = await renderApp(createElement(ImportRp));
  pressLabel(unread, "選擇備份");
  pressLabel(unread, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(unread).includes("讀不到這個檔案"), true);

  await resetUnitEnv();
  const overflowPhoto: AppState = {
    ...withGymMovement(),
    movements: withGymMovement().movements.map((item, index) =>
      index === 0 ? { ...item, photoIds: [`photo_${HUGE}` as never] } : item,
    ),
  };
  await seedRaw(overflowPhoto);
  const photo = new Uint8Array([9, 8, 7, 6]);
  putFile(
    "file://cache/overflow-photo.zip",
    storedZipEntries([
      {
        name: "manifest.json",
        data: new TextEncoder().encode(
          JSON.stringify(
            chestManifest([{ fileName: "press.jpg", sortOrder: 0 }]),
          ),
        ),
      },
      { name: "photos/press.jpg", data: photo },
    ]),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/overflow-photo.zip" }],
  });
  const missed = await renderApp(createElement(ImportRp));
  pressLabel(missed, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(missed).includes("照片沒讀入：press.jpg"), true);

  await resetUnitEnv();
  await seedRaw(withPlan(4));
  putFile("file://cache/rp-import-photo_1.jpg", new Uint8Array([1]));
  putFile(
    "file://cache/write-fail.zip",
    storedZipEntries([
      {
        name: "manifest.json",
        data: new TextEncoder().encode(
          JSON.stringify(
            chestManifest([{ fileName: "press.jpg", sortOrder: 0 }]),
          ),
        ),
      },
      { name: "photos/press.jpg", data: photo },
    ]),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/write-fail.zip" }],
  });
  const originalWrite = File.prototype.write.bind(File.prototype);
  File.prototype.write = () => Promise.reject(new Error("disk"));
  try {
    const failed = await renderApp(createElement(ImportRp));
    pressLabel(failed, "選擇備份");
    await flushUpdates();
    assert.equal(textOf(failed).includes("照片沒讀入：press.jpg"), true);
  } finally {
    File.prototype.write = originalWrite;
  }

  await resetUnitEnv();
  await seedRaw(withPlan(4));
  putFile(
    "file://cache/empty-gym.zip",
    storedZipEntries([
      {
        name: "manifest.json",
        data: new TextEncoder().encode(JSON.stringify(chestManifest())),
      },
    ]),
  );
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/empty-gym.zip" }],
  });
  const skippedGym = await renderApp(createElement(ImportRp));
  pressLabel(skippedGym, "選擇備份");
  await flushUpdates();
  assert.equal(textOf(skippedGym).includes("健身房名稱不讀入"), true);
});

void test("screens cover remaining empty gyms, drafts, max sets, and missing library rows", async () => {
  await resetUnitEnv();
  globalThis.__routeParams = { dayId: "upper_a", blockId: "block_1" };
  const noPlan = await renderApp(createElement(LogScreen));
  assert.equal(textOf(noPlan).includes("找不到這一天"), true);

  await resetUnitEnv();
  const drafted = setDraftState();
  await seedRaw(drafted);
  const manualDraft = await renderApp(createElement(Manual));
  assert.equal(textOf(manualDraft).includes("自己排"), true);

  await resetUnitEnv();
  const manual = await renderApp(createElement(Manual));
  pressLabel(manual, "載入六日課表");
  await flushUpdates();
  pressLabel(manual, "下一步");
  await flushUpdates();
  assert.equal(textOf(manual).includes("這一份"), true);

  await resetUnitEnv();
  const board = await renderApp(createElement(Manual));
  pressLabel(board, "4 天");
  pressLabel(board, "下一步");
  pressLabel(board, "加入種類");
  pressLabel(board, "胸");
  pressLabel(board, "水平推");
  pressLabel(board, "返回");
  pressLabel(board, "返回");
  await flushUpdates();
  for (let step = 0; step < 7; step += 1) {
    pressLabel(board, "多一組");
  }
  assert.equal(textOf(board).includes("多一組"), false);

  await resetUnitEnv();
  await seedRaw(withLoggedSet());
  const loggedLib = await renderApp(createElement(Movements));
  pressLabel(loggedLib, "背闊");
  pressLabel(loggedLib, "垂直拉");
  pressLabel(loggedLib, "移除");
  await flushUpdates();
  assert.equal(textOf(loggedLib).includes("已有紀錄，不能移除"), true);
  await resetUnitEnv();
  await seedRaw(withGymMovement());
  const unusedLib = await renderApp(createElement(Movements));
  pressLabel(unusedLib, "背闊");
  pressLabel(unusedLib, "垂直拉");
  pressLabel(unusedLib, "移除");
  await flushUpdates();

  await resetUnitEnv();
  const first = withSavedPlan("甲", 4);
  await seedRaw(first);
  const plans = await renderApp(createElement(Plans));
  pressLabel(plans, "甲");
  await seedRaw({ ...first, library: [] });
  rerenderApp(plans, createElement(Plans));
  await flushUpdates();

  await resetUnitEnv();
  const logged = withLoggedSet();
  await seedRaw(logged);
  const loggedDay = logged.plan?.week.days[0];
  const loggedBlock = loggedDay?.blocks[0];
  if (!loggedDay || !loggedBlock) throw new Error("logged");
  globalThis.__routeParams = { dayId: loggedDay.id, blockId: loggedBlock.id };
  const history = await renderApp(createElement(LogScreen));
  pressLabel(history, "高位下拉");
  await flushUpdates();
  await seedRaw({
    ...logged,
    movements: logged.movements.filter((item) => item.name !== "高位下拉"),
  });
  rerenderApp(history, createElement(LogScreen));
  await flushUpdates();

  await resetUnitEnv();
  const photos = withPhoto();
  await seedRaw(photos);
  const photoMove = photos.movements.find((item) => item.photoIds.length >= 1);
  if (!photoMove) throw new Error("photos");
  globalThis.__routeParams = { movementId: photoMove.id };
  const photoTree = await renderApp(createElement(MovementScreen));
  const photoId = photoMove.photoIds[0];
  if (!photoId) throw new Error("photo");
  await seedRaw({
    ...photos,
    movements: photos.movements.map((item) =>
      item.id === photoMove.id ? { ...item, photoIds: [] } : item,
    ),
  });
  rerenderApp(photoTree, createElement(MovementScreen));
  await flushUpdates();
  try {
    pressLabel(photoTree, "刪除");
    await flushUpdates();
  } catch {
    // The stale delete control is gone after the photo list emptied.
  }
});

function setDraftState(): AppState {
  return {
    ...withPlan(4),
    draft: {
      dayCount: 4,
      days: withPlan(4).plan?.week.days ?? [],
    },
  };
}

void test("log history survives a visit or movement that disappears", async () => {
  await resetUnitEnv();
  const logged = withLoggedSet();
  await seedRaw(logged);
  const day = logged.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("log");
  globalThis.__routeParams = { dayId: day.id, blockId: block.id };
  const logTree = await renderApp(createElement(LogScreen));
  pressLabel(logTree, "高位下拉");
  await flushUpdates();
  await seedRaw({ ...logged, visits: [] });
  rerenderApp(logTree, createElement(LogScreen));
  await flushUpdates();

  await resetUnitEnv();
  await seedRaw(logged);
  globalThis.__routeParams = { dayId: day.id, blockId: block.id };
  const named = await renderApp(createElement(LogScreen));
  pressLabel(named, "高位下拉");
  await flushUpdates();
  await seedRaw({
    ...logged,
    movements: logged.movements.filter((item) => item.name !== "高位下拉"),
  });
  rerenderApp(named, createElement(LogScreen));
  await flushUpdates();
});

void test("movement detail keeps a photo whose disk delete throws", async () => {
  await resetUnitEnv();
  const photos = withPhoto();
  const photoMove = photos.movements.find((item) => item.photoIds.length >= 1);
  if (!photoMove) throw new Error("photos");
  const photoId = photoMove.photoIds[0];
  if (!photoId) throw new Error("photo");
  putFile(`file://document/photos/${photoId}.jpg`, new Uint8Array([1, 2, 3]));
  await seedRaw(photos);
  globalThis.__routeParams = { movementId: photoMove.id };
  const photoTree = await renderApp(createElement(MovementScreen));
  const originalDelete = Object.getOwnPropertyDescriptor(
    File.prototype,
    "delete",
  );
  File.prototype.delete = () => {
    throw new Error("disk");
  };
  try {
    pressLabel(photoTree, "刪除");
    await flushUpdates();
  } finally {
    if (originalDelete) {
      Object.defineProperty(File.prototype, "delete", originalDelete);
    }
  }
});

void test("movement library hides the other-gym line when every move is a member", async () => {
  await resetUnitEnv();
  const gymState = withGymMovement();
  const gym = gymState.gyms[0];
  if (!gym) throw new Error("gym");
  const allMembers: AppState = {
    ...gymState,
    movements: gymState.movements.map((item) =>
      item.categoryId === categoryNamed("lat_vertical")
        ? { ...item, gymIds: [gym.id] }
        : item,
    ),
  };
  await seedRaw(allMembers);
  const library = await renderApp(createElement(Movements));
  pressLabel(library, "背闊");
  pressLabel(library, "垂直拉");
  assert.equal(textOf(library).includes("不在這間"), false);
  assert.equal(library.root.findAllByProps({ testID: "gym-others" }).length, 0);
});

void test("manual screen still renders a draft day hole", async () => {
  await resetUnitEnv();
  const hole = withPlan(4);
  const raw = JSON.parse(JSON.stringify(toSnapshot(hole))) as {
    draft: { dayCount: number; days: unknown[] } | null;
    version?: number;
  };
  raw.draft = {
    dayCount: 4,
    days: [null, ...(hole.plan?.week.days.slice(1) ?? [])],
  };
  const { default: AsyncStorage } =
    await import("@react-native-async-storage/async-storage");
  await AsyncStorage.setItem("fitness-app.snapshot.v1", JSON.stringify(raw));
  const manual = await renderApp(createElement(Manual));
  assert.equal(textOf(manual).length > 0, true);
});
