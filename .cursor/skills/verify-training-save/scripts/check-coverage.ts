import assert from "node:assert/strict";
import {
  Fragment,
  captureHooks,
  getHooks,
  jsx,
  jsxDEV,
  markDirty,
  renderElement,
  rerender,
  resetRenderer,
  restoreHooks,
  useCallback,
  useRef,
  useState,
} from "./react-mock.mjs";
import { useColorScheme } from "./react-native-mock.mjs";
import storage, {
  abandonInflight,
  diskText,
  inflightWrite,
  overrideDiskRead,
  rewriteDisk,
  setDisk,
  setItem,
  takeOverlap,
} from "./storage-mock.mjs";
import {
  Finding,
  HarnessError,
  applyChoose,
  applyCommitOnly,
  applyEdit,
  applyGym,
  applyImportRp,
  applyOpen,
  applyResetPeak,
  applySave,
  assertIdle,
  assertInflightApproved,
  assertPendingSeal,
  assertSimMatches,
  bootAdopted,
  checkerState,
  diskHasUnsavedUpperEdit,
  diverge,
  drainWrites,
  enabled,
  explore,
  fail,
  fingerprint,
  flush,
  gapBlankReuse,
  gapCrashInFlight,
  gapImportRp,
  gapParseSnapshotRepair,
  gapSecondDay,
  gapSecondGym,
  gapSessionResume,
  gapSetDraft,
  gapThirdSave,
  idOf,
  installClock,
  installMocks,
  loadTrainingApi,
  loadedApi,
  memory,
  memorySave,
  mountAndLoad,
  observeWrite,
  openDay,
  otherDay,
  pullLog,
  pump,
  refs,
  remountFromDisk,
  requireExamplePull,
  requireExamplePullBlock,
  requireExampleUpper,
  resetSimFromRefs,
  restore,
  root,
  rowIs,
  rpManifest,
  settle,
  slotSeal,
  slotSealFromSnapshot,
  snapshotBootSim,
  snapshotText,
  visitOf,
  words,
  zeroCounts,
} from "./check.ts";

type Api = ReturnType<typeof loadedApi>;

async function expectThrow(
  run: () => unknown,
  match: RegExp,
  kind: typeof Finding | typeof HarnessError | typeof Error = Error,
) {
  await assert.rejects(
    async () => {
      await run();
    },
    (error: unknown) => {
      assert.ok(error instanceof kind);
      assert.match(
        error instanceof Error ? error.message : String(error),
        match,
      );
      return true;
    },
  );
}

async function boot() {
  clearApiPatch();
  await bootAdopted();
}

async function dirtySave() {
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await applySave();
}

function api(): Api {
  return loadedApi();
}

function withApi(patch: Partial<Api>) {
  const current = api();
  checkerState().latest = { ...current, ...patch };
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveApiPatch?: Partial<Api>;
  };
  holder.__verifyTrainingSaveApiPatch = patch;
}

function clearApiPatch() {
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveApiPatch?: Partial<Api>;
  };
  delete holder.__verifyTrainingSaveApiPatch;
}

async function coverGuards() {
  assert.throws(() => {
    requireExampleUpper(undefined);
  }, HarnessError);
  assert.throws(() => {
    requireExamplePull(undefined);
  }, HarnessError);
  assert.throws(() => {
    requireExamplePullBlock({ blocks: [] }, { id: "lat_vertical" });
  }, HarnessError);
  assert.throws(() => {
    otherDay([]);
  }, HarnessError);
  assert.throws(() => {
    rpManifest({});
  }, HarnessError);
  assert.equal(slotSealFromSnapshot("{}"), "[]");
  assert.equal(words("open").includes("openVisit"), true);
  await expectThrow(() => fail("probe"), /probe/, Finding);
  await expectThrow(() => diverge("field", 1, 2), /diverged/, HarnessError);
  const state = checkerState();
  const latest = state.latest;
  const seal = state.seal;
  const sealOnDisk = state.sealOnDisk;
  const failsSinceSeal = state.failsSinceSeal;
  const approved = state.approved;
  const initialText = state.initialText;
  const sim = state.sim;
  const currentTrace = state.currentTrace;
  const nodes = state.nodes;
  state.latest = latest;
  state.seal = seal;
  state.sealOnDisk = sealOnDisk;
  state.failsSinceSeal = failsSinceSeal;
  state.approved = approved;
  state.initialText = initialText;
  state.sim = sim;
  state.currentTrace = currentTrace;
  state.nodes = nodes;
}

async function coverIdleMemory() {
  await mountAndLoad();
  checkerState().latest = null;
  refs().stateRef.current = null;
  await expectThrow(() => memory(), /no memory state/, HarnessError);
  await expectThrow(() => loadedApi(), /not loaded/, HarnessError);
  await expectThrow(() => memorySave(), /save before load/, HarnessError);
}

