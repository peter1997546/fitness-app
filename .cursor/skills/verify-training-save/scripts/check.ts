// Bounded check for TrainingProvider's visit writes. The property and the
// command live in ../SKILL.md. Exit 0 passes, exit 1 is a broken seal, exit 2
// means this file no longer matches the hook order or the write chain.
import { registerHooks } from "node:module";
import { placedWeek } from "../../../../src/domain/placed-week.ts";
import { loadProgram, type CategoryId } from "../../../../src/domain/program.ts";
import {
  findVisit,
  resetPeak as resetPeakInState,
  type AppState,
  type PlanBody,
} from "../../../../src/domain/session.ts";
import { toSnapshot } from "../../../../src/domain/snapshot.ts";
import { programSource } from "../../../../src/data/program.ts";
import {
  captureHooks,
  consumeDirty,
  getHooks,
  jsx,
  rerender,
  resetRenderer,
  restoreHooks,
  takeChainWrites,
} from "./react-mock.mjs";
import {
  abandonInflight,
  diskText,
  inflightWrite,
  resetStorage,
  setDisk,
  takeOverlap,
} from "./storage-mock.mjs";

const MAX_DEPTH = 8;
const MAX_NODES = 200_000;
const TODAY = "2026-12-04";
const NOW = "2026-12-04T08:00:00.000Z";
const EDIT_A = { weight: "40", reps: "8" };
const EDIT_B = { weight: "60", reps: "5" };

type Action =
  | "open"
  | "choose"
  | "edit40"
  | "edit60"
  | "reset"
  | "gym"
  | "save"
  | "save-idle"
  | "io-ok"
  | "io-fail";

type Counts = {
  open: number;
  choose: number;
  edit40: number;
  edit60: number;
  reset: number;
  gym: number;
  save: number;
  idleSave: number;
  ioOk: number;
  ioFail: number;
};

type QueueItem = { id: number; text: string };

type Sim = {
  queue: QueueItem[];
  phase: "idle" | "io";
  inflight: QueueItem | null;
  pendingId: number;
  savedRef: string;
  savedStateId: number;
};

type Snap = {
  hooks: ReturnType<typeof captureHooks>;
  disk: string | null;
  seal: string;
  sealOnDisk: boolean;
  failsSinceSeal: number;
  approved: string[];
};

class Finding extends Error {}
class HarnessError extends Error {}

const program = loadProgram(programSource);
const plan = examplePlan();
const upper = plan.week.days.find((day) => day.label === "上肢 A");
const pull = program.categories.find((category) => category.id === ("lat_vertical" as CategoryId));
if (!upper) throw new HarnessError("example plan has no 上肢 A");
if (!pull) throw new HarnessError("program has no lat_vertical");
if (!upper.blocks.some((block) => block.categoryId === pull.id)) {
  throw new HarnessError("example 上肢 A has no lat_vertical block");
}

let TrainingProvider: (props: { children: unknown }) => unknown;
let useTraining: () => TrainingApi;
let latest: TrainingApi | null = null;
let seal = "[]";
let sealOnDisk = true;
let failsSinceSeal = 0;
let approved = new Set<string>();
let initialText = "";
let sim: Sim = emptySim();
let currentTrace: Action[] = [];
let nodes = 0;
let pruned = 0;

type TrainingApi = {
  state: AppState;
  clean: boolean;
  adoptPlan: (body: PlanBody) => void;
  openVisit: (input: { dayId: string; today: string; now: string }) => { ok: boolean; reason?: string };
  chooseMovement: (input: { visitId: string; blockId: string; movementId: string }) => void;
  editSet: (input: {
    visitId: string;
    blockId: string;
    index: number;
    weight: string;
    reps: string;
  }) => void;
  resetPeak: (input: { movementId: string; visitId: string; blockId: string }) => void;
  addGym: (input: { name: string }) => { ok: boolean; reason?: string };
  save: () => Promise<void>;
};

function emptySim(): Sim {
  return {
    queue: [],
    phase: "idle",
    inflight: null,
    pendingId: 0,
    savedRef: "",
    savedStateId: 0,
  };
}

function installClock() {
  const fixed = Date.parse(NOW);
  const Original = Date;
  function FrozenDate(this: Date, ...args: unknown[]) {
    if (!new.target) return Original.prototype.toString.call(new Original(fixed));
    if (args.length === 0) return new Original(fixed);
    return new Original(...(args as ConstructorParameters<DateConstructor>));
  }
  FrozenDate.now = () => fixed;
  FrozenDate.parse = Original.parse;
  FrozenDate.UTC = Original.UTC;
  FrozenDate.prototype = Original.prototype;
  globalThis.Date = FrozenDate as DateConstructor;
}

