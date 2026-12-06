import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { designProgram, makeBrief } from "./design";
import { loadProgram, type Day, type DayCount, type VisitId } from "./program";
import {
  addMovement,
  adoptPlan,
  chooseMovement,
  editSet,
  initialState,
  openVisit,
  removeMovement,
  savePlan,
  type AppState,
  type OpenVisitResult,
  type PlanBody,
} from "./session";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function planFor(dayCount: DayCount): PlanBody {
  const made = makeBrief({
    dayCount,
    recovery: dayCount === 5 || dayCount === 6 ? "good" : "ordinary",
    priority: ["lats", "side_delts"],
    maintain: ["calves"],
  });
  if (!made.ok) throw new Error("invalid_brief");
  const designed = designProgram(made.brief);
  if (!designed.ok) throw new Error("needs_good_recovery");
  return { brief: made.brief, week: designed.week };
}

function dayLabeled(dayCount: DayCount, label: string): Day {
  const found = planFor(dayCount).week.days.find((item) => item.label === label);
  if (!found) throw new Error(label);
  return found;
}

function mustOpen(result: OpenVisitResult): { state: AppState; visitId: VisitId } {
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function loggedUpper(state: AppState): AppState {
  const lat = state.movements.find((item) => item.name === "高位下拉");
  const pull = program.slots.find((item) => item.id === "vertical_pull");
  const upper = dayLabeled(4, "上肢 A");
  if (!lat || !pull) throw new Error("catalog");
  const opened = mustOpen(
    openVisit(adoptPlan(state, planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    slotId: pull.id,
    movementId: lat.id,
  });
  return editSet(chosen, { visitId: opened.visitId, slotId: pull.id, index: 0, weight: "80", reps: "8" });
}

function jsonOf(state: AppState): Record<string, unknown> {
  const raw: unknown = JSON.parse(JSON.stringify(toSnapshot(state)));
  if (!isRecord(raw)) throw new Error("snapshot");
  return raw;
}

function firstSlot(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.visits)) throw new Error("visits");
  const visit = raw.visits[0];
  if (!isRecord(visit) || !Array.isArray(visit.slots)) throw new Error("slots");
  const log = visit.slots[0];
  if (!isRecord(log)) throw new Error("slot");
  return log;
}

test("parseSnapshot(null) is the initial state with no plan", () => {
  const initial = initialState(program);
  assert.deepEqual(parseSnapshot(null, program), initial);
  assert.equal(initial.plan, null);
  assert.deepEqual(initial.visits, []);
  assert.deepEqual(
    initial.movements.map((item) => item.id),
    program.seedMovements.map((item) => item.id),
  );
  assert.deepEqual(parseSnapshot({ version: 2 }, program), initial);
  assert.deepEqual(parseSnapshot(toSnapshot(initial), program), initial);
});

test("a valid snapshot round-trips", () => {
  const category = program.categories[0];
  const unused = initialState(program).movements.find((item) => item.name === "引體向上");
  if (!category || !unused) throw new Error("catalog");
  const added = addMovement(program, initialState(program), {
    categoryId: category.id,
    name: "我的下拉",
    gymId: null,
  });
  if (!added.ok) throw new Error(added.reason);
  const removed = removeMovement(added.state, { movementId: unused.id });
  if (!removed.ok) throw new Error(removed.reason);
  const state = adoptPlan(loggedUpper(removed.state), planFor(5));
  assert.deepEqual(parseSnapshot(toSnapshot(state), program), state);
});

test("a slot row list of the wrong length is repaired", () => {
  const upper = dayLabeled(4, "上肢 A");
  const sets = upper.blocks[0]?.sets;
  if (sets === undefined || sets < 2) throw new Error("sets");
  const short = jsonOf(loggedUpper(initialState(program)));
  firstSlot(short).rows = [{ weight: "11", reps: "4" }];
  const padded = parseSnapshot(short, program).visits[0]?.slots[0];
  assert.equal(padded?.rows.length, sets);
  assert.deepEqual(padded?.rows[0], { weight: "11", reps: "4" });
  assert.ok(padded?.rows.slice(1).every((row) => row.weight === "" && row.reps === ""));

  const weights = ["11", "10", "9", "8", "7", "6", "5", "4", "3", "2"];
  const long = jsonOf(loggedUpper(initialState(program)));
  firstSlot(long).rows = weights.slice(0, sets + 1).map((weight) => ({ weight, reps: "4" }));
  const trimmed = parseSnapshot(long, program).visits[0]?.slots[0];
  assert.deepEqual(
    trimmed?.rows.map((row) => row.weight),
    weights.slice(0, sets),
  );
});

