import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import {
  byTestId,
  flushUpdates,
  press,
  pressLabel,
  renderApp,
  resetUnitEnv,
  textOf,
} from "../scripts/unit/render";
import {
  seedState,
  withGymMovement,
  withLoggedSet,
  withPlan,
  withRankedGym,
  withSavedPlan,
} from "../scripts/unit/seed";
import { addGym } from "./domain/gym";
import { addMovement, adoptPlan } from "./domain/session";
import { categoryNamed, planFor, program } from "../scripts/unit/seed";
import GymScreen from "./app/gyms/[gymId]";
import Gyms from "./app/gyms/index";
import LogScreen from "./app/log/[dayId]/[blockId]";
import Manual from "./app/manual";
import Movements from "./app/movements/index";
import Plans from "./app/plans";

function selectedLabel(
  tree: Awaited<ReturnType<typeof renderApp>>,
  label: string,
) {
  const node = tree.root.findAll(
    (item) =>
      item.props["accessibilityLabel"] === label ||
      item.props["label"] === label,
  )[0];
  if (!node) throw new Error(label);
  return node.props["aria-selected"] ?? node.props["selected"];
}

void test("gym list hides the empty copy after a gym exists and marks the current gym", async () => {
  await resetUnitEnv();
  const empty = await renderApp(createElement(Gyms));
  assert.equal(textOf(empty).includes("還沒有健身房"), true);
  await resetUnitEnv();
  await seedState(withGymMovement());
  const tree = await renderApp(createElement(Gyms));
  assert.equal(textOf(tree).includes("還沒有健身房"), false);
  pressLabel(tree, "使用這間");
  await flushUpdates();
  assert.equal(selectedLabel(tree, "使用這間"), true);
});

void test("gym detail lists only the open category and hides rank moves for one member", async () => {
  await resetUnitEnv();
  const ranked = withRankedGym();
  await seedState(ranked);
  const gym = ranked.gyms[0];
  if (!gym) throw new Error("gym");
  globalThis.__routeParams = { gymId: gym.id };
  const tree = await renderApp(createElement(GymScreen));
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  assert.equal(textOf(tree).includes("上移"), true);
  assert.equal(textOf(tree).includes("下移"), true);
  await resetUnitEnv();
  await seedState(withGymMovement());
  const one = withGymMovement().gyms[0];
  if (!one) throw new Error("gym");
  globalThis.__routeParams = { gymId: one.id };
  const single = await renderApp(createElement(GymScreen));
  pressLabel(single, "背闊");
  pressLabel(single, "垂直拉");
  assert.equal(textOf(single).includes("上移"), false);
  assert.equal(textOf(single).includes("槓鈴臥推"), false);
  const outsider = addMovement(program, withRankedGym(), {
    categoryId: categoryNamed("lat_vertical"),
    name: "反手下拉",
    gymId: null,
  });
  if (!outsider.ok) throw new Error(outsider.reason);
  await resetUnitEnv();
  await seedState(outsider.state);
  const gymId = outsider.state.gyms[0]?.id;
  if (!gymId) throw new Error("gym");
  globalThis.__routeParams = { gymId };
  const mixed = await renderApp(createElement(GymScreen));
  pressLabel(mixed, "背闊");
  pressLabel(mixed, "垂直拉");
  assert.equal(textOf(mixed).includes("反手下拉"), true);
  assert.equal(textOf(mixed).split("上移").length - 1, 1);
  assert.equal(textOf(mixed).split("下移").length - 1, 1);
});

void test("log screen shows empty history after a movement is chosen", async () => {
  await resetUnitEnv();
  const planned = withPlan(4);
  await seedState(planned);
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("plan");
  globalThis.__routeParams = { dayId: day.id, blockId: block.id };
  const picker = await renderApp(createElement(LogScreen));
  pressLabel(picker, "高位下拉");
  await flushUpdates();
  assert.equal(textOf(picker).includes("還沒有紀錄"), true);
});

void test("log screen reports a missing block", async () => {
  await resetUnitEnv();
  const logged = withLoggedSet();
  await seedState(logged);
  const loggedDay = logged.plan?.week.days[0];
  if (!loggedDay) throw new Error("logged");
  globalThis.__routeParams = { dayId: loggedDay.id, blockId: "block_99" };
  const missing = await renderApp(createElement(LogScreen));
  assert.equal(textOf(missing).includes("找不到這個種類"), true);
});

void test("log screen lists the current gym", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  const gymDay = withGymMovement().plan?.week.days[0];
  const gymBlock = gymDay?.blocks[0];
  if (!gymDay || !gymBlock) throw new Error("gym");
  globalThis.__routeParams = { dayId: gymDay.id, blockId: gymBlock.id };
  const gymLog = await renderApp(createElement(LogScreen));
  assert.equal(textOf(gymLog).includes("北館"), true);
});

