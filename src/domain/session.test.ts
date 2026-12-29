import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { placedWeek } from "./placed-week";
import {
  addCategory,
  boardWeek,
  emptyBoard,
  removeCategory,
  setBlockReps,
  shiftCategory,
  stepSets,
} from "./placement";
import {
  isCategoryId,
  isMovementId,
  loadProgram,
  type BlockId,
  type CategoryId,
  type Day,
  type DayCount,
  type VisitId,
} from "./program";
import { parseSnapshot, toSnapshot } from "./snapshot";
import {
  addMovement,
  addPhoto,
  adoptPlan,
  chooseMovement,
  editSet,
  findVisit,
  initialState,
  lastMovementForCategory,
  latestPeak,
  loadPlan,
  markSavedVisits,
  movePhoto,
  movementProgress,
  openVisit,
  peakBefore,
  recentSessions,
  removeMovement,
  removePhoto,
  removeSavedPlan,
  resetPeak,
  renameSavedPlan,
  savePlan,
  SESSION_WINDOW_MS,
  setDraft,
  setMovementNote,
  storedVisits,
  withinSession,
  type AppState,
  type Movement,
  type OpenVisitResult,
  type PlanBody,
  type SetRow,
} from "./session";

const program = loadProgram(programSource);

function present<T>(value: T | null | undefined, label: string): T {
  if (value == null) throw new Error(label);
  return value;
}

function mustOk<T extends { ok: boolean }>(
  result: T,
): Extract<T, { ok: true }> {
  if (!result.ok) {
    throw new Error("reason" in result ? String(result.reason) : "failed");
  }
  return result as Extract<T, { ok: true }>;
}

function planFor(dayCount: DayCount, sets = 3): PlanBody {
  return { week: placedWeek(program, dayCount, { sets }) };
}

function movementNamed(state: AppState, name: string): Movement {
  const found = state.movements.find((item) => item.name === name);
  if (!found) throw new Error(name);
  return found;
}

function categoryNamed(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  const found = program.categories.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found.id;
}

function dayLabeled(dayCount: DayCount, label: string): Day {
  const found = planFor(dayCount).week.days.find(
    (item) => item.label === label,
  );
  if (!found) throw new Error(label);
  return found;
}

function mustOpen(result: OpenVisitResult): {
  state: AppState;
  visitId: VisitId;
} {
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function pullBlockId(state: AppState, visitId: VisitId): BlockId {
  const visit = state.visits.find((item) => item.id === visitId);
  const slot = visit?.slots.find(
    (item) => item.categoryId === categoryNamed("lat_vertical"),
  );
  if (!slot) throw new Error("slot");
  return slot.blockId;
}

function rowsOf(state: AppState, visitId: VisitId): readonly SetRow[] {
  const visit = state.visits.find((item) => item.id === visitId);
  const log = visit?.slots.find(
    (item) => item.blockId === pullBlockId(state, visitId),
  );
  if (!log) throw new Error("slot");
  return log.rows;
}

void test("fresh state has no plan", () => {
  const state = initialState(program);
  assert.equal(state.plan, null);
  assert.deepEqual(state.library, []);
  assert.equal(state.currentGymId, null);
  assert.deepEqual(state.gyms, []);
  assert.deepEqual(state.ranks, []);
  assert.deepEqual(state.visits, []);
  assert.equal(state.draft, null);
  assert.equal(
    state.movements.every(
      (item) => item.gymIds.length === 0 && item.photoIds.length === 0,
    ),
    true,
  );
  assert.deepEqual(
    state.movements.map((item) => item.id),
    program.seedMovements.map((item) => item.id),
  );
});

void test("opening a day without a plan fails", () => {
  const upper = dayLabeled(4, "上肢 A");
  assert.deepEqual(
    openVisit(initialState(program), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
    { ok: false, reason: "unknown_day" },
  );
});

void test("adopting the example 4-day plan then opening 上肢 A logs a set", () => {
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const lat = movementNamed(opened.state, "高位下拉");
  let state = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: pullBlockId(opened.state, opened.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: pullBlockId(state, opened.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  assert.equal(state.visits[0]?.weekId, "four_day");
  assert.deepEqual(rowsOf(state, opened.visitId)[0], {
    weight: "80",
    reps: "8",
  });
});

void test("openVisit reuses the same day and date", () => {
  const upper = dayLabeled(4, "上肢 A");
  const first = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const second = mustOpen(
    openVisit(first.state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T09:00:00.000Z",
    }),
  );
  assert.equal(first.visitId, "visit_1");
  assert.equal(second.visitId, first.visitId);
  assert.equal(second.state.visits.length, 1);
  const third = mustOpen(
    openVisit(second.state, {
      dayId: upper.id,
      today: "2026-12-05",
      now: "2026-12-05T08:00:00.000Z",
    }),
  );
  assert.equal(third.visitId, "visit_2");
  assert.equal(third.state.visits.length, 2);
  const created = third.state.visits[0];
  if (!created) throw new Error("visit");
  assert.equal(created.slots.length, upper.blocks.length);
  assert.equal(created.slots[0]?.movementId, null);
  assert.equal(created.slots[0].rows.length, upper.blocks[0]?.sets);
  assert.deepEqual(created.slots[0].rows[0], { weight: "", reps: "" });
});

void test("withinSession keeps a gap of one hour and rejects a millisecond more or a backward gap", () => {
  const earlier = "2026-12-04T08:00:00.000Z";
  const exactly = new Date(
    Date.parse(earlier) + SESSION_WINDOW_MS,
  ).toISOString();
  const over = new Date(
    Date.parse(earlier) + SESSION_WINDOW_MS + 1,
  ).toISOString();
  assert.equal(exactly, "2026-12-04T09:00:00.000Z");
  assert.equal(withinSession(earlier, exactly), true);
  assert.equal(withinSession(earlier, over), false);
  assert.equal(withinSession(exactly, earlier), false);
  assert.equal(withinSession("not-a-time", earlier), false);
  assert.equal(withinSession(earlier, "not-a-time"), false);
});

void test("openVisit starts a new visit when the same plan day is already filled and an hour has passed", () => {
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const lat = movementNamed(opened.state, "高位下拉");
  const blockId = pullBlockId(opened.state, opened.visitId);
  let state = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId,
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId,
    index: 0,
    weight: "80",
    reps: "8",
  });
  const later = new Date(
    Date.parse("2026-12-04T08:00:00.000Z") + SESSION_WINDOW_MS + 1,
  ).toISOString();
  const again = mustOpen(
    openVisit(state, { dayId: upper.id, today: "2026-12-04", now: later }),
  );
  assert.equal(later, "2026-12-04T09:00:00.001Z");
  assert.notEqual(again.visitId, opened.visitId);
  assert.equal(again.state.visits.length, 2);
  assert.deepEqual(rowsOf(again.state, opened.visitId)[0], {
    weight: "80",
    reps: "8",
  });
  assert.equal(
    again.state.visits.find((item) => item.id === opened.visitId)?.updatedAt,
    "2026-12-04T08:00:00.000Z",
  );
  const created = again.state.visits.find((item) => item.id === again.visitId);
  assert.equal(created?.trainingDate, "2026-12-04");
  assert.equal(created.updatedAt, later);
  assert.equal(created.slots[0]?.movementId, null);
  assert.deepEqual(created.slots[0].rows[0], { weight: "", reps: "" });
});

void test("openVisit reuses one blank visit and refreshes updatedAt after an hour", () => {
  const upper = dayLabeled(4, "上肢 A");
  const first = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const later = new Date(
    Date.parse("2026-12-04T08:00:00.000Z") + SESSION_WINDOW_MS + 1,
  ).toISOString();
  const second = mustOpen(
    openVisit(first.state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: later,
    }),
  );
  assert.equal(second.visitId, first.visitId);
  assert.equal(second.state.visits.length, 1);
  assert.equal(second.state.visits[0]?.updatedAt, later);
  assert.equal(second.state.visits[0].trainingDate, "2026-12-04");
  assert.equal(
    second.state.visits[0].slots.every((slot) => slot.movementId === null),
    true,
  );
});

