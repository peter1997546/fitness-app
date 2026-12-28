import { act, createElement, type ReactNode } from "react";
import {
  createTestRenderer,
  type TestNode,
  type TestRenderer,
} from "./host-renderer";
import { ThemeProvider } from "../../src/ui/theme";
import { TrainingProvider } from "../../src/state/training";
import { resetAsyncStorage } from "./mocks/async-storage.mjs";
import { resetFileSystem } from "./mocks/expo-file-system.mjs";
import { resetRouter } from "./mocks/expo-router.mjs";
import * as safeArea from "react-native-safe-area-context";

function syncInitialWindowMetrics() {
  const sync = (safeArea as { syncInitialWindowMetrics?: () => void })
    .syncInitialWindowMetrics;
  sync?.();
}

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: TestRenderer[] = [];

function mountedSnapshot(): string {
  return mounted.map((tree) => JSON.stringify(tree.toJSON())).join("\n");
}

export async function flushUpdates(): Promise<void> {
  let previous = "";
  let stable = 0;
  for (let round = 0; round < 20; round += 1) {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
    const next = mountedSnapshot();
    if (next === previous) {
      stable += 1;
      if (round >= 7 && stable >= 2) return;
    } else {
      stable = 0;
      previous = next;
    }
  }
}

export async function resetUnitEnv() {
  await flushUpdates();
  while (mounted.length > 0) {
    const tree = mounted.pop();
    act(() => {
      tree?.unmount();
    });
  }
  await flushUpdates();
  resetAsyncStorage();
  resetFileSystem();
  resetRouter();
  globalThis.__routeParams = {};
  globalThis.__canGoBack = false;
  globalThis.__colorScheme = "light";
  globalThis.__platformOS = "web";
  globalThis.__safeAreaInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  globalThis.__imageSize = { width: 120, height: 360 };
  globalThis.__imageSizeDelay = false;
  globalThis.__imageSizePending = undefined;
  globalThis.__fileSizeNull = false;
  globalThis.__windowMetricsNull = false;
  globalThis.__windowMetrics = undefined;
  globalThis.__windowMetricsMissing = false;
  syncInitialWindowMetrics();
  globalThis.__documentPicker = undefined;
  globalThis.__imagePicker = undefined;
  globalThis.__imagePermission = undefined;
  globalThis.__asyncStorageFail = null;
}

export function renderUi(node: ReactNode): TestRenderer {
  let tree!: TestRenderer;
  act(() => {
    tree = createTestRenderer(createElement(ThemeProvider, null, node));
  });
  mounted.push(tree);
  return tree;
}

export function renderAppPending(node: ReactNode): TestRenderer {
  let tree!: TestRenderer;
  act(() => {
    tree = createTestRenderer(
      createElement(
        ThemeProvider,
        null,
        createElement(TrainingProvider, null, node),
      ),
    );
  });
  mounted.push(tree);
  return tree;
}

export async function renderApp(node: ReactNode): Promise<TestRenderer> {
  const tree = renderAppPending(node);
  await flushUpdates();
  return tree;
}

export function rerenderApp(tree: TestRenderer, node: ReactNode) {
  act(() => {
    tree.update(
      createElement(
        ThemeProvider,
        null,
        createElement(TrainingProvider, null, node),
      ),
    );
  });
}

export function textOf(tree: TestRenderer): string {
  return collect(tree.toJSON());
}

export function byTestId(tree: TestRenderer, testID: string): TestNode {
  return tree.root.findByProps({ testID });
}

function asHandler(
  handler: unknown,
  label: string,
): (...args: unknown[]) => void {
  if (typeof handler !== "function") throw new Error(label);
  return handler as (...args: unknown[]) => void;
}

export function press(tree: TestRenderer, testID: string) {
  const node = byTestId(tree, testID);
  const onPress = asHandler(node.props["onPress"], `no onPress ${testID}`);
  act(() => {
    onPress();
  });
}

export function pressLabel(tree: TestRenderer, label: string) {
  const nodes = tree.root.findAll(
    (node) => typeof node.props["onPress"] === "function",
  );
  const labeled = nodes.map((node) => ({
    node,
    text: nodeText(node) || collect(node.props["children"]),
  }));
  const match =
    labeled.find((item) => item.text === label)?.node ??
    labeled.find((item) => item.text.includes(label))?.node;
  if (!match) throw new Error(`no pressable ${label}`);
  act(() => {
    asHandler(match.props["onPress"], `no onPress ${label}`)();
  });
}

export function pressInside(
  tree: TestRenderer,
  parentText: string,
  label: string,
) {
  const parents = tree.root.findAll(
    (node) =>
      nodeText(node).includes(parentText) && nodeText(node).includes(label),
  );
  const parent = parents.sort(
    (left, right) => nodeText(left).length - nodeText(right).length,
  )[0];
  if (!parent) throw new Error(`no parent ${parentText}`);
  const match = parent
    .findAll((node) => typeof node.props["onPress"] === "function")
    .find((node) => {
      const text = `${collect(node.props["children"])}${nodeText(node)}`;
      return text === label || text.includes(label);
    });
  if (!match) throw new Error(`no pressable ${label} in ${parentText}`);
  act(() => {
    asHandler(
      match.props["onPress"],
      `no pressable ${label} in ${parentText}`,
    )();
  });
}

export function changeText(tree: TestRenderer, testID: string, value: string) {
  const node = byTestId(tree, testID);
  const onChangeText = asHandler(
    node.props["onChangeText"],
    `no onChangeText ${testID}`,
  );
  act(() => {
    onChangeText(value);
  });
}

export function changePlaceholder(
  tree: TestRenderer,
  placeholder: string,
  value: string,
) {
  const node = tree.root.findByProps({ placeholder });
  act(() => {
    asHandler(
      node.props["onChangeText"],
      `no onChangeText ${placeholder}`,
    )(value);
  });
}

export function submitPlaceholder(tree: TestRenderer, placeholder: string) {
  const node = tree.root.findByProps({ placeholder });
  act(() => {
    asHandler(
      node.props["onSubmitEditing"],
      `no onSubmitEditing ${placeholder}`,
    )();
  });
}

function nodeText(node: TestNode): string {
  return collect(node.children);
}

export function collect(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collect).join("");
  if (typeof node === "object" && "children" in node) {
    return collect(node.children);
  }
  if (typeof node === "object" && "props" in node) {
    return collect((node as { props: { children?: unknown } }).props.children);
  }
  return "";
}

declare global {
  var __routeParams: Record<string, string | string[] | undefined> | undefined;
  var __canGoBack: boolean | undefined;
  var __colorScheme: "light" | "dark" | undefined;
  var __platformOS: string | undefined;
  var __safeAreaInsets:
    { top: number; right: number; bottom: number; left: number } | undefined;
  var __imageSize: { width: number; height: number } | "fail" | undefined;
  var __imageSizeDelay: boolean | undefined;
  var __imageSizePending: (() => void) | undefined;
  var __fileSizeNull: boolean | undefined;
  var __windowMetricsNull: boolean | undefined;
  var __windowMetricsMissing: boolean | undefined;
  var __windowMetrics:
    { top: number; right: number; bottom: number; left: number } | undefined;
  var __documentPicker: (() => unknown) | undefined;
  var __imagePicker: (() => unknown) | undefined;
  var __imagePermission: (() => unknown) | undefined;
  var __asyncStorageFail: "get" | "set" | null | undefined;
}