test("a missing movement or the wrong category clears the rows", () => {
  const raw = jsonOf(loggedUpper(initialState(program)));
  const log = firstSlot(raw);
  log.movementId = null;
  log.rows = [
    { weight: "11", reps: "4" },
    { weight: "10", reps: "5" },
    { weight: "9", reps: "6" },
  ];
  const cleared = parseSnapshot(raw, program).visits[0]?.slots[0];
  assert.equal(cleared?.movementId, null);
  assert.deepEqual(cleared?.rows, [
    { weight: "", reps: "" },
    { weight: "", reps: "" },
    { weight: "", reps: "" },
  ]);

  const mismatched = jsonOf(loggedUpper(initialState(program)));
  const curl = initialState(program).movements.find((item) => item.name === "啞鈴彎舉");
  if (!curl) throw new Error("curl");
  firstSlot(mismatched).movementId = curl.id;
  const reset = parseSnapshot(mismatched, program).visits[0]?.slots[0];
  assert.equal(reset?.movementId, null);
  assert.deepEqual(reset?.rows[0], { weight: "", reps: "" });
});

test("unknown slots are dropped and missing slots come back empty", () => {
  const upper = dayLabeled(4, "上肢 A");
  const raw = jsonOf(loggedUpper(initialState(program)));
  if (!Array.isArray(raw.visits)) throw new Error("visits");
  const visit = raw.visits[0];
  if (!isRecord(visit) || !Array.isArray(visit.slots)) throw new Error("slots");
  const removed = visit.slots.pop();
  if (!isRecord(removed) || typeof removed.slotId !== "string") throw new Error("removed");
  visit.slots.push({ slotId: "not_a_real_slot", movementId: null, rows: [] });
  const parsed = parseSnapshot(raw, program).visits[0];
  assert.equal(parsed?.slots.length, upper.blocks.length);
  const restored = parsed?.slots.find((item) => item.slotId === removed.slotId);
  assert.equal(restored?.movementId, null);
  assert.equal(restored?.rows.every((row) => row.weight === "" && row.reps === ""), true);
  assert.equal(
    parsed?.slots.some((item) => item.slotId === "not_a_real_slot"),
    false,
  );
});

test("a bad visit date is dropped and a bad movement is dropped", () => {
  const raw = jsonOf(loggedUpper(initialState(program)));
  if (!Array.isArray(raw.visits) || !Array.isArray(raw.movements)) throw new Error("snapshot");
  const visit = raw.visits[0];
  if (!isRecord(visit)) throw new Error("visit");
  visit.trainingDate = "2026-02-29";
  raw.movements.push({ id: "bad_move", categoryId: "nope", name: "壞掉", bias: "match" });
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.visits.length, 0);
  assert.equal(
    parsed.movements.some((item) => item.name === "壞掉"),
    false,
  );
});

test("version 1 five_day round-trips to the example 5-day week", () => {
  const made = makeBrief({
    dayCount: 5,
    recovery: "good",
    priority: ["lats", "side_delts"],
    maintain: ["calves"],
  });
  if (!made.ok) throw new Error("invalid_brief");
  const designed = designProgram(made.brief);
  if (!designed.ok) throw new Error("needs_good_recovery");
  const logged = toSnapshot(loggedUpper(initialState(program)));
  const migrated = parseSnapshot(
    { version: 1, weekId: "five_day", movements: logged.movements, visits: logged.visits },
    program,
  );
  assert.equal(migrated.plan?.id, "plan_1");
  assert.deepEqual(
    migrated.plan && { brief: migrated.plan.brief, week: migrated.plan.week },
    { brief: made.brief, week: designed.week },
  );
  assert.equal(migrated.visits.length, 1);
  assert.deepEqual(migrated.visits[0]?.slots[0]?.rows[0], { weight: "80", reps: "8" });
  assert.deepEqual(parseSnapshot(toSnapshot(migrated), program), migrated);
});

test("version 1 with an unknown week uses the example 4-day plan", () => {
  const made = makeBrief({
    dayCount: 4,
    recovery: "ordinary",
    priority: ["lats", "side_delts"],
    maintain: ["calves"],
  });
  if (!made.ok) throw new Error("invalid_brief");
  const designed = designProgram(made.brief);
  if (!designed.ok) throw new Error("needs_good_recovery");
  const parsed = parseSnapshot({ version: 1, weekId: "nope" }, program);
  assert.equal(parsed.plan?.id, "plan_1");
  assert.deepEqual(
    parsed.plan && { brief: parsed.plan.brief, week: parsed.plan.week },
    { brief: made.brief, week: designed.week },
  );
  assert.deepEqual(
    parsed.movements.map((item) => item.id),
    program.seedMovements.map((item) => item.id),
  );
});