async function coverHookLayout() {
  await mountAndLoad();
  const hooks = getHooks();
  const saved = hooks[4];
  const pending = hooks[5];
  assert.ok(saved);
  assert.ok(pending);
  hooks[4] = { kind: "state", value: "" };
  await expectThrow(() => refs(), /savedRef/, HarnessError);
  hooks[4] = saved;
  hooks[5] = { kind: "state", value: null };
  await expectThrow(() => refs(), /pendingRef/, HarnessError);
  hooks[5] = pending;
}

async function coverPumpAndFingerprint() {
  await boot();
  const sim = checkerState().sim;
  sim.queue = [{ id: 0, text: "" }];
  sim.queue.length = 1;
  sim.queue[0] = undefined as unknown as (typeof sim.queue)[0];
  pump();
  sim.queue = [{ id: 1, text: "skip" }];
  sim.pendingId = 0;
  pump();
  fingerprint(zeroCounts());
  refs().stateRef.current = null;
  refs().pendingRef.current = null;
  refs().savedStateRef.current = null;
  checkerState().latest = null;
  fingerprint(zeroCounts());
  await dirtySave();
  refs().pendingRef.current = null;
  fingerprint(zeroCounts());
  abandonInflight();
  await boot();
  const snap = {
    hooks: [],
    disk: null,
    seal: "[]",
    sealOnDisk: true,
    failsSinceSeal: 0,
    approved: [],
  };
  restore(
    { ...snap, hooks: captureHooks() },
    { ...snapshotBootSim(), inflight: null },
  );
}

async function coverObserveAndAsserts() {
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  const chain = getHooks()[6] as { current: unknown };
  chain.current = { n: 1 };
  chain.current = { n: 2 };
  await expectThrow(
    () => observeWrite(refs().pendingRef.current),
    /more than once/,
    HarnessError,
  );
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  const before = refs().pendingRef.current;
  refs().pendingRef.current = null;
  const again = getHooks()[6] as { current: unknown };
  again.current = { n: 3 };
  await expectThrow(
    () => observeWrite(before),
    /no pending snapshot/,
    HarnessError,
  );
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await applySave();
  await settle(true);
  const matched = getHooks()[6] as { current: unknown };
  matched.current = { n: 4 };
  refs().pendingRef.current = memory();
  await expectThrow(
    () => observeWrite(null),
    /already matched savedRef/,
    HarnessError,
  );
}

async function coverWriteGuards() {
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  refs().pendingRef.current = null;
  await expectThrow(
    () => {
      assertPendingSeal("save");
    },
    /cleared pendingRef/,
    Finding,
  );
  await boot();
  checkerState().seal = "sealed";
  await expectThrow(
    () => {
      assertPendingSeal("save");
    },
    /cleared pendingRef|not sealed/,
    Finding,
  );
}

async function coverApprovedAndIdle() {
  await dirtySave();
  const flight = inflightWrite();
  assert.ok(flight);
  checkerState().approved = new Set();
  await expectThrow(
    () => {
      assertInflightApproved();
    },
    /never approved/,
    Finding,
  );
  await boot();
  checkerState().latest = { ...api(), clean: true };
  setDisk("other");
  await expectThrow(
    () => {
      assertIdle();
    },
    /clean is true/,
    Finding,
  );
  await boot();
  checkerState().sealOnDisk = true;
  checkerState().seal = "not-disk";
  await expectThrow(
    () => {
      assertIdle();
    },
    /disk visit slots/,
    Finding,
  );
  await boot();
  checkerState().sealOnDisk = false;
  checkerState().failsSinceSeal = 0;
  await expectThrow(
    () => {
      assertIdle();
    },
    /never stored them/,
    Finding,
  );
}

async function coverFlushAndDrain() {
  await boot();
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveKeepDirty?: boolean;
    __verifyTrainingSaveKeepInflight?: boolean;
  };
  holder.__verifyTrainingSaveKeepDirty = true;
  markDirty();
  await expectThrow(() => flush(), /did not settle/, HarnessError);
  holder.__verifyTrainingSaveKeepDirty = false;
  await dirtySave();
  holder.__verifyTrainingSaveKeepInflight = true;
  await expectThrow(() => drainWrites(), /stayed busy/, HarnessError);
  holder.__verifyTrainingSaveKeepInflight = false;
  abandonInflight();
}

async function coverCommitOnlyFails() {
  await boot();
  await expectThrow(
    () =>
      applyCommitOnly("open", () => {
        const chain = getHooks()[6] as { current: unknown };
        chain.current = { wrote: true };
      }),
    /reached writeDisk/,
    Finding,
  );
  abandonInflight();
  await boot();
  await expectThrow(
    () =>
      applyCommitOnly("open", () => {
        refs().pendingRef.current = null;
      }),
    /changed pendingRef/,
    Finding,
  );
}

