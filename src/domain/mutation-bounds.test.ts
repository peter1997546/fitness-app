import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { placedWeek } from "./placed-week";
import {
  isCategoryId,
  loadProgram,
  type CategoryId,
  type DayCount,
  type DayId,
  type MovementId,
  type VisitId,
} from "./program";
import { parseRpManifest, planRpImport } from "./rp-import";
import {
  addPhoto,
  adoptPlan,
  chooseMovement,
  editSet,
  initialState,
  markSavedVisits,
  movePhoto,
  lastMovementForCategory,
  openVisit,
  latestPeak,
  peakBefore,
  recentSessions,
  resetPeak,
  savePlan,
  type AppState,
  type OpenVisitResult,
  type PlanBody,
} from "./session";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}

function planFor(dayCount: DayCount, sets = 3): PlanBody {
  return { week: placedWeek(program, dayCount, { sets }) };
}

function mustOpen(result: OpenVisitResult): {
  state: AppState;
  visitId: import("./program").VisitId;
} {
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function jsonOf(state: AppState): Record<string, unknown> {
  const raw: unknown = JSON.parse(JSON.stringify(toSnapshot(state)));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("snapshot");
  }
  return raw as Record<string, unknown>;
}

function programClone(): {
  categories: Array<{ reps: unknown; rir: unknown }>;
  weeks: Array<{
    days: Array<{ blocks: Array<{ categoryId: string; sets: number }> }>;
  }>;
} {
  const raw: unknown = JSON.parse(JSON.stringify(programSource));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("program");
  }
  return raw as {
    categories: Array<{ reps: unknown; rir: unknown }>;
    weeks: Array<{
      days: Array<{ blocks: Array<{ categoryId: string; sets: number }> }>;
    }>;
  };
}

function latSlot(
  state: AppState,
  visitId: string,
): { blockId: import("./program").BlockId } {
  const slot = state.visits
    .find((visit) => visit.id === visitId)
    ?.slots.find((item) => item.categoryId === categoryNamed("lat_vertical"));
  if (!slot) throw new Error("slot");
  return slot;
}

function logLat(
  state: AppState,
  input: {
    dayId: DayId;
    today: string;
    open: string;
    save: string;
    movementId: MovementId;
    weight: string;
    reps: string;
    index?: number;
  },
): AppState {
  const opened = mustOpen(
    openVisit(state, {
      dayId: input.dayId,
      today: input.today,
      now: input.open,
    }),
  );
  const slot = latSlot(opened.state, opened.visitId);
  let next = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: slot.blockId,
    movementId: input.movementId,
  });
  next = editSet(next, {
    visitId: opened.visitId,
    blockId: slot.blockId,
    index: input.index ?? 0,
    weight: input.weight,
    reps: input.reps,
  });
  return markSavedVisits(opened.state, next, input.save);
}

function latPlan(): {
  state: AppState;
  lat: AppState["movements"][number];
  fullA: NonNullable<AppState["plan"]>["week"]["days"][number];
  fullB: NonNullable<AppState["plan"]>["week"]["days"][number];
} {
  const state = adoptPlan(initialState(program), planFor(3));
  const lat = state.movements.find((item) => item.name === "高位下拉");
  const fullA = state.plan?.week.days.find((item) => item.label === "全身 A");
  const fullB = state.plan?.week.days.find((item) => item.label === "全身 B");
  if (!lat || !fullA || !fullB) throw new Error("plan");
  return { state, lat, fullA, fullB };
}

void test("program ranges keep zero and equal ends, and sets of one stay", () => {
  const source = programClone();
  const first = source.categories[0];
  if (!first) throw new Error("category");
  first.reps = [0, 0];
  first.rir = [5, 5];
  const day = source.weeks[1]?.days[0];
  if (!day) throw new Error("day");
  day.blocks.push({ categoryId: "lat_vertical", sets: 1 });
  const loaded = loadProgram(source);
  const category = loaded.categories[0];
  if (!category) throw new Error("category");
  assert.deepEqual(category.reps, [0, 0]);
  assert.deepEqual(category.rir, [5, 5]);
  assert.equal(loaded.weeks[1]?.days[0]?.blocks[0]?.sets, 1);
  first.reps = [-1, 4];
  assert.throws(() => loadProgram(source));
});

