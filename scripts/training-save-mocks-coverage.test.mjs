import assert from "node:assert/strict";
import test from "node:test";
import {
  Fragment,
  captureHooks,
  consumeDirty,
  createContext,
  getHooks,
  jsx,
  jsxDEV,
  jsxs,
  renderElement,
  rerender,
  resetRenderer,
  restoreHooks,
  takeChainWrites,
  markDirty,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "../.cursor/skills/verify-training-save/scripts/react-mock.mjs";
import {
  View,
  useColorScheme,
} from "../.cursor/skills/verify-training-save/scripts/react-native-mock.mjs";
import storage, {
  abandonInflight,
  diskText,
  getItem,
  inflightWrite,
  resetStorage,
  rewriteDisk,
  setDisk,
  setItem,
  takeOverlap,
} from "../.cursor/skills/verify-training-save/scripts/storage-mock.mjs";

test("react mock covers unused hooks, restore mismatch, and element shapes", () => {
  resetRenderer();
  rerender(() => UseMockTree(1));
  rerender(() => UseMockTree(1));
  rerender(() => UseMockTree(1));
  rerender(() => UseMockTreeLongDeps(1));
  rerender(() => UseMockTree(2));
  assert.equal(consumeDirty(), true);
  const saved = captureHooks();
  restoreHooks(saved);
  assert.throws(() => restoreHooks([]), /hook count/);
  coverSparseRestore();
  coverMissingHooks();
  takeChainWrites();
  markDirty();
  const holder =
    /** @type {typeof globalThis & { __verifyTrainingSaveKeepDirty?: boolean }} */ (
      globalThis
    );
  holder.__verifyTrainingSaveKeepDirty = true;
  rerender(() => UseMockTree(2));
  holder.__verifyTrainingSaveKeepDirty = false;
  const stale = asPair(useState(0));
  resetRenderer();
  stale[1](1);
});

test("react-native mock returns the light scheme", () => {
  assert.equal(useColorScheme(), "light");
  assert.equal(View(), null);
});

test("storage mock rejects overlapping setItem and reads disk", async () => {
  resetStorage();
  assert.equal(await getItem(), null);
  assert.equal(await storage.getItem(), null);
  setDisk("saved");
  assert.equal(diskText(), "saved");
  const first = setItem("k", "one");
  await assert.rejects(() => setItem("k", "two"), /overlap/);
  assert.equal(takeOverlap(), true);
  const flight = inflightWrite();
  assert.ok(flight);
  flight.resolve();
  await first;
  abandonInflight();
  resetStorage();
  const pending = storage.setItem("k", "three");
  const current = inflightWrite();
  assert.ok(current);
  current.reject(new Error("disk"));
  await assert.rejects(() => pending, /disk/);
  resetStorage();
  const unused = setItem("k", "four");
  const leftover = inflightWrite();
  assert.ok(leftover);
  leftover.resolve();
  leftover.reject(new Error("unused"));
  await unused;
  rewriteDisk(null);
  rewriteDisk("rewritten");
  setDisk("ignored");
  assert.equal(diskText(), "rewritten");
  rewriteDisk(null, false);
  setDisk("plain");
  assert.equal(diskText(), "plain");
  assert.equal(await getItem(), "plain");
  rewriteDisk("from-get", true);
  assert.equal(await getItem(), "from-get");
  rewriteDisk(null, false);
});

function UseMockTree(/** @type {number} */ token) {
  const pair = asPair(useState(() => 1));
  const samePair = asPair(useState(2));
  pair[1](/** @param {unknown} current */ (current) => current);
  pair[1](3);
  samePair[1](2);
  const refs = [useRef(0), useRef(0), useRef(0), useRef(0), useRef(0)];
  const chain = refs[4];
  if (chain) chain.current = token;
  const pairValue = pair[0];
  const callback = asFn(useCallback(() => pairValue, [pairValue]));
  useCallback(() => pairValue, [pairValue]);
  useEffect(() => undefined, [pairValue, token]);
  return useFinishMockTree(pairValue, callback, refs, samePair);
}

function UseMockTreeLongDeps(/** @type {number} */ token) {
  const pair = asPair(useState(() => 1));
  const samePair = asPair(useState(2));
  pair[1](/** @param {unknown} current */ (current) => current);
  pair[1](3);
  samePair[1](2);
  const refs = [useRef(0), useRef(0), useRef(0), useRef(0), useRef(0)];
  const chain = refs[4];
  if (chain) chain.current = token;
  const pairValue = pair[0];
  const callback = asFn(useCallback(() => pairValue, [pairValue]));
  useCallback(() => pairValue, [pairValue]);
  useEffect(() => undefined, [pairValue]);
  return useFinishMockTree(pairValue, callback, refs, samePair);
}

function useFinishMockTree(
  /** @type {unknown} */ pairValue,
  /** @type {() => unknown} */ callback,
  /** @type {Array<{ current?: unknown } | undefined>} */ refs,
  /** @type {[unknown, (value: unknown) => void]} */ samePair,
) {
  useEffect(() => undefined, [pairValue]);
  const context = createContext("fallback");
  const view = context.Provider({
    value: "shown",
    children: useContext(context),
  });
  renderElement(null);
  renderElement("text");
  renderElement({ plain: true });
  renderElement([jsx("span", null)]);
  renderElement(jsx(Fragment, { children: "frag" }));
  renderElement(jsx(() => "fn", null));
  return jsxs(Fragment, {
    children: [
      jsx("span", null),
      jsxDEV(View, { children: view }),
      callback(),
      refs[0]?.current,
      samePair[0],
      "text",
      null,
    ],
  });
}

/**
 * @param {unknown} value
 * @returns {[unknown, (value: unknown) => void]}
 */
function asPair(value) {
  return /** @type {[unknown, (value: unknown) => void]} */ (value);
}

/**
 * @param {unknown} value
 * @returns {() => unknown}
 */
function asFn(value) {
  return /** @type {() => unknown} */ (value);
}

function coverSparseRestore() {
  const hooks = getHooks();
  const sparse = hooks.slice();
  sparse[0] = /** @type {(typeof hooks)[0]} */ (
    /** @type {unknown} */ (undefined)
  );
  restoreHooks(sparse);
  const missingSaved = hooks.slice();
  restoreHooks(missingSaved);
  const holes = hooks.slice();
  holes[1] = /** @type {(typeof hooks)[0]} */ (/** @type {unknown} */ (null));
  restoreHooks(holes);
}

function UseMissingRef() {
  useRef(0);
  return null;
}

function UseMissingCallback() {
  useCallback(() => 1, []);
  return null;
}

function coverMissingHooks() {
  resetRenderer();
  rerender(() => {
    useRef(0);
    return null;
  });
  const hooks = getHooks();
  hooks[0] = /** @type {(typeof hooks)[0]} */ (/** @type {unknown} */ (null));
  assert.throws(() => rerender(UseMissingRef), /missing ref hook/);
  resetRenderer();
  rerender(UseMissingCallback);
  const callbacks = getHooks();
  callbacks[0] = /** @type {(typeof callbacks)[0]} */ (
    /** @type {unknown} */ (null)
  );
  assert.throws(() => rerender(UseMissingCallback), /missing callback hook/);
}
