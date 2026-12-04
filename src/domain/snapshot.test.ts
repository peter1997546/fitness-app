import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { loadProgram, week, type Day, type Program, type VisitId, type WeekId } from "./program";
import {
  addMovement,
  chooseMovement,
  editSet,
  initialState,
  openVisit,
  removeMovement,
  setWeek,
  type AppState,
  type OpenVisitResult,
} from "./session";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function loggedUpper(state: AppState): AppState {
  const lat = state.movements.find((item) => item.name === "高位下拉");
  const pull = program.slots.find((item) => item.id === "vertical_pull");
  const upper = dayLabeled(program, "four_day", "上肢 A");
  if (!lat || !pull) throw new Error("catalog");
  const opened = mustOpen(
    openVisit(program, state, {
      weekId: "four_day",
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

test("parseSnapshot(null) is the initial four day seed", () => {
  const initial = initialState(program);
  assert.deepEqual(parseSnapshot(null, program), initial);
  assert.equal(initial.weekId, "four_day");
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
  const added = addMovement(program, initialState(program), { categoryId: category.id, name: "我的下拉" });
  if (!added.ok) throw new Error(added.reason);
  const removed = removeMovement(added.state, { movementId: unused.id });
  if (!removed.ok) throw new Error(removed.reason);
  const state = setWeek(loggedUpper(removed.state), "five_day");
  assert.deepEqual(parseSnapshot(toSnapshot(state), program), state);
});

test("a slot row list of the wrong length is repaired", () => {
  const upper = dayLabeled(program, "four_day", "上肢 A");
  const sets = upper.blocks[0]?.sets;
  if (sets !== 3) throw new Error("sets");
  const short = jsonOf(loggedUpper(initialState(program)));
  firstSlot(short).rows = [{ weight: "11", reps: "4" }];
  const padded = parseSnapshot(short, program).visits[0]?.slots[0];
  assert.equal(padded?.rows.length, 3);
  assert.deepEqual(padded?.rows[0], { weight: "11", reps: "4" });
  assert.deepEqual(padded?.rows[1], { weight: "", reps: "" });
  assert.deepEqual(padded?.rows[2], { weight: "", reps: "" });

  const long = jsonOf(loggedUpper(initialState(program)));
  firstSlot(long).rows = [
    { weight: "11", reps: "4" },
    { weight: "10", reps: "5" },
    { weight: "9", reps: "6" },
    { weight: "8", reps: "7" },
  ];
  const trimmed = parseSnapshot(long, program).visits[0]?.slots[0];
  assert.deepEqual(
    trimmed?.rows.map((row) => row.weight),
    ["11", "10", "9"],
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
  const upper = dayLabeled(program, "four_day", "上肢 A");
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
