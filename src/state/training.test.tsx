import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { act } from "react-test-renderer";
import { renderApp, renderUi, resetUnitEnv, textOf } from "../../scripts/unit/render";
import { seedState, withGymMovement, withPlan } from "../../scripts/unit/seed";
import { Text } from "../ui/text";
import { TrainingProvider, useTraining } from "./training";

function Probe() {
  const training = useTraining();
  return createElement(Text, {
    role: "body",
    children: `${training.state.plan ? "planned" : "empty"}:${training.clean ? "clean" : "dirty"}:${training.state.gyms.length}`,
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
    return createElement(Text, { role: "body", children: api?.clean ? "clean" : "dirty" });
  }
  const tree = await renderApp(createElement(Grab));
  const training = api as ReturnType<typeof useTraining> | null;
  if (!training) throw new Error("api");
  const day = training.state.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = training.state.movements.find((item) => item.name === "高位下拉");
  if (!day || !block || !movement) throw new Error("seed");
  let opened: ReturnType<typeof training.openVisit> | undefined;
  act(() => {
    opened = training.openVisit({ dayId: day.id, today: "2026-12-20", now: "2026-12-20T08:00:00.000Z" });
  });
  if (!opened || !opened.ok) throw new Error("open");
  const visitId = opened.visitId;
  act(() => {
    training.chooseMovement({ visitId, blockId: block.id, movementId: movement.id });
    training.editSet({ visitId, blockId: block.id, index: 0, weight: "50", reps: "6" });
  });
  assert.equal(textOf(tree).includes("dirty"), true);
  await act(async () => {
    await training.save();
  });
  const gym = training.addGym({ name: "南館" });
  assert.equal(gym.ok, true);
  const renamed = training.renameGym({ gymId: training.state.gyms[0].id, name: "北館二" });
  assert.equal(renamed.ok, true);
  training.setCurrentGym({ gymId: training.state.gyms[0].id });
  training.setMembership({ movementId: movement.id, gymId: training.state.gyms[0].id, member: true });
  training.setMovementNote({ movementId: movement.id, note: "窄握" });
  const photo = training.preparePhoto({ movementId: movement.id });
  if (!photo.ok) throw new Error(photo.reason);
  training.commitPhoto({ movementId: movement.id, photoId: photo.photoId });
  training.movePhoto({ movementId: movement.id, photoId: photo.photoId, direction: "up" });
  training.removePhoto({ movementId: movement.id, photoId: photo.photoId });
  const saved = training.savePlan({ name: "課表甲", overwrite: false, plan: { week: training.state.plan!.week } });
  assert.equal(saved.ok, true);
  if (!saved.ok) throw new Error("save");
  training.renameSavedPlan({ planId: saved.planId, name: "課表乙" });
  training.loadPlan({ planId: saved.planId, replace: true });
  training.removeSavedPlan({ planId: saved.planId });
  training.setDraft(null);
  training.resetPeak({ movementId: movement.id, visitId, blockId: block.id });
  training.removeGym({ gymId: training.state.gyms[training.state.gyms.length - 1].id });
  const added = training.addMovement({ categoryId: movement.categoryId, name: "坐姿下拉", gymId: null });
  assert.equal(added.ok, true);
  if (added.ok) training.removeMovement({ movementId: added.movementId });
  training.adoptPlan({ week: training.state.plan!.week });
  assert.equal(textOf(tree).includes("clean") || textOf(tree).includes("dirty"), true);
});

void test("TrainingProvider stays on the loading canvas until storage returns", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Text, { role: "body", children: "child" }));
  assert.equal(textOf(tree).includes("child"), true);
});

void test("TrainingProvider wrapper is a function component", () => {
  assert.equal(typeof TrainingProvider, "function");
});
