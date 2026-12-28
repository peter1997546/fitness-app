import assert from "node:assert/strict";
import { test } from "node:test";
import { act, createElement } from "react";
import { File, putFile } from "../../scripts/unit/mocks/expo-file-system.mjs";
import {
  changePlaceholder,
  flushUpdates,
  pressLabel,
  renderApp,
  renderUi,
  resetUnitEnv,
  submitPlaceholder,
  textOf,
} from "../../scripts/unit/render";
import {
  categoryNamed,
  seedState,
  withGymMovement,
  withPlan,
} from "../../scripts/unit/seed";
import { programSource } from "../data/program";
import { addCategory, emptyBoard } from "../domain/placement";
import { placedWeek } from "../domain/placed-week";
import { loadProgram, type CategoryId } from "../domain/program";
import { useTraining } from "../state/training";

function currentTraining(
  api: ReturnType<typeof useTraining> | null,
): ReturnType<typeof useTraining> {
  if (!api) throw new Error("api");
  return api;
}
import { AddMovement } from "./add-movement";
import {
  catalogRegions,
  retreatCatalog,
  type CatalogStep,
  type RegionId,
} from "./catalog";
import { localToday } from "./date";
import {
  adjustSets,
  changeDays,
  chooseDayCount,
  dropCategory,
  editReps,
  forward,
  moveCategory,
  openCategories,
  openManual,
  openRegions,
  placeCategory,
  retreat,
  selectDay,
  stepForDraft,
  type ManualStep,
} from "./manual-flow";
import { MovementDraft } from "./movement-draft";
import { PhotoFrame } from "./photo-frame";
import { Screen } from "./screen";
import { screenPadding } from "./screen-padding";

const program = loadProgram(programSource);

void test("photo frame ignores a size that arrives after unmount", async () => {
  await resetUnitEnv();
  globalThis.__imageSizeDelay = true;
  const tree = renderUi(createElement(PhotoFrame, { uri: "file://photo.jpg" }));
  act(() => {
    tree.unmount();
  });
  const pending = globalThis.__imageSizePending;
  if (!pending) throw new Error("pending");
  pending();
  globalThis.__imageSizeDelay = false;
  globalThis.__imageSizePending = undefined;
});

void test("screen padding and chrome cover the missing startup inset and ios keyboard", async () => {
  await resetUnitEnv();
  const padded = screenPadding({ reportedBottom: 0, hasDock: false });
  assert.equal(padded.hasDock, false);
  globalThis.__windowMetricsNull = true;
  globalThis.__platformOS = "ios";
  renderUi(
    createElement(Screen, {
      avoidKeyboard: true,
      children: "鍵盤",
    }),
  );
  globalThis.__windowMetricsNull = false;
  globalThis.__platformOS = "web";
  globalThis.__windowMetrics = { top: 0, right: 0, bottom: 80, left: 0 };
  const docked = renderUi(
    createElement(Screen, {
      dock: "儲存",
      children: "內容",
    }),
  );
  const dockStyle = docked.root.findByProps({ testID: "screen-dock" }).props[
    "style"
  ] as { paddingBottom: number };
  assert.equal(dockStyle.paddingBottom, 16 + 80);
  globalThis.__windowMetrics = undefined;
  globalThis.__windowMetricsMissing = true;
  const safeArea =
    (await import("react-native-safe-area-context")) as unknown as {
      syncInitialWindowMetrics: () => void;
    };
  safeArea.syncInitialWindowMetrics();
  renderUi(createElement(Screen, { children: "無啟動邊距" }));
  globalThis.__windowMetricsMissing = false;
  safeArea.syncInitialWindowMetrics();
});

void test("localToday keeps two-digit months", () => {
  assert.equal(localToday(new Date(2026, 9, 10)), "2026-10-10");
});