void test("markSavedVisits overwrites one visit inside the hour and keeps the latest slots", () => {
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const lat = movementNamed(opened.state, "高位下拉");
  const blockId = pullBlockId(opened.state, opened.visitId);
  let editing = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId,
    movementId: lat.id,
  });
  editing = editSet(editing, {
    visitId: opened.visitId,
    blockId,
    index: 0,
    weight: "40",
    reps: "8",
  });
  const firstSaved = markSavedVisits(
    opened.state,
    editing,
    "2026-12-04T08:10:00.000Z",
  );
  assert.equal(firstSaved.visits.length, 1);
  assert.equal(firstSaved.visits[0]?.id, opened.visitId);
  assert.equal(firstSaved.visits[0].updatedAt, "2026-12-04T08:10:00.000Z");
  assert.deepEqual(rowsOf(firstSaved, opened.visitId)[0], {
    weight: "40",
    reps: "8",
  });
  const again = editSet(firstSaved, {
    visitId: opened.visitId,
    blockId,
    index: 0,
    weight: "50",
    reps: "6",
  });
  const secondSaved = markSavedVisits(
    firstSaved,
    again,
    "2026-12-04T08:40:00.000Z",
  );
  assert.equal(secondSaved.visits.length, 1);
  assert.equal(secondSaved.visits[0]?.id, opened.visitId);
  assert.equal(secondSaved.visits[0].updatedAt, "2026-12-04T08:40:00.000Z");
  assert.equal(secondSaved.visits[0].trainingDate, "2026-12-04");
  assert.deepEqual(rowsOf(secondSaved, opened.visitId)[0], {
    weight: "50",
    reps: "6",
  });
  assert.equal(
    markSavedVisits(secondSaved, secondSaved, "2026-12-04T08:50:00.000Z"),
    secondSaved,
  );
});

