import { createRequire } from "node:module";
import type { ReactNode } from "react";

const require = createRequire(import.meta.url);
const ReactReconciler = require("react-reconciler") as {
  (config: HostConfig): Reconciler;
};
const { LegacyRoot } = require("react-reconciler/constants") as {
  LegacyRoot: number;
};

type HostNode = {
  kind: "host";
  type: string;
  props: Record<string, unknown>;
  children: HostChild[];
  parent: HostParent | null;
};

type TextNode = {
  kind: "text";
  text: string;
  parent: HostParent | null;
};

type HostChild = HostNode | TextNode;
type HostParent = HostNode | Container;

type Container = {
  kind: "container";
  children: HostChild[];
};

type HostConfig = Record<string, unknown>;

type OpaqueRoot = object;

type Reconciler = {
  createContainer: (...args: unknown[]) => OpaqueRoot;
  updateContainerSync: (
    element: ReactNode,
    container: OpaqueRoot,
    parent: null,
    callback: null,
  ) => void;
  flushSyncWork: () => void;
};

export type TestNode = {
  type: string;
  props: Record<string, unknown>;
  children: Array<TestNode | string>;
  findAll: (predicate: (node: TestNode) => boolean) => TestNode[];
  findByProps: (props: Record<string, unknown>) => TestNode;
  findAllByProps: (props: Record<string, unknown>) => TestNode[];
  findByType: (type: string) => TestNode;
  findAllByType: (type: string) => TestNode[];
};

export type TestRenderer = {
  root: TestNode;
  toJSON: () => unknown;
  unmount: () => void;
  update: (element: ReactNode) => void;
};

let currentPriority = 0;

function isHost(child: HostChild): child is HostNode {
  return child.kind === "host";
}

function detach(child: HostChild) {
  if (!child.parent) return;
  child.parent.children = child.parent.children.filter(
    (item) => item !== child,
  );
  child.parent = null;
}

function appendChild(parent: HostParent, child: HostChild) {
  detach(child);
  child.parent = parent;
  parent.children.push(child);
}

export function insertBefore(
  parent: HostParent,
  child: HostChild,
  before: HostChild,
) {
  detach(child);
  child.parent = parent;
  const index = parent.children.indexOf(before);
  if (index < 0) {
    parent.children.push(child);
    return;
  }
  parent.children.splice(index, 0, child);
}

export function insertInContainerBefore(
  container: Container,
  child: HostChild,
  before: HostChild,
) {
  insertBefore(container, child, before);
}

function removeChild(parent: HostParent, child: HostChild) {
  parent.children = parent.children.filter((item) => item !== child);
  child.parent = null;
}

function publicProps(props: Record<string, unknown>): Record<string, unknown> {
  const next = { ...props };
  delete next["children"];
  return next;
}

function toPublic(node: HostNode): TestNode {
  const children = node.children.map((child) =>
    isHost(child) ? toPublic(child) : child.text,
  );
  const props = {
    ...publicProps(node.props),
    children: node.props["children"],
  };
  const self: TestNode = {
    type: node.type,
    props,
    children,
    findAll: (predicate) => findAll(self, predicate),
    findByProps: (wanted) => {
      const found = findAll(self, (item) => propsMatch(item.props, wanted));
      if (found.length !== 1) throw new Error("findByProps");
      return found[0] as TestNode;
    },
    findAllByProps: (wanted) =>
      findAll(self, (item) => propsMatch(item.props, wanted)),
    findByType: (type) => {
      const found = findAll(self, (item) => item.type === type);
      if (found.length !== 1) throw new Error(`findByType ${type}`);
      return found[0] as TestNode;
    },
    findAllByType: (type) => findAll(self, (item) => item.type === type),
  };
  return self;
}

function propsMatch(
  props: Record<string, unknown>,
  wanted: Record<string, unknown>,
): boolean {
  return Object.entries(wanted).every(([key, value]) => props[key] === value);
}

function findAll(
  node: TestNode,
  predicate: (node: TestNode) => boolean,
): TestNode[] {
  const found: TestNode[] = [];
  if (predicate(node)) found.push(node);
  for (const child of node.children) {
    if (typeof child === "string") continue;
    found.push(...findAll(child, predicate));
  }
  return found;
}

function toJSON(child: HostChild): unknown {
  if (!isHost(child)) return child.text;
  return {
    type: child.type,
    props: publicProps(child.props),
    children: child.children.map(toJSON),
  };
}

function rootNode(container: Container): TestNode {
  const host: HostNode = {
    kind: "host",
    type: "ROOT",
    props: {},
    children: container.children,
    parent: null,
  };
  return toPublic(host);
}

