import assert from "node:assert/strict";
import { test } from "node:test";
import { act, createElement } from "react";
import {
  holdAsyncStorage,
  releaseAsyncStorage,
} from "../../scripts/unit/mocks/async-storage.mjs";
import {
  flushUpdates,
  renderApp,
  renderAppPending,
  renderUi,
  resetUnitEnv,
  textOf,
} from "../../scripts/unit/render";
import {
  seedState,
  SNAPSHOT_KEY,
  withGymMovement,
  withLoggedSet,
  withPlan,
} from "../../scripts/unit/seed";
import { parseSnapshot } from "../domain/snapshot";
import { loadProgram } from "../domain/program";
import { programSource } from "../data/program";
import { Text } from "../ui/text";
import { useTraining } from "./training";
import AsyncStorage from "@react-native-async-storage/async-storage";

const program = loadProgram(programSource);

function currentTraining(
  api: ReturnType<typeof useTraining> | null,
): ReturnType<typeof useTraining> {
  if (!api) throw new Error("api");
  return api;
}

function sealedVisit(state: ReturnType<typeof useTraining>["state"]) {
  const visit = state.visits[0];
  const slot = visit?.slots[0];
  const gym = state.gyms[0];
  if (!visit || !slot || !gym) throw new Error("seed");
  return { visitId: visit.id, blockId: slot.blockId, gymId: gym.id };
}

function Probe() {
  const training = useTraining();
  return createElement(Text, {
    role: "body",
    children: `${training.state.plan ? "planned" : "empty"}:${training.clean ? "clean" : "dirty"}:${String(training.state.gyms.length)}`,
  });
}

void test("resetPeak writes from the saved baseline before any pending disk state", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(Text, {
      role: "body",
      children: api.state.plan ? "planned" : "empty",
    });
  }
  await renderApp(createElement(Grab));
  const training = currentTraining(api);
  const day = training.state.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = training.state.movements.find(
    (item) => item.name === "高位下拉",
  );
  if (!day || !block || !movement) throw new Error("seed");
  let visitId = "";
  act(() => {
    const opened = training.openVisit({
      dayId: day.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    });
    if (!opened.ok) throw new Error("visit");
    visitId = opened.visitId;
  });
  act(() => {
    training.resetPeak({
      movementId: movement.id,
      visitId: visitId as Parameters<
        ReturnType<typeof useTraining>["resetPeak"]
      >[0]["visitId"],
      blockId: block.id,
    });
  });
  await flushUpdates();
  assert.equal(
    currentTraining(api).state.movements.find((item) => item.id === movement.id)
      ?.peakResetAt !== null,
    true,
  );
});

void test("useTraining throws outside the provider", async () => {
  await resetUnitEnv();
  assert.throws(() => renderUi(createElement(Probe)), /training/);
});

void test("TrainingProvider loads a seeded plan and reports a clean screen", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  const tree = await renderApp(createElement(Probe));
  assert.equal(textOf(tree).includes("planned:clean:0"), true);
});

void test("saved mutations persist and visit edits stay dirty until save", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(Text, {
      role: "body",
      children: api.clean ? "clean" : "dirty",
    });
  }
  const tree = await renderApp(createElement(Grab));
  function live() {
    if (!api) throw new Error("api");
    return api;
  }
  const day = live().state.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = live().state.movements.find(
    (item) => item.name === "高位下拉",
  );
  if (!day || !block || !movement) throw new Error("seed");
  const seed = { day, block, movement };
  const visitId = openAndLog(
    live,
    seed.day.id,
    seed.block.id,
    seed.movement.id,
  );
  assert.equal(textOf(tree), "dirty");
  await act(async () => {
    await live().save();
  });
  await flushUpdates();
  assert.equal(textOf(tree), "clean");
  await persistGymEdits(live, seed.movement.id);
  await persistPhotoRoundTrip(live, seed.movement.id);
  const savedPlanId = persistPlanRoundTrip(
    live,
    seed.movement.id,
    visitId,
    seed.block.id,
  );
  await flushUpdates();
  await removeSouthGym(live);
  persistMovementAndAdopt(live, seed.movement.categoryId);
  await flushUpdates();
  assert.equal(textOf(tree), "clean");
  assert.equal(live().clean, true);
  assert.equal(
    live().state.gyms.some((item) => item.name === "北館二"),
    true,
  );
  assert.equal(
    live().state.gyms.some((item) => item.name === "南館"),
    false,
  );
  assert.equal(
    live().state.movements.find((item) => item.id === seed.movement.id)?.note,
    "窄握",
  );
  assert.equal(
    live().state.library.some((item) => item.id === savedPlanId),
    false,
  );
  assert.equal(
    live().state.library.some((item) => item.name === "課表乙"),
    false,
  );
});