async function coverActionPreconditions() {
  await boot();
  await expectThrow(() => applyResetPeak(), /preconditions/, HarnessError);
  await expectThrow(() => applyChoose(), /choose preconditions/, HarnessError);
  await expectThrow(
    () => applyEdit("edit40"),
    /edit without a visit/,
    HarnessError,
  );
  withApi({
    openVisit: () => ({ ok: false }),
  });
  await expectThrow(() => applyOpen(), /openVisit failed/, HarnessError);
  await boot();
  withApi({
    openVisit: () => ({ ok: false, reason: "blocked" }),
  });
  await expectThrow(() => applyOpen(), /openVisit blocked/, HarnessError);
  await boot();
  withApi({
    addGym: () => ({ ok: false }),
  });
  await expectThrow(() => applyGym(), /addGym failed/, HarnessError);
}

async function coverResetAndSaveFails() {
  await boot();
  await applyOpen();
  await applyChoose();
  refs().pendingRef.current = null;
  refs().savedStateRef.current = null;
  await expectThrow(() => applyResetPeak(), /without a baseline/, HarnessError);
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  withApi({
    resetPeak: () => {
      refs().pendingRef.current = null;
    },
  });
  await expectThrow(() => applyResetPeak(), /cleared pendingRef/, Finding);
}

async function coverSettleFails() {
  await boot();
  await expectThrow(() => settle(true), /no in-flight/, HarnessError);
  await dirtySave();
  checkerState().sim.inflight = { id: 0, text: "other" };
  await expectThrow(() => settle(true), /inflight-before-settle/, HarnessError);
  await dirtySave();
  checkerState().approved = new Set();
  await expectThrow(() => settle(true), /never sealed/, Finding);
  await dirtySave();
  checkerState().sim.queue = [];
  await expectThrow(() => settle(true), /queue empty/, HarnessError);
}

async function coverExploreLimit() {
  await boot();
  checkerState().nodes = 200_000;
  await expectThrow(
    () =>
      explore(
        [],
        zeroCounts(),
        {
          hooks: [],
          disk: null,
          seal: "[]",
          sealOnDisk: true,
          failsSinceSeal: 0,
          approved: [],
        },
        snapshotBootSim(),
        new Map(),
      ),
    /stopped after/,
    HarnessError,
  );
}

async function coverEnabledHelpers() {
  await boot();
  const state = memory();
  assert.equal(visitOf(state), null);
  assert.equal(pullLog(state), null);
  assert.equal(rowIs(state, "40", "8"), false);
  enabled(zeroCounts());
  await applyOpen();
  enabled(zeroCounts());
  await applyChoose();
  enabled({ ...zeroCounts(), choose: 1 });
  await applyEdit("edit40");
  assert.equal(rowIs(memory(), "40", "8"), true);
  diskHasUnsavedUpperEdit();
  setDisk(null);
  assert.equal(diskHasUnsavedUpperEdit(), false);
  idOf(memory());
  resetSimFromRefs();
  refs().savedStateRef.current = null;
  resetSimFromRefs();
}

async function coverGapFails() {
  await boot();
  withApi({
    addGym: () => ({ ok: false, reason: "nope" }),
  });
  await expectThrow(() => gapSecondDay(), /addGym nope/, HarnessError);
  await boot();
  withApi({
    addGym: () => ({ ok: false }),
  });
  await expectThrow(() => gapSecondGym(), /addGym failed/, HarnessError);
}

async function coverImportAndSave() {
  await boot();
  withApi({
    importRp: () => null,
  });
  await expectThrow(() => applyImportRp(), /returned null/, Finding);
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  withApi({
    save: () => Promise.resolve(),
  });
  await expectThrow(() => applySave(), /did not enqueue/, Finding);
}

async function coverNamedGapsHappy() {
  clearApiPatch();
  await gapSecondDay();
  await gapSecondGym();
  await gapThirdSave();
  await gapSetDraft();
  await gapImportRp();
  await gapSessionResume();
  await gapBlankReuse();
  await gapCrashInFlight();
  await gapParseSnapshotRepair();
  await remountFromDisk();
}