function examplePlan(): PlanBody {
  return { week: placedWeek(program, 4) };
}

function snapshotText(state: AppState): string {
  return JSON.stringify(toSnapshot(state));
}

function slotSeal(state: AppState): string {
  return JSON.stringify(state.visits.map((visit) => ({ id: visit.id, slots: visit.slots })));
}

function slotSealFromSnapshot(text: string): string {
  const parsed = JSON.parse(text) as { visits?: { id: string; slots: unknown }[] };
  const visits = parsed.visits ?? [];
  return JSON.stringify(visits.map((visit) => ({ id: visit.id, slots: visit.slots })));
}

const ids = new WeakMap<object, number>();
let nextId = 1;
function idOf(value: object): number {
  const existing = ids.get(value);
  if (existing) return existing;
  const id = nextId;
  nextId += 1;
  ids.set(value, id);
  return id;
}

function refs() {
  const hooks = getHooks();
  const stateRef = hooks[2];
  const savedStateRef = hooks[3];
  const savedRef = hooks[4];
  const pendingRef = hooks[5];
  const chain = hooks[6];
  if (!savedRef || savedRef.kind !== "ref" || typeof savedRef.current !== "string") {
    throw new HarnessError(
      "hook layout: index 4 is not savedRef. TrainingProvider added a hook before the refs; update the checker, this is not a visit-save bug.",
    );
  }
  if (!pendingRef || pendingRef.kind !== "ref" || !stateRef || !savedStateRef || !chain || !chain.chain) {
    throw new HarnessError(
      "hook layout: pendingRef/stateRef/writeChain moved. TrainingProvider's hook order changed; update the checker, this is not a visit-save bug.",
    );
  }
  return {
    stateRef: stateRef as { current: AppState | null },
    savedStateRef: savedStateRef as { current: AppState | null },
    savedRef: savedRef as { current: string },
    pendingRef: pendingRef as { current: AppState | null },
  };
}

function zeroCounts(): Counts {
  return { open: 0, choose: 0, edit40: 0, edit60: 0, reset: 0, gym: 0, save: 0, idleSave: 0, ioOk: 0, ioFail: 0 };
}

function words(action: Action): string {
  switch (action) {
    case "open":
      return "openVisit 上肢 A on 2026-12-04 (commit only)";
    case "choose":
      return "chooseMovement 高位下拉 on the lat_vertical block (commit only)";
    case "edit40":
      return "editSet lat_vertical index 0 to 40 reps 8 (commit only)";
    case "edit60":
      return "editSet lat_vertical index 0 to 60 reps 5 (commit only)";
    case "reset":
      return "resetPeak 高位下拉 (commit, writeDisk of resetPeak on the baseline)";
    case "gym":
      return "addGym 北館 (commitSaved → withoutUnsavedVisits → storedVisits → writeDisk)";
    case "save":
      return "save (markSavedVisits, commit, writeDisk)";
    case "save-idle":
      return "save while memory already matches the sealed snapshot";
    case "io-ok":
      return "in-flight saveTraining resolves";
    case "io-fail":
      return "in-flight saveTraining rejects";
    default: {
      const unreachable: never = action;
      return unreachable;
    }
  }
}

function fail(message: string): never {
  const steps = [
    "loadTraining returns the initial state",
    "adoptPlan the example 4-day plan (commitSaved)",
    "that saveTraining resolves",
    ...currentTrace.map(words),
  ];
  throw new Finding(`${message}\n${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`);
}

function diverge(field: string, expected: unknown, actual: unknown): never {
  throw new HarnessError(
    `write-chain model diverged on ${field}: expected ${JSON.stringify(expected)} actual ${JSON.stringify(actual)}\n${currentTrace.map(words).join(" → ") || "(boot)"}`,
  );
}

function memory(): AppState {
  const state = refs().stateRef.current ?? latest?.state;
  if (!state) throw new HarnessError("no memory state");
  return state;
}

function pump() {
  while (sim.queue.length > 0) {
    const head = sim.queue[0];
    if (!head) return;
    if (sim.pendingId !== head.id || head.text === sim.savedRef) {
      sim.queue.shift();
      continue;
    }
    sim.phase = "io";
    sim.inflight = head;
    return;
  }
  sim.phase = "idle";
  sim.inflight = null;
}

