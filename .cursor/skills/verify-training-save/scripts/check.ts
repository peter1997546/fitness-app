// Bounded check for TrainingProvider's visit writes. The property and the
// command live in ../SKILL.md. Exit 0 passes, exit 1 is a broken seal, exit 2
// means this file no longer matches the hook order or the write chain.
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { placedWeek } from "../../../../src/domain/placed-week.ts";
import {
  loadProgram,
  type CategoryId,
} from "../../../../src/domain/program.ts";
import type { ManualBoard } from "../../../../src/domain/placement.ts";
import {
  parseRpManifest,
  type RpManifest,
} from "../../../../src/domain/rp-import.ts";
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
  setItem,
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

export class Finding extends Error {}
export class HarnessError extends Error {}

const program = loadProgram(programSource);
const plan = examplePlan();
const upper = plan.week.days.find((day) => day.label === "上肢 A");
const pull = program.categories.find(
  (category) => category.id === ("lat_vertical" as CategoryId),
);
const upperDay = requireExampleUpper(upper);
const pullCategory = requireExamplePull(pull);
requireExamplePullBlock(upperDay, pullCategory);

export function requireExampleUpper<T>(day: T | undefined): T {
  if (!day) throw new HarnessError("example plan has no 上肢 A");
  return day;
}

export function requireExamplePull<T>(category: T | undefined): T {
  if (!category) throw new HarnessError("program has no lat_vertical");
  return category;
}

export function requireExamplePullBlock(
  day: { blocks: readonly { categoryId: string }[] },
  category: { id: string },
) {
  if (!day.blocks.some((block) => block.categoryId === category.id)) {
    throw new HarnessError("example 上肢 A has no lat_vertical block");
  }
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
  openVisit: (input: { dayId: string; today: string; now: string }) => {
    ok: boolean;
    reason?: string;
  };
  chooseMovement: (input: {
    visitId: string;
    blockId: string;
    movementId: string;
  }) => void;
  editSet: (input: {
    visitId: string;
    blockId: string;
    index: number;
    weight: string;
    reps: string;
  }) => void;
  resetPeak: (input: {
    movementId: string;
    visitId: string;
    blockId: string;
  }) => void;
  addGym: (input: { name: string }) => { ok: boolean; reason?: string };
  importRp: (manifest: RpManifest) => unknown;
  setDraft: (draft: ManualBoard | null) => void;
  save: () => Promise<void>;
};

export function emptySim(): Sim {
  return {
    queue: [],
    phase: "idle",
    inflight: null,
    pendingId: 0,
    savedRef: "",
    savedStateId: 0,
  };
}

export function installClock() {
  const fixed = Date.parse(NOW);
  const Original = Date;
  function FrozenDate(this: Date, ...args: unknown[]) {
    if (args.length === 0) return new Original(fixed);
    return new Original(...(args as ConstructorParameters<DateConstructor>));
  }
  FrozenDate.now = () => fixed;
  FrozenDate.parse = Original.parse;
  FrozenDate.UTC = Original.UTC;
  FrozenDate.prototype = Original.prototype;
  globalThis.Date = FrozenDate as unknown as DateConstructor;
}

export function examplePlan(): PlanBody {
  return { week: placedWeek(program, 4) };
}

export function snapshotText(state: AppState): string {
  return JSON.stringify(toSnapshot(state));
}

export function slotSeal(state: AppState): string {
  return JSON.stringify(
    state.visits.map((visit) => ({ id: visit.id, slots: visit.slots })),
  );
}

export function slotSealFromSnapshot(text: string): string {
  const parsed = JSON.parse(text) as {
    visits?: { id: string; slots: unknown }[];
  };
  const visits = parsed.visits ?? [];
  return JSON.stringify(
    visits.map((visit) => ({ id: visit.id, slots: visit.slots })),
  );
}

const ids = new WeakMap<object, number>();
let nextId = 1;
export function idOf(value: object): number {
  const existing = ids.get(value);
  if (existing) return existing;
  const id = nextId;
  nextId += 1;
  ids.set(value, id);
  return id;
}