void test("peak ties keep the later visit, the higher reps, and a visit after reset", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  const firstVisit = state.visits[0];
  if (!firstVisit) throw new Error("visit");
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "10",
  });
  const secondVisit = state.visits[1];
  if (!secondVisit) throw new Error("visit");
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: firstVisit.id,
    }),
    [{ index: 0, weight: 40, reps: 10 }],
  );
  const secondSlot = latSlot(state, secondVisit.id);
  state = resetPeak(state, {
    movementId: planned.lat.id,
    now: "2026-12-02T08:05:00.000Z",
    visitId: secondVisit.id,
    blockId: secondSlot.blockId,
  });
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: firstVisit.id,
    }),
    [],
  );
  state = logLat(state, {
    dayId: planned.fullA.id,
    today: "2026-12-03",
    open: "2026-12-03T08:00:00.000Z",
    save: "2026-12-03T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "42",
    reps: "6",
  });
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: firstVisit.id,
    }),
    [{ index: 0, weight: 42, reps: 6 }],
  );
});

void test("photo moves stop at both ends and swap the inner neighbor", () => {
  const movement = initialState(program).movements[0];
  if (!movement) throw new Error("movement");
  const first = addPhoto(initialState(program), { movementId: movement.id });
  if (!first.ok) throw new Error(first.reason);
  const second = addPhoto(first.state, { movementId: movement.id });
  if (!second.ok) throw new Error(second.reason);
  const up = movePhoto(second.state, {
    movementId: movement.id,
    photoId: second.photoId,
    direction: "up",
  });
  if (!up.ok) throw new Error(up.reason);
  assert.deepEqual(
    up.state.movements.find((item) => item.id === movement.id)?.photoIds,
    [second.photoId, first.photoId],
  );
  assert.deepEqual(
    movePhoto(second.state, {
      movementId: movement.id,
      photoId: second.photoId,
      direction: "down",
    }),
    { ok: false, reason: "at_edge" },
  );
});

void test("saving the first named plan inserts it instead of copying", () => {
  const saved = savePlan(initialState(program), {
    name: "甲",
    overwrite: false,
    plan: planFor(3),
  });
  if (!saved.ok) throw new Error(saved.reason);
  assert.equal(saved.state.library.length, 1);
  assert.equal(saved.state.library[0]?.id, saved.planId);
  assert.equal(saved.state.plan?.id, saved.planId);
});

function storedBlock(raw: Record<string, unknown>): { reps: unknown } {
  const plan = raw["plan"];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    throw new Error("plan");
  }
  const week = (
    plan as { week: { days: Array<{ blocks: Array<{ reps: unknown }> }> } }
  ).week;
  const block = week.days[0]?.blocks[0];
  if (!block) throw new Error("block");
  return block;
}

void test("stored reps keep the one and ninety nine ends", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  const block = storedBlock(raw);
  block.reps = [1, 99];
  assert.deepEqual(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.reps,
    [1, 99],
  );
  block.reps = [8, 8];
  assert.deepEqual(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.reps,
    [8, 8],
  );
});

function storedReps(raw: Record<string, unknown>): unknown {
  return parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.reps;
}

void test("stored reps drop a pair below one or above ninety nine", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  const block = storedBlock(raw);
  const fallback = planned.plan?.week.days[0]?.blocks[0]?.reps;
  block.reps = [0, 8];
  assert.deepEqual(storedReps(raw), fallback);
  block.reps = [1, 100];
  assert.deepEqual(storedReps(raw), fallback);
});

void test("stored reps drop a reversed pair", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  const block = storedBlock(raw);
  const fallback = planned.plan?.week.days[0]?.blocks[0]?.reps;
  block.reps = [9, 8];
  assert.deepEqual(storedReps(raw), fallback);
});