void test("manual screen marks the chosen day count and day, and hides overwrite until needed", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Manual));
  assert.equal(textOf(tree).includes("載入六日課表"), true);
  pressLabel(tree, "4 天");
  assert.equal(selectedLabel(tree, "4 天"), true);
  assert.equal(selectedLabel(tree, "3 天"), false);
  pressLabel(tree, "下一步");
  await flushUpdates();
  assert.equal(textOf(tree).includes("排的是種類"), true);
  assert.equal(textOf(tree).includes("覆蓋"), false);
});

void test("movement library hides rank moves for a movement that is not in the gym", async () => {
  await resetUnitEnv();
  const ranked = withRankedGym();
  const outsider = addMovement(program, ranked, {
    categoryId: categoryNamed("lat_vertical"),
    name: "反手下拉",
    gymId: null,
  });
  if (!outsider.ok) throw new Error(outsider.reason);
  await seedState(outsider.state);
  const tree = await renderApp(createElement(Movements));
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  assert.equal(textOf(tree).includes("反手下拉"), true);
  assert.equal(textOf(tree).includes("不在這間"), true);
  assert.equal(textOf(tree).split("上移").length - 1, 1);
});

void test("movement library marks the ranked gym, shifted bias, and untagged gyms", async () => {
  await resetUnitEnv();
  const ranked = withRankedGym();
  await seedState(ranked);
  const tree = await renderApp(createElement(Movements));
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  assert.equal(textOf(tree).includes("上移"), true);
  assert.equal(selectedLabel(tree, ranked.gyms[0]?.name ?? "gym"), true);
  await resetUnitEnv();
  await seedState(withPlan(4));
  const bare = await renderApp(createElement(Movements));
  pressLabel(bare, "背闊");
  pressLabel(bare, "垂直拉");
  assert.equal(textOf(bare).includes("未標健身房"), true);
  assert.equal(textOf(bare).includes("上移"), false);
});

void test("log picker marks shifted bias", async () => {
  await resetUnitEnv();
  const shifted = adoptPlan(
    withPlan(4),
    planFor(4, categoryNamed("hamstring_isolation")),
  );
  await seedState(shifted);
  const day = shifted.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("shifted");
  globalThis.__routeParams = { dayId: day.id, blockId: block.id };
  const tree = await renderApp(createElement(LogScreen));
  assert.equal(textOf(tree).includes("偏差"), true);
  assert.equal(textOf(tree).includes("臥姿腿彎舉"), true);
});

void test("log picker marks last use", async () => {
  await resetUnitEnv();
  const logged = withLoggedSet();
  await seedState(logged);
  const loggedDay = logged.plan?.week.days[0];
  const loggedBlock = loggedDay?.blocks[0];
  if (!loggedDay || !loggedBlock) throw new Error("logged");
  globalThis.__routeParams = {
    dayId: loggedDay.id,
    blockId: loggedBlock.id,
  };
  const history = await renderApp(createElement(LogScreen));
  assert.equal(textOf(history).includes("上次使用"), true);
});

void test("log picker marks the current gym", async () => {
  await resetUnitEnv();
  const gymmed = withGymMovement();
  await seedState(gymmed);
  const gymDay = gymmed.plan?.week.days[0];
  const gymBlock = gymDay?.blocks[0];
  if (!gymDay || !gymBlock) throw new Error("gym");
  globalThis.__routeParams = { dayId: gymDay.id, blockId: gymBlock.id };
  const gymLog = await renderApp(createElement(LogScreen));
  assert.equal(selectedLabel(gymLog, "北館"), true);
});

void test("manual review hides the six-day loader and shows overwrite only when needed", async () => {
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
  assert.equal(textOf(tree).includes("載入六日課表"), false);
  assert.equal(textOf(tree).includes("覆蓋"), false);
});

void test("movement library shows rank ends and a logged-remove message on that movement", async () => {
  await resetUnitEnv();
  await seedState(withLoggedSet());
  const tree = await renderApp(createElement(Movements));
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  pressLabel(tree, "移除");
  await flushUpdates();
  assert.equal(textOf(tree).includes("已有紀錄，不能移除"), true);
});

void test("plans list marks the active saved plan", async () => {
  await resetUnitEnv();
  const saved = withSavedPlan("甲", 4);
  await seedState(saved);
  const tree = await renderApp(createElement(Plans));
  assert.equal(textOf(tree).includes("使用中"), true);
  pressLabel(tree, "甲");
  assert.equal(textOf(tree).includes("使用中"), true);
});

void test("manual screen hides next until a day count is chosen", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Manual));
  assert.equal(textOf(tree).includes("下一步"), false);
  pressLabel(tree, "4 天");
  assert.equal(textOf(tree).includes("下一步"), true);
});

void test("manual board marks only the selected day", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Manual));
  pressLabel(tree, "4 天");
  pressLabel(tree, "下一步");
  await flushUpdates();
  assert.equal(selectedLabel(tree, "第1天 上肢 A"), true);
  assert.equal(textOf(tree).includes("第1天"), true);
  press(tree, "manual-day-lower_a");
  assert.equal(selectedLabel(tree, "第1天 上肢 A"), false);
  assert.equal(selectedLabel(tree, "第2天 下肢 A"), true);
  assert.equal(textOf(tree).includes("第2天"), true);
});