function assertSimMatches() {
  const current = refs();
  const flight = inflightWrite()?.value ?? null;
  const expectedFlight = sim.phase === "io" ? sim.inflight?.text ?? null : null;
  if (flight !== expectedFlight) diverge("inflight", expectedFlight, flight);
  if (current.savedRef.current !== sim.savedRef) diverge("savedRef", sim.savedRef, current.savedRef.current);
  const pendingId = current.pendingRef.current ? idOf(current.pendingRef.current) : 0;
  if (pendingId !== sim.pendingId) diverge("pending", sim.pendingId, pendingId);
  const savedStateId = current.savedStateRef.current ? idOf(current.savedStateRef.current) : 0;
  if (savedStateId !== sim.savedStateId) diverge("savedState", sim.savedStateId, savedStateId);
}

function observeWrite(beforePending: AppState | null): number {
  const writes = takeChainWrites();
  if (writes > 1) throw new HarnessError("writeDisk ran more than once in one action");
  const pending = refs().pendingRef.current;
  if (pending && pending !== beforePending) {
    sim.pendingId = idOf(pending);
  }
  if (writes !== 1) return writes;
  if (!pending) throw new HarnessError("writeDisk incremented the chain with no pending snapshot");
  const text = snapshotText(pending);
  if (text === refs().savedRef.current) {
    throw new HarnessError("write chain grew even though the snapshot already matched savedRef");
  }
  const item = { id: idOf(pending), text };
  sim.queue.push(item);
  approved.add(text);
  if (sim.phase === "idle") {
    sim.phase = "io";
    sim.inflight = item;
  }
  return writes;
}

function assertPendingSeal(label: string) {
  const pending = refs().pendingRef.current;
  if (!pending) fail(`${label} cleared pendingRef`);
  const got = slotSeal(pending);
  if (got !== seal) {
    fail(
      `${label} handed writeDisk visit slots that save() has not sealed.\nsealed ${seal}\nwrote ${got}`,
    );
  }
}

function assertInflightApproved() {
  if (takeOverlap()) fail("two saveTraining calls overlapped inside the write chain");
  const flight = inflightWrite();
  if (flight && !approved.has(flight.value)) {
    fail("saveTraining was called with a snapshot writeDisk never approved");
  }
}

function assertIdle() {
  if (inflightWrite()) return;
  const state = memory();
  const memText = snapshotText(state);
  const disk = diskText();
  if (latest?.clean) {
    const expected = disk === null ? initialText : disk;
    if (expected !== memText) fail("clean is true but the stored snapshot is not the memory snapshot");
  }
  if (sealOnDisk) {
    const diskSeal = disk === null ? "[]" : slotSealFromSnapshot(disk);
    if (diskSeal !== seal) {
      fail(`disk visit slots are not the sealed ones.\nsealed ${seal}\ndisk ${diskSeal}`);
    }
    return;
  }
  if (failsSinceSeal === 0) {
    fail("save changed visit slots, the write chain went idle without a failed write, and disk never stored them");
  }
}

async function drainMicrotasks() {
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}

async function flush() {
  for (let turn = 0; turn < 20; turn += 1) {
    await drainMicrotasks();
    if (!consumeDirty()) return;
    rerender(root);
  }
  throw new HarnessError("write chain did not settle");
}

function root() {
  return jsx(TrainingProvider, { children: jsx(Probe, {}) });
}

function Probe() {
  latest = useTraining();
  return null;
}

async function mountAndLoad() {
  resetRenderer();
  resetStorage();
  approved = new Set();
  latest = null;
  rerender(root);
  await flush();
  if (!latest?.state) throw new HarnessError("loadTraining never published state");
  refs();
  if (!latest.clean) throw new HarnessError("fresh load was dirty");
  if (diskText() !== null) fail("loadTraining wrote the snapshot");
  initialText = refs().savedRef.current;
  if (snapshotText(latest.state) !== initialText) throw new HarnessError("savedRef does not match the loaded state");
  seal = slotSeal(latest.state);
  if (seal !== "[]") throw new HarnessError("initial state has visits");
  sealOnDisk = true;
  failsSinceSeal = 0;
  const current = refs();
  sim = emptySim();
  sim.savedRef = current.savedRef.current;
  sim.savedStateId = current.savedStateRef.current ? idOf(current.savedStateRef.current) : 0;
  assertSimMatches();
}