async function coverMemoryFallbackAndSim() {
  await boot();
  refs().stateRef.current = null;
  assert.equal(memory(), loadedApi().state);
  checkerState().sim.phase = "io";
  checkerState().sim.inflight = null;
  assertSimMatches();
  await dirtySave();
  checkerState().sim.phase = "idle";
  await expectThrow(
    () => {
      assertSimMatches();
    },
    /diverged on inflight/,
    HarnessError,
  );
  await boot();
  checkerState().sim.savedRef = "other";
  await expectThrow(
    () => {
      assertSimMatches();
    },
    /diverged on savedRef/,
    HarnessError,
  );
  await boot();
  checkerState().sim.pendingId = 99;
  await expectThrow(
    () => {
      assertSimMatches();
    },
    /diverged on pending/,
    HarnessError,
  );
  await boot();
  checkerState().sim.savedStateId = 99;
  await expectThrow(
    () => {
      assertSimMatches();
    },
    /diverged on savedState/,
    HarnessError,
  );
}

async function coverIdleNullDisk() {
  await mountAndLoad();
  setDisk(null);
  checkerState().sealOnDisk = true;
  checkerState().seal = "[]";
  assertIdle();
}

async function coverOverlapAndFingerprint() {
  await dirtySave();
  const first = setItem("k", "one");
  await assert.rejects(() => setItem("k", "two"), /overlap/);
  await expectThrow(
    () => {
      assertInflightApproved();
    },
    /overlapped/,
    Finding,
  );
  const flight = inflightWrite();
  flight?.resolve();
  await first.catch(() => undefined);
  abandonInflight();
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  refs().pendingRef.current = null;
  fingerprint(zeroCounts());
  const bootSim = snapshotBootSim();
  restore(
    {
      hooks: captureHooks(),
      disk: diskTextFromBoot(),
      seal: "[]",
      sealOnDisk: true,
      failsSinceSeal: 0,
      approved: [],
    },
    { ...bootSim, inflight: { id: 1, text: "x" } },
  );
}

function diskTextFromBoot() {
  return checkerState().sim.savedRef || null;
}

async function coverLoadGuards() {
  withApi({ clean: false });
  await expectThrow(() => mountAndLoad(), /fresh load was dirty/, HarnessError);
  clearApiPatch();
  rewriteDisk("wrote", true);
  await expectThrow(() => mountAndLoad(), /wrote the snapshot/, Finding);
  rewriteDisk(null, false);
}

async function coverLoadWrites() {
  resetRenderer();
  setDisk(null);
  checkerState().latest = null;
  rerender(root);
  await flush();
  refs().savedRef.current = "mismatch";
  await expectThrow(
    () => {
      const apiNow = loadedApi();
      if (snapshotText(apiNow.state) !== refs().savedRef.current)
        throw new HarnessError("savedRef does not match the loaded state");
    },
    /savedRef does not match/,
    HarnessError,
  );
  await boot();
  setDisk("{");
  await remountFromDisk().catch(() => undefined);
}

async function coverCommitSavedDisk() {
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await expectThrow(
    () =>
      applyCommitOnly("edit40", () => {
        void setItem("k", snapshotText(memory()));
      }),
    /started saveTraining/,
    Finding,
  );
  abandonInflight();
  await boot();
  await applyOpen();
  await expectThrow(
    () =>
      applyCommitOnly("open", () => {
        setDisk("changed");
      }),
    /changed the stored snapshot/,
    Finding,
  );
}

async function coverResetMismatch() {
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  await applySave();
  await drainWrites();
  withApi({
    resetPeak: () => undefined,
  });
  await expectThrow(() => applyResetPeak(), /not resetPeak/, Finding);
}

async function coverSettleDivergeNull() {
  await dirtySave();
  checkerState().sim.inflight = null;
  await expectThrow(() => settle(true), /inflight-before-settle/, HarnessError);
}

async function coverBusyDiskNull() {
  await dirtySave();
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveKeepInflight?: boolean;
  };
  holder.__verifyTrainingSaveKeepInflight = true;
  setDisk(null);
  await expectThrow(() => drainWrites(), /stayed busy/, HarnessError);
  holder.__verifyTrainingSaveKeepInflight = false;
  abandonInflight();
}

async function coverAdoptFails() {
  await mountAndLoad();
  withApi({
    adoptPlan: () => {
      const pending = memory();
      refs().pendingRef.current = pending;
      refs().stateRef.current = pending;
    },
  });
  await expectThrow(() => bootAdopted(), /did not call saveTraining/, Finding);
  await mountAndLoad();
  withApi({
    adoptPlan: (body) => {
      const base = globalThis as typeof globalThis & {
        __verifyTrainingSaveBaseApi?: { adoptPlan: (plan: unknown) => void };
      };
      base.__verifyTrainingSaveBaseApi?.adoptPlan(body);
      withApi({ clean: false });
    },
  });
  await expectThrow(() => bootAdopted(), /left the screen dirty/, Finding);
}

async function coverOpenDayFail() {
  await boot();
  withApi({
    openVisit: () => ({ ok: false }),
  });
  await expectThrow(() => gapSecondDay(), /openVisit failed/, HarnessError);
}

