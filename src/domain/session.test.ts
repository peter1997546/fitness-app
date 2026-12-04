import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import {
  isCategoryId,
  loadProgram,
  week,
  type Day,
  type Program,
  type Slot,
  type VisitId,
  type WeekId,
} from "./program";
import {
  addMovement,
  chooseMovement,
  editSet,
  initialState,
  lastMovementForSlot,
  latestPeak,
  markSavedVisits,
  movementProgress,
  openVisit,
  peakBefore,
  removeMovement,
  setWeek,
  type AppState,
  type Movement,
  type OpenVisitResult,
  type SetRow,
} from "./session";

const program = loadProgram(programSource);

function movementNamed(state: AppState, name: string): Movement {
  const found = state.movements.find((item) => item.name === name);
  if (!found) throw new Error(name);
  return found;
}

function slotNamed(source: Program, id: string): Slot {
  const found = source.slots.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found;
}

function dayLabeled(source: Program, weekId: WeekId, label: string): Day {
  const found = week(source, { weekId }).days.find((item) => item.label === label);
  if (!found) throw new Error(label);
  return found;
}

function mustOpen(result: OpenVisitResult): { state: AppState; visitId: VisitId } {
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function rowsOf(state: AppState, visitId: VisitId, slotId: Slot["id"]): readonly SetRow[] {
  const visit = state.visits.find((item) => item.id === visitId);
  const log = visit?.slots.find((item) => item.slotId === slotId);
  if (!log) throw new Error("slot");
  return log.rows;
}

test("openVisit reuses the same day and date", () => {
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const first = mustOpen(
    openVisit(program, initialState(program), {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const second = mustOpen(
    openVisit(program, first.state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T09:00:00.000Z",
    }),
  );
  assert.equal(first.visitId, "visit_1");
  assert.equal(second.visitId, first.visitId);
  assert.equal(second.state.visits.length, 1);
  const third = mustOpen(
    openVisit(program, second.state, {
      weekId: "four_day",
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
  assert.equal(created.slots[0]?.rows.length, upper.blocks[0]?.sets);
  assert.deepEqual(created.slots[0]?.rows[0], { weight: "", reps: "" });
});

test("openVisit rejects a day from another week", () => {
  const full = dayLabeled(program, "three_day", "全身 A");
  const result = openVisit(program, initialState(program), {
    weekId: "four_day",
    dayId: full.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  assert.deepEqual(result, { ok: false, reason: "unknown_day" });
});

test("a two-set prescription seeds only indexes 0 and 1 from a four-set peak", () => {
  let state = initialState(program);
  const curl = movementNamed(state, "啞鈴彎舉");
  const curlSlot = slotNamed(program, "curl");
  const pullDay = dayLabeled(program, "five_day", "拉");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const first = mustOpen(
    openVisit(program, state, {
      weekId: "five_day",
      dayId: pullDay.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    slotId: curlSlot.id,
    movementId: curl.id,
  });
  for (const [index, weight] of [
    [0, "40"],
    [1, "35"],
    [2, "30"],
    [3, "25"],
  ] as const) {
    state = editSet(state, { visitId: first.visitId, slotId: curlSlot.id, index, weight, reps: "10" });
  }
  const second = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    slotId: curlSlot.id,
    movementId: curl.id,
  });
  assert.deepEqual(rowsOf(state, second.visitId, curlSlot.id), [
    { weight: "40", reps: "10" },
    { weight: "35", reps: "10" },
  ]);
});

test("a gap in the peak stays empty in the new prescription", () => {
  let state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const pull = slotNamed(program, "vertical_pull");
  const full = dayLabeled(program, "three_day", "全身 A");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const first = mustOpen(
    openVisit(program, state, {
      weekId: "three_day",
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, { visitId: first.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: first.visitId, slotId: pull.id, index: 0, weight: "80", reps: "8" });
  state = editSet(state, { visitId: first.visitId, slotId: pull.id, index: 2, weight: "70", reps: "6" });
  const second = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, { visitId: second.visitId, slotId: pull.id, movementId: lat.id });
  assert.deepEqual(rowsOf(state, second.visitId, pull.id), [
    { weight: "80", reps: "8" },
    { weight: "", reps: "" },
    { weight: "70", reps: "6" },
  ]);
});

test("chooseMovement seeds from the other visit, not the one being edited", () => {
  let state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const pullup = movementNamed(state, "引體向上");
  const pull = slotNamed(program, "vertical_pull");
  const full = dayLabeled(program, "three_day", "全身 A");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const first = mustOpen(
    openVisit(program, state, {
      weekId: "three_day",
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, { visitId: first.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: first.visitId, slotId: pull.id, index: 0, weight: "80", reps: "8" });
  const second = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, { visitId: second.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: second.visitId, slotId: pull.id, index: 0, weight: "50", reps: "5" });
  const kept = chooseMovement(program, state, { visitId: second.visitId, slotId: pull.id, movementId: lat.id });
  assert.equal(rowsOf(kept, second.visitId, pull.id)[0]?.weight, "50");
  state = chooseMovement(program, kept, { visitId: second.visitId, slotId: pull.id, movementId: pullup.id });
  state = chooseMovement(program, state, { visitId: second.visitId, slotId: pull.id, movementId: lat.id });
  assert.equal(rowsOf(state, second.visitId, pull.id)[0]?.weight, "80");
  assert.equal(rowsOf(state, second.visitId, pull.id)[0]?.reps, "8");
});

test("editSet on the current visit does not change peakBefore", () => {
  let state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const pull = slotNamed(program, "vertical_pull");
  const full = dayLabeled(program, "three_day", "全身 A");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const first = mustOpen(
    openVisit(program, state, {
      weekId: "three_day",
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, { visitId: first.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: first.visitId, slotId: pull.id, index: 0, weight: "80", reps: "8" });
  const second = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, { visitId: second.visitId, slotId: pull.id, movementId: lat.id });
  const before = peakBefore(state, { movementId: lat.id, excludingVisitId: second.visitId });
  state = editSet(state, { visitId: second.visitId, slotId: pull.id, index: 0, weight: "99", reps: "9" });
  state = editSet(state, { visitId: second.visitId, slotId: pull.id, index: 0, weight: "90", reps: "5" });
  assert.deepEqual(peakBefore(state, { movementId: lat.id, excludingVisitId: second.visitId }), before);
  assert.deepEqual(rowsOf(state, second.visitId, pull.id)[0], { weight: "90", reps: "5" });
  assert.deepEqual(rowsOf(state, second.visitId, pull.id)[1], { weight: "", reps: "" });
  assert.deepEqual(rowsOf(state, first.visitId, pull.id)[0], { weight: "80", reps: "8" });
});

test("an empty row does not create a peak", () => {
  let state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const pull = slotNamed(program, "vertical_pull");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const opened = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-03",
      now: "2026-12-03T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, opened.state, { visitId: opened.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: opened.visitId, slotId: pull.id, index: 0, weight: "", reps: "" });
  assert.deepEqual(latestPeak(state, lat.id), []);
  state = editSet(state, { visitId: opened.visitId, slotId: pull.id, index: 0, weight: "10", reps: "" });
  assert.deepEqual(latestPeak(state, lat.id), []);
  state = editSet(state, { visitId: opened.visitId, slotId: pull.id, index: 0, weight: "80", reps: "8" });
  assert.deepEqual(latestPeak(state, lat.id), [{ index: 0, weight: 80, reps: 8 }]);
  state = editSet(state, { visitId: opened.visitId, slotId: pull.id, index: 0, weight: "", reps: "" });
  assert.deepEqual(latestPeak(state, lat.id), []);
});

test("a later empty visit does not hide an earlier peak", () => {
  let state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const pull = slotNamed(program, "vertical_pull");
  const full = dayLabeled(program, "three_day", "全身 A");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const first = mustOpen(
    openVisit(program, state, {
      weekId: "three_day",
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, { visitId: first.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: first.visitId, slotId: pull.id, index: 0, weight: "80", reps: "8" });
  const second = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, second.state, { visitId: second.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: second.visitId, slotId: pull.id, index: 0, weight: "", reps: "" });
  state = editSet(state, { visitId: second.visitId, slotId: pull.id, index: 1, weight: "", reps: "" });
  state = editSet(state, { visitId: second.visitId, slotId: pull.id, index: 2, weight: "", reps: "" });
  assert.deepEqual(latestPeak(state, lat.id), [{ index: 0, weight: 80, reps: 8 }]);
  assert.equal(movementProgress(state, lat.id)?.trainingDate, "2026-12-01");
});

test("the same timestamp keeps the later visit", () => {
  let state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const pull = slotNamed(program, "vertical_pull");
  const full = dayLabeled(program, "three_day", "全身 A");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const now = "2026-12-04T08:00:00.000Z";
  const first = mustOpen(openVisit(program, state, { weekId: "three_day", dayId: full.id, today: "2026-12-01", now }));
  state = chooseMovement(program, first.state, { visitId: first.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: first.visitId, slotId: pull.id, index: 0, weight: "80", reps: "8" });
  const second = mustOpen(openVisit(program, state, { weekId: "four_day", dayId: upper.id, today: "2026-12-02", now }));
  state = chooseMovement(program, second.state, { visitId: second.visitId, slotId: pull.id, movementId: lat.id });
  state = editSet(state, { visitId: second.visitId, slotId: pull.id, index: 0, weight: "90", reps: "6" });
  assert.deepEqual(latestPeak(state, lat.id), [{ index: 0, weight: 90, reps: 6 }]);
});

test("lastMovementForSlot follows the latest other visit", () => {
  let state = initialState(program);
  const lat = movementNamed(state, "高位下拉");
  const pullup = movementNamed(state, "引體向上");
  const pull = slotNamed(program, "vertical_pull");
  const full = dayLabeled(program, "three_day", "全身 A");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const lower = dayLabeled(program, "four_day", "上肢 B");
  const first = mustOpen(
    openVisit(program, state, {
      weekId: "three_day",
      dayId: full.id,
      today: "2026-12-01",
      now: "2026-12-01T08:00:00.000Z",
    }),
  );
  state = chooseMovement(program, first.state, { visitId: first.visitId, slotId: pull.id, movementId: lat.id });
  const second = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-02",
      now: "2026-12-02T08:00:00.000Z",
    }),
  );
  assert.equal(lastMovementForSlot(second.state, { slotId: pull.id, excludingVisitId: second.visitId }), lat.id);
  state = chooseMovement(program, second.state, { visitId: second.visitId, slotId: pull.id, movementId: pullup.id });
  const third = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
      dayId: lower.id,
      today: "2026-12-03",
      now: "2026-12-03T08:00:00.000Z",
    }),
  );
  assert.equal(lastMovementForSlot(third.state, { slotId: pull.id, excludingVisitId: third.visitId }), pullup.id);
});

test("setWeek keeps movements and visits", () => {
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const opened = mustOpen(
    openVisit(program, initialState(program), {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const next = setWeek(opened.state, "six_day");
  assert.equal(next.weekId, "six_day");
  assert.deepEqual(next.movements, opened.state.movements);
  assert.deepEqual(next.visits, opened.state.visits);
});

test("addMovement stays on that category", () => {
  const state = initialState(program);
  const category = program.categories[0];
  const other = program.categories[1];
  if (!category || !other) throw new Error("category");
  const added = addMovement(program, state, { categoryId: category.id, name: "  我的下拉  " });
  if (!added.ok) throw new Error(added.reason);
  assert.equal(added.movementId, "user_1");
  const created = added.state.movements.find((item) => item.id === added.movementId);
  assert.equal(created?.name, "我的下拉");
  assert.equal(created?.bias, "match");
  assert.equal(created?.categoryId, category.id);
  assert.equal(
    added.state.movements.some((item) => item.id === added.movementId && item.categoryId === other.id),
    false,
  );
  assert.deepEqual(addMovement(program, state, { categoryId: category.id, name: "   " }), {
    ok: false,
    reason: "empty_name",
  });
  assert.deepEqual(addMovement(program, state, { categoryId: category.id, name: "a".repeat(41) }), {
    ok: false,
    reason: "name_too_long",
  });
  const accepted = addMovement(program, state, { categoryId: category.id, name: "a".repeat(40) });
  assert.equal(accepted.ok, true);
  const missingCategory = "not_a_real_category";
  if (!isCategoryId(missingCategory)) throw new Error("id");
  assert.deepEqual(addMovement(program, state, { categoryId: missingCategory, name: "動作" }), {
    ok: false,
    reason: "unknown_category",
  });
});

test("removeMovement fails once a visit references it", () => {
  const state = initialState(program);
  const category = program.categories[0];
  if (!category) throw new Error("category");
  const added = addMovement(program, state, { categoryId: category.id, name: "我的下拉" });
  if (!added.ok) throw new Error(added.reason);
  const removed = removeMovement(added.state, { movementId: added.movementId });
  if (!removed.ok) throw new Error(removed.reason);
  assert.equal(
    removed.state.movements.some((item) => item.id === added.movementId),
    false,
  );
  assert.deepEqual(removeMovement(removed.state, { movementId: added.movementId }), { ok: false, reason: "unknown" });
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const pull = slotNamed(program, "vertical_pull");
  const opened = mustOpen(
    openVisit(program, added.state, {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    slotId: pull.id,
    movementId: added.movementId,
  });
  assert.deepEqual(removeMovement(chosen, { movementId: added.movementId }), { ok: false, reason: "logged" });
});

test("the session whose sets changed on save becomes the peak", () => {
  const lat = movementNamed(initialState(program), "高位下拉");
  const pull = slotNamed(program, "vertical_pull");
  const fullA = dayLabeled(program, "three_day", "全身 A");
  const fullB = dayLabeled(program, "three_day", "全身 B");
  const openedA = mustOpen(
    openVisit(program, initialState(program), {
      weekId: "three_day",
      dayId: fullA.id,
      today: "2026-12-04",
      now: "2026-12-04T01:00:00.000Z",
    }),
  );
  const openedB = mustOpen(
    openVisit(program, openedA.state, {
      weekId: "three_day",
      dayId: fullB.id,
      today: "2026-12-04",
      now: "2026-12-04T02:00:00.000Z",
    }),
  );
  let withB = chooseMovement(program, openedB.state, {
    visitId: openedB.visitId,
    slotId: pull.id,
    movementId: lat.id,
  });
  withB = editSet(withB, { visitId: openedB.visitId, slotId: pull.id, index: 0, weight: "50", reps: "5" });
  const savedB = markSavedVisits(openedB.state, withB, "2026-12-04T02:05:00.000Z");
  assert.equal(latestPeak(savedB, lat.id)[0]?.weight, 50);
  let withA = chooseMovement(program, savedB, {
    visitId: openedA.visitId,
    slotId: pull.id,
    movementId: lat.id,
  });
  withA = editSet(withA, { visitId: openedA.visitId, slotId: pull.id, index: 0, weight: "80", reps: "8" });
  assert.equal(latestPeak(withA, lat.id)[0]?.weight, 50);
  const savedA = markSavedVisits(savedB, withA, "2026-12-04T03:00:00.000Z");
  assert.equal(latestPeak(savedA, lat.id)[0]?.weight, 80);
  assert.equal(markSavedVisits(savedA, savedA, "2026-12-04T04:00:00.000Z"), savedA);
});

test("a movement from another category is ignored", () => {
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const opened = mustOpen(
    openVisit(program, initialState(program), {
      weekId: "four_day",
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const curl = movementNamed(opened.state, "啞鈴彎舉");
  const pull = slotNamed(program, "vertical_pull");
  const next = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    slotId: pull.id,
    movementId: curl.id,
  });
  assert.equal(rowsOf(next, opened.visitId, pull.id).length, upper.blocks[0]?.sets);
  assert.equal(next.visits[0]?.slots[0]?.movementId, null);
});