const hostConfig: HostConfig = {
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  isPrimaryRenderer: false,
  warnsIfNotActing: true,
  rendererVersion: "0.0.0",
  rendererPackageName: "fitness-app-test-renderer",
  extraDevToolsConfig: null,
  noTimeout: -1,
  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  getRootHostContext: () => ({}),
  getChildHostContext: () => ({}),
  getPublicInstance: (instance: unknown) => instance,
  prepareForCommit: () => null,
  resetAfterCommit: () => undefined,
  preparePortalMount: () => undefined,
  createInstance: (type: string, props: Record<string, unknown>) => ({
    kind: "host",
    type,
    props,
    children: [],
    parent: null,
  }),
  appendInitialChild: (parent: HostNode, child: HostChild) => {
    appendChild(parent, child);
  },
  finalizeInitialChildren: () => false,
  shouldSetTextContent: () => false,
  createTextInstance: (text: string) => ({
    kind: "text",
    text,
    parent: null,
  }),
  appendChild: (parent: HostNode, child: HostChild) => {
    appendChild(parent, child);
  },
  appendChildToContainer: (container: Container, child: HostChild) => {
    appendChild(container, child);
  },
  insertBefore: (parent: HostNode, child: HostChild, before: HostChild) => {
    insertBefore(parent, child, before);
  },
  insertInContainerBefore: (
    container: Container,
    child: HostChild,
    before: HostChild,
  ) => {
    insertInContainerBefore(container, child, before);
  },
  removeChild: (parent: HostNode, child: HostChild) => {
    removeChild(parent, child);
  },
  removeChildFromContainer: (container: Container, child: HostChild) => {
    removeChild(container, child);
  },
  commitUpdate: (
    instance: HostNode,
    _type: string,
    _prev: Record<string, unknown>,
    next: Record<string, unknown>,
  ) => {
    instance.props = next;
  },
  commitTextUpdate: (instance: TextNode, _old: string, next: string) => {
    instance.text = next;
  },
  resetTextContent: () => undefined,
  hideInstance: () => undefined,
  hideTextInstance: () => undefined,
  unhideInstance: () => undefined,
  unhideTextInstance: () => undefined,
  clearContainer: (container: Container) => {
    container.children = [];
  },
  commitMount: () => undefined,
  prepareUpdate: () => true,
  getInstanceFromNode: () => null,
  beforeActiveInstanceBlur: () => undefined,
  afterActiveInstanceBlur: () => undefined,
  prepareScopeUpdate: () => undefined,
  getInstanceFromScope: () => null,
  detachDeletedInstance: () => undefined,
  bindToConsole: (_method: string, args: unknown[]) => () => args,
  setCurrentUpdatePriority: (priority: number) => {
    currentPriority = priority;
  },
  getCurrentUpdatePriority: () => currentPriority,
  resolveUpdatePriority: () => currentPriority || 32,
  NotPendingTransition: null,
  resetFormInstance: () => undefined,
  requestPostPaintCallback: () => undefined,
  shouldAttemptEagerTransition: () => false,
  trackSchedulerEvent: () => undefined,
  resolveEventType: () => null,
  resolveEventTimeStamp: () => Date.now(),
  maySuspendCommit: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  preloadInstance: () => true,
  startSuspendingCommit: () => null,
  suspendInstance: () => undefined,
  waitForCommitToBeReady: () => null,
  HostTransitionContext: {
    $$typeof: Symbol.for("react.context"),
    Provider: null,
    Consumer: null,
    _currentValue: null,
    _currentValue2: null,
    _threadCount: 0,
  },
};

const reconciler = ReactReconciler(hostConfig);

function ignoreError(error: unknown) {
  throw error;
}

export function createTestRenderer(element: ReactNode): TestRenderer {
  const container: Container = { kind: "container", children: [] };
  const root = reconciler.createContainer(
    container,
    LegacyRoot,
    null,
    false,
    null,
    "",
    ignoreError,
    ignoreError,
    ignoreError,
    () => undefined,
    null,
  );
  reconciler.updateContainerSync(element, root, null, null);
  reconciler.flushSyncWork();
  return {
    get root() {
      return rootNode(container);
    },
    toJSON: () => container.children.map(toJSON),
    unmount: () => {
      reconciler.updateContainerSync(null, root, null, null);
      reconciler.flushSyncWork();
    },
    update: (element: ReactNode) => {
      reconciler.updateContainerSync(element, root, null, null);
      reconciler.flushSyncWork();
    },
  };
}