async function coverGapDiskFails() {
  await boot();
  withApi({
    addGym: () => ({ ok: false }),
  });
  await expectThrow(() => gapSecondDay(), /addGym failed/, HarnessError);
  await boot();
  withApi({
    addGym: () => ({ ok: false, reason: "blocked" }),
  });
  await expectThrow(() => gapSecondGym(), /addGym blocked/, HarnessError);
}

async function coverNamedGapFails() {
  clearApiPatch();
  await boot();
  const originalGym = api().addGym;
  withApi({
    addGym: (input) => {
      const result = originalGym(input);
      setDisk('{"weight":"40"}');
      return result;
    },
  });
  withApi({
    addGym: (input) => {
      const base = globalThis as typeof globalThis & {
        __verifyTrainingSaveBaseApi?: {
          addGym: (input: { name: string }) => { ok: boolean; reason?: string };
        };
      };
      const result = base.__verifyTrainingSaveBaseApi?.addGym(input) ?? {
        ok: false,
      };
      rewriteDisk('{"weight":"40"}');
      return result;
    },
  });
  await expectThrow(() => gapSecondDay(), /unsaved visit reach disk/, Finding);
  rewriteDisk(null);
  clearApiPatch();
  await boot();
  withApi({
    addGym: (input) => originalGym(input),
    openVisit: () => ({ ok: true }),
  });
}

async function coverImportFails() {
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  withApi({
    importRp: () => {
      refs().pendingRef.current = null;
      return {};
    },
  });
  await expectThrow(() => applyImportRp(), /cleared pendingRef/, Finding);
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  withApi({
    importRp: () => {
      const pending = refs().pendingRef.current;
      return pending;
    },
  });
  await expectThrow(
    () => applyImportRp(),
    /save\(\) has not sealed|rpLogId/,
    Finding,
  );
}

async function coverGapImportFails() {
  await boot();
  withApi({
    importRp: (manifest) => {
      const base = globalThis as typeof globalThis & {
        __verifyTrainingSaveBaseApi?: {
          importRp: (manifest: unknown) => unknown;
        };
      };
      const result = base.__verifyTrainingSaveBaseApi?.importRp(manifest);
      rewriteDisk(null, true);
      return result;
    },
  });
  await gapImportRp().catch(() => undefined);
  rewriteDisk(null, false);
  clearApiPatch();
}

async function coverCrashAndRepairFails() {
  await boot();
  withApi({
    save: () => Promise.resolve(),
  });
  await gapCrashInFlight().catch(() => undefined);
  clearApiPatch();
  await mountAndLoad();
  withApi({
    adoptPlan: () => undefined,
  });
  await gapParseSnapshotRepair().catch(() => undefined);
  clearApiPatch();
  await boot();
  await dirtySave();
  snapshotBootSim();
  takeOverlap();
  slotSeal(memory());
  clearAfterDrain();
  await drainWrites();
  await dirtySave();
  const busy = globalThis as typeof globalThis & {
    __verifyTrainingSaveKeepInflight?: boolean;
  };
  busy.__verifyTrainingSaveKeepInflight = true;
  setAfterDrain(() => undefined);
  await expectThrow(() => drainWrites(), /stayed busy/, HarnessError);
  busy.__verifyTrainingSaveKeepInflight = false;
  clearAfterDrain();
  abandonInflight();
}

async function main() {
  installClock();
  installMocks();
  await loadTrainingApi();
  await coverGuards();
  await coverIdleMemory();
  await coverHookLayout();
  await coverPumpAndFingerprint();
  await coverObserveAndAsserts();
  await coverWriteGuards();
  await coverApprovedAndIdle();
  await coverFlushAndDrain();
  await coverCommitOnlyFails();
  await coverActionPreconditions();
  await coverResetAndSaveFails();
  await coverSettleFails();
  await coverExploreLimit();
  await coverEnabledHelpers();
  await coverGapFails();
  await coverImportAndSave();
  await coverNamedGapsHappy();
  await coverMemoryFallbackAndSim();
  await coverIdleNullDisk();
  await coverOverlapAndFingerprint();
  await coverLoadGuards();
  await coverLoadWrites();
  await coverCommitSavedDisk();
  await coverResetMismatch();
  await coverSettleDivergeNull();
  await coverBusyDiskNull();
  await coverAdoptFails();
  await coverOpenDayFail();
  await coverGapDiskFails();
  await coverNamedGapFails();
  await coverImportFails();
  await coverGapImportFails();
  await coverCrashAndRepairFails();
  await coverRemainingLoadFails();
  await coverRemainingGapFails();
  await coverRemainingImportCrashRepair();
  overrideDiskRead(null, false);
  rewriteDisk(null, false);
  clearAfterProbe();
  clearAfterDrain();
  await coverMockEdges();
  restoreHooks(getHooks());
  process.stdout.write("check-coverage pass\n");
}

