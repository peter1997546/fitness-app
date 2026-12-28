// Stand-in for react and react/jsx-runtime. TrainingProvider is rendered by
// calling it as a function, so the hook list has to follow the real rules:
// useState, useRef, useCallback, and useEffect take slots; useContext does not.
// One global bag, because the checker and the redirected "react" specifier must
// share the same hook state even if Node loads this file twice.

const BAG = "__verifyTrainingSaveReact";

/**
 * @typedef {{
 *   kind: string,
 *   value?: unknown,
 *   current?: unknown,
 *   chain?: boolean,
 *   fn?: unknown,
 *   deps?: unknown,
 * }} HookSlot
 */

/**
 * @typedef {{
 *   hooks: HookSlot[],
 *   hookIndex: number,
 *   effects: Array<() => void>,
 *   inRender: boolean,
 *   dirty: boolean,
 *   restoring: boolean,
 *   refSerial: number,
 *   chainWrites: number,
 * }} ReactBag
 */

/** @returns {ReactBag} */
function bag() {
  const holder =
    /** @type {typeof globalThis & Record<string, ReactBag | undefined>} */ (
      globalThis
    );
  if (!holder[BAG]) {
    holder[BAG] = {
      hooks: [],
      hookIndex: 0,
      effects: [],
      inRender: false,
      dirty: false,
      restoring: false,
      refSerial: 0,
      chainWrites: 0,
    };
  }
  return holder[BAG];
}

/**
 * @param {unknown} left
 * @param {unknown} right
 */
function depsEqual(left, right) {
  if (
    !Array.isArray(left) ||
    !Array.isArray(right) ||
    left.length !== right.length
  ) {
    return false;
  }
  for (let index = 0; index < left.length; index += 1) {
    if (!Object.is(left[index], right[index])) return false;
  }
  return true;
}

export function resetRenderer() {
  const state = bag();
  state.hooks = [];
  state.hookIndex = 0;
  state.effects = [];
  state.inRender = false;
  state.dirty = false;
  state.restoring = false;
  state.refSerial = 0;
  state.chainWrites = 0;
}

/** @returns {HookSlot[]} */
export function getHooks() {
  return bag().hooks;
}

export function markDirty() {
  bag().dirty = true;
}

export function consumeDirty() {
  const state = bag();
  const dirty = state.dirty;
  state.dirty = false;
  return dirty;
}

export function takeChainWrites() {
  const state = bag();
  const writes = state.chainWrites;
  state.chainWrites = 0;
  return writes;
}

/** @returns {HookSlot[]} */
export function captureHooks() {
  return bag().hooks.map((slot) => {
    if (slot.kind === "state") return { kind: "state", value: slot.value };
    if (slot.kind === "ref") return { kind: "ref", current: slot.current };
    return { kind: slot.kind };
  });
}

/** @param {HookSlot[]} saved */
export function restoreHooks(saved) {
  const state = bag();
  const hooks = state.hooks;
  if (hooks.length !== saved.length) {
    throw new Error(`hook count ${hooks.length} != ${saved.length}`);
  }
  state.restoring = true;
  try {
    for (let index = 0; index < saved.length; index += 1) {
      const slot = saved[index];
      const current = hooks[index];
      if (!slot || !current) continue;
      if (slot.kind === "state") current.value = slot.value;
      if (slot.kind === "ref") current.current = slot.current;
    }
  } finally {
    state.restoring = false;
  }
  state.chainWrites = 0;
  state.dirty = false;
}

/**
 * @param {number} index
 * @param {unknown} value
 */
function setStateAt(index, value) {
  const state = bag();
  const slot = state.hooks[index];
  if (!slot) return;
  const next =
    typeof value === "function"
      ? /** @type {(current: unknown) => unknown} */ (value)(slot.value)
      : value;
  if (Object.is(next, slot.value)) return;
  slot.value = next;
  state.dirty = true;
}