void test("markSavedVisits stamps a first save and does not archive it", () => {
  const upper = dayLabeled(4, "上肢 A");
  const planned = adoptPlan(initialState(program), planFor(4));
  const opened = mustOpen(
    openVisit(planned, {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const lat = movementNamed(opened.state, "高位下拉");
  const blockId = pullBlockId(opened.state, opened.visitId);
  let editing = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId,
    movementId: lat.id,
  });
  editing = editSet(editing, {
    visitId: opened.visitId,
    blockId,
    index: 0,
    weight: "40",
    reps: "8",
  });
  const saved = markSavedVisits(planned, editing, "2026-12-04T12:00:00.000Z");
  assert.equal(saved.visits.length, 1);
  assert.equal(saved.visits[0]?.id, opened.visitId);
  assert.equal(saved.visits[0].updatedAt, "2026-12-04T12:00:00.000Z");
  assert.equal(saved.visits[0].trainingDate, "2026-12-04");
  assert.deepEqual(rowsOf(saved, opened.visitId)[0], {
    weight: "40",
    reps: "8",
  });
});

void test("markSavedVisits archives the prior slots when the next save is more than one hour later", () => {
  const upper = dayLabeled(4, "上肢 A");
  const lower = dayLabeled(4, "下肢 A");
  const openedUpper = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const openedLower = mustOpen(
    openVisit(openedUpper.state, {
      dayId: lower.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const lat = movementNamed(openedLower.state, "高位下拉");
  let state = openedLower.state;
  state = chooseMovement(program, state, {
    visitId: openedUpper.visitId,
    blockId: pullBlockId(state, openedUpper.visitId),
    movementId: lat.id,
  });
  state = chooseMovement(program, state, {
    visitId: openedLower.visitId,
    blockId: pullBlockId(state, openedLower.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: openedUpper.visitId,
    blockId: pullBlockId(state, openedUpper.visitId),
    index: 0,
    weight: "40",
    reps: "8",
  });
  state = editSet(state, {
    visitId: openedLower.visitId,
    blockId: pullBlockId(state, openedLower.visitId),
    index: 0,
    weight: "50",
    reps: "8",
  });
  const saved = markSavedVisits(
    openedLower.state,
    state,
    "2026-12-04T08:00:00.000Z",
  );
  assert.equal(saved.visits.length, 2);
  let edited = editSet(saved, {
    visitId: openedUpper.visitId,
    blockId: pullBlockId(saved, openedUpper.visitId),
    index: 0,
    weight: "60",
    reps: "5",
  });
  edited = editSet(edited, {
    visitId: openedLower.visitId,
    blockId: pullBlockId(edited, openedLower.visitId),
    index: 0,
    weight: "70",
    reps: "5",
  });
  const later = new Date(
    Date.parse("2026-12-04T08:00:00.000Z") + SESSION_WINDOW_MS + 1,
  ).toISOString();
  const archived = markSavedVisits(saved, edited, later);
  assert.equal(archived.visits.length, 4);
  const originals = new Set([openedUpper.visitId, openedLower.visitId]);
  const copies = archived.visits.filter((visit) => !originals.has(visit.id));
  assert.equal(copies.length, 2);
  assert.equal(new Set(archived.visits.map((visit) => visit.id)).size, 4);
  for (const visitId of [openedUpper.visitId, openedLower.visitId]) {
    const kept = archived.visits.find((visit) => visit.id === visitId);
    const prior = saved.visits.find((visit) => visit.id === visitId);
    const copy = copies.find(
      (visit) => JSON.stringify(visit.slots) === JSON.stringify(prior?.slots),
    );
    if (!kept || !prior || !copy) throw new Error("visit");
    assert.equal(kept.updatedAt, later);
    assert.equal(kept.trainingDate, prior.trainingDate);
    assert.equal(kept.planId, prior.planId);
    assert.equal(kept.dayId, prior.dayId);
    assert.notEqual(JSON.stringify(kept.slots), JSON.stringify(prior.slots));
    const { id: priorId, ...priorRest } = prior;
    const { id: copyId, ...copyRest } = copy;
    assert.notEqual(copyId, priorId);
    assert.deepEqual(copyRest, priorRest);
  }
  assert.equal(rowsOf(archived, openedUpper.visitId)[0]?.weight, "60");
  assert.equal(rowsOf(archived, openedLower.visitId)[0]?.weight, "70");
});

void test("openVisit rejects a day from another week", () => {
  const full = dayLabeled(3, "全身 A");
  const result = openVisit(adoptPlan(initialState(program), planFor(4)), {
    dayId: full.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  assert.deepEqual(result, { ok: false, reason: "unknown_day" });
});

void test("a three-set prescription seeds only indexes 0, 1, and 2 from a four-set peak", () => {
  let state = adoptPlan(initialState(program), planFor(3, 4));
  const lat = movementNamed(state, "高位下拉");
  const full = dayLabeled(3, "全身 A");
  const upper = dayLabeled(4, "上肢 A");
  const first = mustOpen(
    openVisit(state, {
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  for (const [index, weight] of [
    [0, "40"],
    [1, "35"],
    [2, "30"],
    [3, "25"],
  ] as const) {
    state = editSet(state, {
      visitId: first.visitId,
      blockId: pullBlockId(state, first.visitId),
      index,
      weight,
      reps: "10",
    });
  }
  state = adoptPlan(state, planFor(4));
  const second = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: lat.id,
  });
  assert.deepEqual(rowsOf(state, second.visitId), [
    { weight: "40", reps: "10" },
    { weight: "35", reps: "10" },
    { weight: "30", reps: "10" },
  ]);
});

void test("a gap in the peak stays empty in the new prescription", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const full = dayLabeled(3, "全身 A");
  const upper = dayLabeled(4, "上肢 A");
  const first = mustOpen(
    openVisit(state, {
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 2,
    weight: "70",
    reps: "6",
  });
  state = adoptPlan(state, planFor(4));
  const second = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: lat.id,
  });
  assert.deepEqual(rowsOf(state, second.visitId), [
    { weight: "80", reps: "8" },
    { weight: "", reps: "" },
    { weight: "70", reps: "6" },
  ]);
});

void test("chooseMovement seeds from the other visit, not the one being edited", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const pullup = movementNamed(state, "引體向上");
  const full = dayLabeled(3, "全身 A");
  const upper = dayLabeled(4, "上肢 A");
  const first = mustOpen(
    openVisit(state, {
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  state = adoptPlan(state, planFor(4));
  const second = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 0,
    weight: "50",
    reps: "5",
  });
  const kept = chooseMovement(program, state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    movementId: lat.id,
  });
  assert.equal(rowsOf(kept, second.visitId)[0]?.weight, "50");
  state = chooseMovement(program, kept, {
    visitId: second.visitId,
    blockId: pullBlockId(kept, second.visitId),
    movementId: pullup.id,
  });
  state = chooseMovement(program, state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    movementId: lat.id,
  });
  assert.equal(rowsOf(state, second.visitId)[0]?.weight, "80");
  assert.equal(rowsOf(state, second.visitId)[0]?.reps, "8");
});

void test("editSet on the current visit does not change peakBefore", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const full = dayLabeled(3, "全身 A");
  const upper = dayLabeled(4, "上肢 A");
  const first = mustOpen(
    openVisit(state, {
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  state = adoptPlan(state, planFor(4));
  const second = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: lat.id,
  });
  const before = peakBefore(state, {
    movementId: lat.id,
    excludingVisitId: second.visitId,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 0,
    weight: "99",
    reps: "9",
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 0,
    weight: "90",
    reps: "5",
  });
  assert.deepEqual(
    peakBefore(state, { movementId: lat.id, excludingVisitId: second.visitId }),
    before,
  );
  assert.deepEqual(rowsOf(state, second.visitId)[0], {
    weight: "90",
    reps: "5",
  });
  assert.deepEqual(rowsOf(state, second.visitId)[1], { weight: "", reps: "" });
  assert.deepEqual(rowsOf(state, first.visitId)[0], {
    weight: "80",
    reps: "8",
  });
});

function mixedPull(): { state: AppState; visitId: VisitId } {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const full = dayLabeled(3, "全身 A");
  const upper = dayLabeled(4, "上肢 A");
  const other = dayLabeled(4, "上肢 B");
  const first = mustOpen(
    openVisit(state, {
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 1,
    weight: "60",
    reps: "10",
  });
  state = adoptPlan(state, planFor(4));
  const second = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 0,
    weight: "80",
    reps: "10",
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 1,
    weight: "50",
    reps: "12",
  });
  const third = mustOpen(
    openVisit(state, {
      dayId: other.id,
      today: "2026-12-03",
      now: "2026-12-03T08:00:00.000Z",
    }),
  );
  return { state: third.state, visitId: third.visitId };
}

void test("peakBefore keeps the heavier set at each index when visits disagree", () => {
  const mixed = mixedPull();
  const lat = movementNamed(mixed.state, "高位下拉");
  assert.deepEqual(
    peakBefore(mixed.state, {
      movementId: lat.id,
      excludingVisitId: mixed.visitId,
    }),
    [
      { index: 0, weight: 80, reps: 10 },
      { index: 1, weight: 60, reps: 10 },
    ],
  );
});

void test("resetPeak clears the saved peak and keeps the earlier session", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const fullA = dayLabeled(3, "全身 A");
  const fullB = dayLabeled(3, "全身 B");
  const first = mustOpen(
    openVisit(state, {
      dayId: fullA.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  const firstBlock = pullBlockId(first.state, first.visitId);
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: firstBlock,
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: firstBlock,
    index: 0,
    weight: "40",
    reps: "8",
  });
  state = markSavedVisits(first.state, state, "2026-12-01T08:05:00.000Z");
  const planId = state.plan?.id;
  if (!planId) throw new Error("plan");
  const second = mustOpen(
    openVisit(state, {
      dayId: fullB.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  const secondBlock = pullBlockId(second.state, second.visitId);
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: secondBlock,
    movementId: lat.id,
  });
  assert.deepEqual(
    peakBefore(state, { movementId: lat.id, excludingVisitId: second.visitId }),
    [{ index: 0, weight: 40, reps: 8 }],
  );
  assert.deepEqual(movementProgress(state, lat.id)?.sets, [
    { index: 0, weight: 40, reps: 8 },
  ]);
  state = resetPeak(state, {
    movementId: lat.id,
    now: "2026-12-02T08:10:00.000Z",
    visitId: second.visitId,
    blockId: secondBlock,
  });
  assert.deepEqual(
    peakBefore(state, { movementId: lat.id, excludingVisitId: second.visitId }),
    [],
  );
  assert.equal(movementProgress(state, lat.id), null);
  assert.deepEqual(rowsOf(state, second.visitId), [
    { weight: "", reps: "" },
    { weight: "", reps: "" },
    { weight: "", reps: "" },
  ]);
  assert.deepEqual(
    recentSessions(state, {
      planId,
      dayId: fullA.id,
      blockId: firstBlock,
      movementId: lat.id,
      excludingVisitId: second.visitId,
    }).map((session) => session.sets),
    [[{ index: 0, weight: 40, reps: 8 }]],
  );
});

void test("a later visit after resetPeak can record a new peak", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const fullA = dayLabeled(3, "全身 A");
  const fullB = dayLabeled(3, "全身 B");
  const fullC = dayLabeled(3, "全身 C");
  const first = mustOpen(
    openVisit(state, {
      dayId: fullA.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  const firstBlock = pullBlockId(first.state, first.visitId);
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: firstBlock,
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: firstBlock,
    index: 0,
    weight: "40",
    reps: "8",
  });
  state = markSavedVisits(first.state, state, "2026-12-01T08:05:00.000Z");
  const second = mustOpen(
    openVisit(state, {
      dayId: fullB.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  const secondBlock = pullBlockId(second.state, second.visitId);
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: secondBlock,
    movementId: lat.id,
  });
  state = resetPeak(state, {
    movementId: lat.id,
    now: "2026-12-02T08:10:00.000Z",
    visitId: second.visitId,
    blockId: secondBlock,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: secondBlock,
    index: 0,
    weight: "50",
    reps: "6",
  });
  state = markSavedVisits(second.state, state, "2026-12-02T08:15:00.000Z");
  assert.deepEqual(movementProgress(state, lat.id)?.sets, [
    { index: 0, weight: 50, reps: 6 },
  ]);
  const third = mustOpen(
    openVisit(state, {
      dayId: fullC.id,
      today: "2026-12-03",
      now: "2026-12-03T08:00:00.000Z",
    }),
  );
  assert.deepEqual(
    peakBefore(third.state, {
      movementId: lat.id,
      excludingVisitId: third.visitId,
    }),
    [{ index: 0, weight: 50, reps: 6 }],
  );
});

void test("chooseMovement after resetPeak seeds empty rows", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const fullA = dayLabeled(3, "全身 A");
  const fullB = dayLabeled(3, "全身 B");
  const first = mustOpen(
    openVisit(state, {
      dayId: fullA.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  const firstBlock = pullBlockId(first.state, first.visitId);
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: firstBlock,
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: firstBlock,
    index: 0,
    weight: "40",
    reps: "8",
  });
  state = markSavedVisits(first.state, state, "2026-12-01T08:05:00.000Z");
  const second = mustOpen(
    openVisit(state, {
      dayId: fullB.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  const secondBlock = pullBlockId(second.state, second.visitId);
  state = resetPeak(second.state, {
    movementId: lat.id,
    now: "2026-12-02T08:10:00.000Z",
    visitId: second.visitId,
    blockId: secondBlock,
  });
  state = chooseMovement(program, state, {
    visitId: second.visitId,
    blockId: secondBlock,
    movementId: lat.id,
  });
  assert.deepEqual(rowsOf(state, second.visitId), [
    { weight: "", reps: "" },
    { weight: "", reps: "" },
    { weight: "", reps: "" },
  ]);
  assert.deepEqual(
    peakBefore(state, { movementId: lat.id, excludingVisitId: second.visitId }),
    [],
  );
});

void test("chooseMovement seeds each set from that per-index peak", () => {
  const mixed = mixedPull();
  const lat = movementNamed(mixed.state, "高位下拉");
  const state = chooseMovement(program, mixed.state, {
    visitId: mixed.visitId,
    blockId: pullBlockId(mixed.state, mixed.visitId),
    movementId: lat.id,
  });
  assert.deepEqual(rowsOf(state, mixed.visitId), [
    { weight: "80", reps: "10" },
    { weight: "60", reps: "10" },
    { weight: "", reps: "" },
  ]);
});

void test("an empty row does not create a peak", () => {
  let state = adoptPlan(initialState(program), planFor(4));
  const lat = movementNamed(state, "高位下拉");
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-03",
      now: "2026-12-03T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: pullBlockId(opened.state, opened.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: pullBlockId(state, opened.visitId),
    index: 0,
    weight: "",
    reps: "",
  });
  assert.deepEqual(latestPeak(state, lat.id), []);
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: pullBlockId(state, opened.visitId),
    index: 0,
    weight: "10",
    reps: "",
  });
  assert.deepEqual(latestPeak(state, lat.id), []);
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: pullBlockId(state, opened.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  assert.deepEqual(latestPeak(state, lat.id), [
    { index: 0, weight: 80, reps: 8 },
  ]);
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: pullBlockId(state, opened.visitId),
    index: 0,
    weight: "",
    reps: "",
  });
  assert.deepEqual(latestPeak(state, lat.id), []);
});

void test("a later empty visit does not hide an earlier peak", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const full = dayLabeled(3, "全身 A");
  const upper = dayLabeled(4, "上肢 A");
  const first = mustOpen(
    openVisit(state, {
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  state = adoptPlan(state, planFor(4));
  const second = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 0,
    weight: "",
    reps: "",
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 1,
    weight: "",
    reps: "",
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 2,
    weight: "",
    reps: "",
  });
  assert.deepEqual(latestPeak(state, lat.id), [
    { index: 0, weight: 80, reps: 8 },
  ]);
  assert.equal(movementProgress(state, lat.id)?.trainingDate, "2026-12-01");
});

void test("the same timestamp keeps the later visit", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const full = dayLabeled(3, "全身 A");
  const upper = dayLabeled(4, "上肢 A");
  const now = "2026-12-04T08:00:00.000Z";
  const first = mustOpen(
    openVisit(state, { dayId: full.id, today: "2026-12-01", now }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  state = adoptPlan(state, planFor(4));
  const second = mustOpen(
    openVisit(state, { dayId: upper.id, today: "2026-12-02", now }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 0,
    weight: "90",
    reps: "6",
  });
  assert.deepEqual(latestPeak(state, lat.id), [
    { index: 0, weight: 90, reps: 6 },
  ]);
});

void test("latestPeak and peakBefore follow updatedAt when visits are reversed", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const fullA = dayLabeled(3, "全身 A");
  const fullB = dayLabeled(3, "全身 B");
  const first = mustOpen(
    openVisit(state, {
      dayId: fullA.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: pullBlockId(state, first.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  const second = mustOpen(
    openVisit(state, {
      dayId: fullB.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: pullBlockId(state, second.visitId),
    index: 0,
    weight: "40",
    reps: "8",
  });
  const query = {
    movementId: lat.id,
    excludingVisitId: "visit_999" as VisitId,
  };
  assert.deepEqual(latestPeak(state, lat.id), [
    { index: 0, weight: 40, reps: 8 },
  ]);
  assert.deepEqual(peakBefore(state, query), [
    { index: 0, weight: 80, reps: 8 },
  ]);
  const reversed = { ...state, visits: [...state.visits].reverse() };
  assert.deepEqual(latestPeak(reversed, lat.id), [
    { index: 0, weight: 40, reps: 8 },
  ]);
  assert.deepEqual(peakBefore(reversed, query), [
    { index: 0, weight: 80, reps: 8 },
  ]);
});

void test("lastMovementForCategory follows the latest other visit", () => {
  let state = adoptPlan(initialState(program), planFor(3));
  const lat = movementNamed(state, "高位下拉");
  const pullup = movementNamed(state, "引體向上");
  const pull = categoryNamed("lat_vertical");
  const full = dayLabeled(3, "全身 A");
  const upper = dayLabeled(4, "上肢 A");
  const lower = dayLabeled(4, "上肢 B");
  const first = mustOpen(
    openVisit(state, {
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: pullBlockId(first.state, first.visitId),
    movementId: lat.id,
  });
  state = adoptPlan(state, planFor(4));
  const second = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  assert.equal(
    lastMovementForCategory(second.state, {
      categoryId: pull,
      excludingVisitId: second.visitId,
    }),
    lat.id,
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: pullBlockId(second.state, second.visitId),
    movementId: pullup.id,
  });
  const third = mustOpen(
    openVisit(state, {
      dayId: lower.id,
      today: "2026-12-03",
      now: "2026-12-03T08:00:00.000Z",
    }),
  );
  assert.equal(
    lastMovementForCategory(third.state, {
      categoryId: pull,
      excludingVisitId: third.visitId,
    }),
    pullup.id,
  );
});

void test("adopting another plan keeps the visits already stored", () => {
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const next = adoptPlan(opened.state, planFor(6));
  assert.equal(next.plan?.week.id, "six_day");
  assert.deepEqual(next.movements, opened.state.movements);
  assert.deepEqual(next.visits, opened.state.visits);
  assert.equal(adoptPlan(next, planFor(6)), next);
});

void test("chooseMovement leaves a visit from another week alone", () => {
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const lat = movementNamed(opened.state, "高位下拉");
  const pullup = movementNamed(opened.state, "引體向上");
  let state = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: pullBlockId(opened.state, opened.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: pullBlockId(state, opened.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  const switched = adoptPlan(state, planFor(3));
  const kept = chooseMovement(program, switched, {
    visitId: opened.visitId,
    blockId: pullBlockId(switched, opened.visitId),
    movementId: pullup.id,
  });
  assert.equal(kept, switched);
  assert.equal(rowsOf(kept, opened.visitId)[0]?.weight, "80");
});

void test("addMovement stays on that category", () => {
  const state = initialState(program);
  const category = program.categories[0];
  const other = program.categories[1];
  if (!category || !other) throw new Error("category");
  const added = addMovement(program, state, {
    categoryId: category.id,
    name: "  我的下拉  ",
    gymId: null,
  });
  if (!added.ok) throw new Error(added.reason);
  assert.equal(added.movementId, "user_1");
  const created = added.state.movements.find(
    (item) => item.id === added.movementId,
  );
  assert.equal(created?.name, "我的下拉");
  assert.equal(created.bias, "match");
  assert.equal(created.categoryId, category.id);
  assert.deepEqual(created.gymIds, []);
  assert.deepEqual(created.photoIds, []);
  assert.equal(
    added.state.movements.some(
      (item) => item.id === added.movementId && item.categoryId === other.id,
    ),
    false,
  );
  assert.deepEqual(
    addMovement(program, state, {
      categoryId: category.id,
      name: "   ",
      gymId: null,
    }),
    {
      ok: false,
      reason: "empty_name",
    },
  );
  const longName = `  ${"a".repeat(41)}  `;
  const accepted = addMovement(program, state, {
    categoryId: category.id,
    name: longName,
    gymId: null,
  });
  if (!accepted.ok) throw new Error(accepted.reason);
  assert.equal(
    accepted.state.movements.find((item) => item.id === accepted.movementId)
      ?.name,
    "a".repeat(41),
  );
  const missingCategory = "not_a_real_category";
  if (!isCategoryId(missingCategory)) throw new Error("id");
  assert.deepEqual(
    addMovement(program, state, {
      categoryId: missingCategory,
      name: "動作",
      gymId: null,
    }),
    {
      ok: false,
      reason: "unknown_category",
    },
  );
});

void test("setMovementNote sets that movement and leaves another note empty", () => {
  const state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const pullup = movementNamed(state, "引體向上");
  const noted = setMovementNote(state, {
    movementId: lat.id,
    note: "  窄握  ",
  });
  if (!noted.ok) throw new Error(noted.reason);
  assert.equal(
    noted.state.movements.find((item) => item.id === lat.id)?.note,
    "  窄握  ",
  );
  assert.equal(
    noted.state.movements.find((item) => item.id === pullup.id)?.note,
    "",
  );
});

void test("setMovementNote returns the same state when the note is unchanged", () => {
  const state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const noted = setMovementNote(state, { movementId: lat.id, note: "窄握" });
  if (!noted.ok) throw new Error(noted.reason);
  const again = setMovementNote(noted.state, {
    movementId: lat.id,
    note: "窄握",
  });
  if (!again.ok) throw new Error(again.reason);
  assert.equal(again.state, noted.state);
});

void test("setMovementNote rejects an unknown movement", () => {
  const missing = "missing_move";
  if (!isMovementId(missing)) throw new Error(missing);
  assert.deepEqual(
    setMovementNote(initialState(program), {
      movementId: missing,
      note: "窄握",
    }),
    {
      ok: false,
      reason: "unknown_movement",
    },
  );
});

void test("setMovementNote clears a note with an empty string", () => {
  const state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const noted = setMovementNote(state, { movementId: lat.id, note: "窄握" });
  if (!noted.ok) throw new Error(noted.reason);
  const cleared = setMovementNote(noted.state, {
    movementId: lat.id,
    note: "",
  });
  if (!cleared.ok) throw new Error(cleared.reason);
  assert.equal(
    cleared.state.movements.find((item) => item.id === lat.id)?.note,
    "",
  );
});

void test("removeMovement fails once a visit references it", () => {
  const state = initialState(program);
  const category = program.categories.find(
    (item) => item.id === "lat_vertical",
  );
  if (!category) throw new Error("category");
  const added = addMovement(program, state, {
    categoryId: category.id,
    name: "我的下拉",
    gymId: null,
  });
  if (!added.ok) throw new Error(added.reason);
  const removed = removeMovement(added.state, { movementId: added.movementId });
  if (!removed.ok) throw new Error(removed.reason);
  assert.equal(
    removed.state.movements.some((item) => item.id === added.movementId),
    false,
  );
  assert.deepEqual(
    removeMovement(removed.state, { movementId: added.movementId }),
    { ok: false, reason: "unknown" },
  );
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(adoptPlan(added.state, planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: pullBlockId(opened.state, opened.visitId),
    movementId: added.movementId,
  });
  assert.deepEqual(removeMovement(chosen, { movementId: added.movementId }), {
    ok: false,
    reason: "logged",
  });
});

void test("the session whose sets changed on save becomes the peak", () => {
  const lat = movementNamed(initialState(program), "高位下拉");
  const fullA = dayLabeled(3, "全身 A");
  const fullB = dayLabeled(3, "全身 B");
  const openedA = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(3)), {
      dayId: fullA.id,
      today: "2026-12-04",
      now: "2026-12-04T01:00:00.000Z",
    }),
  );
  const openedB = mustOpen(
    openVisit(openedA.state, {
      dayId: fullB.id,
      today: "2026-12-04",
      now: "2026-12-04T02:00:00.000Z",
    }),
  );
  let withB = chooseMovement(program, openedB.state, {
    visitId: openedB.visitId,
    blockId: pullBlockId(openedB.state, openedB.visitId),
    movementId: lat.id,
  });
  withB = editSet(withB, {
    visitId: openedB.visitId,
    blockId: pullBlockId(withB, openedB.visitId),
    index: 0,
    weight: "50",
    reps: "5",
  });
  const savedB = markSavedVisits(
    openedB.state,
    withB,
    "2026-12-04T02:05:00.000Z",
  );
  assert.equal(latestPeak(savedB, lat.id)[0]?.weight, 50);
  let withA = chooseMovement(program, savedB, {
    visitId: openedA.visitId,
    blockId: pullBlockId(savedB, openedA.visitId),
    movementId: lat.id,
  });
  withA = editSet(withA, {
    visitId: openedA.visitId,
    blockId: pullBlockId(withA, openedA.visitId),
    index: 0,
    weight: "80",
    reps: "8",
  });
  assert.equal(latestPeak(withA, lat.id)[0]?.weight, 50);
  const savedA = markSavedVisits(savedB, withA, "2026-12-04T03:00:00.000Z");
  assert.equal(latestPeak(savedA, lat.id)[0]?.weight, 80);
  assert.equal(
    markSavedVisits(savedA, savedA, "2026-12-04T04:00:00.000Z"),
    savedA,
  );
});

void test("a movement from another category is ignored", () => {
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const curl = movementNamed(opened.state, "啞鈴彎舉");
  const next = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: pullBlockId(opened.state, opened.visitId),
    movementId: curl.id,
  });
  assert.equal(rowsOf(next, opened.visitId).length, upper.blocks[0]?.sets);
  assert.equal(next.visits[0]?.slots[0]?.movementId, null);
});

void test("adopting the same week keeps the plan id", () => {
  const first = planFor(3);
  const state = adoptPlan(initialState(program), first);
  assert.equal(adoptPlan(state, first).plan?.id, state.plan?.id);
  assert.notEqual(adoptPlan(state, planFor(4)).plan?.id, state.plan?.id);
  const replaced = adoptPlan(state, planFor(3, 4));
  assert.notEqual(replaced.plan?.id, state.plan?.id);
  assert.equal(replaced.plan?.week.dayCount, 3);
});

function twoChestBlocks() {
  const flat = categoryNamed("chest_horizontal");
  let board = addCategory(program, emptyBoard(program, 3), {
    dayIndex: 0,
    categoryId: flat,
  });
  board = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  const created = board.days[0]?.blocks ?? [];
  return {
    board,
    kept: present(created[0], "blocks"),
    edited: present(created[1], "blocks"),
  };
}

function shiftEditedChest(
  board: ReturnType<typeof twoChestBlocks>["board"],
  editedId: BlockId,
) {
  let next = setBlockReps(board, {
    dayIndex: 0,
    blockId: editedId,
    reps: [8, 12],
  });
  next = stepSets(next, { dayIndex: 0, blockId: editedId, direction: 1 });
  return shiftCategory(next, {
    dayIndex: 0,
    blockId: editedId,
    direction: -1,
  });
}

function slotRow(
  state: AppState,
  blockId: BlockId,
): { weight: string; reps: string } | undefined {
  const visit = state.visits[0];
  if (!visit) return undefined;
  return visit.slots.find((slot) => slot.blockId === blockId)?.rows[0];
}

void test("two blocks of one category keep their own reps and logged sets", () => {
  const pair = twoChestBlocks();
  const board = shiftEditedChest(pair.board, pair.edited.id);
  const moved = present(board.days[0], "day").blocks;
  assert.equal(present(moved[0], "moved").id, pair.edited.id);
  assert.deepEqual(present(moved[0], "moved").reps, [8, 12]);
  assert.equal(present(moved[0], "moved").sets, 4);
  assert.equal(present(moved[1], "kept").id, pair.kept.id);
  assert.deepEqual(present(moved[1], "kept").reps, [6, 10]);
  assert.equal(present(moved[1], "kept").sets, 3);
  const weekPlan = present(boardWeek(board), "week");
  const dayId = present(present(weekPlan.days[0], "day").id, "day");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), { week: weekPlan }), {
      dayId,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const bench = movementNamed(opened.state, "槓鈴臥推");
  let state = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: pair.kept.id,
    movementId: bench.id,
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: pair.kept.id,
    index: 0,
    weight: "80",
    reps: "8",
  });
  assert.deepEqual(slotRow(state, pair.kept.id), {
    weight: "80",
    reps: "8",
  });
  assert.deepEqual(slotRow(state, pair.edited.id), {
    weight: "",
    reps: "",
  });
  const remaining = present(
    boardWeek(removeCategory(board, { dayIndex: 0, blockId: pair.edited.id })),
    "week",
  );
  assert.deepEqual(
    present(remaining.days[0], "day").blocks.map((block) => ({
      id: block.id,
      reps: [...block.reps],
    })),
    [{ id: pair.kept.id, reps: [6, 10] }],
  );
  const adopted = adoptPlan(state, { week: remaining });
  assert.deepEqual(slotRow(adopted, pair.kept.id), {
    weight: "80",
    reps: "8",
  });
  assert.equal(present(slotRow(adopted, pair.edited.id), "edited").weight, "");
  const roundTrip = parseSnapshot(toSnapshot(state), program);
  assert.deepEqual(slotRow(roundTrip, pair.kept.id), {
    weight: "80",
    reps: "8",
  });
  assert.deepEqual(slotRow(roundTrip, pair.edited.id), {
    weight: "",
    reps: "",
  });
  assert.deepEqual(
    present(present(roundTrip.plan, "plan").week.days[0], "day").blocks.map(
      (block) => ({
        id: block.id,
        reps: [...block.reps],
        sets: block.sets,
      }),
    ),
    [
      { id: pair.edited.id, reps: [8, 12], sets: 4 },
      { id: pair.kept.id, reps: [6, 10], sets: 3 },
    ],
  );
});

void test("storedVisits drops a new visit unless it came from an RP log, and edited slots stay saved", () => {
  const saved = initialState(program);
  const upper = dayLabeled(4, "上肢 A");
  const opened = mustOpen(
    openVisit(adoptPlan(saved, planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  assert.deepEqual(storedVisits(saved, opened.state), []);
  const visit = opened.state.visits[0];
  if (!visit) throw new Error("visit");
  const imported = { ...visit, rpLogId: "4" };
  const kept = storedVisits(saved, { ...opened.state, visits: [imported] });
  assert.equal(kept.length, 1);
  assert.equal(kept[0], imported);
  const blockId = visit.slots[0]?.blockId;
  if (!blockId) throw new Error("block");
  const edited = editSet(opened.state, {
    visitId: opened.visitId,
    blockId,
    index: 0,
    weight: "80",
    reps: "8",
  });
  const sealed = storedVisits(opened.state, edited);
  assert.equal(sealed[0], opened.state.visits[0]);
  assert.deepEqual(sealed[0]?.slots, opened.state.visits[0]?.slots);
  const same = storedVisits(opened.state, opened.state);
  assert.equal(same[0], opened.state.visits[0]);
});

void test("save, load, and rename keep a plan", () => {
  const placed = planFor(3);
  const other = planFor(4);
  assert.deepEqual(
    savePlan(initialState(program), {
      name: "   ",
      overwrite: false,
      plan: placed,
    }),
    {
      ok: false,
      reason: "empty_name",
    },
  );
  const longPlan = `  ${"課".repeat(41)}  `;
  const savedLong = mustOk(
    savePlan(initialState(program), {
      name: longPlan,
      overwrite: false,
      plan: placed,
    }),
  );
  assert.equal(savedLong.state.library[0]?.name, "課".repeat(41));
  const saved = mustOk(
    savePlan(initialState(program), {
      name: "手排",
      overwrite: false,
      plan: placed,
    }),
  );
  assert.equal(saved.state.library[0]?.name, "手排");
  assert.deepEqual(
    savePlan(saved.state, { name: "手排", overwrite: false, plan: other }),
    {
      ok: false,
      reason: "needs_overwrite",
    },
  );
  const overwritten = mustOk(
    savePlan(saved.state, {
      name: "手排",
      overwrite: true,
      plan: other,
    }),
  );
  assert.equal(overwritten.state.library.length, 1);
  assert.equal(overwritten.state.plan?.week.id, "four_day");
  const loaded = loadPlan(adoptPlan(overwritten.state, planFor(6)), {
    planId: overwritten.planId,
    replace: true,
  });
  const loadedOk = mustOk(loaded);
  assert.equal(loadedOk.state.plan?.id, overwritten.planId);
  assert.equal(present(loadedOk.state.plan, "plan").week.id, "four_day");
  const renamed = mustOk(
    renameSavedPlan(loadedOk.state, {
      planId: overwritten.planId,
      name: "新手排",
    }),
  );
  assert.equal(renamed.state.library[0]?.name, "新手排");
  assert.equal(renamed.state.plan?.week.id, "four_day");
});

void test("saving over a name that belongs to another plan copies the active week", () => {
  const first = savePlan(initialState(program), {
    name: "甲",
    overwrite: false,
    plan: planFor(3),
  });
  if (!first.ok) throw new Error(first.reason);
  const second = savePlan(first.state, {
    name: "乙",
    overwrite: false,
    plan: planFor(4),
  });
  if (!second.ok) throw new Error(second.reason);
  const overwritten = savePlan(second.state, {
    name: "甲",
    overwrite: true,
    plan: planFor(4),
  });
  if (!overwritten.ok) throw new Error(overwritten.reason);
  assert.equal(overwritten.state.library.length, 2);
  assert.equal(
    overwritten.state.library.find((item) => item.name === "甲")?.week.dayCount,
    4,
  );
  assert.notEqual(overwritten.planId, first.planId);
});

void test("removeSavedPlan drops a name and rejects a miss", () => {
  const saved = savePlan(initialState(program), {
    name: "甲",
    overwrite: false,
    plan: planFor(3),
  });
  if (!saved.ok) throw new Error(saved.reason);
  assert.deepEqual(
    removeSavedPlan(saved.state, { planId: "plan_9" as typeof saved.planId }),
    {
      ok: false,
      reason: "unknown_plan",
    },
  );
  const removed = removeSavedPlan(saved.state, { planId: saved.planId });
  if (!removed.ok) throw new Error(removed.reason);
  assert.deepEqual(removed.state.library, []);
  assert.equal(removed.state.plan?.id, saved.planId);
});

void test("addMovement rejects an unknown category or gym", () => {
  assert.deepEqual(
    addMovement(program, initialState(program), {
      categoryId: "missing" as CategoryId,
      name: "臥推",
      gymId: null,
    }),
    { ok: false, reason: "unknown_category" },
  );
  assert.deepEqual(
    addMovement(program, initialState(program), {
      categoryId: categoryNamed("chest_horizontal"),
      name: "臥推",
      gymId: "gym_9" as never,
    }),
    { ok: false, reason: "unknown_gym" },
  );
});

void test("saving the same named plan again keeps the library entry", () => {
  const saved = savePlan(initialState(program), {
    name: "甲",
    overwrite: false,
    plan: planFor(3),
  });
  if (!saved.ok) throw new Error(saved.reason);
  const again = savePlan(saved.state, {
    name: "甲",
    overwrite: true,
    plan: planFor(3),
  });
  if (!again.ok) throw new Error(again.reason);
  assert.equal(again.planId, saved.planId);
  assert.equal(again.state.library.length, 1);
});

void test("photos add, reject misses, and move inside the list", () => {
  const movement = initialState(program).movements[0];
  if (!movement) throw new Error("movement");
  assert.deepEqual(
    addPhoto(initialState(program), {
      movementId: "mv_missing" as typeof movement.id,
    }),
    {
      ok: false,
      reason: "unknown_movement",
    },
  );
  const first = addPhoto(initialState(program), { movementId: movement.id });
  if (!first.ok) throw new Error(first.reason);
  const second = addPhoto(first.state, { movementId: movement.id });
  if (!second.ok) throw new Error(second.reason);
  assert.deepEqual(
    removePhoto(second.state, {
      movementId: "mv_missing" as typeof movement.id,
      photoId: first.photoId,
    }),
    {
      ok: false,
      reason: "unknown_movement",
    },
  );
  assert.deepEqual(
    removePhoto(second.state, {
      movementId: movement.id,
      photoId: "photo_9" as typeof first.photoId,
    }),
    {
      ok: false,
      reason: "unknown_photo",
    },
  );
  assert.deepEqual(
    movePhoto(second.state, {
      movementId: movement.id,
      photoId: first.photoId,
      direction: "up",
    }),
    {
      ok: false,
      reason: "at_edge",
    },
  );
  const moved = movePhoto(second.state, {
    movementId: movement.id,
    photoId: first.photoId,
    direction: "down",
  });
  if (!moved.ok) throw new Error(moved.reason);
  assert.deepEqual(
    moved.state.movements.find((item) => item.id === movement.id)?.photoIds,
    [second.photoId, first.photoId],
  );
  const gone = removePhoto(moved.state, {
    movementId: movement.id,
    photoId: first.photoId,
  });
  if (!gone.ok) throw new Error(gone.reason);
  assert.deepEqual(
    gone.state.movements.find((item) => item.id === movement.id)?.photoIds,
    [second.photoId],
  );
  assert.deepEqual(
    movePhoto(gone.state, {
      movementId: movement.id,
      photoId: "photo_9" as typeof first.photoId,
      direction: "down",
    }),
    {
      ok: false,
      reason: "unknown_photo",
    },
  );
});

function chestBoard() {
  return addCategory(program, emptyBoard(program, 3), {
    dayIndex: 0,
    categoryId: categoryNamed("chest_horizontal"),
  });
}

void test("recentSessions returns the newest ten and drops another day, plan, or unfinished slot", () => {
  const upper = dayLabeled(4, "上肢 A");
  const otherDay = dayLabeled(4, "上肢 B");
  let state = adoptPlan(initialState(program), planFor(4));
  const lat = movementNamed(state, "高位下拉");
  const planId = present(state.plan?.id, "plan");
  const start = Date.parse("2026-12-04T08:00:00.000Z");
  const step = SESSION_WINDOW_MS + 1;
  const ids: VisitId[] = [];
  for (let index = 0; index < 11; index += 1) {
    const now = new Date(start + index * step).toISOString();
    const opened = mustOpen(
      openVisit(state, { dayId: upper.id, today: "2026-12-04", now }),
    );
    state = opened.state;
    const blockId = pullBlockId(state, opened.visitId);
    state = chooseMovement(program, state, {
      visitId: opened.visitId,
      blockId,
      movementId: lat.id,
    });
    state = editSet(state, {
      visitId: opened.visitId,
      blockId,
      index: 0,
      weight: String(40 + index),
      reps: "8",
    });
    ids.push(opened.visitId);
  }
  const firstId = present(ids[0], "visit");
  const blockId = pullBlockId(state, firstId);
  const unfinishedAt = new Date(start + 11 * step).toISOString();
  const unfinished = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: unfinishedAt,
    }),
  );
  state = chooseMovement(program, unfinished.state, {
    visitId: unfinished.visitId,
    blockId,
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: unfinished.visitId,
    blockId,
    index: 0,
    weight: "10",
    reps: "",
  });
  const other = mustOpen(
    openVisit(state, {
      dayId: otherDay.id,
      today: "2026-12-04",
      now: unfinishedAt,
    }),
  );
  state = chooseMovement(program, other.state, {
    visitId: other.visitId,
    blockId: pullBlockId(other.state, other.visitId),
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: other.visitId,
    blockId: pullBlockId(state, other.visitId),
    index: 0,
    weight: "70",
    reps: "8",
  });
  const current = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: new Date(start + 12 * step).toISOString(),
    }),
  );
  state = chooseMovement(program, current.state, {
    visitId: current.visitId,
    blockId,
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: current.visitId,
    blockId,
    index: 0,
    weight: "90",
    reps: "8",
  });
  const named = savePlan(state, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!named.ok) throw new Error(named.reason);
  const chestPlan = {
    week: placedWeek(program, 4, {
      categoryId: categoryNamed("chest_horizontal"),
    }),
  };
  const switched = savePlan(named.state, {
    name: "乙",
    overwrite: false,
    plan: chestPlan,
  });
  if (!switched.ok) throw new Error(switched.reason);
  const chestOpened = mustOpen(
    openVisit(switched.state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: new Date(start + 13 * step).toISOString(),
    }),
  );
  const bench = movementNamed(chestOpened.state, "槓鈴臥推");
  const chestBlock = chestOpened.state.visits.find(
    (visit) => visit.id === chestOpened.visitId,
  )?.slots[0]?.blockId;
  if (!chestBlock) throw new Error("block");
  assert.equal(chestBlock, blockId);
  state = chooseMovement(program, chestOpened.state, {
    visitId: chestOpened.visitId,
    blockId: chestBlock,
    movementId: bench.id,
  });
  state = editSet(state, {
    visitId: chestOpened.visitId,
    blockId: chestBlock,
    index: 0,
    weight: "100",
    reps: "5",
  });
  const sessions = recentSessions(state, {
    planId,
    dayId: upper.id,
    blockId,
    movementId: lat.id,
    excludingVisitId: current.visitId,
  });
  const newestFirst = ids.slice(1).reverse();
  assert.deepEqual(
    sessions.map((session) => session.visitId),
    newestFirst,
  );
  assert.equal(sessions.length, 10);
  assert.equal(sessions[0]?.movementId, lat.id);
  assert.deepEqual(sessions[0].sets, [{ index: 0, weight: 50, reps: 8 }]);
  assert.equal(sessions[0].trainingDate, "2026-12-04");
  assert.equal(
    sessions.some(
      (session) =>
        session.visitId === current.visitId ||
        session.visitId === unfinished.visitId,
    ),
    false,
  );
  const two = recentSessions(state, {
    planId,
    dayId: upper.id,
    blockId,
    movementId: lat.id,
    excludingVisitId: current.visitId,
    limit: 2,
  });
  assert.deepEqual(
    two.map((session) => session.visitId),
    newestFirst.slice(0, 2),
  );
});