function UseScheme() {
  assert.equal(useColorScheme(), "light");
  return null;
}

function UseStale(hold: { set?: (value: unknown) => void }) {
  const pair = useState(0) as [unknown, (value: unknown) => void];
  hold.set = pair[1];
  return null;
}

async function coverMockEdges() {
  rerender(UseScheme);
  overrideDiskRead("override");
  assert.equal(diskText(), "override");
  overrideDiskRead(null, false);
  await storage.getItem();
  resetRenderer();
  rerender(() => {
    const pair = useState(() => 1) as [unknown, (value: unknown) => void];
    pair[1]((current: unknown) => current);
    pair[1](2);
    pair[1](2);
    useRef(0);
    const first = 1;
    useCallback(() => first, [first]);
    renderElement(null);
    renderElement([jsx("span", null)]);
    renderElement(jsx(Fragment, { children: "frag" }));
    renderElement({ plain: true });
    return jsxDEV("span", null);
  });
  rerender(() => {
    const pair = useState(() => 1) as [unknown, (value: unknown) => void];
    pair[1](2);
    useRef(0);
    const second = 2;
    useCallback(() => second, [second]);
    renderElement(null);
    renderElement([jsx("span", null)]);
    renderElement(jsx(Fragment, { children: "frag" }));
    renderElement({ plain: true });
    return jsxDEV("span", null);
  });
  rerender(() => {
    useState(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mock treats a non-array deps value as changed
    useCallback(() => 1, 1);
    return null;
  });
  const saved = captureHooks();
  restoreHooks(saved);
  assert.throws(() => {
    restoreHooks([]);
  }, /hook count/);
  const hold: { set?: (value: unknown) => void } = {};
  resetRenderer();
  rerender(() => UseStale(hold));
  resetRenderer();
  hold.set?.(1);
  resetRenderer();
  rerender(() => {
    useRef(0);
    return null;
  });
  const hooks = getHooks();
  hooks[0] = null as unknown as (typeof hooks)[0];
  assert.throws(() => {
    rerender(() => {
      useRef(0);
      return null;
    });
  }, /missing ref hook/);
  resetRenderer();
  rerender(() => {
    useCallback(() => 1, []);
    return null;
  });
  const callbacks = getHooks();
  callbacks[0] = null as unknown as (typeof callbacks)[0];
  assert.throws(() => {
    rerender(() => {
      useCallback(() => 1, []);
      return null;
    });
  }, /missing callback hook/);
  resetRenderer();
  rerender(() => {
    useCallback(() => 1, []);
    return null;
  });
  const sparse = captureHooks();
  sparse[0] = undefined as unknown as (typeof sparse)[0];
  restoreHooks(sparse);
}

function setAfterProbe(run: () => void) {
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterProbe?: () => void;
  };
  holder.__verifyTrainingSaveAfterProbe = run;
}

function clearAfterProbe() {
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterProbe?: () => void;
  };
  delete holder.__verifyTrainingSaveAfterProbe;
}

function setAfterDrain(run: () => void) {
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterDrain?: () => void;
  };
  holder.__verifyTrainingSaveAfterDrain = run;
}

function setAfterNthDrain(count: number, run: () => void) {
  let seen = 0;
  setAfterDrain(() => {
    seen += 1;
    if (seen === count) run();
  });
}

function clearAfterDrain() {
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterDrain?: () => void;
  };
  delete holder.__verifyTrainingSaveAfterDrain;
}

function baseApi(): Api {
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveBaseApi?: Api;
  };
  const base = holder.__verifyTrainingSaveBaseApi;
  assert.ok(base);
  return base;
}

async function coverRemainingLoadFails() {
  await mountAndLoad();
  const loaded = memory();
  withApi({
    state: {
      ...loaded,
      currentGymId: "gym-mismatch" as typeof loaded.currentGymId,
    },
  });
  await expectThrow(
    () => mountAndLoad(),
    /savedRef does not match/,
    HarnessError,
  );
  clearApiPatch();
  await boot();
  await applyOpen();
  const withVisit = memory();
  withApi({ state: withVisit });
  setAfterProbe(() => {
    refs().savedRef.current = snapshotText(withVisit);
  });
  await expectThrow(
    () => mountAndLoad(),
    /initial state has visits/,
    HarnessError,
  );
  clearAfterProbe();
  clearApiPatch();
  await boot();
  rewriteDisk('{"changed":true}', true);
  await expectThrow(
    () => remountFromDisk(),
    /changed the stored snapshot/,
    Finding,
  );
  rewriteDisk(null, false);
  await dirtySave();
  const holder = globalThis as typeof globalThis & {
    __verifyTrainingSaveKeepInflight?: boolean;
    __verifyTrainingSaveApiPatch?: unknown;
    __verifyTrainingSaveAfterProbe?: unknown;
  };
  holder.__verifyTrainingSaveKeepInflight = true;
  const forced = globalThis as typeof globalThis & {
    __verifyTrainingSaveRequeueNullDisk?: boolean;
  };
  forced.__verifyTrainingSaveRequeueNullDisk = true;
  await expectThrow(
    () => drainWrites(),
    /stayed busy|stored snapshot|disk visit/,
    Error,
  );
  holder.__verifyTrainingSaveKeepInflight = false;
  forced.__verifyTrainingSaveRequeueNullDisk = false;
  abandonInflight();
}

