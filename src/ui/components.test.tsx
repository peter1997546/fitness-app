import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { routerCalls } from "../../scripts/unit/mocks/expo-router.mjs";
import {
  byTestId,
  changePlaceholder,
  press,
  pressLabel,
  renderUi,
  resetUnitEnv,
  textOf,
} from "../../scripts/unit/render";
import { Choice } from "./choice";
import { Field } from "./field";
import { FillBoard, PeerCell, PeerRow } from "./peer";
import { PhotoFrame } from "./photo-frame";
import { BorderButton, popRoute, PrimaryButton, Screen } from "./screen";
import { Stack } from "./stack";
import { Surface } from "./surface";
import { Text } from "./text";
import { ThemeProvider, useTheme } from "./theme";
import { lightTheme, opacity, space } from "./tokens";

void test("text, stack, surface, field, and choice render and take input", async () => {
  await resetUnitEnv();
  let typed = "";
  let chosen = 0;
  let pressed = 0;
  const tree = renderUi(
    createElement(Stack, { gap: "sm", testID: "stack" }, [
      createElement(Text, {
        key: "t",
        role: "title",
        tone: "secondary",
        testID: "copy",
        children: "標題",
      }),
      createElement(
        Surface,
        { key: "s", testID: "card" },
        createElement(Text, { role: "body", children: "卡片" }),
      ),
      createElement(Surface, {
        key: "p",
        testID: "press-card",
        fill: true,
        onPress: () => {
          pressed += 1;
        },
      }),
      createElement(Field, {
        key: "f",
        placeholder: "名稱",
        value: typed,
        onChangeText: (value: string) => {
          typed = value;
        },
      }),
      createElement(Choice, {
        key: "c",
        label: "使用",
        selected: true,
        onPress: () => {
          chosen += 1;
        },
        accessibilityLabel: "使用",
        testID: "choice",
      }),
      createElement(PrimaryButton, {
        key: "a",
        label: "主要",
        testID: "primary",
        onPress: () => {
          pressed += 1;
        },
      }),
      createElement(BorderButton, {
        key: "b",
        label: "次要",
        testID: "border",
        onPress: () => {
          pressed += 1;
        },
      }),
    ]),
  );
  assert.equal(textOf(tree).includes("標題"), true);
  press(tree, "press-card");
  press(tree, "choice");
  press(tree, "primary");
  press(tree, "border");
  changePlaceholder(tree, "名稱", "深蹲");
  assert.equal(pressed, 3);
  assert.equal(chosen, 1);
  assert.equal(typed, "深蹲");
  const choice = byTestId(tree, "choice");
  const choiceStyle = styleOf(choice.props["style"]);
  assert.equal(choice.props["aria-selected"], true);
  assert.equal(choiceStyle.backgroundColor, lightTheme.color.accent);
  assert.equal(choiceStyle.borderWidth, space.none);
  const choiceText = choice.findByType("Text").props["style"] as {
    color?: string;
  };
  assert.equal(choiceText.color, lightTheme.color.onAccent);
  assert.equal(choiceStyle.opacity, opacity.rest);
  const pressCard = byTestId(tree, "press-card");
  assert.equal(styleOf(pressCard.props["style"]).borderWidth, 1);
  assert.equal(styleOf(pressCard.props["style"]).flex, 1);
  assert.equal(styleOf(pressCard.props["style"]).opacity, opacity.rest);
  const plain = byTestId(tree, "card");
  assert.equal(
    (plain.props["style"] as { borderWidth?: number }).borderWidth,
    0,
  );
  assert.equal(
    styleOf(byTestId(tree, "primary").props["style"]).opacity,
    opacity.rest,
  );
  assert.equal(
    styleOf(byTestId(tree, "border").props["style"]).opacity,
    opacity.rest,
  );
  globalThis.__platformOS = "android";
  const android = renderUi(
    createElement(Field, {
      placeholder: "公斤",
      value: "40",
      onChangeText: () => undefined,
    }),
  );
  const field = android.root.findByType("TextInput");
  const style = field.props["style"] as { fontFamily?: string };
  assert.equal(style.fontFamily, undefined);
  assert.equal(field.props["placeholder"], "公斤");
  const androidCopy = renderUi(
    createElement(Text, {
      role: "body",
      testID: "android-copy",
      children: "安卓",
    }),
  );
  const androidText = androidCopy.root.findByType("Text").props["style"] as {
    fontFamily?: string;
  };
  assert.equal(androidText.fontFamily, undefined);
  globalThis.__platformOS = "web";
  const web = renderUi(
    createElement(Text, { role: "body", testID: "web-copy", children: "網頁" }),
  );
  const webText = web.root.findByType("Text").props["style"] as {
    fontFamily?: string;
  };
  assert.equal(webText.fontFamily, "Droid Sans Fallback, System");
});