void test("recentSessions drops a different block on the same day", () => {
  const flat = categoryNamed("chest_horizontal");
  let board = addCategory(program, emptyBoard(program, 3), {
    dayIndex: 0,
    categoryId: flat,
  });
  board = addCategory(program, board, { dayIndex: 0, categoryId: flat });
  const kept = present(board.days[0]?.blocks[0], "board");
  const other = present(board.days[0]?.blocks[1], "board");
  const weekPlan = present(boardWeek(board), "board");
  const dayId = present(weekPlan.days[0]?.id, "board");
  let state = adoptPlan(initialState(program), { week: weekPlan });
  const bench = movementNamed(state, "槓鈴臥推");
  const planId = present(state.plan?.id, "plan");
  const opened = mustOpen(
    openVisit(state, {
      dayId,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: kept.id,
    movementId: bench.id,
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: kept.id,
    index: 0,
    weight: "80",
    reps: "8",
  });
  state = chooseMovement(program, state, {
    visitId: opened.visitId,
    blockId: other.id,
    movementId: bench.id,
  });
  state = editSet(state, {
    visitId: opened.visitId,
    blockId: other.id,
    index: 0,
    weight: "60",
    reps: "8",
  });
  const later = new Date(
    Date.parse("2026-12-04T08:00:00.000Z") + SESSION_WINDOW_MS + 1,
  ).toISOString();
  const current = mustOpen(
    openVisit(state, { dayId, today: "2026-12-04", now: later }),
  );
  const keptSessions = recentSessions(current.state, {
    planId,
    dayId,
    blockId: kept.id,
    movementId: bench.id,
    excludingVisitId: current.visitId,
  });
  const otherSessions = recentSessions(current.state, {
    planId,
    dayId,
    blockId: other.id,
    movementId: bench.id,
    excludingVisitId: current.visitId,
  });
  assert.deepEqual(
    keptSessions.map((session) => session.sets),
    [[{ index: 0, weight: 80, reps: 8 }]],
  );
  assert.deepEqual(
    otherSessions.map((session) => session.sets),
    [[{ index: 0, weight: 60, reps: 8 }]],
  );
  assert.equal(keptSessions[0]?.visitId, opened.visitId);
  assert.equal(otherSessions[0]?.visitId, opened.visitId);
});

void test("recentSessions keeps only the selected movement on that block", () => {
  const upper = dayLabeled(4, "上肢 A");
  let state = adoptPlan(initialState(program), planFor(4));
  const lat = movementNamed(state, "高位下拉");
  const pullup = movementNamed(state, "引體向上");
  const planId = state.plan?.id;
  if (!planId) throw new Error("plan");
  const opened = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: pullBlockId(opened.state, opened.visitId),
    movementId: lat.id,
  });
  const blockId = pullBlockId(state, opened.visitId);
  state = editSet(state, {
    visitId: opened.visitId,
    blockId,
    index: 0,
    weight: "80",
    reps: "8",
  });
  const saved = markSavedVisits(
    opened.state,
    state,
    "2026-12-04T08:00:00.000Z",
  );
  let edited = chooseMovement(program, saved, {
    visitId: opened.visitId,
    blockId,
    movementId: pullup.id,
  });
  edited = editSet(edited, {
    visitId: opened.visitId,
    blockId,
    index: 0,
    weight: "10",
    reps: "5",
  });
  const later = new Date(
    Date.parse("2026-12-04T08:00:00.000Z") + SESSION_WINDOW_MS + 1,
  ).toISOString();
  const archived = markSavedVisits(saved, edited, later);
  const current = mustOpen(
    openVisit(archived, {
      dayId: upper.id,
      today: "2026-12-04",
      now: new Date(Date.parse(later) + SESSION_WINDOW_MS + 1).toISOString(),
    }),
  );
  const pullupSessions = recentSessions(current.state, {
    planId,
    dayId: upper.id,
    blockId,
    movementId: pullup.id,
    excludingVisitId: current.visitId,
  });
  const latSessions = recentSessions(current.state, {
    planId,
    dayId: upper.id,
    blockId,
    movementId: lat.id,
    excludingVisitId: current.visitId,
  });
  assert.equal(pullupSessions.length, 1);
  assert.equal(pullupSessions[0]?.visitId, opened.visitId);
  assert.equal(pullupSessions[0].movementId, pullup.id);
  assert.deepEqual(pullupSessions[0].sets, [{ index: 0, weight: 10, reps: 5 }]);
  assert.equal(pullupSessions[0].updatedAt, later);
  assert.equal(latSessions.length, 1);
  assert.equal(latSessions[0]?.movementId, lat.id);
  assert.deepEqual(latSessions[0].sets, [{ index: 0, weight: 80, reps: 8 }]);
  assert.notEqual(latSessions[0].visitId, opened.visitId);
  assert.equal(latSessions[0].updatedAt, "2026-12-04T08:00:00.000Z");
});