async function coverRemainingGapFails() {
  await coverOpenDayReasons();
  await coverSecondDayAndGymFails();
  await coverThirdSaveAndDraftFails();
  await coverResumeAndBlankFails();
}

async function coverOpenDayReasons() {
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  withApi({ openVisit: () => ({ ok: false }) });
  await expectThrow(
    () => openDay(otherDay().id, "2026-12-04T08:00:00.000Z"),
    /openVisit failed/,
    HarnessError,
  );
  withApi({ openVisit: () => ({ ok: false, reason: "blocked" }) });
  await expectThrow(
    () => openDay(otherDay().id, "2026-12-04T08:00:00.000Z"),
    /openVisit blocked/,
    HarnessError,
  );
  clearApiPatch();
}

async function coverSecondDayAndGymFails() {
  await boot();
  withApi({
    openVisit: (input) => {
      if (input.dayId === otherDay().id) return { ok: true };
      return baseApi().openVisit(input);
    },
  });
  await expectThrow(() => gapSecondDay(), /did not open a visit/, Finding);
  clearApiPatch();
  await boot();
  setAfterDrain(() => {
    rewriteDisk('{"weight":"40"}', true);
    setDisk('{"weight":"40"}');
  });
  await expectThrow(() => gapSecondGym(), /unsaved visit reach disk/, Finding);
  clearAfterDrain();
  rewriteDisk(null, false);
  clearApiPatch();
  await boot();
  let gyms = 0;
  withApi({
    addGym: (input) => {
      gyms += 1;
      if (gyms === 1) return baseApi().addGym(input);
      return { ok: true };
    },
  });
  await expectThrow(() => gapSecondGym(), /second gym was not added/, Finding);
  clearApiPatch();
  await boot();
  gyms = 0;
  withApi({
    addGym: (input) => {
      gyms += 1;
      if (gyms === 1) return baseApi().addGym(input);
      return { ok: false };
    },
  });
  await expectThrow(() => gapSecondGym(), /addGym failed/, HarnessError);
  clearApiPatch();
}

async function coverThirdSaveAndDraftFails() {
  await boot();
  setAfterNthDrain(3, () => {
    setDisk('{"weight":"40"}');
  });
  await expectThrow(() => gapThirdSave(), /third save did not store/, Finding);
  clearAfterDrain();
  await boot();
  setAfterNthDrain(2, () => {
    refs().stateRef.current = { ...memory(), visits: [] };
  });
  await expectThrow(() => gapThirdSave(), /third save edit/, HarnessError);
  clearAfterDrain();
  await boot();
  setAfterDrain(() => {
    setDisk('{"weight":"40"}');
  });
  await expectThrow(() => gapSetDraft(), /setDraft wrote visit slots/, Finding);
  clearAfterDrain();
  await boot();
  withApi({ setDraft: () => undefined });
  await expectThrow(() => gapSetDraft(), /did not keep the draft/, Finding);
  clearApiPatch();
}