void test("a stored week with no blocks drops the plan", () => {
  const planned = adoptPlan(initialState(program), planFor(3));
  const raw = jsonOf(planned);
  const plan = raw["plan"];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    throw new Error("plan");
  }
  const week = (plan as { week: { days: Array<{ blocks: unknown[] }> } }).week;
  for (const day of week.days) day.blocks = [];
  assert.equal(parseSnapshot(raw, program).plan, null);
});

void test("imported sets keep one rep and a zero hundredths load", () => {
  const manifest = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "press",
        name: "臥推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [],
        photos: [],
      },
    ],
    gyms: [],
    program: [],
    slots: [],
    logs: [
      {
        rowId: 1,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
        sets: [
          { setIndex: 1, reps: 1, weightHundredths: 0, unit: "kg" },
          { setIndex: 2, reps: 0, weightHundredths: 8000, unit: "kg" },
        ],
      },
    ],
    ranks: [],
    savedPrograms: [],
  });
  if (!manifest) throw new Error("manifest");
  const planned = planRpImport(program, initialState(program), manifest);
  assert.deepEqual(planned.state.visits[0]?.slots[0]?.rows, [
    { weight: "0", reps: "1" },
    { weight: "", reps: "" },
  ]);
});

void test("peak order, reset equality, and a copied second plan name stay distinct", () => {
  const planned = latPlan();
  const opened = mustOpen(
    openVisit(planned.state, {
      dayId: planned.fullA.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  const slot = latSlot(opened.state, opened.visitId);
  let state = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: slot.blockId,
    movementId: planned.lat.id,
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: slot.blockId,
    index: 2,
    weight: "30",
    reps: "6",
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: slot.blockId,
    index: 0,
    weight: "40",
    reps: "8",
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: slot.blockId,
    index: 1,
    weight: "35",
    reps: "7",
  });
  state = markSavedVisits(opened.state, state, "2026-12-01T08:05:00.000Z");
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as typeof opened.visitId,
    }).map((item) => item.index),
    [0, 1, 2],
  );
  const blank = mustOpen(
    openVisit(state, {
      dayId: planned.fullB.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  const blankSlot = latSlot(blank.state, blank.visitId);
  state = resetPeak(blank.state, {
    movementId: planned.lat.id,
    now: "2026-12-01T08:05:00.000Z",
    visitId: blank.visitId,
    blockId: blankSlot.blockId,
  });
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: blank.visitId,
    }),
    [],
  );
});

void test("a copied second plan name stays distinct", () => {
  const named = savePlan(initialState(program), {
    name: "甲",
    overwrite: false,
    plan: planFor(3),
  });
  if (!named.ok) throw new Error(named.reason);
  const copied = savePlan(named.state, {
    name: "乙",
    overwrite: false,
    plan: planFor(3),
  });
  if (!copied.ok) throw new Error(copied.reason);
  assert.equal(copied.state.library.length, 2);
  assert.notEqual(copied.state.library[0]?.id, copied.state.library[1]?.id);
});

void test("equal peak loads keep the later visit and the higher reps", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "6",
  });
  const secondVisit = state.visits[1];
  if (!secondVisit) throw new Error("visit");
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: secondVisit.id,
    }),
    [{ index: 0, weight: 40, reps: 8 }],
  );
});