function visitOf(state: AppState) {
  return findVisit(state, { dayId: upper!.id, today: TODAY });
}

function pullLog(state: AppState) {
  const visit = visitOf(state);
  return visit?.slots.find((slot) => slot.categoryId === pull!.id) ?? null;
}

function rowIs(state: AppState, weight: string, reps: string) {
  const row = pullLog(state)?.rows[0];
  return row?.weight === weight && row?.reps === reps;
}

function enabled(counts: Counts): Action[] {
  const state = memory();
  const visit = visitOf(state);
  const log = pullLog(state);
  const flight = inflightWrite();
  const actions: Action[] = [];
  if (!visit && counts.open < 1) actions.push("open");
  if (visit && log && log.movementId === null && counts.choose < 1) actions.push("choose");
  if (visit && log && counts.edit40 < 1 && !rowIs(state, EDIT_A.weight, EDIT_A.reps)) actions.push("edit40");
  if (
    visit &&
    log &&
    counts.edit40 >= 1 &&
    counts.save >= 1 &&
    counts.edit60 < 1 &&
    !rowIs(state, EDIT_B.weight, EDIT_B.reps)
  ) {
    actions.push("edit60");
  }
  if (state.gyms.length === 0 && counts.gym < 1) actions.push("gym");
  if (visit && log && log.movementId !== null && counts.reset < 1) actions.push("reset");
  if (counts.save < 2 && (!latest?.clean || flight)) actions.push("save");
  if (counts.idleSave < 1 && latest?.clean && !flight) actions.push("save-idle");
  if (flight && counts.ioOk < 3) actions.push("io-ok");
  if (flight && counts.ioFail < 1) actions.push("io-fail");
  return actions;
}

async function applyCommitOnly(action: Action, run: () => void) {
  const beforePending = refs().pendingRef.current;
  const beforeFlight = inflightWrite()?.value ?? null;
  const beforeDisk = diskText();
  run();
  const writes = takeChainWrites();
  if (writes !== 0) fail(`${words(action)} reached writeDisk`);
  if (refs().pendingRef.current !== beforePending) fail(`${words(action)} changed pendingRef`);
  await flush();
  if ((inflightWrite()?.value ?? null) !== beforeFlight) fail(`${words(action)} started saveTraining`);
  if (diskText() !== beforeDisk) fail(`${words(action)} changed the stored snapshot`);
  assertInflightApproved();
  assertSimMatches();
  assertIdle();
}

async function applyCommitSaved(label: string, run: () => void) {
  const beforePending = refs().pendingRef.current;
  run();
  observeWrite(beforePending);
  assertPendingSeal(label);
  await flush();
  assertInflightApproved();
  assertSimMatches();
  assertIdle();
}

async function applyResetPeak() {
  const state = memory();
  const visit = visitOf(state);
  const log = pullLog(state);
  const movement = state.movements.find((item) => item.name === "高位下拉");
  if (!visit || !log || !movement) throw new HarnessError("resetPeak preconditions");
  const beforePending = refs().pendingRef.current;
  const baseline = beforePending ?? refs().savedStateRef.current;
  if (!baseline) throw new HarnessError("resetPeak without a baseline");
  const expected = resetPeakInState(baseline, {
    movementId: movement.id,
    now: NOW,
    visitId: visit.id,
    blockId: log.blockId,
  });
  latest!.resetPeak({ movementId: movement.id, visitId: visit.id, blockId: log.blockId });
  const writes = observeWrite(beforePending);
  const pending = refs().pendingRef.current;
  if (!pending) fail("resetPeak cleared pendingRef");
  const wrote = slotSeal(pending);
  const sealedBaseline = slotSeal(expected);
  if (wrote !== sealedBaseline) {
    fail(
      `resetPeak handed writeDisk visit slots that are not resetPeak on the last sealed baseline.\nbaseline ${sealedBaseline}\nwrote ${wrote}\nmemory ${slotSeal(memory())}`,
    );
  }
  if (wrote !== seal) {
    seal = wrote;
    sealOnDisk = false;
    failsSinceSeal = 0;
  }
  if (writes === 1) assertPendingSeal("resetPeak");
  await flush();
  assertInflightApproved();
  assertSimMatches();
  assertIdle();
}

