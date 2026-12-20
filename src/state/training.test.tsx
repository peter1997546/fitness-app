import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { act } from "react-test-renderer";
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
import { seedState, withGymMovement, withPlan } from "../../scripts/unit/seed";
import { Text } from "../ui/text";
import { useTraining } from "./training";

function Probe() {
  const training = useTraining();
  return createElement(Text, {
    role: "body",
    children: `${training.state.plan ? "planned" : "empty"}:${training.clean ? "clean" : "dirty"}:${String(training.state.gyms.length)}`,
  });
}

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
  let opened: ReturnType<ReturnType<typeof live>["openVisit"]> | undefined;
  act(() => {
    opened = live().openVisit({
      dayId: day.id,
      today: "2026-12-20",
      now: "2026-12-20T08:00:00.000Z",
    });
  });
  if (!opened || !opened.ok) throw new Error("open");
  const visitId = opened.visitId;
  act(() => {
    live().chooseMovement({
      visitId,
      blockId: block.id,
      movementId: movement.id,
    });
    live().editSet({
      visitId,
      blockId: block.id,
      index: 0,
      weight: "50",
      reps: "6",
    });
  });
  assert.equal(textOf(tree), "dirty");
  await act(async () => {
    await live().save();
  });
  await flushUpdates();
  assert.equal(textOf(tree), "clean");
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
      movementId: movement.id,
      gymId: originalGymId,
      member: true,
    });
    live().setMovementNote({ movementId: movement.id, note: "窄握" });
  });
  await flushUpdates();
  let photoId = "";
  act(() => {
    const photo = live().preparePhoto({ movementId: movement.id });
    if (!photo.ok) throw new Error(photo.reason);
    photoId = photo.photoId;
    live().commitPhoto({ movementId: movement.id, photoId: photo.photoId });
    live().movePhoto({
      movementId: movement.id,
      photoId: photo.photoId,
      direction: "up",
    });
    live().removePhoto({ movementId: movement.id, photoId: photo.photoId });
  });
  await flushUpdates();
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
    live().resetPeak({ movementId: movement.id, visitId, blockId: block.id });
  });
  await flushUpdates();
  const south = live().state.gyms.find((item) => item.name === "南館");
  if (!south) throw new Error("south");
  act(() => {
    live().removeGym({ gymId: south.id });
  });
  await flushUpdates();
  act(() => {
    const added = live().addMovement({
      categoryId: movement.categoryId,
      name: "坐姿下拉",
      gymId: null,
    });
    assert.equal(added.ok, true);
    live().removeMovement({ movementId: added.movementId });
    const adopted = live().state.plan;
    assert.ok(adopted);
    live().adoptPlan({ week: adopted.week });
  });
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
    live().state.movements.find((item) => item.id === movement.id)?.note,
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
  assert.equal(photoId.startsWith("photo_"), true);
});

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