export function refs() {
  const hooks = getHooks();
  const stateRef = hooks[2];
  const savedStateRef = hooks[3];
  const savedRef = hooks[4];
  const pendingRef = hooks[5];
  const chain = hooks[6];
  if (
    !savedRef ||
    savedRef.kind !== "ref" ||
    typeof savedRef.current !== "string"
  ) {
    throw new HarnessError(
      "hook layout: index 4 is not savedRef. TrainingProvider added a hook before the refs; update the checker, this is not a visit-save bug.",
    );
  }
  if (
    !pendingRef ||
    pendingRef.kind !== "ref" ||
    !stateRef ||
    !savedStateRef ||
    !chain ||
    !chain.chain
  ) {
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

export function zeroCounts(): Counts {
  return {
    open: 0,
    choose: 0,
    edit40: 0,
    edit60: 0,
    reset: 0,
    gym: 0,
    save: 0,
    idleSave: 0,
    ioOk: 0,
    ioFail: 0,
  };
}

const ACTION_WORDS: Record<Action, string> = {
  open: "openVisit 上肢 A on 2026-12-04 (commit only)",
  choose: "chooseMovement 高位下拉 on the lat_vertical block (commit only)",
  edit40: "editSet lat_vertical index 0 to 40 reps 8 (commit only)",
  edit60: "editSet lat_vertical index 0 to 60 reps 5 (commit only)",
  reset: "resetPeak 高位下拉 (commit, writeDisk of resetPeak on the baseline)",
  gym: "addGym 北館 (commitSaved → withoutUnsavedVisits → storedVisits → writeDisk)",
  save: "save (markSavedVisits, commit, writeDisk)",
  "save-idle": "save while memory already matches the sealed snapshot",
  "io-ok": "in-flight saveTraining resolves",
  "io-fail": "in-flight saveTraining rejects",
};

export function words(action: Action): string {
  return ACTION_WORDS[action];
}

export function fail(message: string): never {
  const steps = [
    "loadTraining returns the initial state",
    "adoptPlan the example 4-day plan (commitSaved)",
    "that saveTraining resolves",
    ...currentTrace.map(words),
  ];
  throw new Finding(
    `${message}\n${steps.map((step, index) => `${String(index + 1)}. ${step}`).join("\n")}`,
  );
}

export function diverge(
  field: string,
  expected: unknown,
  actual: unknown,
): never {
  throw new HarnessError(
    `write-chain model diverged on ${field}: expected ${JSON.stringify(expected)} actual ${JSON.stringify(actual)}\n${currentTrace.map(words).join(" → ") || "(boot)"}`,
  );
}

export function memory(): AppState {
  const state = refs().stateRef.current ?? latest?.state;
  if (!state) throw new HarnessError("no memory state");
  return state;
}

export function pump() {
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

export function stateId(state: AppState | null): number {
  return state ? idOf(state) : 0;
}

export function assertSimMatches() {
  const current = refs();
  const flight = inflightWrite()?.value ?? null;
  const expectedFlight =
    sim.phase === "io" ? (sim.inflight?.text ?? null) : null;
  if (flight !== expectedFlight) diverge("inflight", expectedFlight, flight);
  if (current.savedRef.current !== sim.savedRef)
    diverge("savedRef", sim.savedRef, current.savedRef.current);
  const pendingId = stateId(current.pendingRef.current);
  if (pendingId !== sim.pendingId) diverge("pending", sim.pendingId, pendingId);
  const savedStateId = stateId(current.savedStateRef.current);
  if (savedStateId !== sim.savedStateId)
    diverge("savedState", sim.savedStateId, savedStateId);
}

export function observeWrite(beforePending: AppState | null): number {
  const writes = takeChainWrites();
  if (writes > 1)
    throw new HarnessError("writeDisk ran more than once in one action");
  const pending = refs().pendingRef.current;
  if (pending && pending !== beforePending) {
    sim.pendingId = idOf(pending);
  }
  if (writes !== 1) return writes;
  if (!pending)
    throw new HarnessError(
      "writeDisk incremented the chain with no pending snapshot",
    );
  const text = snapshotText(pending);
  if (text === refs().savedRef.current) {
    throw new HarnessError(
      "write chain grew even though the snapshot already matched savedRef",
    );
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

export function assertPendingSeal(label: string) {
  const pending = refs().pendingRef.current;
  if (!pending) fail(`${label} cleared pendingRef`);
  const got = slotSeal(pending);
  if (got !== seal) {
    fail(
      `${label} handed writeDisk visit slots that save() has not sealed.\nsealed ${seal}\nwrote ${got}`,
    );
  }
}

export function assertInflightApproved() {
  if (takeOverlap())
    fail("two saveTraining calls overlapped inside the write chain");
  const flight = inflightWrite();
  if (flight && !approved.has(flight.value)) {
    fail("saveTraining was called with a snapshot writeDisk never approved");
  }
}

export function assertIdle() {
  if (inflightWrite()) return;
  const state = memory();
  const memText = snapshotText(state);
  const disk = diskText();
  if (latest?.clean) {
    const expected = disk === null ? initialText : disk;
    if (expected !== memText)
      fail("clean is true but the stored snapshot is not the memory snapshot");
  }
  if (sealOnDisk) {
    const diskSeal = disk === null ? "[]" : slotSealFromSnapshot(disk);
    if (diskSeal !== seal) {
      fail(
        `disk visit slots are not the sealed ones.\nsealed ${seal}\ndisk ${diskSeal}`,
      );
    }
    return;
  }
  if (failsSinceSeal === 0) {
    fail(
      "save changed visit slots, the write chain went idle without a failed write, and disk never stored them",
    );
  }
}

export async function drainMicrotasks() {
  await new Promise<void>((resolve) => {
    setImmediate(resolve);
  });
}

export async function flush() {
  for (let turn = 0; turn < 20; turn += 1) {
    await drainMicrotasks();
    if (!consumeDirty()) return;
    rerender(root);
  }
  throw new HarnessError("write chain did not settle");
}

export function root() {
  return jsx(TrainingProvider, { children: jsx(Probe, {}) });
}

export function Probe() {
  latest = useTraining();
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveApiPatch?: Partial<TrainingApi>;
  };
  const base = globalThis as typeof globalThis & {
    __verifyTrainingSaveBaseApi?: TrainingApi;
  };
  base.__verifyTrainingSaveBaseApi = latest;
  if (holder.__verifyTrainingSaveApiPatch) {
    latest = { ...latest, ...holder.__verifyTrainingSaveApiPatch };
  }
  const after = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterProbe?: () => void;
  };
  after.__verifyTrainingSaveAfterProbe?.();
  return null;
}

export function resetSimFromRefs() {
  const current = refs();
  sim = emptySim();
  sim.savedRef = current.savedRef.current;
  sim.savedStateId = current.savedStateRef.current
    ? idOf(current.savedStateRef.current)
    : 0;
}

export async function mountAndLoad() {
  resetRenderer();
  resetStorage();
  approved = new Set();
  latest = null;
  rerender(root);
  await flush();
  const api = loadedApi();
  refs();
  if (!api.clean) throw new HarnessError("fresh load was dirty");
  if (diskText() !== null) fail("loadTraining wrote the snapshot");
  initialText = refs().savedRef.current;
  if (snapshotText(api.state) !== initialText)
    throw new HarnessError("savedRef does not match the loaded state");
  seal = slotSeal(api.state);
  if (seal !== "[]") throw new HarnessError("initial state has visits");
  sealOnDisk = true;
  failsSinceSeal = 0;
  resetSimFromRefs();
  assertSimMatches();
}

export async function remountFromDisk() {
  const kept = diskText();
  resetRenderer();
  abandonInflight();
  takeOverlap();
  takeChainWrites();
  approved = new Set();
  latest = null;
  rerender(root);
  await flush();
  refs();
  if (diskText() !== kept) fail("loadTraining changed the stored snapshot");
  initialText = refs().savedRef.current;
  seal = slotSeal(memory());
  sealOnDisk = true;
  failsSinceSeal = 0;
  resetSimFromRefs();
  const after = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterRemount?: () => void;
  };
  after.__verifyTrainingSaveAfterRemount?.();
}

export function loadedApi(): TrainingApi {
  if (latest === null) throw new HarnessError("training api is not loaded");
  return latest;
}

export function visitOf(state: AppState) {
  return findVisit(state, { dayId: upperDay.id, today: TODAY });
}

export function pullLog(state: AppState) {
  const visit = visitOf(state);
  return (
    visit?.slots.find((slot) => slot.categoryId === pullCategory.id) ?? null
  );
}

export function rowIs(state: AppState, weight: string, reps: string) {
  const row = pullLog(state)?.rows[0];
  return row !== undefined && row.weight === weight && row.reps === reps;
}

export function pushIf(actions: Action[], ok: boolean, action: Action) {
  if (ok) actions.push(action);
}

export function canChoose(
  visit: ReturnType<typeof visitOf>,
  log: ReturnType<typeof pullLog>,
  counts: Counts,
) {
  if (!visit || !log) return false;
  return log.movementId === null && counts.choose < 1;
}

export function canEdit40(
  state: AppState,
  visit: ReturnType<typeof visitOf>,
  log: ReturnType<typeof pullLog>,
  counts: Counts,
) {
  if (!visit || !log || counts.edit40 >= 1) return false;
  return !rowIs(state, EDIT_A.weight, EDIT_A.reps);
}

export function canEdit60(
  state: AppState,
  visit: ReturnType<typeof visitOf>,
  log: ReturnType<typeof pullLog>,
  counts: Counts,
) {
  if (!visit || !log) return false;
  if (counts.edit40 < 1 || counts.save < 1 || counts.edit60 >= 1) return false;
  return !rowIs(state, EDIT_B.weight, EDIT_B.reps);
}

export function canReset(
  visit: ReturnType<typeof visitOf>,
  log: ReturnType<typeof pullLog>,
  counts: Counts,
) {
  if (!visit || !log) return false;
  return log.movementId !== null && counts.reset < 1;
}

export function enabled(counts: Counts): Action[] {
  const state = memory();
  const visit = visitOf(state);
  const log = pullLog(state);
  const flight = inflightWrite();
  const actions: Action[] = [];
  pushIf(actions, !visit && counts.open < 1, "open");
  pushIf(actions, canChoose(visit, log, counts), "choose");
  pushIf(actions, canEdit40(state, visit, log, counts), "edit40");
  pushIf(actions, canEdit60(state, visit, log, counts), "edit60");
  pushIf(actions, state.gyms.length === 0 && counts.gym < 1, "gym");
  pushIf(actions, canReset(visit, log, counts), "reset");
  pushSaveActions(actions, counts, flight);
  return actions;
}

export function pushSaveActions(
  actions: Action[],
  counts: Counts,
  flight: ReturnType<typeof inflightWrite>,
) {
  pushIf(
    actions,
    counts.save < 2 && (!latest?.clean || Boolean(flight)),
    "save",
  );
  pushIf(
    actions,
    counts.idleSave < 1 && Boolean(latest?.clean) && !flight,
    "save-idle",
  );
  pushIf(actions, Boolean(flight) && counts.ioOk < 3, "io-ok");
  pushIf(actions, Boolean(flight) && counts.ioFail < 1, "io-fail");
}

export async function applyCommitOnly(action: Action, run: () => void) {
  const beforePending = refs().pendingRef.current;
  const beforeFlight = inflightWrite()?.value ?? null;
  const beforeDisk = diskText();
  run();
  const writes = takeChainWrites();
  if (writes !== 0) fail(`${words(action)} reached writeDisk`);
  if (refs().pendingRef.current !== beforePending)
    fail(`${words(action)} changed pendingRef`);
  await flush();
  if ((inflightWrite()?.value ?? null) !== beforeFlight)
    fail(`${words(action)} started saveTraining`);
  if (diskText() !== beforeDisk)
    fail(`${words(action)} changed the stored snapshot`);
  assertInflightApproved();
  assertSimMatches();
  assertIdle();
}

export async function applyCommitSaved(label: string, run: () => void) {
  const beforePending = refs().pendingRef.current;
  run();
  observeWrite(beforePending);
  assertPendingSeal(label);
  await flush();
  assertInflightApproved();
  assertSimMatches();
  assertIdle();
}

export async function applyResetPeak() {
  const state = memory();
  const visit = visitOf(state);
  const log = pullLog(state);
  const movement = state.movements.find((item) => item.name === "高位下拉");
  if (!visit || !log || !movement)
    throw new HarnessError("resetPeak preconditions");
  const beforePending = refs().pendingRef.current;
  const baseline = beforePending ?? refs().savedStateRef.current;
  if (!baseline) throw new HarnessError("resetPeak without a baseline");
  const expected = resetPeakInState(baseline, {
    movementId: movement.id,
    now: NOW,
    visitId: visit.id,
    blockId: log.blockId,
  });
  loadedApi().resetPeak({
    movementId: movement.id,
    visitId: visit.id,
    blockId: log.blockId,
  });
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

export async function applySave() {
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
  const after = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterSave?: () => void;
  };
  after.__verifyTrainingSaveAfterSave?.();
}

export async function memorySave() {
  if (!latest) throw new HarnessError("save before load");
  await latest.save();
}

export function finishFlight(
  ok: boolean,
  flight: {
    value: string;
    resolve: () => void;
    reject: (error: Error) => void;
  },
) {
  if (ok) {
    setDisk(flight.value);
    if (slotSealFromSnapshot(flight.value) === seal) sealOnDisk = true;
    flight.resolve();
    return;
  }
  failsSinceSeal += 1;
  flight.reject(new Error("disk"));
}

export async function settle(ok: boolean) {
  const flight = inflightWrite();
  if (!flight) throw new HarnessError("no in-flight saveTraining");
  if (!sim.inflight || sim.inflight.text !== flight.value) {
    diverge("inflight-before-settle", sim.inflight?.text ?? null, flight.value);
  }
  if (!approved.has(flight.value))
    fail("saveTraining payload was never sealed");
  abandonInflight();
  finishFlight(ok, flight);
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

export async function applyOpen() {
  await applyCommitOnly("open", () => {
    const result = loadedApi().openVisit({
      dayId: upperDay.id,
      today: TODAY,
      now: NOW,
    });
    if (!result.ok)
      throw new HarnessError(`openVisit ${result.reason ?? "failed"}`);
  });
}

export async function applyChoose() {
  const state = memory();
  const visit = visitOf(state);
  const log = pullLog(state);
  const movement = state.movements.find((item) => item.name === "高位下拉");
  if (!visit || !log || !movement)
    throw new HarnessError("choose preconditions");
  await applyCommitOnly("choose", () => {
    loadedApi().chooseMovement({
      visitId: visit.id,
      blockId: log.blockId,
      movementId: movement.id,
    });
  });
}

export async function applyEdit(action: "edit40" | "edit60") {
  const state = memory();
  const visit = visitOf(state);
  const log = pullLog(state);
  if (!visit || !log) throw new HarnessError("edit without a visit");
  const edit = action === "edit40" ? EDIT_A : EDIT_B;
  await applyCommitOnly(action, () => {
    loadedApi().editSet({
      visitId: visit.id,
      blockId: log.blockId,
      index: 0,
      weight: edit.weight,
      reps: edit.reps,
    });
  });
}

export async function applyGym() {
  await applyCommitSaved("addGym", () => {
    const result = loadedApi().addGym({ name: "北館" });
    if (!result.ok)
      throw new HarnessError(`addGym ${result.reason ?? "failed"}`);
  });
}

export async function apply(action: Action) {
  if (action === "open") return applyOpen();
  if (action === "choose") return applyChoose();
  if (action === "edit40" || action === "edit60") return applyEdit(action);
  if (action === "reset") return applyResetPeak();
  if (action === "gym") return applyGym();
  if (action === "save" || action === "save-idle") return applySave();
  if (action === "io-ok") return settle(true);
  return settle(false);
}

const COUNT_KEY: Record<Action, keyof Counts> = {
  open: "open",
  choose: "choose",
  edit40: "edit40",
  edit60: "edit60",
  reset: "reset",
  gym: "gym",
  save: "save",
  "save-idle": "idleSave",
  "io-ok": "ioOk",
  "io-fail": "ioFail",
};

export function bump(counts: Counts, action: Action): Counts {
  const next = { ...counts };
  const key = COUNT_KEY[action];
  next[key] += 1;
  return next;
}

export function fingerprint(counts: Counts): string {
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

export function capture(): Snap {
  return {
    hooks: captureHooks(),
    disk: diskText(),
    seal,
    sealOnDisk,
    failsSinceSeal,
    approved: [...approved],
  };
}

export function restore(snap: Snap, bootSim: Sim) {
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

export async function replay(trace: Action[], snap: Snap, bootSim: Sim) {
  currentTrace = [];
  restore(snap, bootSim);
  for (const action of trace) {
    currentTrace = currentTrace.concat(action);
    await apply(action);
  }
}

export async function explore(
  trace: Action[],
  counts: Counts,
  snap: Snap,
  bootSim: Sim,
  seen: Map<string, number>,
) {
  nodes += 1;
  if (nodes > MAX_NODES)
    throw new HarnessError(`stopped after ${String(MAX_NODES)} states`);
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

export async function drainWrites() {
  const after = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterDrain?: () => void;
  };
  for (let turn = 0; turn < 8; turn += 1) {
    if (!inflightWrite()) {
      after.__verifyTrainingSaveAfterDrain?.();
      return;
    }
    await settle(true);
    requeueBusyWrite();
  }
  after.__verifyTrainingSaveAfterDrain?.();
  throw new HarnessError("write chain stayed busy");
}

function requeueBusyWrite() {
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveKeepInflight?: boolean;
  };
  if (!holder.__verifyTrainingSaveKeepInflight) return;
  const forced = globalThis as typeof globalThis & {
    __verifyTrainingSaveRequeueNullDisk?: boolean;
  };
  const text =
    (forced.__verifyTrainingSaveRequeueNullDisk ? null : diskText()) ?? "{}";
  void setItem("k", text);
  sim.queue.push({ id: 99, text });
  sim.phase = "io";
  sim.inflight = { id: 99, text };
  approved.add(text);
}

export async function bootAdopted() {
  await mountAndLoad();
  await applyCommitSaved("adoptPlan", () => {
    loadedApi().adoptPlan(plan);
  });
  if (!inflightWrite()) fail("adoptPlan did not call saveTraining");
  await settle(true);
  if (!latest?.clean)
    fail("adoptPlan left the screen dirty after saveTraining resolved");
  const after = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterBootAdopted?: () => void;
  };
  after.__verifyTrainingSaveAfterBootAdopted?.();
}

export function otherDay(days = plan.week.days) {
  const day = days.find((item) => item.label !== "上肢 A");
  if (!day) throw new HarnessError("example plan has no second day");
  return day;
}

export function diskHasUnsavedUpperEdit() {
  const disk = diskText();
  if (disk === null) return false;
  return disk.includes('"weight":"40"') || disk.includes('"weight":"60"');
}

export async function openDay(dayId: string, now: string) {
  await applyCommitOnly("open", () => {
    const result = loadedApi().openVisit({
      dayId,
      today: TODAY,
      now,
    });
    if (!result.ok)
      throw new HarnessError(`openVisit ${result.reason ?? "failed"}`);
  });
  const after = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterOpenDay?: () => void;
  };
  after.__verifyTrainingSaveAfterOpenDay?.();
}

export async function gapSecondDay() {
  currentTrace = [];
  await bootAdopted();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await openDay(otherDay().id, NOW);
  await applyCommitSaved("addGym", () => {
    const result = loadedApi().addGym({ name: "北館" });
    if (!result.ok)
      throw new HarnessError(`addGym ${result.reason ?? "failed"}`);
  });
  await drainWrites();
  if (diskHasUnsavedUpperEdit())
    fail("a second day let an unsaved visit reach disk");
  if (memory().visits.length < 2) fail("second day did not open a visit");
}

export async function gapSecondGym() {
  currentTrace = [];
  await bootAdopted();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await applyGym();
  await applyCommitSaved("addGym", () => {
    const result = loadedApi().addGym({ name: "南館" });
    if (!result.ok)
      throw new HarnessError(`addGym ${result.reason ?? "failed"}`);
  });
  await drainWrites();
  if (diskHasUnsavedUpperEdit())
    fail("a second gym let an unsaved visit reach disk");
  if (memory().gyms.length !== 2) fail("second gym was not added");
}

export async function gapThirdSave() {
  currentTrace = [];
  await bootAdopted();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await applySave();
  await drainWrites();
  await applyEdit("edit60");
  await applySave();
  await drainWrites();
  await applyCommitOnly("edit40", () => {
    const state = memory();
    const visit = visitOf(state);
    const log = pullLog(state);
    if (!visit || !log) throw new HarnessError("third save edit");
    loadedApi().editSet({
      visitId: visit.id,
      blockId: log.blockId,
      index: 0,
      weight: "50",
      reps: "6",
    });
  });
  await applySave();
  await drainWrites();
  const disk = diskText();
  if (disk === null || !disk.includes('"weight":"50"'))
    fail("the third save did not store the sealed slots");
}

export async function gapSetDraft() {
  currentTrace = [];
  await bootAdopted();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  const draft: ManualBoard = {
    dayCount: plan.week.dayCount,
    days: plan.week.days,
  };
  await applyCommitSaved("setDraft", () => {
    loadedApi().setDraft(draft);
  });
  await drainWrites();
  if (diskHasUnsavedUpperEdit())
    fail("setDraft wrote visit slots that save() has not sealed");
  if (memory().draft === null) fail("setDraft did not keep the draft");
}

export function rpManifest(input: unknown = defaultRpManifest()): RpManifest {
  const parsed = parseRpManifest(input);
  if (!parsed) throw new HarnessError("rp manifest");
  return parsed;
}

function defaultRpManifest() {
  return {
    format: 1,
    exercises: [
      {
        id: "press",
        name: "自訂平推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [],
        photos: [],
      },
    ],
    gyms: [],
    logs: [
      {
        rowId: 9,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
      },
    ],
  };
}

export async function applyImportRp() {
  const beforePending = refs().pendingRef.current;
  const result = loadedApi().importRp(rpManifest());
  if (!result) fail("importRp returned null");
  observeWrite(beforePending);
  const pending = refs().pendingRef.current;
  if (!pending) fail("importRp cleared pendingRef");
  if (slotSeal(pending).includes('"weight":"40"'))
    fail("importRp handed writeDisk visit slots that save() has not sealed");
  if (!pending.visits.some((visit) => visit.rpLogId === "9"))
    fail("storedVisits dropped the new visit that carries rpLogId");
  seal = slotSeal(pending);
  sealOnDisk = false;
  failsSinceSeal = 0;
  await flush();
  assertInflightApproved();
  assertSimMatches();
  assertIdle();
}

export async function gapImportRp() {
  currentTrace = [];
  await bootAdopted();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await applyImportRp();
  await drainWrites();
  const disk = diskText();
  if (disk === null) fail("importRp wrote nothing");
  if (diskHasUnsavedUpperEdit())
    fail("importRp wrote visit slots that save() has not sealed");
  if (!disk.includes('"rpLogId":"9"'))
    fail("importRp did not store the visit that carries rpLogId");
}

export async function gapSessionResume() {
  currentTrace = [];
  await bootAdopted();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await applySave();
  await drainWrites();
  const savedId = visitOf(memory())?.id;
  await openDay(upperDay.id, NOW);
  if (visitOf(memory())?.id !== savedId)
    fail("SESSION_WINDOW_MS resume opened a second visit");
  await applyEdit("edit60");
  await applyGym();
  await drainWrites();
  const disk = diskText();
  if (disk === null || disk.includes('"weight":"60"'))
    fail("SESSION_WINDOW_MS resume wrote an unsaved edit");
}

export async function gapBlankReuse() {
  currentTrace = [];
  await bootAdopted();
  await applyOpen();
  const first = visitOf(memory())?.id;
  await openDay(upperDay.id, NOW);
  if (memory().visits.length !== 1)
    fail("blank visit reuse created a second visit");
  if (visitOf(memory())?.id !== first)
    fail("blank visit reuse changed the visit id");
  await applyGym();
  await drainWrites();
  if (slotSealFromSnapshot(diskText() ?? "{}") !== "[]")
    fail("blank visit reuse stored an unsaved visit");
}

export async function gapCrashInFlight() {
  currentTrace = [];
  await bootAdopted();
  const sealed = diskText();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await applySave();
  if (!inflightWrite()) fail("save did not leave setItem in flight");
  abandonInflight();
  await remountFromDisk();
  if (diskText() !== sealed)
    fail("a crash while setItem was in flight changed the stored snapshot");
  if (slotSeal(memory()) !== "[]")
    fail("a crash while setItem was in flight restored unsaved visit slots");
}

export async function gapParseSnapshotRepair() {
  currentTrace = [];
  await bootAdopted();
  const disk = diskText();
  if (disk === null) fail("adoptPlan stored nothing");
  const raw = JSON.parse(disk) as { visits: unknown };
  raw.visits = "nope";
  setDisk(JSON.stringify(raw));
  await remountFromDisk();
  if (memory().visits.length !== 0)
    fail("parseSnapshot repair kept a non-list visit table");
  if (memory().plan === null)
    fail("parseSnapshot repair dropped the stored plan");
}

export async function runNamedGaps() {
  await gapSecondDay();
  await gapSecondGym();
  await gapThirdSave();
  await gapSetDraft();
  await gapImportRp();
  await gapSessionResume();
  await gapBlankReuse();
  await gapCrashInFlight();
  await gapParseSnapshotRepair();
}

export function installMocks() {
  const scripts = new URL("./", import.meta.url);
  const mocks: Record<string, string> = {
    react: new URL("react-mock.mjs", scripts).href,
    "react/jsx-runtime": new URL("react-mock.mjs", scripts).href,
    "react/jsx-dev-runtime": new URL("react-mock.mjs", scripts).href,
    "react-native": new URL("react-native-mock.mjs", scripts).href,
    "@react-native-async-storage/async-storage": new URL(
      "storage-mock.mjs",
      scripts,
    ).href,
  };
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const mock = mocks[specifier];
      if (mock) return { url: mock, shortCircuit: true };
      return nextResolve(specifier, context);
    },
  });
}