void test("recentSessions limit counts only the selected movement", () => {
  const upper = dayLabeled(4, "上肢 A");
  let state = adoptPlan(initialState(program), planFor(4));
  const lat = movementNamed(state, "高位下拉");
  const pullup = movementNamed(state, "引體向上");
  const planId = state.plan?.id;
  if (!planId) throw new Error("plan");
  const start = Date.parse("2026-12-04T08:00:00.000Z");
  const step = SESSION_WINDOW_MS + 1;
  const first = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: new Date(start).toISOString(),
    }),
  );
  state = first.state;
  const blockId = pullBlockId(state, first.visitId);
  state = chooseMovement(program, state, {
    visitId: first.visitId,
    blockId,
    movementId: lat.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId,
    index: 0,
    weight: "40",
    reps: "8",
  });
  for (let index = 1; index <= 10; index += 1) {
    const opened = mustOpen(
      openVisit(state, {
        dayId: upper.id,
        today: "2026-12-04",
        now: new Date(start + index * step).toISOString(),
      }),
    );
    state = chooseMovement(program, opened.state, {
      visitId: opened.visitId,
      blockId,
      movementId: pullup.id,
    });
    state = editSet(state, {
      visitId: opened.visitId,
      blockId,
      index: 0,
      weight: String(10 + index),
      reps: "5",
    });
  }
  const current = mustOpen(
    openVisit(state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: new Date(start + 11 * step).toISOString(),
    }),
  );
  const sessions = recentSessions(current.state, {
    planId,
    dayId: upper.id,
    blockId,
    movementId: lat.id,
    excludingVisitId: current.visitId,
  });
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0]?.visitId, first.visitId);
  assert.equal(sessions[0].movementId, lat.id);
  assert.deepEqual(sessions[0].sets, [{ index: 0, weight: 40, reps: 8 }]);
});