async function applySave() {
  const beforePending = refs().pendingRef.current;
  const beforeSeal = seal;
  await memorySave();
  const writes = observeWrite(beforePending);
  const afterSeal = slotSeal(memory());
  if (afterSeal !== beforeSeal) {
    seal = afterSeal;
    sealOnDisk = false;
    failsSinceSeal = 0;
  }
  if (afterSeal !== beforeSeal && writes !== 1) {
    fail("save changed visit slots but writeDisk did not enqueue them");
  }
  if (writes === 1) assertPendingSeal("save");
  await flush();
  assertInflightApproved();
  assertSimMatches();
  assertIdle();
}

async function memorySave() {
  if (!latest) throw new HarnessError("save before load");
  await latest.save();
}

async function settle(ok: boolean) {
  const flight = inflightWrite();
  if (!flight) throw new HarnessError("no in-flight saveTraining");
  if (!sim.inflight || sim.inflight.text !== flight.value) {
    diverge("inflight-before-settle", sim.inflight?.text ?? null, flight.value);
  }
  if (!approved.has(flight.value)) fail("saveTraining payload was never sealed");
  abandonInflight();
  if (ok) {
    setDisk(flight.value);
    if (slotSealFromSnapshot(flight.value) === seal) sealOnDisk = true;
    flight.resolve();
  } else {
    failsSinceSeal += 1;
    flight.reject(new Error("disk"));
  }
  const finished = sim.queue.shift();
  if (!finished) throw new HarnessError("simulator queue empty at settle");
  if (ok && sim.pendingId === finished.id) {
    sim.savedRef = finished.text;
    sim.savedStateId = finished.id;
  }
  pump();
  await flush();
  assertInflightApproved();
  assertSimMatches();
  assertIdle();
}

async function apply(action: Action) {
  const state = memory();
  if (action === "open") {
    await applyCommitOnly(action, () => {
      const result = latest!.openVisit({ dayId: upper!.id, today: TODAY, now: NOW });
      if (!result.ok) throw new HarnessError(`openVisit ${result.reason ?? "failed"}`);
    });
    return;
  }
  if (action === "choose") {
    const visit = visitOf(state);
    const log = pullLog(state);
    const movement = state.movements.find((item) => item.name === "高位下拉");
    if (!visit || !log || !movement) throw new HarnessError("choose preconditions");
    await applyCommitOnly(action, () => {
      latest!.chooseMovement({ visitId: visit.id, blockId: log.blockId, movementId: movement.id });
    });
    return;
  }
  if (action === "edit40" || action === "edit60") {
    const visit = visitOf(state);
    const log = pullLog(state);
    if (!visit || !log) throw new HarnessError("edit without a visit");
    const edit = action === "edit40" ? EDIT_A : EDIT_B;
    await applyCommitOnly(action, () => {
      latest!.editSet({
        visitId: visit.id,
        blockId: log.blockId,
        index: 0,
        weight: edit.weight,
        reps: edit.reps,
      });
    });
    return;
  }
  if (action === "reset") {
    await applyResetPeak();
    return;
  }
  if (action === "gym") {
    await applyCommitSaved("addGym", () => {
      const result = latest!.addGym({ name: "北館" });
      if (!result.ok) throw new HarnessError(`addGym ${result.reason ?? "failed"}`);
    });
    return;
  }
  if (action === "save" || action === "save-idle") {
    await applySave();
    return;
  }
  if (action === "io-ok") {
    await settle(true);
    return;
  }
  await settle(false);
}

function bump(counts: Counts, action: Action): Counts {
  const next = { ...counts };
  if (action === "open") next.open += 1;
  if (action === "choose") next.choose += 1;
  if (action === "edit40") next.edit40 += 1;
  if (action === "edit60") next.edit60 += 1;
  if (action === "reset") next.reset += 1;
  if (action === "gym") next.gym += 1;
  if (action === "save") next.save += 1;
  if (action === "save-idle") next.idleSave += 1;
  if (action === "io-ok") next.ioOk += 1;
  if (action === "io-fail") next.ioFail += 1;
  return next;
}

function fingerprint(counts: Counts): string {
  const current = refs();
  const pending = current.pendingRef.current;
  const savedState = current.savedStateRef.current;
  const memoryState = current.stateRef.current;
  return JSON.stringify({
    mem: memoryState ? snapshotText(memoryState) : "",
    saved: current.savedRef.current,
    pending: pending ? snapshotText(pending) : "",
    pendingIsMemory: pending === memoryState,
    pendingIsSavedState: pending === savedState,
    savedState: savedState ? snapshotText(savedState) : "",
    disk: diskText(),
    flight: inflightWrite()?.value ?? null,
    queue: sim.queue.map((item) => ({
      text: item.text,
      isPending: pending ? item.id === idOf(pending) : false,
    })),
    phase: sim.phase,
    seal,
    sealOnDisk,
    failsSinceSeal,
    clean: latest?.clean ?? null,
    counts,
  });
}