function openAndLog(
  live: () => ReturnType<typeof useTraining>,
  dayId: string,
  blockId: string,
  movementId: string,
) {
  let opened: ReturnType<ReturnType<typeof live>["openVisit"]> | undefined;
  act(() => {
    opened = live().openVisit({
      dayId: dayId as Parameters<
        ReturnType<typeof live>["openVisit"]
      >[0]["dayId"],
      today: "2026-12-20",
      now: "2026-12-20T08:00:00.000Z",
    });
  });
  if (!opened || !opened.ok) throw new Error("open");
  const visitId = opened.visitId;
  act(() => {
    live().chooseMovement({
      visitId,
      blockId: blockId as Parameters<
        ReturnType<typeof live>["chooseMovement"]
      >[0]["blockId"],
      movementId: movementId as Parameters<
        ReturnType<typeof live>["chooseMovement"]
      >[0]["movementId"],
    });
    live().editSet({
      visitId,
      blockId: blockId as Parameters<
        ReturnType<typeof live>["editSet"]
      >[0]["blockId"],
      index: 0,
      weight: "50",
      reps: "6",
    });
  });
  return visitId;
}

async function persistGymEdits(
  live: () => ReturnType<typeof useTraining>,
  movementId: string,
) {
  const originalGymId = live().state.gyms[0]?.id;
  if (!originalGymId) throw new Error("gym");
  act(() => {
    const gym = live().addGym({ name: "南館" });
    assert.equal(gym.ok, true);
  });
  await flushUpdates();
  act(() => {
    const renamed = live().renameGym({ gymId: originalGymId, name: "北館二" });
    assert.equal(renamed.ok, true);
    live().setCurrentGym({ gymId: originalGymId });
    live().setMembership({
      movementId: movementId as Parameters<
        ReturnType<typeof live>["setMembership"]
      >[0]["movementId"],
      gymId: originalGymId,
      member: true,
    });
    live().setMovementNote({
      movementId: movementId as Parameters<
        ReturnType<typeof live>["setMovementNote"]
      >[0]["movementId"],
      note: "窄握",
    });
  });
  await flushUpdates();
}

async function persistPhotoRoundTrip(
  live: () => ReturnType<typeof useTraining>,
  movementId: string,
) {
  act(() => {
    const photo = live().preparePhoto({
      movementId: movementId as Parameters<
        ReturnType<typeof live>["preparePhoto"]
      >[0]["movementId"],
    });
    if (!photo.ok) throw new Error(photo.reason);
    live().commitPhoto({
      movementId: movementId as Parameters<
        ReturnType<typeof live>["commitPhoto"]
      >[0]["movementId"],
      photoId: photo.photoId,
    });
    live().commitPhoto({
      movementId: movementId as Parameters<
        ReturnType<typeof live>["commitPhoto"]
      >[0]["movementId"],
      photoId: photo.photoId,
    });
    live().commitPhoto({
      movementId: "missing" as Parameters<
        ReturnType<typeof live>["commitPhoto"]
      >[0]["movementId"],
      photoId: photo.photoId,
    });
    live().movePhoto({
      movementId: movementId as Parameters<
        ReturnType<typeof live>["movePhoto"]
      >[0]["movementId"],
      photoId: photo.photoId,
      direction: "up",
    });
    live().removePhoto({
      movementId: movementId as Parameters<
        ReturnType<typeof live>["removePhoto"]
      >[0]["movementId"],
      photoId: photo.photoId,
    });
  });
  await flushUpdates();
}