test("a stored week whose day count disagrees with the brief drops the plan", () => {
  const state = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(state);
  const plan = raw.plan;
  if (!isRecord(plan)) throw new Error("plan");
  plan.dayCount = 3;
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.plan, null);
  assert.deepEqual(parsed.movements, state.movements);
});

test("an invalid stored week drops the plan and keeps movements", () => {
  const state = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(state);
  const plan = raw.plan;
  if (!isRecord(plan)) throw new Error("plan");
  plan.week = { id: "four_day", dayCount: 4, days: [] };
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.plan, null);
  assert.deepEqual(parsed.movements, state.movements);
});

test("a stored week is kept instead of designed again", () => {
  const state = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(state);
  const plan = raw.plan;
  if (!isRecord(plan) || !isRecord(plan.week) || !Array.isArray(plan.week.days)) throw new Error("week");
  const first = plan.week.days[0];
  if (!isRecord(first) || !Array.isArray(first.blocks)) throw new Error("day");
  const block = first.blocks[0];
  if (!isRecord(block)) throw new Error("block");
  block.sets = 9;
  const parsed = parseSnapshot(raw, program);
  const designed = planFor(4);
  assert.equal(parsed.plan?.week.days[0]?.blocks[0]?.sets, 9);
  assert.notEqual(designed.week.days[0]?.blocks[0]?.sets, 9);
  assert.deepEqual(parseSnapshot(toSnapshot(parsed), program), parsed);
});

test("version 2 puts matching-week visits on plan_1 and other weeks on the legacy id", () => {
  const raw = jsonOf(loggedUpper(initialState(program)));
  raw.version = 2;
  if (!isRecord(raw.plan)) throw new Error("plan");
  delete raw.plan.id;
  delete raw.library;
  delete raw.gyms;
  delete raw.ranks;
  delete raw.currentGymId;
  if (Array.isArray(raw.movements)) {
    for (const item of raw.movements) {
      if (!isRecord(item)) continue;
      delete item.gymIds;
      delete item.photoIds;
    }
  }
  if (!Array.isArray(raw.visits) || !isRecord(raw.visits[0])) throw new Error("visit");
  delete raw.visits[0].planId;
  const other = dayLabeled(3, "全身 A");
  raw.visits.push({
    id: "visit_2",
    weekId: "three_day",
    dayId: other.id,
    trainingDate: "2026-12-03",
    updatedAt: "2026-12-03T08:00:00.000Z",
    slots: [],
  });
  const migrated = parseSnapshot(raw, program);
  assert.equal(migrated.plan?.id, "plan_1");
  assert.equal(migrated.library.length, 0);
  assert.equal(migrated.visits.find((item) => item.weekId === "four_day")?.planId, "plan_1");
  assert.equal(migrated.visits.find((item) => item.weekId === "three_day")?.planId, "plan_legacy_three_day");
  assert.equal(migrated.visits.length, 2);
  assert.equal(
    migrated.movements.every((item) => item.gymIds.length === 0 && item.photoIds.length === 0),
    true,
  );
  assert.deepEqual(parseSnapshot(toSnapshot(migrated), program), migrated);
});

test("repair uses the active plan day when the visit matches that week", () => {
  const made = makeBrief({
    dayCount: 3,
    recovery: "ordinary",
    priority: ["lats", "side_delts", "chest"],
    maintain: ["calves"],
  });
  if (!made.ok) throw new Error("invalid_brief");
  const designed = designProgram(made.brief);
  if (!designed.ok) throw new Error("needs_good_recovery");
  const plan = { brief: made.brief, week: designed.week };
  const full = plan.week.days.find((item) => item.label === "全身 A");
  const press = full?.blocks.find((item) => item.slotId === "horizontal_press");
  if (!full || !press) throw new Error("day");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), plan), {
      dayId: full.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const parsed = parseSnapshot(toSnapshot(opened.state), program);
  const log = parsed.visits[0]?.slots.find((item) => item.slotId === "horizontal_press");
  assert.equal(log?.rows.length, press.sets);
});

test("a placed plan snapshots id, placed, and week", () => {
  const body: PlanBody = { brief: null, week: planFor(3).week };
  const raw = jsonOf(adoptPlan(initialState(program), body));
  const plan = raw.plan;
  assert.ok(isRecord(plan));
  assert.deepEqual(Object.keys(plan).sort(), ["id", "placed", "week"]);
  assert.equal(plan.placed, true);
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.plan?.brief, null);
  assert.deepEqual(parsed.plan?.week, body.week);
  assert.deepEqual(parseSnapshot(toSnapshot(parsed), program), parsed);
});

