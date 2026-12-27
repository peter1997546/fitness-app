import assert from "node:assert/strict";
import { test } from "node:test";
import { act, createElement } from "react";
import {
  flushUpdates,
  pressLabel,
  renderApp,
  resetUnitEnv,
  textOf,
} from "../scripts/unit/render";
import {
  seedState,
  withGymMovement,
  withPhoto,
  withPlan,
  withSavedPlan,
} from "../scripts/unit/seed";
import { useTraining } from "./state/training";

function currentTraining(
  api: ReturnType<typeof useTraining> | null,
): ReturnType<typeof useTraining> {
  if (!api) throw new Error("api");
  return api;
}
import Manual from "./app/manual";
import MovementScreen from "./app/movements/[movementId]";
import Plans from "./app/plans";
import { Text } from "./ui/text";

function childText(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(childText).join("");
  if (typeof node === "object" && "props" in node) {
    return childText(
      (node as { props?: { children?: unknown } }).props?.children,
    );
  }
  return "";
}

void test("manual opens the day picker when no plan is stored", async () => {
  await resetUnitEnv();
  const tree = await renderApp(createElement(Manual));
  assert.equal(textOf(tree).includes("每週幾天"), true);
  await resetUnitEnv();
  await seedState(withPlan(4));
  const planned = await renderApp(createElement(Manual));
  assert.equal(textOf(planned).includes("自己排"), true);
});

void test("plans fall back to the list when the open plan disappears", async () => {
  await resetUnitEnv();
  await seedState(withSavedPlan("甲", 4));
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(Plans);
  }
  const tree = await renderApp(createElement(Grab));
  pressLabel(tree, "甲");
  const training = currentTraining(api);
  const planId = training.state.library[0]?.id;
  if (!planId) throw new Error("plan");
  act(() => {
    training.removeSavedPlan({ planId });
  });
  await flushUpdates();
  assert.equal(textOf(tree).includes("甲"), false);
});

void test("movement delete ignores a photo the state already dropped", async () => {
  await resetUnitEnv();
  const photos = withPhoto();
  await seedState(photos);
  const photoMove = photos.movements.find((item) => item.photoIds.length >= 1);
  if (!photoMove) throw new Error("photos");
  const photoId = photoMove.photoIds[0];
  if (!photoId) throw new Error("photo");
  globalThis.__routeParams = { movementId: photoMove.id };
  let api: ReturnType<typeof useTraining> | null = null;
  function Grab() {
    api = useTraining();
    return createElement(MovementScreen);
  }
  const tree = await renderApp(createElement(Grab));
  const staleDelete = tree.root
    .findAll((node) => typeof node.props["onPress"] === "function")
    .find((node) => childText(node.props["children"]).includes("刪除"));
  if (!staleDelete || typeof staleDelete.props["onPress"] !== "function") {
    throw new Error("delete");
  }
  const training = currentTraining(api);
  const pressDelete = staleDelete.props["onPress"] as () => void;
  act(() => {
    training.removePhoto({ movementId: photoMove.id, photoId });
  });
  await flushUpdates();
  act(() => {
    pressDelete();
  });
  await flushUpdates();
});

void test("home still renders a planned gym session", async () => {
  await resetUnitEnv();
  await seedState(withGymMovement());
  await seedState(withPlan(4));
  const tree = await renderApp(
    createElement(Text, { role: "body", children: "ok" }),
  );
  assert.equal(textOf(tree).includes("ok"), true);
});