export async function loadTrainingApi() {
  const training = await import("../../../../src/state/training.tsx");
  TrainingProvider =
    training.TrainingProvider as unknown as typeof TrainingProvider;
  useTraining = training.useTraining as unknown as typeof useTraining;
}

export function checkerState() {
  return {
    get latest() {
      return latest;
    },
    set latest(value: TrainingApi | null) {
      latest = value;
    },
    get seal() {
      return seal;
    },
    set seal(value: string) {
      seal = value;
    },
    get sealOnDisk() {
      return sealOnDisk;
    },
    set sealOnDisk(value: boolean) {
      sealOnDisk = value;
    },
    get failsSinceSeal() {
      return failsSinceSeal;
    },
    set failsSinceSeal(value: number) {
      failsSinceSeal = value;
    },
    get approved() {
      return approved;
    },
    set approved(value: Set<string>) {
      approved = value;
    },
    get initialText() {
      return initialText;
    },
    set initialText(value: string) {
      initialText = value;
    },
    get sim() {
      return sim;
    },
    set sim(value: Sim) {
      sim = value;
    },
    get currentTrace() {
      return currentTrace;
    },
    set currentTrace(value: Action[]) {
      currentTrace = value;
    },
    get nodes() {
      return nodes;
    },
    set nodes(value: number) {
      nodes = value;
    },
  };
}