void test("peer layout, photo frame, and screen chrome cover dock, back, and keyboard", async () => {
  await resetUnitEnv();
  let backs = 0;
  const tree = renderUi(
    createElement(Screen, {
      back: () => {
        backs += 1;
      },
      avoidKeyboard: true,
      testID: "screen",
      dock: createElement(PrimaryButton, {
        label: "儲存",
        testID: "dock-save",
        onPress: () => undefined,
      }),
      children: [
        createElement(PeerRow, { key: "row" }, [
          createElement(
            PeerCell,
            { key: "a" },
            createElement(Text, { role: "body", children: "左" }),
          ),
          createElement(
            PeerCell,
            { key: "b" },
            createElement(Text, { role: "body", children: "右" }),
          ),
        ]),
        createElement(FillBoard, { key: "board" }, [
          createElement(Text, { key: "1", role: "body", children: "一" }),
          createElement(Text, { key: "2", role: "body", children: "二" }),
          createElement(Text, { key: "3", role: "body", children: "三" }),
        ]),
        createElement(PhotoFrame, {
          key: "photo",
          uri: "file://photo.jpg",
          onError: () => undefined,
        }),
        createElement(Stack, {
          key: "row-stack",
          direction: "row",
          gap: "xs",
          grow: true,
          testID: "row-stack",
        }),
        createElement(Stack, {
          key: "center-stack",
          gap: "xs",
          align: "center",
          testID: "center-stack",
        }),
      ],
    }),
  );
  press(tree, "screen-back");
  assert.equal(backs, 1);
  assert.ok(byTestId(tree, "screen-dock"));
  pressLabel(tree, "返回");
  const rowStack = byTestId(tree, "row-stack").props["style"] as {
    alignItems?: string;
    flexDirection?: string;
  };
  const centerStack = byTestId(tree, "center-stack").props["style"] as {
    alignItems?: string;
  };
  assert.equal(rowStack.flexDirection, "row");
  assert.equal(rowStack.alignItems, "stretch");
  assert.equal(centerStack.alignItems, "center");
  assert.equal(
    (byTestId(tree, "row-stack").props["style"] as { flex?: number }).flex,
    1,
  );
  const even = renderUi(
    createElement(FillBoard, { key: "even" }, [
      createElement(Text, { key: "1", role: "body", children: "一" }),
      createElement(Text, { key: "2", role: "body", children: "二" }),
    ]),
  );
  const evenBoard = even.root.findAllByType("View").find((node) => {
    const style = node.props["style"] as { flex?: number; gap?: number };
    return style.flex === 1 && style.gap === 8;
  });
  if (!evenBoard) throw new Error("even");
  assert.equal(
    evenBoard.children.filter((child) => typeof child !== "string").length,
    1,
  );
  const board = tree.root.findAllByType("View").find((node) => {
    const style = node.props["style"] as { flex?: number; gap?: number };
    return style.flex === 1 && style.gap === 8;
  });
  if (!board) throw new Error("board");
  const rows = board.children.filter(
    (child) => typeof child !== "string",
  ) as Array<{ children: unknown[] }>;
  assert.equal(rows.length, 2);
  assert.equal(rows[1]?.children.length, 2);
  const keyboard = tree.root.findByType("KeyboardAvoidingView");
  assert.equal(keyboard.props["behavior"], undefined);
  globalThis.__platformOS = "ios";
  const ios = renderUi(
    createElement(Screen, {
      avoidKeyboard: true,
      children: createElement(Text, { role: "body", children: "鍵盤" }),
    }),
  );
  assert.equal(
    ios.root.findByType("KeyboardAvoidingView").props["behavior"],
    "padding",
  );
});

void test("popRoute goes back when it can and otherwise replaces home", async () => {
  await resetUnitEnv();
  globalThis.__canGoBack = true;
  popRoute();
  assert.deepEqual(routerCalls()[0], ["back"]);
  await resetUnitEnv();
  popRoute();
  assert.deepEqual(routerCalls()[0], ["replace", "/"]);
});

void test("theme follows the dark scheme and native platform skips the web font", async () => {
  await resetUnitEnv();
  globalThis.__colorScheme = "dark";
  globalThis.__platformOS = "ios";
  function Probe() {
    const theme = useTheme();
    return createElement(Text, { role: "body", children: theme.appearance });
  }
  const tree = renderUi(createElement(Probe));
  assert.equal(textOf(tree).includes("dark"), true);
  const light = renderUi(
    createElement(
      ThemeProvider,
      null,
      createElement(Text, { role: "caption", tone: "accent", children: "淺" }),
    ),
  );
  assert.equal(textOf(light).includes("淺"), true);
});

void test("photo frame keeps the default ratio when size lookup fails or is invalid", async () => {
  await resetUnitEnv();
  const sized = renderUi(
    createElement(PhotoFrame, { uri: "file://photo.jpg" }),
  );
  assert.equal(photoRatio(sized), 120 / 360);
  await resetUnitEnv();
  globalThis.__imageSize = "fail";
  const failed = renderUi(
    createElement(PhotoFrame, { uri: "file://missing.jpg" }),
  );
  assert.equal(photoRatio(failed), 1);
  await resetUnitEnv();
  globalThis.__imageSize = { width: 0, height: 10 };
  const invalid = renderUi(
    createElement(PhotoFrame, { uri: "file://bad.jpg" }),
  );
  assert.equal(photoRatio(invalid), 1);
});

function styleOf(style: unknown): {
  backgroundColor?: string;
  borderWidth?: number;
  opacity?: number;
  flex?: number;
} {
  if (!style || typeof style !== "object") throw new Error("style");
  return style;
}

function photoRatio(tree: ReturnType<typeof renderUi>): number {
  const image = tree.root.findByType("Image");
  const style: unknown = image.props["style"];
  if (
    !style ||
    typeof style !== "object" ||
    !("aspectRatio" in style) ||
    typeof style.aspectRatio !== "number"
  ) {
    throw new Error("aspect");
  }
  return style.aspectRatio;
}