test("a designed plan snapshot keeps the brief fields and omits placed", () => {
  const raw = jsonOf(adoptPlan(initialState(program), planFor(3)));
  const plan = raw.plan;
  assert.ok(isRecord(plan));
  assert.equal("placed" in plan, false);
  assert.deepEqual(Object.keys(plan).sort(), ["dayCount", "id", "maintain", "off", "priority", "recovery", "week"]);
});

test("placed true ignores designed fields and keeps brief null", () => {
  const raw = jsonOf(adoptPlan(initialState(program), { brief: null, week: planFor(3).week }));
  const plan = raw.plan;
  if (!isRecord(plan)) throw new Error("plan");
  plan.dayCount = 6;
  plan.recovery = "good";
  plan.priority = ["lats"];
  plan.maintain = ["calves"];
  plan.off = [];
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.plan?.brief, null);
  assert.equal(parsed.plan?.week.id, "three_day");
});

test("a placed week with sets outside 2 through 10 drops the plan", () => {
  const raw = jsonOf(adoptPlan(initialState(program), { brief: null, week: planFor(3).week }));
  const plan = raw.plan;
  if (!isRecord(plan) || !isRecord(plan.week) || !Array.isArray(plan.week.days)) throw new Error("week");
  const day = plan.week.days[0];
  if (!isRecord(day) || !Array.isArray(day.blocks) || !isRecord(day.blocks[0])) throw new Error("block");
  day.blocks[0].sets = 1;
  assert.equal(parseSnapshot(raw, program).plan, null);
  day.blocks[0].sets = 11;
  assert.equal(parseSnapshot(raw, program).plan, null);
  day.blocks[0].sets = 10;
  const kept = parseSnapshot(raw, program);
  assert.equal(kept.plan?.brief, null);
  assert.equal(kept.plan?.week.days[0]?.blocks[0]?.sets, 10);
});

test("a placed week whose day count disagrees with its days drops the plan", () => {
  const raw = jsonOf(adoptPlan(initialState(program), { brief: null, week: planFor(3).week }));
  const plan = raw.plan;
  if (!isRecord(plan) || !isRecord(plan.week)) throw new Error("plan");
  plan.week.id = "four_day";
  plan.week.dayCount = 4;
  assert.equal(parseSnapshot(raw, program).plan, null);
});

test("a bad placed library entry is skipped and a changed active week realigns the name", () => {
  const saved = savePlan(initialState(program), {
    name: "手排",
    overwrite: false,
    plan: { brief: null, week: planFor(3).week },
  });
  if (!saved.ok) throw new Error(saved.reason);
  const raw = jsonOf(saved.state);
  if (!Array.isArray(raw.library) || !isRecord(raw.library[0])) throw new Error("library");
  assert.deepEqual(Object.keys(raw.library[0]).sort(), ["id", "name", "placed", "week"]);
  const aligned = jsonOf(saved.state);
  const active = aligned.plan;
  if (!isRecord(active) || !isRecord(active.week) || !Array.isArray(active.week.days)) throw new Error("plan");
  const activeDay = active.week.days[0];
  if (!isRecord(activeDay) || !Array.isArray(activeDay.blocks) || !isRecord(activeDay.blocks[0])) throw new Error("block");
  activeDay.blocks[0].sets = 4;
  const parsed = parseSnapshot(aligned, program);
  assert.equal(parsed.library[0]?.name, "手排");
  assert.equal(parsed.library[0]?.brief, null);
  assert.equal(parsed.plan?.brief, null);
  assert.equal(parsed.library[0]?.week.days[0]?.blocks[0]?.sets, 4);
  assert.equal(parsed.plan?.week.days[0]?.blocks[0]?.sets, 4);
  const libraryWeek = raw.library[0].week;
  if (!isRecord(libraryWeek) || !Array.isArray(libraryWeek.days)) throw new Error("library week");
  const libraryDay = libraryWeek.days[0];
  if (!isRecord(libraryDay) || !Array.isArray(libraryDay.blocks) || !isRecord(libraryDay.blocks[0])) {
    throw new Error("library block");
  }
  libraryDay.blocks[0].sets = 1;
  const dropped = parseSnapshot(raw, program);
  assert.equal(dropped.plan?.brief, null);
  assert.deepEqual(dropped.library, []);
});
