// Stand-in for react and react/jsx-runtime. TrainingProvider is rendered by
// calling it as a function, so the hook list has to follow the real rules:
// useState, useRef, useCallback, and useEffect take slots; useContext does not.
// One global bag, because the checker and the redirected "react" specifier must
// share the same hook state even if Node loads this file twice.

const BAG = "__verifyTrainingSaveReact";

function bag() {
  const holder = globalThis;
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

function depsEqual(left, right) {
  if (!left || !right || left.length !== right.length) return false;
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

export function getHooks() {
  return bag().hooks;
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

export function captureHooks() {
  return bag().hooks.map((slot) => {
    if (slot.kind === "state") return { kind: "state", value: slot.value };
    if (slot.kind === "ref") return { kind: "ref", current: slot.current };
    return { kind: slot.kind };
  });
}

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
      if (slot.kind === "state") hooks[index].value = slot.value;
      if (slot.kind === "ref") hooks[index].current = slot.current;
    }
  } finally {
    state.restoring = false;
  }
  state.chainWrites = 0;
  state.dirty = false;
}

function setStateAt(index, value) {
  const state = bag();
  const slot = state.hooks[index];
  const next = typeof value === "function" ? value(slot.value) : value;
  if (Object.is(next, slot.value)) return;
  slot.value = next;
  state.dirty = true;
}

export function useState(init) {
  const state = bag();
  const index = state.hookIndex;
  state.hookIndex += 1;
  if (state.hooks[index] === undefined) {
    state.hooks[index] = {
      kind: "state",
      value: typeof init === "function" ? init() : init,
    };
  }
  const set = (value) => setStateAt(index, value);
  return [state.hooks[index].value, set];
}

export function useRef(init) {
  const state = bag();
  const index = state.hookIndex;
  state.hookIndex += 1;
  if (state.hooks[index] === undefined) {
    const serial = state.refSerial;
    state.refSerial += 1;
    state.hooks[index] = serial === 4 ? createChainRef(init) : { kind: "ref", current: init };
  }
  return state.hooks[index];
}

function createChainRef(init) {
  let current = init;
  const ref = { kind: "ref", chain: true };
  Object.defineProperty(ref, "current", {
    enumerable: true,
    configurable: true,
    get() {
      return current;
    },
    set(value) {
      current = value;
      const state = bag();
      if (!state.restoring) state.chainWrites += 1;
    },
  });
  return ref;
}

export function useCallback(fn, deps) {
  const state = bag();
  const index = state.hookIndex;
  state.hookIndex += 1;
  const prev = state.hooks[index];
  if (!prev || !depsEqual(prev.deps, deps)) {
    state.hooks[index] = { kind: "callback", fn, deps };
  }
  return state.hooks[index].fn;
}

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

export function createContext(defaultValue) {
  const context = {
    $$ctx: true,
    current: defaultValue,
    Provider(props) {
      context.current = props.value;
      return props.children;
    },
  };
  return context;
}

export function useContext(context) {
  return context.current;
}

export const Fragment = Symbol.for("react.fragment");

export function jsx(type, props) {
  return { $$el: true, type, props: props ?? {} };
}

export const jsxs = jsx;

export function jsxDEV(type, props) {
  return jsx(type, props);
}

export function renderElement(node) {
  if (node == null || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) renderElement(child);
    return;
  }
  if (!node.$$el) return;
  const { type, props } = node;
  if (type === Fragment) {
    renderElement(props.children);
    return;
  }
  if (typeof type !== "function") return;
  renderElement(type(props));
}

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
  for (const effect of effects) effect();
}