void test("equal peak reps keep the later visit and a shared clock keeps visit order", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "42",
    reps: "8",
  });
  const query = {
    movementId: planned.lat.id,
    excludingVisitId: "visit_999" as (typeof state.visits)[number]["id"],
  };
  assert.equal(peakBefore(state, query)[0]?.weight, 42);
  const tied = {
    ...state,
    visits: state.visits.map((visit) => ({
      ...visit,
      updatedAt: "2026-12-02T08:05:00.000Z",
    })),
  };
  assert.equal(peakBefore(tied, query)[0]?.weight, 42);
  const resetEqual = {
    ...tied,
    movements: tied.movements.map((item) =>
      item.id === planned.lat.id ? { ...item, peakResetAt: "zzz" } : item,
    ),
    visits: tied.visits.map((visit) => ({ ...visit, updatedAt: "zzz" })),
  };
  assert.deepEqual(peakBefore(resetEqual, query), []);
  const resetMs = {
    ...state,
    movements: state.movements.map((item) =>
      item.id === planned.lat.id
        ? { ...item, peakResetAt: "2026-12-02T08:05:00.000Z" }
        : item,
    ),
    visits: state.visits.map((visit, index) => ({
      ...visit,
      updatedAt:
        index === 0 ? "2026-12-02T08:05:00.000Z" : "2026-12-02T08:05:00.001Z",
    })),
  };
  assert.equal(peakBefore(resetMs, query)[0]?.weight, 42);
  const mixedClock = {
    ...state,
    visits: state.visits.map((visit, index) => ({
      ...visit,
      updatedAt: index === 0 ? "2026-12-01T08:05:00.000Z" : "zzz",
    })),
  };
  assert.equal(peakBefore(mixedClock, query)[0]?.reps, 8);
});

function threeSameDayLogs(): {
  state: AppState;
  lat: AppState["movements"][number];
  pull: AppState["movements"][number];
  query: {
    planId: NonNullable<AppState["plan"]>["id"];
    dayId: DayId;
    blockId: ReturnType<typeof latSlot>["blockId"];
    movementId: MovementId;
    excludingVisitId: VisitId;
  };
} {
  const planned = latPlan();
  const pull = planned.state.movements.find(
    (item) =>
      item.categoryId === categoryNamed("lat_vertical") &&
      item.id !== planned.lat.id,
  );
  if (!pull) throw new Error("pull");
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  state = logLat(state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T10:00:00.000Z",
    save: "2026-12-01T10:05:00.000Z",
    movementId: planned.lat.id,
    weight: "50",
    reps: "6",
  });
  state = logLat(state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T12:00:00.000Z",
    save: "2026-12-01T12:05:00.000Z",
    movementId: planned.lat.id,
    weight: "60",
    reps: "5",
  });
  const planId = state.plan?.id;
  const firstVisit = state.visits[0];
  if (!planId || !firstVisit) throw new Error("plan");
  return {
    state,
    lat: planned.lat,
    pull,
    query: {
      planId,
      dayId: planned.fullA.id,
      blockId: latSlot(state, firstVisit.id).blockId,
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as typeof firstVisit.id,
    },
  };
}

void test("tied session clocks keep visit order", () => {
  const logged = threeSameDayLogs();
  const tied = {
    ...logged.state,
    visits: logged.state.visits.map((visit) => ({
      ...visit,
      updatedAt: "2026-12-01T12:05:00.000Z",
    })),
  };
  assert.deepEqual(
    recentSessions(tied, logged.query).map((item) => item.sets[0]?.weight),
    [60, 50, 40],
  );
  const reversed = { ...tied, visits: [...tied.visits].reverse() };
  assert.deepEqual(
    recentSessions(reversed, logged.query).map((item) => item.sets[0]?.weight),
    [40, 50, 60],
  );
  const named = {
    ...logged.state,
    visits: logged.state.visits.map((visit, index) => ({
      ...visit,
      updatedAt: index === 0 ? "c" : index === 1 ? "b" : "a",
    })),
  };
  assert.deepEqual(
    recentSessions(named, logged.query).map((item) => item.sets[0]?.weight),
    [40, 50, 60],
  );
  const sameName = {
    ...logged.state,
    visits: logged.state.visits.map((visit) => ({
      ...visit,
      updatedAt: "zzz",
    })),
  };
  assert.deepEqual(
    recentSessions(sameName, logged.query).map((item) => item.sets[0]?.weight),
    [60, 50, 40],
  );
  const sameNameReversed = {
    ...sameName,
    visits: [...sameName.visits].reverse(),
  };
  assert.deepEqual(
    recentSessions(sameNameReversed, logged.query).map(
      (item) => item.sets[0]?.weight,
    ),
    [40, 50, 60],
  );
  const mixed = {
    ...logged.state,
    visits: logged.state.visits.map((visit, index) => ({
      ...visit,
      updatedAt: index === 0 ? "zzz" : "2026-12-01T12:05:00.000Z",
    })),
  };
  assert.equal(recentSessions(mixed, logged.query)[0]?.sets[0]?.weight, 40);
  const oneMs = {
    ...logged.state,
    visits: logged.state.visits.map((visit, index) => ({
      ...visit,
      updatedAt:
        index === 0 ? "2026-12-01T12:05:00.002Z" : "2026-12-01T12:05:00.001Z",
    })),
  };
  assert.equal(recentSessions(oneMs, logged.query)[0]?.sets[0]?.weight, 40);
  const prefix = {
    ...logged.state,
    visits: logged.state.visits.map((visit, index) => ({
      ...visit,
      updatedAt: index === 0 ? "aa" : "a",
    })),
  };
  assert.equal(recentSessions(prefix, logged.query)[0]?.sets[0]?.weight, 40);
});