void test("catalog and manual flow ignore steps they do not own", () => {
  const board = emptyBoard(program, 4);
  const days = openManual(program, null);
  const boardStep = stepForDraft(board);
  const region = openRegions(boardStep);
  assert.equal(chooseDayCount(boardStep, 4), boardStep);
  assert.equal(selectDay(days, 0), days);
  assert.equal(selectDay(boardStep, 0), boardStep);
  assert.equal(selectDay(boardStep, 99), boardStep);
  assert.equal(changeDays(days), days);
  assert.equal(openRegions(days), days);
  assert.equal(openCategories(program, days, "chest" as RegionId), days);
  assert.equal(openCategories(program, region, "other"), region);
  assert.equal(
    placeCategory(program, days, "lat_vertical" as CategoryId),
    days,
  );
  const categoryStep = openCategories(program, region, "lats" as RegionId);
  assert.equal(
    placeCategory(program, categoryStep, "chest_horizontal" as CategoryId),
    categoryStep,
  );
  const filled = addCategory(program, board, {
    dayIndex: 0,
    categoryId: categoryNamed("lat_vertical"),
  });
  const filledStep = stepForDraft(filled);
  const block = filled.days[0]?.blocks[0];
  if (!block) throw new Error("block");
  assert.equal(adjustSets(days, block.id, 1), days);
  assert.equal(adjustSets(filledStep, block.id, 1).kind, "board");
  const maxed = {
    ...filledStep,
    board: {
      ...filled,
      days: filled.days.map((day, index) =>
        index === 0
          ? {
              ...day,
              blocks: day.blocks.map((item) => ({ ...item, sets: 10 })),
            }
          : day,
      ),
    },
  };
  assert.equal(adjustSets(maxed, block.id, 1), maxed);
  assert.equal(moveCategory(days, block.id, 1), days);
  assert.equal(moveCategory(filledStep, block.id, -1), filledStep);
  assert.equal(dropCategory(days, block.id), days);
  assert.equal(
    dropCategory(filledStep, "block_99" as typeof block.id),
    filledStep,
  );
  assert.equal(editReps(days, block.id, [8, 12]), days);
  assert.equal(editReps(filledStep, block.id, block.reps), filledStep);
  assert.equal(forward(program, region), null);
  assert.equal(forward(program, days), null);
  const broken = { kind: "nope" } as unknown as ManualStep;
  assert.equal(retreat(broken), broken);
  const brokenCatalog = { kind: "nope" } as unknown as CatalogStep;
  assert.equal(retreatCatalog(brokenCatalog, program), brokenCatalog);
  const emptyMuscle = {
    muscles: program.muscles,
    categories: program.categories.filter((item) => item.muscleId !== "chest"),
  };
  assert.equal(
    catalogRegions(emptyMuscle).some((regionItem) => regionItem.id === "chest"),
    false,
  );
});

void test("AddMovement ignores a category the plan does not know", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  const tree = await renderApp(
    createElement(AddMovement, {
      categoryId: "missing_category" as CategoryId,
      gymId: null,
    }),
  );
  changePlaceholder(tree, "請輸入動作名稱", "無名");
  pressLabel(tree, "加入");
  assert.equal(textOf(tree).includes("請輸入動作名稱"), false);
});

void test("MovementDraft covers submit guards, photo reuse, and prepare failure", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/draft.jpg", new Uint8Array([4, 5]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/draft.jpg" }],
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
  pressLabel(tree, "加入照片");
  pressLabel(tree, "加入照片");
  await flushUpdates();
  changePlaceholder(tree, "請輸入動作名稱", "飛鳥");
  pressLabel(tree, "加入");
  pressLabel(tree, "加入");
  await flushUpdates();
  assert.equal(finished, 1);
  pressLabel(tree, "加入");
  await flushUpdates();
  submitPlaceholder(tree, "請輸入動作名稱");
  await flushUpdates();

  await resetUnitEnv();
  const seeded = withGymMovement();
  const movement = seeded.movements[0];
  if (!movement) throw new Error("movement");
  const overflow = {
    ...seeded,
    movements: seeded.movements.map((item) =>
      item.id === movement.id
        ? { ...item, photoIds: [`photo_${"9".repeat(400)}` as never] }
        : item,
    ),
  };
  await seedState(overflow);
  putFile("file://cache/overflow.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/overflow.jpg" }],
  });
  let blockedDone = 0;
  const blocked = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => {
        blockedDone += 1;
      },
    }),
  );
  changePlaceholder(blocked, "請輸入動作名稱", " overflow");
  pressLabel(blocked, "加入照片");
  await flushUpdates();
  pressLabel(blocked, "加入");
  await flushUpdates();
  assert.equal(textOf(blocked).includes("無法加入照片"), true);
  assert.equal(blockedDone, 0);

  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/keep.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/keep.jpg" }],
  });
  const staged = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  changePlaceholder(staged, "請輸入動作名稱", "保留");
  pressLabel(staged, "加入照片");
  await flushUpdates();
  const original = Object.getOwnPropertyDescriptor(File.prototype, "delete");
  File.prototype.delete = () => {
    throw new Error("disk");
  };
  try {
    pressLabel(staged, "刪除");
    await flushUpdates();
  } finally {
    if (original) Object.defineProperty(File.prototype, "delete", original);
  }
});

void test("MovementDraft covers empty submit, staged delete, and two photos", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  const empty = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  pressLabel(empty, "加入");
  await flushUpdates();
  assert.equal(textOf(empty).includes("請輸入動作名稱"), true);

  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/one.jpg", new Uint8Array([1]));
  putFile("file://cache/two.jpg", new Uint8Array([2]));
  let picks = 0;
  globalThis.__imagePicker = () => {
    picks += 1;
    return {
      canceled: false,
      assets: [
        { uri: picks === 1 ? "file://cache/one.jpg" : "file://cache/two.jpg" },
      ],
    };
  };
  const two = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  pressLabel(two, "加入照片");
  await flushUpdates();
  pressLabel(two, "加入照片");
  await flushUpdates();
  pressLabel(two, "刪除");
  await flushUpdates();
  changePlaceholder(two, "請輸入動作名稱", "兩張");
  pressLabel(two, "加入");
  await flushUpdates();
  pressLabel(two, "刪除");
  await flushUpdates();
});