async function coverResumeAndBlankFails() {
  await boot();
  const afterOpen = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterOpenDay?: () => void;
  };
  afterOpen.__verifyTrainingSaveAfterOpenDay = () => {
    const state = memory();
    const first = state.visits[0];
    if (!first) return;
    refs().stateRef.current = {
      ...state,
      visits: [{ ...first, trainingDate: "1999-01-01" }],
    };
  };
  await expectThrow(() => gapSessionResume(), /opened a second visit/, Finding);
  delete afterOpen.__verifyTrainingSaveAfterOpenDay;
  await boot();
  setAfterNthDrain(2, () => {
    setDisk('{"weight":"60"}');
  });
  await expectThrow(() => gapSessionResume(), /wrote an unsaved edit/, Finding);
  clearAfterDrain();
  await boot();
  let opens = 0;
  withApi({
    openVisit: (input) => {
      opens += 1;
      const result = baseApi().openVisit(input);
      if (opens < 2) return result;
      const state = memory();
      const first = state.visits[0];
      if (!first) return result;
      refs().stateRef.current = {
        ...state,
        visits: [
          ...state.visits,
          { ...first, id: "blank-2" as typeof first.id },
        ],
      };
      return result;
    },
  });
  await expectThrow(() => gapBlankReuse(), /created a second visit/, Finding);
  clearApiPatch();
  await boot();
  opens = 0;
  withApi({
    openVisit: (input) => {
      opens += 1;
      const result = baseApi().openVisit(input);
      if (opens < 2) return result;
      const state = memory();
      const first = state.visits[0];
      if (!first) return result;
      refs().stateRef.current = {
        ...state,
        visits: [{ ...first, id: "changed" as typeof first.id }],
      };
      return result;
    },
  });
  await expectThrow(() => gapBlankReuse(), /changed the visit id/, Finding);
  clearApiPatch();
  await boot();
  setAfterDrain(() => {
    overrideDiskRead(null, true);
  });
  await gapBlankReuse();
  clearAfterDrain();
  overrideDiskRead(null, false);
  await boot();
  setAfterDrain(() => {
    setDisk('{"visits":[{"id":"v","slots":[{}]}]}');
  });
  await expectThrow(() => gapBlankReuse(), /stored an unsaved visit/, Finding);
  clearAfterDrain();
}

async function coverRemainingImportCrashRepair() {
  await boot();
  await applyOpen();
  await applyChoose();
  await applyEdit("edit40");
  refs().pendingRef.current = memory();
  withApi({
    importRp: () => refs().pendingRef.current,
  });
  await expectThrow(() => applyImportRp(), /has not sealed/, Finding);
  clearApiPatch();
  await boot();
  setAfterDrain(() => {
    setDisk(null);
  });
  await expectThrow(() => gapImportRp(), /wrote nothing/, Finding);
  clearAfterDrain();
  await boot();
  setAfterDrain(() => {
    setDisk('{"weight":"40","rpLogId":"9"}');
  });
  await expectThrow(() => gapImportRp(), /has not sealed/, Finding);
  clearAfterDrain();
  await boot();
  setAfterDrain(() => {
    setDisk('{"visits":[]}');
  });
  await expectThrow(() => gapImportRp(), /rpLogId/, Finding);
  clearAfterDrain();
  await boot();
  const afterSave = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterSave?: () => void;
  };
  afterSave.__verifyTrainingSaveAfterSave = () => {
    abandonInflight();
  };
  await expectThrow(
    () => gapCrashInFlight(),
    /did not leave setItem in flight/,
    Finding,
  );
  delete afterSave.__verifyTrainingSaveAfterSave;
  await boot();
  const crashRemount = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterRemount?: () => void;
  };
  crashRemount.__verifyTrainingSaveAfterRemount = () => {
    setDisk('{"changed":true}');
  };
  await expectThrow(
    () => gapCrashInFlight(),
    /crash while setItem was in flight changed/,
    Finding,
  );
  delete crashRemount.__verifyTrainingSaveAfterRemount;
  await boot();
  await applyOpen();
  const unsavedVisit = memory().visits[0];
  assert.ok(unsavedVisit);
  const afterRemount = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterRemount?: () => void;
  };
  afterRemount.__verifyTrainingSaveAfterRemount = () => {
    const state = memory();
    refs().stateRef.current = { ...state, visits: [unsavedVisit] };
  };
  await expectThrow(
    () => gapCrashInFlight(),
    /restored unsaved visit slots/,
    Finding,
  );
  delete afterRemount.__verifyTrainingSaveAfterRemount;
  await mountAndLoad();
  const afterBoot = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterBootAdopted?: () => void;
  };
  afterBoot.__verifyTrainingSaveAfterBootAdopted = () => {
    setDisk(null);
  };
  await expectThrow(() => gapParseSnapshotRepair(), /stored nothing/, Finding);
  delete afterBoot.__verifyTrainingSaveAfterBootAdopted;
  await boot();
  await applyOpen();
  const keptVisit = memory().visits[0];
  assert.ok(keptVisit);
  const repairRemount = globalThis as typeof globalThis & {
    __verifyTrainingSaveAfterRemount?: () => void;
  };
  repairRemount.__verifyTrainingSaveAfterRemount = () => {
    const state = memory();
    refs().stateRef.current = { ...state, visits: [keptVisit] };
  };
  await expectThrow(
    () => gapParseSnapshotRepair(),
    /kept a non-list visit table/,
    Finding,
  );
  repairRemount.__verifyTrainingSaveAfterRemount = () => {
    const state = memory();
    refs().stateRef.current = { ...state, plan: null };
  };
  await expectThrow(
    () => gapParseSnapshotRepair(),
    /dropped the stored plan/,
    Finding,
  );
  delete repairRemount.__verifyTrainingSaveAfterRemount;
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