void test("a later slot wins the category and the peak", () => {
  const logged = threeSameDayLogs();
  const twoSlots = {
    ...logged.state,
    visits: logged.state.visits.map((visit, index) =>
      index === 2
        ? {
            ...visit,
            slots: [
              ...visit.slots,
              {
                blockId: "block_99" as typeof logged.query.blockId,
                categoryId: categoryNamed("lat_vertical"),
                movementId: logged.pull.id,
                rows: [{ weight: "20", reps: "5" }],
              },
              {
                blockId: "block_98" as typeof logged.query.blockId,
                categoryId: categoryNamed("lat_vertical"),
                movementId: logged.lat.id,
                rows: [{ weight: "70", reps: "4" }],
              },
            ],
          }
        : visit,
    ),
  };
  assert.equal(
    lastMovementForCategory(twoSlots, {
      categoryId: categoryNamed("lat_vertical"),
      excludingVisitId: logged.query.excludingVisitId,
    }),
    logged.lat.id,
  );
  assert.deepEqual(latestPeak(twoSlots, logged.lat.id), [
    { index: 0, weight: 70, reps: 4 },
  ]);
  const reversedSlots = {
    ...twoSlots,
    visits: twoSlots.visits.map((visit, index) =>
      index === 2 ? { ...visit, slots: [...visit.slots].reverse() } : visit,
    ),
  };
  assert.equal(
    lastMovementForCategory(reversedSlots, {
      categoryId: categoryNamed("lat_vertical"),
      excludingVisitId: logged.query.excludingVisitId,
    }),
    logged.lat.id,
  );
  assert.deepEqual(latestPeak(reversedSlots, logged.lat.id), [
    { index: 0, weight: 60, reps: 5 },
  ]);
});

void test("a later slot with the same movement wins the peak set", () => {
  const logged = threeSameDayLogs();
  const visit = logged.state.visits[2];
  if (!visit) throw new Error("visit");
  const twoSlots = {
    ...logged.state,
    visits: logged.state.visits.map((item, index) =>
      index === 2
        ? {
            ...item,
            slots: [
              ...item.slots,
              {
                blockId: "block_97" as typeof logged.query.blockId,
                categoryId: categoryNamed("lat_vertical"),
                movementId: logged.lat.id,
                rows: [{ weight: "90", reps: "3" }],
              },
            ],
          }
        : item,
    ),
  };
  assert.deepEqual(
    peakBefore(twoSlots, {
      movementId: logged.lat.id,
      excludingVisitId: "visit_999" as VisitId,
    }),
    [{ index: 0, weight: 90, reps: 3 }],
  );
});