void test("an equal draft write keeps the state and adopting that board clears the draft", () => {
  const board = chestBoard();
  const drafted = setDraft(initialState(program), board);
  assert.equal(drafted.draft, board);
  const copy = {
    dayCount: board.dayCount,
    days: board.days.map((dayPlan) => ({
      id: dayPlan.id,
      label: dayPlan.label,
      blocks: dayPlan.blocks.map((block) => ({
        id: block.id,
        categoryId: block.categoryId,
        sets: block.sets,
        reps: [block.reps[0], block.reps[1]] as const,
      })),
    })),
  };
  assert.equal(setDraft(drafted, copy), drafted);
  const blank = initialState(program);
  assert.equal(setDraft(blank, null), blank);
  assert.equal(
    findVisit(blank, { dayId: "full_a" as never, today: "2026-01-01" }),
    null,
  );
  const savedOnly = savePlan(blank, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!savedOnly.ok) throw new Error(savedOnly.reason);
  const idle = { ...savedOnly.state, plan: null };
  const loadedIdle = loadPlan(idle, {
    planId: savedOnly.planId,
    replace: false,
  });
  if (!loadedIdle.ok) throw new Error(loadedIdle.reason);
  assert.equal(loadedIdle.state.plan?.id, savedOnly.planId);
  assert.deepEqual(
    latestPeak(
      blank,
      "missing_movement" as (typeof blank.movements)[number]["id"],
    ),
    [],
  );
  const week = boardWeek(board);
  if (!week) throw new Error("week");
  const adopted = adoptPlan(drafted, { week });
  assert.equal(adopted.draft, null);
  assert.equal(adopted.plan?.week.days[0]?.blocks[0]?.sets, 3);
});