/** @param {unknown} init */
export function useState(init) {
  const state = bag();
  const index = state.hookIndex;
  state.hookIndex += 1;
  if (state.hooks[index] === undefined) {
    state.hooks[index] = {
      kind: "state",
      value:
        typeof init === "function"
          ? /** @type {() => unknown} */ (init)()
          : init,
    };
  }
  /** @param {unknown} value */
  const set = (value) => setStateAt(index, value);
  const slot = state.hooks[index];
  return [slot?.value, set];
}

/** @param {unknown} init */
export function useRef(init) {
  const state = bag();
  const index = state.hookIndex;
  state.hookIndex += 1;
  if (state.hooks[index] === undefined) {
    const serial = state.refSerial;
    state.refSerial += 1;
    state.hooks[index] =
      serial === 4 ? createChainRef(init) : { kind: "ref", current: init };
  }
  const slot = state.hooks[index];
  if (!slot) throw new Error("missing ref hook");
  return slot;
}

/** @param {unknown} init */
function createChainRef(init) {
  let current = init;
  const ref = { kind: "ref", chain: true };
  Object.defineProperty(ref, "current", {
    enumerable: true,
    configurable: true,
    get() {
      return current;
    },
    /** @param {unknown} value */
    set(value) {
      current = value;
      const state = bag();
      if (!state.restoring) state.chainWrites += 1;
    },
  });
  return ref;
}

/**
 * @param {unknown} fn
 * @param {unknown} deps
 */
export function useCallback(fn, deps) {
  const state = bag();
  const index = state.hookIndex;
  state.hookIndex += 1;
  const prev = state.hooks[index];
  if (prev === undefined) {
    state.hooks[index] = { kind: "callback", fn, deps };
  } else if (prev && !depsEqual(prev.deps, deps)) {
    state.hooks[index] = { kind: "callback", fn, deps };
  }
  const slot = state.hooks[index];
  if (!slot) throw new Error("missing callback hook");
  return slot.fn;
}

/**
 * @param {() => void} fn
 * @param {unknown} deps
 */
export function useEffect(fn, deps) {
  const state = bag();
  const index = state.hookIndex;
  state.hookIndex += 1;
  const prev = state.hooks[index];
  if (!prev || !depsEqual(prev.deps, deps)) {
    state.hooks[index] = { kind: "effect", deps };
    state.effects.push(fn);
  }
}

/** @param {unknown} defaultValue */
export function createContext(defaultValue) {
  const context = {
    $$ctx: true,
    current: defaultValue,
    /** @param {{ value: unknown, children: unknown }} props */
    Provider(props) {
      context.current = props.value;
      return props.children;
    },
  };
  return context;
}

/** @param {{ current: unknown }} context */
export function useContext(context) {
  return context.current;
}

export const Fragment = Symbol.for("react.fragment");

/**
 * @param {unknown} type
 * @param {Record<string, unknown> | null | undefined} props
 */
export function jsx(type, props) {
  return { $$el: true, type, props: props ?? {} };
}

export const jsxs = jsx;

/**
 * @param {unknown} type
 * @param {Record<string, unknown> | null | undefined} props
 */
export function jsxDEV(type, props) {
  return jsx(type, props);
}

/** @param {unknown} node */
export function renderElement(node) {
  if (node == null || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) renderElement(child);
    return;
  }
  const element =
    /** @type {{ $$el?: boolean, type?: unknown, props?: { children?: unknown } }} */ (
      node
    );
  if (!element.$$el) return;
  const { type, props } = element;
  if (type === Fragment) {
    renderElement(props?.children);
    return;
  }
  if (typeof type !== "function") return;
  renderElement(/** @type {(props: unknown) => unknown} */ (type)(props));
}

/** @param {() => unknown} root */
export function rerender(root) {
  const state = bag();
  state.inRender = true;
  state.hookIndex = 0;
  state.effects = [];
  try {
    renderElement(root());
  } finally {
    state.inRender = false;
  }
  const effects = state.effects.slice();
  for (const effect of effects) {
    if (typeof effect === "function") effect();
  }
  const holder =
    /** @type {typeof globalThis & { __verifyTrainingSaveKeepDirty?: boolean }} */ (
      globalThis
    );
  if (holder.__verifyTrainingSaveKeepDirty) state.dirty = true;
}