void test("a later visit wins over an earlier visit with a later slot", () => {
  const logged = threeSameDayLogs();
  const tied = {
    ...logged.state,
    visits: logged.state.visits.map((visit, index) => {
      const stamped = { ...visit, updatedAt: "2026-12-01T12:05:00.000Z" };
      if (index !== 0) return stamped;
      return {
        ...stamped,
        slots: [
          ...visit.slots,
          {
            blockId: "block_96" as typeof logged.query.blockId,
            categoryId: categoryNamed("lat_vertical"),
            movementId: logged.pull.id,
            rows: [{ weight: "15", reps: "4" }],
          },
        ],
      };
    }),
  };
  assert.equal(
    lastMovementForCategory(tied, {
      categoryId: categoryNamed("lat_vertical"),
      excludingVisitId: logged.query.excludingVisitId,
    }),
    logged.lat.id,
  );
});

void test("an older clock with one more rep still wins the peak", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T10:00:00.000Z",
    save: "2026-12-01T10:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "9",
  });
  const olderBetter = {
    ...state,
    visits: state.visits.map((visit, index) => ({
      ...visit,
      updatedAt:
        index === 0 ? "2026-12-02T09:00:00.000Z" : "2026-12-02T08:05:00.000Z",
    })),
  };
  assert.deepEqual(
    peakBefore(olderBetter, {
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as VisitId,
    }),
    [{ index: 0, weight: 40, reps: 9 }],
  );
});

void test("an earlier visit with one more rep keeps the peak", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "9",
  });
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as VisitId,
    }),
    [{ index: 0, weight: 40, reps: 9 }],
  );
});

void test("a later visit with one more rep replaces the peak", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "9",
  });
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as VisitId,
    }),
    [{ index: 0, weight: 40, reps: 9 }],
  );
});

void test("a later visit with one fewer rep keeps the earlier peak", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "7",
  });
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as VisitId,
    }),
    [{ index: 0, weight: 40, reps: 8 }],
  );
});

void test("a later visit with fewer reps does not replace a heavier peak", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "10",
  });
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "6",
  });
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as VisitId,
    }),
    [{ index: 0, weight: 40, reps: 10 }],
  );
});

void test("equal peak weight and reps keep the same set from either visit", () => {
  const planned = latPlan();
  let state = logLat(planned.state, {
    dayId: planned.fullA.id,
    today: "2026-12-01",
    open: "2026-12-01T08:00:00.000Z",
    save: "2026-12-01T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  state = logLat(state, {
    dayId: planned.fullB.id,
    today: "2026-12-02",
    open: "2026-12-02T08:00:00.000Z",
    save: "2026-12-02T08:05:00.000Z",
    movementId: planned.lat.id,
    weight: "40",
    reps: "8",
  });
  assert.deepEqual(
    peakBefore(state, {
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as VisitId,
    }),
    [{ index: 0, weight: 40, reps: 8 }],
  );
  const reversed = { ...state, visits: [...state.visits].reverse() };
  assert.deepEqual(
    peakBefore(reversed, {
      movementId: planned.lat.id,
      excludingVisitId: "visit_999" as VisitId,
    }),
    [{ index: 0, weight: 40, reps: 8 }],
  );
});

void test("the next slot in the same visit wins the category", () => {
  const logged = threeSameDayLogs();
  const visit = logged.state.visits[2];
  if (!visit) throw new Error("visit");
  const adjacent = {
    ...logged.state,
    visits: logged.state.visits.map((item, index) =>
      index === 2
        ? {
            ...item,
            slots: [
              {
                blockId: "block_95" as typeof logged.query.blockId,
                categoryId: categoryNamed("lat_vertical"),
                movementId: logged.pull.id,
                rows: [{ weight: "20", reps: "5" }],
              },
              {
                blockId: "block_94" as typeof logged.query.blockId,
                categoryId: categoryNamed("lat_vertical"),
                movementId: logged.lat.id,
                rows: [{ weight: "70", reps: "4" }],
              },
            ],
          }
        : item,
    ),
  };
  assert.equal(
    lastMovementForCategory(adjacent, {
      categoryId: categoryNamed("lat_vertical"),
      excludingVisitId: logged.query.excludingVisitId,
    }),
    logged.lat.id,
  );
});