void test("saving clears a draft, reloading the active plan keeps one, and loading another plan drops it", () => {
  const board = chestBoard();
  const week = boardWeek(board);
  if (!week) throw new Error("week");
  const drafted = setDraft(initialState(program), board);
  const failed = savePlan(drafted, {
    name: " ",
    overwrite: false,
    plan: { week },
  });
  assert.equal(failed.ok, false);
  assert.equal(drafted.draft, board);
  const saved = savePlan(drafted, {
    name: "甲",
    overwrite: false,
    plan: { week },
  });
  if (!saved.ok) throw new Error(saved.reason);
  assert.equal(saved.state.draft, null);
  const edited = setDraft(saved.state, board);
  const reloaded = loadPlan(edited, { planId: saved.planId, replace: false });
  if (!reloaded.ok) throw new Error(reloaded.reason);
  assert.equal(reloaded.state, edited);
  const otherBoard = addCategory(program, emptyBoard(program, 4), {
    dayIndex: 0,
    categoryId: categoryNamed("lat_vertical"),
  });
  const otherWeek = boardWeek(otherBoard);
  if (!otherWeek) throw new Error("other");
  const other = savePlan(reloaded.state, {
    name: "乙",
    overwrite: false,
    plan: { week: otherWeek },
  });
  if (!other.ok) throw new Error(other.reason);
  const withDraft = setDraft(other.state, board);
  const loaded = loadPlan(withDraft, { planId: saved.planId, replace: false });
  if (!loaded.ok) throw new Error(loaded.reason);
  assert.equal(loaded.state.draft, null);
  assert.equal(loaded.state.plan?.id, saved.planId);
});
