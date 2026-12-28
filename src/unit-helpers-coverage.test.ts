import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { act, createElement } from "react";
import { Pressable, Text, View } from "react-native";
import {
  createTestRenderer,
  insertBefore,
  insertInContainerBefore,
} from "../scripts/unit/host-renderer";
import {
  byTestId,
  changePlaceholder,
  changeText,
  press,
  pressInside,
  pressLabel,
  collect,
  renderAppPending,
  renderUi,
  resetUnitEnv,
  textOf,
} from "../scripts/unit/render";
import {
  categoryNamed,
  program,
  withGymMovement,
  withLoggedSet,
  withPhoto,
  withRankedGym,
  withSavedPlan,
} from "../scripts/unit/seed";
import { initialState } from "./domain/session";

void test("categoryNamed rejects an unknown category", () => {
  assert.throws(() => categoryNamed("NOT_A_CATEGORY"), /NOT_A_CATEGORY/);
});

void test("seed helpers throw when a domain write fails", () => {
  assert.throws(() => withSavedPlan(""), /empty_name/);
  assert.throws(() => withGymMovement(""), /empty_name/);
  assert.throws(() => withGymMovement("北館", ""), /empty_name/);
  assert.throws(
    () => withGymMovement("北館", "高位下拉", "missing-movement" as never),
    /unknown_movement/,
  );
  assert.throws(
    () =>
      withGymMovement("北館", "高位下拉", undefined, "missing-gym" as never),
    /unknown_gym/,
  );
  assert.throws(() => withRankedGym(initialState(program)), /gym/);
  assert.throws(() => withRankedGym(withGymMovement(), ""), /empty_name/);
  assert.throws(() => withPhoto(withGymMovement(), "沒有這個動作"), /movement/);
  assert.throws(
    () => withPhoto(withGymMovement(), "高位下拉", "missing-movement" as never),
    /unknown_movement/,
  );
  assert.throws(
    () =>
      withPhoto(
        withGymMovement(),
        "高位下拉",
        undefined,
        "missing-movement" as never,
      ),
    /unknown_movement/,
  );
  assert.throws(() => withLoggedSet(initialState(program)), /seed/);
  assert.throws(
    () => withLoggedSet(withGymMovement(), "missing-day" as never),
    /unknown_day/,
  );
});

void test("host renderer finds, updates, reorders, and reports misses", () => {
  const boom = spawnSync(
    process.execPath,
    [
      "--import",
      "./scripts/unit/register.mjs",
      "--import",
      "tsx",
      "--input-type=module",
      "-e",
      `import { createElement } from "react";
       import { createTestRenderer } from "./scripts/unit/host-renderer.ts";
       function Boom() { throw new Error("boom"); }
       createTestRenderer(createElement(Boom));`,
    ],
    {
      cwd: fileURLToPath(new URL("..", import.meta.url)),
      encoding: "utf8",
    },
  );
  assert.notEqual(boom.status, 0);
  assert.match(`${boom.stdout}${boom.stderr}`, /boom/);

  function List({ items }: { items: string[] }) {
    return createElement(
      "div",
      null,
      items.map((item) => createElement("span", { key: item }, item)),
    );
  }
  let tree!: ReturnType<typeof createTestRenderer>;
  act(() => {
    tree = createTestRenderer([
      createElement("span", { key: "a" }, "a"),
      createElement("span", { key: "b" }, "b"),
    ]);
    tree.update([
      createElement("span", { key: "c" }, "c"),
      createElement("span", { key: "a" }, "a"),
      createElement("span", { key: "b" }, "b"),
    ]);
    tree.update([
      createElement("span", { key: "b" }, "b"),
      createElement("span", { key: "a" }, "a"),
    ]);
    tree = createTestRenderer(createElement(List, { items: ["a", "b"] }));
  });
  const orphan = {
    kind: "host" as const,
    type: "i",
    props: {},
    children: [],
    parent: null,
  };
  const missing = {
    kind: "host" as const,
    type: "b",
    props: {},
    children: [],
    parent: null,
  };
  insertBefore({ kind: "container", children: [] }, orphan, missing);
  const present = {
    kind: "host" as const,
    type: "c",
    props: {},
    children: [],
    parent: null,
  };
  insertInContainerBefore(
    { kind: "container", children: [present] },
    orphan,
    present,
  );
  insertInContainerBefore({ kind: "container", children: [] }, orphan, missing);
  assert.equal(tree.root.findAllByType("span").length, 2);
  assert.equal(tree.root.findByType("div").type, "div");
  act(() => {
    tree.update(createElement(List, { items: ["b", "a"] }));
    tree.update(createElement(List, { items: ["c", "b", "a"] }));
    tree.update([
      createElement("span", { key: "a" }, "a"),
      createElement("span", { key: "b" }, "b"),
    ]);
    tree.update([
      createElement("span", { key: "b" }, "b"),
      createElement("span", { key: "a" }, "a"),
      createElement("span", { key: "c" }, "c"),
    ]);
    tree.update(createElement("p", null, "solo"));
    tree.update(null);
  });
  assert.throws(() => tree.root.findByProps({ missing: true }), /findByProps/);
  assert.throws(() => tree.root.findByType("missing"), /findByType missing/);
  act(() => {
    tree.unmount();
  });
});

void test("render helpers reject missing handlers and collect empty text", async () => {
  await resetUnitEnv();
  const tree = renderUi(
    createElement(
      View,
      null,
      createElement(Text, { testID: "plain" }, "可見"),
      createElement(Pressable, { testID: "dead" }, "無事件"),
      createElement(
        Pressable,
        { testID: "go", onPress: () => undefined },
        "前進",
      ),
      createElement(
        View,
        null,
        createElement(Text, null, "外層"),
        createElement(Text, null, "沒有這個"),
        createElement(
          Pressable,
          { onPress: () => undefined },
          createElement(Text, null, "內層"),
        ),
      ),
      createElement(Pressable, {
        onPress: () => undefined,
        children: () => null,
      }),
    ),
  );
  assert.equal(textOf(tree).includes("可見"), true);
  assert.throws(() => {
    press(tree, "dead");
  }, /no onPress dead/);
  assert.throws(() => {
    byTestId(tree, "missing");
  }, /findByProps/);
  pressLabel(tree, "前進");
  assert.throws(() => {
    pressLabel(tree, "沒有這個");
  }, /no pressable/);
  pressInside(tree, "外層", "內層");
  assert.throws(() => {
    pressInside(tree, "沒有父層", "內層");
  }, /no parent/);
  assert.throws(() => {
    pressInside(tree, "外層", "沒有這個");
  }, /no pressable/);
  renderAppPending(createElement(Text, null, "待載入"));
  const field = renderUi(
    createElement(View, null, createElement(Text, { testID: "note" })),
  );
  assert.throws(() => {
    changeText(field, "note", "x");
  }, /no onChangeText note/);
  assert.throws(() => {
    changePlaceholder(field, "沒有欄位", "x");
  }, /findByProps/);
  assert.equal(collect(Symbol("x")), "");
  assert.equal(collect(false), "");
  assert.equal(collect(3), "3");
});