export function snapshotBootSim(): Sim {
  return {
    queue: sim.queue.map((item) => ({ ...item })),
    phase: sim.phase,
    inflight: sim.inflight ? { ...sim.inflight } : null,
    pendingId: sim.pendingId,
    savedRef: sim.savedRef,
    savedStateId: sim.savedStateId,
  };
}

function throwOther(value: unknown): never {
  throw value;
}

export async function main() {
  const probe = process.env["VERIFY_TRAINING_SAVE_PROBE"];
  if (probe === "finding") fail("probe finding");
  if (probe === "harness") throw new HarnessError("probe harness");
  if (probe === "other") throwOther("probe other");
  if (probe === "nostack") {
    const error = new Error("probe nostack");
    Object.defineProperty(error, "stack", { value: undefined });
    throw error;
  }
  installClock();
  installMocks();
  await loadTrainingApi();
  await bootAdopted();
  const bootHooks = capture();
  const bootSim = snapshotBootSim();
  currentTrace = [];
  await explore([], zeroCounts(), bootHooks, bootSim, new Map());
  await runNamedGaps();
  process.stdout.write(
    [
      "pass",
      "property: saveTraining never stores visit slots that save() has not sealed, resetPeak writes the sealed baseline, and a sealed save is the disk copy once the write chain is idle",
      `states: ${String(nodes)}`,
      `pruned: ${String(pruned)}`,
      `depth: ${String(MAX_DEPTH)}`,
      "alphabet: openVisit, chooseMovement, editSet, resetPeak, addGym, save, saveTraining resolve, saveTraining reject",
      "gaps: importRp, setDraft, second day, second gym, third save, crash during setItem, SESSION_WINDOW_MS resume, parseSnapshot repair",
      "",
    ].join("\n"),
  );
}

const invoked =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main().catch((error: unknown) => {
    if (error instanceof Finding) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    const message =
      error instanceof Error ? (error.stack ?? error.message) : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = 2;
  });
}