function capture(): Snap {
  return {
    hooks: captureHooks(),
    disk: diskText(),
    seal,
    sealOnDisk,
    failsSinceSeal,
    approved: [...approved],
  };
}

function restore(snap: Snap, bootSim: Sim) {
  restoreHooks(snap.hooks);
  setDisk(snap.disk);
  abandonInflight();
  takeOverlap();
  takeChainWrites();
  seal = snap.seal;
  sealOnDisk = snap.sealOnDisk;
  failsSinceSeal = snap.failsSinceSeal;
  approved = new Set(snap.approved);
  sim = {
    queue: bootSim.queue.map((item) => ({ ...item })),
    phase: bootSim.phase,
    inflight: bootSim.inflight ? { ...bootSim.inflight } : null,
    pendingId: bootSim.pendingId,
    savedRef: bootSim.savedRef,
    savedStateId: bootSim.savedStateId,
  };
  rerender(root);
}

async function replay(trace: Action[], snap: Snap, bootSim: Sim) {
  currentTrace = [];
  restore(snap, bootSim);
  for (const action of trace) {
    currentTrace = currentTrace.concat(action);
    await apply(action);
  }
}

async function explore(trace: Action[], counts: Counts, snap: Snap, bootSim: Sim, seen: Map<string, number>) {
  nodes += 1;
  if (nodes > MAX_NODES) throw new HarnessError(`stopped after ${MAX_NODES} states`);
  const key = fingerprint(counts);
  const remaining = MAX_DEPTH - trace.length;
  const best = seen.get(key);
  if (best !== undefined && best >= remaining) {
    pruned += 1;
    return;
  }
  seen.set(key, remaining);
  if (trace.length >= MAX_DEPTH) return;
  const choices = enabled(counts);
  for (const choice of choices) {
    const nextTrace = trace.concat(choice);
    await replay(nextTrace, snap, bootSim);
    await explore(nextTrace, bump(counts, choice), snap, bootSim, seen);
  }
}

async function main() {
  installClock();
  const scripts = new URL("./", import.meta.url);
  const mocks: Record<string, string> = {
    react: new URL("react-mock.mjs", scripts).href,
    "react/jsx-runtime": new URL("react-mock.mjs", scripts).href,
    "react/jsx-dev-runtime": new URL("react-mock.mjs", scripts).href,
    "react-native": new URL("react-native-mock.mjs", scripts).href,
    "@react-native-async-storage/async-storage": new URL("storage-mock.mjs", scripts).href,
  };
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const mock = mocks[specifier];
      if (mock) return { url: mock, shortCircuit: true };
      return nextResolve(specifier, context);
    },
  });
  const training = await import("../../../../src/state/training.tsx");
  TrainingProvider = training.TrainingProvider as typeof TrainingProvider;
  useTraining = training.useTraining as typeof useTraining;
  await mountAndLoad();
  await applyCommitSaved("adoptPlan", () => latest!.adoptPlan(plan));
  if (!inflightWrite()) fail("adoptPlan did not call saveTraining");
  await settle(true);
  if (!latest?.clean) fail("adoptPlan left the screen dirty after saveTraining resolved");
  const bootHooks = capture();
  const bootSim: Sim = {
    queue: sim.queue.map((item) => ({ ...item })),
    phase: sim.phase,
    inflight: sim.inflight ? { ...sim.inflight } : null,
    pendingId: sim.pendingId,
    savedRef: sim.savedRef,
    savedStateId: sim.savedStateId,
  };
  currentTrace = [];
  await explore([], zeroCounts(), bootHooks, bootSim, new Map());
  process.stdout.write(
    [
      "pass",
      "property: saveTraining never stores visit slots that save() has not sealed, resetPeak writes the sealed baseline, and a sealed save is the disk copy once the write chain is idle",
      `states: ${nodes}`,
      `pruned: ${pruned}`,
      `depth: ${MAX_DEPTH}`,
      "alphabet: openVisit, chooseMovement, editSet, resetPeak, addGym, save, saveTraining resolve, saveTraining reject",
      "",
    ].join("\n"),
  );
}

main().catch((error: unknown) => {
  if (error instanceof Finding) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
    return;
  }
  const message = error instanceof Error ? error.stack ?? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exitCode = 2;
});