void test("log picker hides shifted bias on a matching movement", async () => {
  await resetUnitEnv();
  await seedState(withPlan(4));
  const day = withPlan(4).plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("plan");
  globalThis.__routeParams = { dayId: day.id, blockId: block.id };
  const tree = await renderApp(createElement(LogScreen));
  assert.equal(textOf(tree).includes("高位下拉"), true);
  assert.equal(textOf(tree).includes("偏差"), false);
});

void test("log editor shows the previous best and the earlier session name", async () => {
  await resetUnitEnv();
  const first = withLoggedSet();
  const day = first.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = first.movements.find((item) => item.name === "高位下拉");
  if (!day || !block || !movement) throw new Error("logged");
  const later = {
    ...first,
    visits: first.visits.map((visit) => ({
      ...visit,
      trainingDate: "2026-12-03",
      updatedAt: "2026-12-03T08:00:00.000Z",
    })),
  };
  await seedState(later);
  globalThis.__routeParams = { dayId: day.id, blockId: block.id };
  const tree = await renderApp(createElement(LogScreen));
  pressLabel(tree, "高位下拉");
  await flushUpdates();
  assert.equal(
    String(byTestId(tree, "set-history-0").props["children"]).includes(
      "最佳 40 kg × 8",
    ),
    true,
  );
  assert.equal(
    String(byTestId(tree, "set-history-1").props["children"]).includes(
      "沒有最佳",
    ),
    true,
  );
  assert.equal(textOf(tree).includes("高位下拉"), true);
  assert.equal(textOf(tree).includes("槓鈴臥推"), false);
  assert.equal(textOf(tree).includes("還沒有紀錄"), false);
  assert.equal(textOf(tree).includes("第1組"), true);
  assert.equal(textOf(tree).includes("重設最佳"), true);
});

void test("movement library uses the picked gym and hides bias on a match", async () => {
  await resetUnitEnv();
  const north = withRankedGym();
  const south = addGym(north, { name: "南館" });
  if (!south.ok) throw new Error(south.reason);
  await seedState(south.state);
  const tree = await renderApp(createElement(Movements));
  pressLabel(tree, "背闊");
  pressLabel(tree, "垂直拉");
  assert.equal(selectedLabel(tree, "北館"), true);
  assert.equal(selectedLabel(tree, "南館"), false);
  pressLabel(tree, "南館");
  assert.equal(selectedLabel(tree, "南館"), true);
  assert.equal(selectedLabel(tree, "北館"), false);
  assert.equal(textOf(tree).includes("偏差"), false);
});

void test("movement library shows shifted bias and a logged message on that card", async () => {
  await resetUnitEnv();
  const shifted = adoptPlan(
    withLoggedSet(),
    planFor(4, categoryNamed("hamstring_isolation")),
  );
  await seedState(shifted);
  const tree = await renderApp(createElement(Movements));
  pressLabel(tree, "腿後");
  pressLabel(tree, "孤立");
  assert.equal(textOf(tree).includes("偏差"), true);
  await resetUnitEnv();
  await seedState(withRankedGym());
  const ranked = await renderApp(createElement(Movements));
  pressLabel(ranked, "背闊");
  pressLabel(ranked, "垂直拉");
  assert.equal(ranked.root.findAllByProps({ testID: "gym-members" }).length, 1);
  const first = withRankedGym().movements.find(
    (item) => item.name === "高位下拉" && item.gymIds.length > 0,
  );
  const second = withRankedGym().movements.find(
    (item) => item.name === "窄握下拉" && item.gymIds.length > 0,
  );
  if (!first || !second) throw new Error("ranked");
  const lead =
    textOf(ranked).indexOf(first.name) < textOf(ranked).indexOf(second.name)
      ? first
      : second;
  const trail = lead.id === first.id ? second : first;
  assert.equal(
    ranked.root.findAllByProps({ testID: `rank-up-${lead.id}` }).length,
    0,
  );
  assert.equal(
    ranked.root.findAllByProps({ testID: `rank-down-${lead.id}` }).length,
    1,
  );
  assert.equal(
    ranked.root.findAllByProps({ testID: `rank-up-${trail.id}` }).length,
    1,
  );
  assert.equal(
    ranked.root.findAllByProps({ testID: `rank-down-${trail.id}` }).length,
    0,
  );
  pressLabel(ranked, "移除");
  await flushUpdates();
  assert.equal(textOf(ranked).includes("已有紀錄，不能移除"), false);
  const south = addGym(withRankedGym(), { name: "南館" });
  if (!south.ok) throw new Error(south.reason);
  await resetUnitEnv();
  await seedState(south.state);
  const emptyGym = await renderApp(createElement(Movements));
  pressLabel(emptyGym, "背闊");
  pressLabel(emptyGym, "垂直拉");
  pressLabel(emptyGym, "南館");
  assert.equal(
    emptyGym.root.findAllByProps({ testID: "gym-members" }).length,
    0,
  );
  assert.equal(textOf(emptyGym).includes("不在這間"), true);
  assert.equal(
    emptyGym.root.findAllByProps({ testID: "gym-others" }).length,
    1,
  );
});
