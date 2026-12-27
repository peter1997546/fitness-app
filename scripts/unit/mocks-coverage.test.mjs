import assert from "node:assert/strict";
import test from "node:test";
import AsyncStorage, {
  asyncStorageDump,
  holdAsyncStorage,
  releaseAsyncStorage,
  resetAsyncStorage,
} from "./mocks/async-storage.mjs";
import { getDocumentAsync } from "./mocks/expo-document-picker.mjs";
import {
  Directory,
  File,
  Paths,
  putFile,
  readFile,
  resetFileSystem,
  throwNonError,
} from "./mocks/expo-file-system.mjs";
import {
  launchImageLibraryAsync,
  requestMediaLibraryPermissionsAsync,
} from "./mocks/expo-image-picker.mjs";
import {
  resetRouter,
  router,
  routerCalls,
  Stack,
  useLocalSearchParams,
} from "./mocks/expo-router.mjs";
import {
  hideAsync,
  preventAutoHideAsync,
} from "./mocks/expo-splash-screen.mjs";
import { StatusBar } from "./mocks/expo-status-bar.mjs";
import { GestureHandlerRootView } from "./mocks/gesture-handler.mjs";
import {
  Image,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "./mocks/react-native.mjs";
import {
  initialWindowMetrics,
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "./mocks/safe-area.mjs";
import { createElement } from "react";

test("async-storage mock covers hold, dump, remove, clear, and fail flags", async () => {
  resetAsyncStorage();
  assert.equal(await AsyncStorage.getItem("missing"), null);
  await AsyncStorage.setItem("k", 3);
  assert.equal(await AsyncStorage.getItem("k"), "3");
  assert.deepEqual(asyncStorageDump(), { k: "3" });
  await AsyncStorage.removeItem("k");
  await AsyncStorage.setItem("gone", "1");
  await AsyncStorage.clear();
  assert.deepEqual(asyncStorageDump(), {});
  holdAsyncStorage();
  const pending = AsyncStorage.getItem("later");
  releaseAsyncStorage();
  assert.equal(await pending, null);
  resetAsyncStorage();
  globalThis.__asyncStorageFail = "get";
  await assert.rejects(() => AsyncStorage.getItem("k"), /get/);
  resetAsyncStorage();
  globalThis.__asyncStorageFail = "set";
  await assert.rejects(() => AsyncStorage.setItem("k", "v"), /set/);
  resetAsyncStorage();
  const started = AsyncStorage.setItem("race", "1");
  resetAsyncStorage();
  await started;
  assert.equal(await AsyncStorage.getItem("race"), null);
});

test("file-system mock covers offset, string writes, and missing files", async () => {
  resetFileSystem();
  putFile("file://document/note.txt", "hello");
  const file = new File("file://document/note.txt");
  const handle = file.open();
  assert.equal(handle.offset, 0);
  handle.offset = 1;
  assert.equal(handle.offset, 1);
  assert.equal(handle.size, 5);
  handle.readBytesSync(2);
  handle.close();
  const missing = new File("file://document/missing.txt");
  assert.throws(() => missing.open(), /file/);
  assert.throws(() => missing.delete(), /missing/);
  const created = new File(Paths.document, "created.txt");
  created.create();
  assert.equal(created.exists, true);
  await created.write(new Uint8Array([1, 2]));
  await created.write(new Uint8Array([3]).buffer);
  const copy = new File(Paths.cache, "copy.txt");
  await created.copy(copy);
  await assert.rejects(() => created.copy(copy), /exists/);
  await created.copy(copy, { overwrite: true });
  created.delete();
  const folder = new Directory(Paths.document, "folder");
  assert.equal(folder.exists, false);
  folder.create();
  assert.equal(folder.exists, true);
  assert.equal(readFile("file://document/missing.txt"), null);
  globalThis.__fileSizeNull = true;
  putFile("file://document/sized.txt", "ab");
  assert.equal(new File("file://document/sized.txt").open().size, null);
  delete globalThis.__fileSizeNull;
  assert.throws(() => throwNonError(), /disk/);
});

test("document picker and react-native mocks cover unused branches", async () => {
  const previousPicker = globalThis.__documentPicker;
  delete globalThis.__documentPicker;
  assert.deepEqual(await getDocumentAsync(), { canceled: true, assets: [] });
  if (previousPicker) globalThis.__documentPicker = previousPicker;
  globalThis.__documentPicker = () => ({
    canceled: false,
    assets: [{ uri: "picked" }],
  });
  assert.deepEqual(await getDocumentAsync(), {
    canceled: false,
    assets: [{ uri: "picked" }],
  });
  if (previousPicker) globalThis.__documentPicker = previousPicker;
  else delete globalThis.__documentPicker;

  const previousSize = globalThis.__imageSize;
  const previousDelay = globalThis.__imageSizeDelay;
  globalThis.__imageSize = "fail";
  await new Promise((resolve) => {
    Image.getSize(
      "x",
      () => resolve(undefined),
      () => resolve(undefined),
    );
  });
  globalThis.__imageSizeDelay = true;
  Image.getSize(
    "x",
    () => {},
    () => {},
  );
  assert.equal(typeof globalThis.__imageSizePending, "function");
  globalThis.__imageSizePending();
  globalThis.__imageSize = previousSize;
  globalThis.__imageSizeDelay = previousDelay;

  const previousOs = globalThis.__platformOS;
  globalThis.__platformOS = "android";
  assert.equal(Platform.OS, "android");
  if (previousOs === undefined) delete globalThis.__platformOS;
  else globalThis.__platformOS = previousOs;

  assert.equal(typeof View, "object");
  assert.equal(typeof Pressable, "object");
  assert.equal(typeof Text, "object");
  assert.equal(typeof TextInput, "object");
  assert.equal(useColorScheme(), "light");
  globalThis.__colorScheme = "dark";
  assert.equal(useColorScheme(), "dark");
  delete globalThis.__colorScheme;

  Image.getSize("x", () => {}, undefined);
  globalThis.__imageSize = { width: 10, height: 20 };
  Image.getSize(
    "x",
    (width, height) => {
      assert.equal(width, 10);
      assert.equal(height, 20);
    },
    () => {},
  );
  globalThis.__imageSize = previousSize;

  const host = createElement(Pressable, {
    style: (state) => ({ opacity: state.pressed ? 0.5 : 1 }),
    children: (state) => String(state.pressed),
  });
  assert.equal(host.type.displayName, "Pressable");
});

test("router, picker, splash, and safe-area mocks cover remaining branches", async () => {
  resetRouter();
  router.push("/home");
  router.replace("/gyms");
  router.back();
  assert.deepEqual(routerCalls(), [
    ["push", "/home"],
    ["replace", "/gyms"],
    ["back"],
  ]);
  assert.deepEqual(useLocalSearchParams(), {});
  globalThis.__routeParams = { id: "1" };
  assert.deepEqual(useLocalSearchParams(), { id: "1" });
  assert.equal(router.canGoBack(), false);
  globalThis.__canGoBack = true;
  assert.equal(router.canGoBack(), true);
  resetRouter();
  assert.equal(typeof Stack({ children: null }), "object");

  assert.deepEqual(await requestMediaLibraryPermissionsAsync(), {
    granted: true,
  });
  assert.deepEqual(await launchImageLibraryAsync(), {
    canceled: true,
    assets: [],
  });
  globalThis.__imagePermission = () => ({ granted: false });
  globalThis.__imagePicker = () => ({
    canceled: false,
    assets: [{ uri: "x" }],
  });
  assert.deepEqual(await requestMediaLibraryPermissionsAsync(), {
    granted: false,
  });
  assert.deepEqual(await launchImageLibraryAsync(), {
    canceled: false,
    assets: [{ uri: "x" }],
  });
  delete globalThis.__imagePermission;
  delete globalThis.__imagePicker;

  await assert.rejects(() => preventAutoHideAsync(), /splash/);
  await assert.rejects(() => hideAsync(), /splash/);
  assert.equal(typeof StatusBar({}), "object");
  assert.equal(typeof GestureHandlerRootView({ children: null }), "object");
  assert.deepEqual(useSafeAreaInsets(), {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  });
  globalThis.__safeAreaInsets = { top: 1, right: 2, bottom: 3, left: 4 };
  assert.equal(useSafeAreaInsets().top, 1);
  delete globalThis.__safeAreaInsets;
  assert.equal(initialWindowMetrics.insets.bottom, 0);
  globalThis.__windowMetricsNull = true;
  assert.equal("bottom" in initialWindowMetrics.insets, false);
  delete globalThis.__windowMetricsNull;
  globalThis.__windowMetrics = { top: 8, right: 0, bottom: 8, left: 0 };
  assert.equal(initialWindowMetrics.insets.top, 8);
  delete globalThis.__windowMetrics;
  assert.equal(typeof SafeAreaView({ children: null }), "object");
  assert.equal(typeof SafeAreaProvider({ children: null }), "object");
});