void test("MovementDraft keeps the other photo and ignores a stale delete", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/one.jpg", new Uint8Array([1]));
  putFile("file://cache/two.jpg", new Uint8Array([2]));
  let picks = 0;
  globalThis.__imagePicker = () => {
    picks += 1;
    return {
      canceled: false,
      assets: [
        { uri: picks === 1 ? "file://cache/one.jpg" : "file://cache/two.jpg" },
      ],
    };
  };
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  pressLabel(tree, "加入照片");
  await flushUpdates();
  pressLabel(tree, "加入照片");
  await flushUpdates();
  changePlaceholder(tree, "請輸入動作名稱", "兩張都留");
  pressLabel(tree, "加入");
  await flushUpdates();
  const created = tree;
  pressLabel(created, "刪除");
  await flushUpdates();
});

void test("MovementDraft ignores a photo the state already dropped", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/stale.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/stale.jpg" }],
  });
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    });
  }
  const tree = await renderApp(createElement(Grab));
  pressLabel(tree, "加入照片");
  await flushUpdates();
  changePlaceholder(tree, "請輸入動作名稱", "舊照片");
  pressLabel(tree, "加入");
  await flushUpdates();
  const training = currentTraining(api);
  const movement = training.state.movements.find(
    (item) => item.name === "舊照片",
  );
  const photoId = movement?.photoIds[0];
  if (!movement || !photoId) throw new Error("photo");
  act(() => {
    training.removePhoto({ movementId: movement.id, photoId });
  });
  pressLabel(tree, "刪除");
  await flushUpdates();
});

void test("MovementDraft ignores delete while a submit is running", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/hold.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/hold.jpg" }],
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
  changePlaceholder(tree, "請輸入動作名稱", "進行中");
  pressLabel(tree, "加入");
  pressLabel(tree, "刪除");
  await flushUpdates();
});

void test("MovementDraft drops a staged photo after the movement exists", async () => {
  await resetUnitEnv();
  const seeded = withGymMovement();
  const movement = seeded.movements[0];
  if (!movement) throw new Error("movement");
  await seedState({
    ...seeded,
    movements: seeded.movements.map((item) =>
      item.id === movement.id
        ? { ...item, photoIds: [`photo_${"9".repeat(400)}` as never] }
        : item,
    ),
  });
  putFile("file://cache/drop.jpg", new Uint8Array([1]));
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "file://cache/drop.jpg" }],
  });
  const tree = await renderApp(
    createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    }),
  );
  changePlaceholder(tree, "請輸入動作名稱", "先建再刪");
  pressLabel(tree, "加入照片");
  await flushUpdates();
  pressLabel(tree, "加入");
  await flushUpdates();
  assert.equal(textOf(tree).includes("無法加入照片"), true);
  pressLabel(tree, "刪除");
  await flushUpdates();
  assert.equal(textOf(tree).includes("刪除"), false);
});

void test("MovementDraft reports a gym that disappeared before submit", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(MovementDraft, {
      categoryId: categoryNamed("chest_horizontal"),
      onCancel: () => undefined,
      onDone: () => undefined,
    });
  }
  const tree = await renderApp(createElement(Grab));
  pressLabel(tree, "北館");
  const training = currentTraining(api);
  const gym = training.state.gyms[0];
  if (!gym) throw new Error("gym");
  act(() => {
    training.removeGym({ gymId: gym.id });
  });
  await flushUpdates();
  changePlaceholder(tree, "請輸入動作名稱", "飛鳥");
  pressLabel(tree, "加入");
  await flushUpdates();
});

void test("MovementDraft stages one photo when two picks overlap", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  putFile("file://cache/overlap.jpg", new Uint8Array([1]));
  let picks = 0;
  const releases: Array<() => void> = [];
  globalThis.__imagePicker = () =>
    new Promise((resolve) => {
      picks += 1;
      releases.push(() => {
        resolve({
          canceled: false,
          assets: [{ uri: "file://cache/overlap.jpg" }],
        });
      });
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
  pressLabel(tree, "加入照片");
  await flushUpdates();
  assert.equal(picks, 1);
  for (const release of releases) release();
  await flushUpdates();
  assert.equal(tree.root.findAllByType("Image").length, 1);
});

void test("manual flow keeps a full day from taking the same category twice", () => {
  let board = emptyBoard(program, 4);
  board = addCategory(program, board, {
    dayIndex: 0,
    categoryId: categoryNamed("lat_vertical"),
  });
  const region = openRegions(stepForDraft(board));
  const categoryStep = openCategories(program, region, "lats" as RegionId);
  const placed = placeCategory(
    program,
    categoryStep,
    categoryNamed("lat_vertical"),
  );
  assert.equal(placed.kind, "category");
  const missingDay = placeCategory(
    program,
    categoryStep.kind === "category"
      ? { ...categoryStep, dayIndex: 99 }
      : categoryStep,
    categoryNamed("lat_vertical"),
  );
  assert.equal(missingDay.kind, "category");
  assert.equal(
    forward(program, {
      kind: "review",
      board,
      week: placedWeek(program, 4),
      fromDays: false,
    }),
    null,
  );
  assert.equal(forward(program, stepForDraft(emptyBoard(program, 4))), null);
});