function persistPlanRoundTrip(
  live: () => ReturnType<typeof useTraining>,
  movementId: string,
  visitId: string,
  blockId: string,
) {
  let savedPlanId = "";
  act(() => {
    const plan = live().state.plan;
    assert.ok(plan);
    const saved = live().savePlan({
      name: "課表甲",
      overwrite: false,
      plan: { week: plan.week },
    });
    assert.equal(saved.ok, true);
    savedPlanId = saved.planId;
    live().renameSavedPlan({ planId: saved.planId, name: "課表乙" });
    live().loadPlan({ planId: saved.planId, replace: true });
    live().removeSavedPlan({ planId: saved.planId });
    live().setDraft(null);
    live().resetPeak({
      movementId: movementId as Parameters<
        ReturnType<typeof live>["resetPeak"]
      >[0]["movementId"],
      visitId: visitId as Parameters<
        ReturnType<typeof live>["resetPeak"]
      >[0]["visitId"],
      blockId: blockId as Parameters<
        ReturnType<typeof live>["resetPeak"]
      >[0]["blockId"],
    });
  });
  return savedPlanId;
}

async function removeSouthGym(live: () => ReturnType<typeof useTraining>) {
  const south = live().state.gyms.find((item) => item.name === "南館");
  if (!south) throw new Error("south");
  act(() => {
    live().removeGym({ gymId: south.id });
  });
  await flushUpdates();
}

function persistMovementAndAdopt(
  live: () => ReturnType<typeof useTraining>,
  categoryId: string,
) {
  act(() => {
    const added = live().addMovement({
      categoryId: categoryId as Parameters<
        ReturnType<typeof live>["addMovement"]
      >[0]["categoryId"],
      name: "坐姿下拉",
      gymId: null,
    });
    assert.equal(added.ok, true);
    live().removeMovement({ movementId: added.movementId });
    const adopted = live().state.plan;
    assert.ok(adopted);
    live().adoptPlan({ week: adopted.week });
  });
}

void test("TrainingProvider stays on the loading canvas until storage returns", async () => {
  await resetUnitEnv();
  holdAsyncStorage();
  const tree = renderAppPending(
    createElement(Text, { role: "body", children: "child" }),
  );
  assert.equal(textOf(tree).includes("child"), false);
  releaseAsyncStorage();
  await flushUpdates();
  assert.equal(textOf(tree).includes("child"), true);
});

void test("actions stay blocked until loadTraining resolves", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  const held = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!held) throw new Error("disk");
  holdAsyncStorage();
  const tree = renderAppPending(createElement(Probe));
  assert.equal(textOf(tree).includes("planned"), false);
  assert.equal(textOf(tree).includes("empty"), false);
  assert.equal(parseSnapshot(JSON.parse(held), program).gyms.length, 0);
  releaseAsyncStorage();
  await flushUpdates();
  assert.equal(textOf(tree).includes("planned:clean:0"), true);
});

void test("unmounting during load ignores the late snapshot", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  holdAsyncStorage();
  const tree = renderAppPending(
    createElement(Text, { role: "body", children: "child" }),
  );
  act(() => {
    tree.unmount();
  });
  releaseAsyncStorage();
  await flushUpdates();
  assert.equal(textOf(tree).includes("child"), false);
});

void test("a failed snapshot read opens the empty training state", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  globalThis.__asyncStorageFail = "get";
  const tree = await renderApp(
    createElement(Text, { role: "body", children: "ready" }),
  );
  assert.equal(textOf(tree).includes("ready"), true);
});

void test("saving a clean plan leaves the screen clean", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(Text, {
      role: "body",
      children: api.clean ? "clean" : "dirty",
    });
  }
  const tree = await renderApp(createElement(Grab));
  function live() {
    if (!api) throw new Error("api");
    return api;
  }
  await act(async () => {
    await live().save();
  });
  await flushUpdates();
  assert.equal(textOf(tree), "clean");
});

void test("a failed disk write leaves the saved screen dirty", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(Text, {
      role: "body",
      children: api.clean ? "clean" : "dirty",
    });
  }
  const tree = await renderApp(createElement(Grab));
  function live() {
    if (!api) throw new Error("api");
    return api;
  }
  globalThis.__asyncStorageFail = "set";
  act(() => {
    live().addGym({ name: "北館" });
  });
  await flushUpdates();
  assert.equal(textOf(tree), "dirty");
  assert.equal(live().state.gyms[0]?.name, "北館");
});

void test("a saved gym write leaves an unsaved visit off the disk", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(Text, {
      role: "body",
      children: api.state.gyms.map((gym) => gym.name).join(","),
    });
  }
  await renderApp(createElement(Grab));
  const training = currentTraining(api);
  const day = training.state.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = training.state.movements.find(
    (item) => item.name === "高位下拉",
  );
  if (!day || !block || !movement) throw new Error("seed");
  act(() => {
    const opened = training.openVisit({
      dayId: day.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    });
    if (!opened.ok) throw new Error("visit");
    training.chooseMovement({
      visitId: opened.visitId,
      blockId: block.id,
      movementId: movement.id,
    });
    training.editSet({
      visitId: opened.visitId,
      blockId: block.id,
      index: 0,
      weight: "40",
      reps: "8",
    });
    training.addGym({ name: "南館" });
  });
  await flushUpdates();
  const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!raw) throw new Error("disk");
  const disk = parseSnapshot(JSON.parse(raw), program);
  assert.equal(
    disk.gyms.some((gym) => gym.name === "南館"),
    true,
  );
  assert.equal(disk.visits.length, 0);
  assert.equal(currentTraining(api).state.visits.length, 1);
});

void test("renaming a gym back before the disk write leaves the saved name", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(Text, {
      role: "body",
      children: api.state.gyms.map((gym) => gym.name).join(","),
    });
  }
  await renderApp(createElement(Grab));
  const training = currentTraining(api);
  const gym = training.state.gyms[0];
  if (!gym) throw new Error("gym");
  act(() => {
    training.renameGym({ gymId: gym.id, name: "北館二" });
    training.renameGym({ gymId: gym.id, name: "北館" });
  });
  await flushUpdates();
  const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!raw) throw new Error("disk");
  const disk = parseSnapshot(JSON.parse(raw), program);
  assert.equal(disk.gyms[0]?.name, "北館");
});

void test("a saved gym write keeps the sealed visit weight", async () => {
  await resetUnitEnv();
  await seedState(withLoggedSet());
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(Text, {
      role: "body",
      children: api.state.gyms.map((gym) => gym.name).join(","),
    });
  }
  await renderApp(createElement(Grab));
  const training = currentTraining(api);
  const sealed = sealedVisit(training.state);
  act(() => {
    training.editSet({
      visitId: sealed.visitId,
      blockId: sealed.blockId,
      index: 0,
      weight: "99",
      reps: "8",
    });
    training.renameGym({ gymId: sealed.gymId, name: "北館二" });
  });
  await flushUpdates();
  const raw = await AsyncStorage.getItem(SNAPSHOT_KEY);
  if (!raw) throw new Error("disk");
  const disk = parseSnapshot(JSON.parse(raw), program);
  assert.equal(disk.gyms[0]?.name, "北館二");
  assert.equal(disk.visits[0]?.slots[0]?.rows[0]?.weight, "40");
  assert.equal(
    currentTraining(api).state.visits[0]?.slots[0]?.rows[0]?.weight,
    "99",
  );
});
