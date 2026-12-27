import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { addGym } from "./gym";
import { placedWeek } from "./placed-week";
import { addCategory, emptyBoard } from "./placement";
import {
  isBlockId,
  isVisitId,
  loadProgram,
  type BlockId,
  type Day,
  type DayCount,
  type VisitId,
} from "./program";
import {
  addMovement,
  adoptPlan,
  chooseMovement,
  editSet,
  initialState,
  openVisit,
  removeMovement,
  savePlan,
  resetPeak,
  setDraft,
  setMovementNote,
  type AppState,
  type OpenVisitResult,
  type PlanBody,
} from "./session";
import { parseSnapshot, toSnapshot } from "./snapshot";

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

function recordOf(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(label);
  return value;
}

function listOf(value: unknown, label: string): unknown[] {
  if (!isUnknownList(value)) throw new Error(label);
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnknownList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function planFor(dayCount: DayCount, sets = 3): PlanBody {
  return { week: placedWeek(program, dayCount, { sets }) };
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

function visitNamed(id: string): VisitId {
  if (!isVisitId(id)) throw new Error(id);
  return id;
}

function blockNamed(id: string): BlockId {
  if (!isBlockId(id)) throw new Error(id);
  return id;
}

function loggedUpper(state: AppState): AppState {
  const lat = state.movements.find((item) => item.name === "高位下拉");
  const pull = program.categories.find((item) => item.id === "lat_vertical");
  const upper = dayLabeled(4, "上肢 A");
  if (!lat || !pull) throw new Error("catalog");
  const opened = mustOpen(
    openVisit(adoptPlan(state, planFor(4)), {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const block = upper.blocks[0];
  if (!block) throw new Error("block");
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: lat.id,
  });
  return editSet(chosen, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "80",
    reps: "8",
  });
}

function jsonOf(state: AppState): Record<string, unknown> {
  const raw: unknown = JSON.parse(JSON.stringify(toSnapshot(state)));
  if (!isRecord(raw)) throw new Error("snapshot");
  return raw;
}

function firstSlot(raw: Record<string, unknown>): Record<string, unknown> {
  if (!isUnknownList(raw["visits"])) throw new Error("visits");
  const visit = raw["visits"][0];
  if (!isRecord(visit) || !isUnknownList(visit["slots"]))
    throw new Error("slots");
  const log = visit["slots"][0];
  if (!isRecord(log)) throw new Error("slot");
  return log;
}

void test("parseSnapshot(null) is the initial state with no plan", () => {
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

void test("a valid snapshot round-trips", () => {
  const category = program.categories[0];
  const unused = initialState(program).movements.find(
    (item) => item.name === "引體向上",
  );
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

void test("a slot row list of the wrong length is repaired", () => {
  const upper = dayLabeled(4, "上肢 A");
  const sets = upper.blocks[0]?.sets;
  if (sets === undefined || sets < 2) throw new Error("sets");
  const short = jsonOf(loggedUpper(initialState(program)));
  firstSlot(short)["rows"] = [{ weight: "11", reps: "4" }];
  const padded = parseSnapshot(short, program).visits[0]?.slots[0];
  assert.equal(padded?.rows.length, sets);
  assert.deepEqual(padded.rows[0], { weight: "11", reps: "4" });
  assert.ok(
    padded.rows.slice(1).every((row) => row.weight === "" && row.reps === ""),
  );

  const weights = ["11", "10", "9", "8", "7", "6", "5", "4", "3", "2"];
  const long = jsonOf(loggedUpper(initialState(program)));
  firstSlot(long)["rows"] = weights
    .slice(0, sets + 1)
    .map((weight) => ({ weight, reps: "4" }));
  const trimmed = parseSnapshot(long, program).visits[0]?.slots[0];
  assert.deepEqual(
    trimmed?.rows.map((row) => row.weight),
    weights.slice(0, sets),
  );
});

void test("a missing movement or the wrong category clears the rows", () => {
  const raw = jsonOf(loggedUpper(initialState(program)));
  const log = firstSlot(raw);
  log["movementId"] = null;
  log["rows"] = [
    { weight: "11", reps: "4" },
    { weight: "10", reps: "5" },
    { weight: "9", reps: "6" },
  ];
  const cleared = parseSnapshot(raw, program).visits[0]?.slots[0];
  assert.equal(cleared?.movementId, null);
  assert.deepEqual(cleared.rows, [
    { weight: "", reps: "" },
    { weight: "", reps: "" },
    { weight: "", reps: "" },
  ]);

  const mismatched = jsonOf(loggedUpper(initialState(program)));
  const curl = initialState(program).movements.find(
    (item) => item.name === "啞鈴彎舉",
  );
  if (!curl) throw new Error("curl");
  firstSlot(mismatched)["movementId"] = curl.id;
  const reset = parseSnapshot(mismatched, program).visits[0]?.slots[0];
  assert.equal(reset?.movementId, null);
  assert.deepEqual(reset.rows[0], { weight: "", reps: "" });
});

void test("unknown slots are dropped and missing slots come back empty", () => {
  const upper = dayLabeled(4, "上肢 A");
  const raw = jsonOf(loggedUpper(initialState(program)));
  if (!isUnknownList(raw["visits"])) throw new Error("visits");
  const visit = raw["visits"][0];
  if (!isRecord(visit) || !isUnknownList(visit["slots"]))
    throw new Error("slots");
  const removed = visit["slots"].pop();
  if (!isRecord(removed) || typeof removed["categoryId"] !== "string")
    throw new Error("removed");
  visit["slots"].push({
    categoryId: "not_a_real_slot",
    movementId: null,
    rows: [],
  });
  const parsed = parseSnapshot(raw, program).visits[0];
  assert.equal(parsed?.slots.length, upper.blocks.length);
  const restored = parsed.slots.find(
    (item) => item.categoryId === removed["categoryId"],
  );
  assert.equal(restored?.movementId, null);
  assert.equal(
    restored.rows.every((row) => row.weight === "" && row.reps === ""),
    true,
  );
  assert.equal(
    parsed.slots.some((item) => item.categoryId === "not_a_real_slot"),
    false,
  );
});

void test("a bad visit date is dropped and a bad movement is dropped", () => {
  const raw = jsonOf(loggedUpper(initialState(program)));
  if (!isUnknownList(raw["visits"]) || !isUnknownList(raw["movements"]))
    throw new Error("snapshot");
  const visit = raw["visits"][0];
  if (!isRecord(visit)) throw new Error("visit");
  visit["trainingDate"] = "2026-02-29";
  raw["movements"].push({
    id: "bad_move",
    categoryId: "nope",
    name: "壞掉",
    bias: "match",
  });
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.visits.length, 0);
  assert.equal(
    parsed.movements.some((item) => item.name === "壞掉"),
    false,
  );
});

void test("version 1 keeps remapped movements and does not invent a plan", () => {
  const parsed = parseSnapshot(
    {
      version: 1,
      weekId: "five_day",
      movements: [
        {
          id: "lat_pulldown",
          categoryId: "shoulder_adduction_pull",
          name: "高位下拉",
          bias: "match",
        },
        {
          id: "straight_arm_pulldown",
          categoryId: "close_elbow_pull",
          name: "直臂下壓",
          bias: "match",
        },
        {
          id: "skull_crusher",
          categoryId: "arms_down_elbow_extension",
          name: "槓鈴碎顱",
          bias: "match",
        },
        {
          id: "standing_calf_raise",
          categoryId: "standing_plantarflexion",
          name: "站姿提踵",
          bias: "match",
        },
      ],
      visits: [],
    },
    program,
  );
  assert.equal(parsed.plan, null);
  assert.equal(
    parsed.movements.find((item) => item.id === "lat_pulldown")?.categoryId,
    "lat_vertical",
  );
  assert.equal(
    parsed.movements.find((item) => item.id === "straight_arm_pulldown")
      ?.categoryId,
    "lat_vertical",
  );
  assert.equal(
    parsed.movements.find((item) => item.id === "skull_crusher")?.categoryId,
    "triceps_overhead",
  );
  assert.equal(
    parsed.movements.some((item) => item.id === "standing_calf_raise"),
    false,
  );
});

void test("version 1 with an unknown week still has no plan", () => {
  const parsed = parseSnapshot({ version: 1, weekId: "nope" }, program);
  assert.equal(parsed.plan, null);
  assert.deepEqual(
    parsed.movements.map((item) => item.id),
    program.seedMovements.map((item) => item.id),
  );
});

void test("brief fields do not replace the stored week", () => {
  const state = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(state);
  const plan = raw["plan"];
  if (!isRecord(plan)) throw new Error("plan");
  plan["dayCount"] = 3;
  plan["recovery"] = "ordinary";
  plan["priority"] = ["lats"];
  plan["maintain"] = ["calves"];
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.plan?.week.id, "four_day");
  assert.deepEqual(parsed.plan.week, state.plan?.week);
});

void test("an invalid stored week drops the plan and keeps movements", () => {
  const state = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(state);
  const plan = raw["plan"];
  if (!isRecord(plan)) throw new Error("plan");
  plan["week"] = { id: "four_day", dayCount: 4, days: [] };
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.plan, null);
  assert.deepEqual(parsed.movements, state.movements);
});

void test("a stored week is kept instead of designed again", () => {
  const state = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(state);
  const plan = recordOf(raw["plan"], "week");
  const week = recordOf(plan["week"], "week");
  const days = listOf(week["days"], "week");
  const first = recordOf(days[0], "day");
  const blocks = listOf(first["blocks"], "day");
  const block = recordOf(blocks[0], "block");
  block["sets"] = 9;
  const parsed = parseSnapshot(raw, program);
  const designed = planFor(4);
  assert.equal(parsed.plan?.week.days[0]?.blocks[0]?.sets, 9);
  assert.notEqual(designed.week.days[0]?.blocks[0]?.sets, 9);
  assert.deepEqual(parseSnapshot(toSnapshot(parsed), program), parsed);
});

function asVersion2(raw: Record<string, unknown>): void {
  raw["version"] = 2;
  if (!isRecord(raw["plan"])) throw new Error("plan");
  delete raw["plan"]["id"];
  delete raw["library"];
  delete raw["gyms"];
  delete raw["ranks"];
  delete raw["currentGymId"];
  if (isUnknownList(raw["movements"])) {
    for (const item of raw["movements"]) {
      if (!isRecord(item)) continue;
      delete item["gymIds"];
      delete item["photoIds"];
    }
  }
  if (!isUnknownList(raw["visits"]) || !isRecord(raw["visits"][0]))
    throw new Error("visit");
  delete raw["visits"][0]["planId"];
}

void test("version 2 puts matching-week visits on plan_1 and other weeks on the legacy id", () => {
  const raw = jsonOf(loggedUpper(initialState(program)));
  asVersion2(raw);
  const other = dayLabeled(3, "全身 A");
  listOf(raw["visits"], "visits").push({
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
  assert.equal(
    migrated.visits.find((item) => item.weekId === "four_day")?.planId,
    "plan_1",
  );
  assert.equal(
    migrated.visits.find((item) => item.weekId === "three_day")?.planId,
    "plan_legacy_three_day",
  );
  assert.equal(migrated.visits.length, 2);
  assert.equal(
    migrated.movements.every(
      (item) => item.gymIds.length === 0 && item.photoIds.length === 0,
    ),
    true,
  );
  assert.deepEqual(parseSnapshot(toSnapshot(migrated), program), migrated);
  const legacy = jsonOf(loggedUpper(initialState(program)));
  asVersion2(legacy);
  const legacyVisit = recordOf(listOf(legacy["visits"], "visits")[0], "visit");
  const legacySlots = listOf(legacyVisit["slots"], "slots");
  const legacySlot = recordOf(legacySlots[0], "slot");
  legacySlot["rows"] = [{ weight: "80", reps: "8" }];
  assert.equal(
    parseSnapshot(legacy, program).visits[0]?.slots[0]?.rows.length,
    3,
  );
});

void test("repair uses the active plan day when the visit matches that week", () => {
  const plan = planFor(3, 4);
  const full = plan.week.days.find((item) => item.label === "全身 A");
  const pull = full?.blocks.find((item) => item.categoryId === "lat_vertical");
  if (!full || !pull) throw new Error("day");
  const opened = mustOpen(
    openVisit(adoptPlan(initialState(program), plan), {
      dayId: full.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const parsed = parseSnapshot(toSnapshot(opened.state), program);
  const log = parsed.visits[0]?.slots.find(
    (item) => item.categoryId === "lat_vertical",
  );
  assert.equal(log?.rows.length, pull.sets);
});

void test("a plan snapshot stores the id and the week", () => {
  const body = planFor(3);
  const raw = jsonOf(adoptPlan(initialState(program), body));
  const plan = raw["plan"];
  assert.ok(isRecord(plan));
  assert.deepEqual(Object.keys(plan).sort(), ["id", "week"]);
  const parsed = parseSnapshot(raw, program);
  assert.deepEqual(parsed.plan?.week, body.week);
  assert.deepEqual(parseSnapshot(toSnapshot(parsed), program), parsed);
});

void test("old brief fields do not change the stored week", () => {
  const raw = jsonOf(adoptPlan(initialState(program), planFor(3)));
  const plan = raw["plan"];
  if (!isRecord(plan)) throw new Error("plan");
  plan["dayCount"] = 6;
  plan["recovery"] = "good";
  plan["priority"] = ["lats"];
  plan["maintain"] = ["calves"];
  plan["off"] = [];
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.plan?.week.id, "three_day");
});

function firstPlanBlock(raw: Record<string, unknown>): {
  plan: Record<string, unknown>;
  block: Record<string, unknown>;
} {
  const plan = recordOf(raw["plan"], "plan");
  const week = recordOf(plan["week"], "week");
  const day = recordOf(listOf(week["days"], "days")[0], "day");
  const block = recordOf(listOf(day["blocks"], "blocks")[0], "block");
  return { plan, block };
}

void test("sets outside 2 through 10 drop a manual plan and stay on an old designed week", () => {
  const raw = jsonOf(adoptPlan(initialState(program), planFor(3)));
  const { plan, block } = firstPlanBlock(raw);
  block["sets"] = 1;
  assert.equal(parseSnapshot(raw, program).plan, null);
  block["sets"] = 2;
  assert.equal(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.sets,
    2,
  );
  block["sets"] = 10;
  assert.equal(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.sets,
    10,
  );
  block["sets"] = 11;
  assert.equal(parseSnapshot(raw, program).plan, null);
  block["sets"] = 12;
  plan["dayCount"] = 3;
  plan["recovery"] = "ordinary";
  const kept = parseSnapshot(raw, program);
  assert.equal(kept.plan?.week.days[0]?.blocks[0]?.sets, 12);
});

void test("a week whose day count disagrees with its days drops the plan", () => {
  const raw = jsonOf(adoptPlan(initialState(program), planFor(3)));
  const plan = raw["plan"];
  if (!isRecord(plan) || !isRecord(plan["week"])) throw new Error("plan");
  plan["week"]["id"] = "four_day";
  plan["week"]["dayCount"] = 4;
  assert.equal(parseSnapshot(raw, program).plan, null);
});

void test("a bad library entry is skipped and a changed active week realigns the name", () => {
  const saved = mustOk(
    savePlan(initialState(program), {
      name: "手排",
      overwrite: false,
      plan: planFor(3),
    }),
  );
  const raw = jsonOf(saved.state);
  const library = listOf(raw["library"], "library");
  const libraryEntry = recordOf(library[0], "library");
  assert.deepEqual(Object.keys(libraryEntry).sort(), ["id", "name", "week"]);
  const aligned = jsonOf(saved.state);
  const active = recordOf(aligned["plan"], "plan");
  const activeWeek = recordOf(active["week"], "plan");
  const activeDays = listOf(activeWeek["days"], "plan");
  const activeDay = recordOf(activeDays[0], "block");
  const activeBlocks = listOf(activeDay["blocks"], "block");
  recordOf(activeBlocks[0], "block")["sets"] = 4;
  const parsed = parseSnapshot(aligned, program);
  assert.equal(parsed.library[0]?.name, "手排");
  assert.equal(parsed.library[0].week.days[0]?.blocks[0]?.sets, 4);
  assert.equal(parsed.plan?.week.days[0]?.blocks[0]?.sets, 4);
  const libraryWeek = recordOf(libraryEntry["week"], "library week");
  const libraryDays = listOf(libraryWeek["days"], "library week");
  const libraryDay = recordOf(libraryDays[0], "library block");
  const libraryBlocks = listOf(libraryDay["blocks"], "library block");
  recordOf(libraryBlocks[0], "library block")["sets"] = 1;
  const dropped = parseSnapshot(raw, program);
  assert.equal(dropped.plan?.week.id, "three_day");
  assert.deepEqual(dropped.library, []);
});

void test("a version 3 designed week maps old slots and drops calves", () => {
  const parsed = parseSnapshot(
    {
      version: 3,
      plan: {
        id: "plan_1",
        dayCount: 4,
        recovery: "ordinary",
        priority: ["lats"],
        maintain: ["calves"],
        off: [],
        week: {
          id: "four_day",
          dayCount: 4,
          days: [
            {
              id: "upper_a",
              label: "上肢 A",
              blocks: [
                { slotId: "horizontal_press", sets: 6 },
                { slotId: "standing_calf", sets: 3 },
              ],
            },
            {
              id: "lower_a",
              label: "下肢 A",
              blocks: [{ slotId: "hinge", sets: 4 }],
            },
            { id: "upper_b", label: "上肢 B", blocks: [] },
            { id: "lower_b", label: "下肢 B", blocks: [] },
          ],
        },
      },
      library: [],
      currentGymId: null,
      gyms: [{ id: "gym_1", name: "北區" }],
      ranks: [
        {
          gymId: "gym_1",
          categoryId: "flat_press",
          movementIds: ["barbell_bench"],
        },
      ],
      movements: [
        {
          id: "barbell_bench",
          categoryId: "flat_press",
          name: "槓鈴臥推",
          bias: "match",
          gymIds: ["gym_1"],
          photoIds: [],
        },
      ],
      visits: [],
    },
    program,
  );
  assert.deepEqual(parsed.plan?.week.days[0]?.blocks, [
    { id: "block_1", categoryId: "chest_horizontal", sets: 6, reps: [6, 10] },
  ]);
  assert.deepEqual(parsed.plan.week.days[1]?.blocks, [
    { id: "block_2", categoryId: "glute_compound", sets: 4, reps: [6, 10] },
  ]);
  assert.equal(
    parsed.movements.find((item) => item.id === "barbell_bench")?.categoryId,
    "chest_horizontal",
  );
  assert.equal(parsed.gyms[0]?.name, "北區");
  assert.deepEqual(parsed.ranks, [
    {
      gymId: "gym_1",
      categoryId: "chest_horizontal",
      movementIds: ["barbell_bench"],
    },
  ]);
  assert.deepEqual(parsed.rpLinks, []);
});

void test("parseSnapshot keeps a trimmed name longer than 40 characters and drops a blank name", () => {
  const movementName = "動".repeat(41);
  const gymName = "館".repeat(41);
  const planName = "課".repeat(41);
  const category = present(program.categories[0], "category");
  const withGym = mustOk(
    addGym(initialState(program), { name: `  ${gymName}  ` }),
  );
  const withMovement = mustOk(
    addMovement(program, withGym.state, {
      categoryId: category.id,
      name: `  ${movementName}  `,
      gymId: null,
    }),
  );
  const saved = mustOk(
    savePlan(withMovement.state, {
      name: `  ${planName}  `,
      overwrite: false,
      plan: planFor(3),
    }),
  );
  const parsed = parseSnapshot(toSnapshot(saved.state), program);
  assert.equal(
    parsed.movements.find((item) => item.id === withMovement.movementId)?.name,
    movementName,
  );
  assert.equal(
    parsed.gyms.find((item) => item.id === withGym.gymId)?.name,
    gymName,
  );
  assert.equal(
    parsed.library.find((item) => item.id === saved.planId)?.name,
    planName,
  );

  const raw = jsonOf(parsed);
  const movements = listOf(raw["movements"], "movements");
  const movement = recordOf(
    movements.find(
      (item) => isRecord(item) && item["id"] === withMovement.movementId,
    ),
    "movement",
  );
  movement["name"] = `  ${movementName}  `;
  const gyms = listOf(raw["gyms"], "gyms");
  const gym = recordOf(
    gyms.find((item) => isRecord(item) && item["id"] === withGym.gymId),
    "gym",
  );
  gym["name"] = `  ${gymName}  `;
  const kept = parseSnapshot(raw, program);
  assert.equal(
    kept.movements.find((item) => item.id === withMovement.movementId)?.name,
    movementName,
  );
  assert.equal(
    kept.gyms.find((item) => item.id === withGym.gymId)?.name,
    gymName,
  );

  movement["name"] = "   ";
  const library = listOf(raw["library"], "library");
  const plan = recordOf(
    library.find((item) => isRecord(item) && item["id"] === saved.planId),
    "plan",
  );
  plan["name"] = " ";
  const dropped = parseSnapshot(raw, program);
  assert.equal(
    dropped.movements.some((item) => item.id === withMovement.movementId),
    false,
  );
  assert.equal(
    dropped.library.some((item) => item.id === saved.planId),
    false,
  );
  assert.equal(
    dropped.gyms.find((item) => item.id === withGym.gymId)?.name,
    gymName,
  );
});

void test("version 4 keeps a live rp link and drops a dangling or blank one", () => {
  const bench = initialState(program).movements.find(
    (item) => item.id === "barbell_bench",
  );
  if (!bench) throw new Error("bench");
  const state: AppState = {
    ...initialState(program),
    rpLinks: [{ rpId: "rp_bench", movementId: bench.id }],
  };
  assert.deepEqual(
    parseSnapshot(toSnapshot(state), program).rpLinks,
    state.rpLinks,
  );
  const raw = jsonOf(state);
  raw["rpLinks"] = [
    { rpId: "rp_bench", movementId: "barbell_bench" },
    { rpId: "", movementId: "barbell_bench" },
    { rpId: "gone", movementId: "missing_move" },
    { rpId: "rp_bench", movementId: "barbell_bench" },
  ];
  assert.deepEqual(parseSnapshot(raw, program).rpLinks, [
    { rpId: "rp_bench", movementId: "barbell_bench" },
  ]);
  delete raw["rpLinks"];
  raw["version"] = 3;
  assert.deepEqual(parseSnapshot(raw, program).rpLinks, []);
});

void test("a version 4 movement without a note parses as an empty note", () => {
  const raw = jsonOf(initialState(program));
  assert.equal(raw["version"], 4);
  const movements = raw["movements"];
  if (!isUnknownList(movements)) throw new Error("movements");
  const first = movements[0];
  if (!isRecord(first) || typeof first["id"] !== "string")
    throw new Error("movement");
  delete first["note"];
  const parsed = parseSnapshot(raw, program);
  assert.equal(
    parsed.movements.find((item) => item.id === first["id"])?.note,
    "",
  );
});

void test("a version 4 movement without peakResetAt parses as null", () => {
  const raw = jsonOf(initialState(program));
  assert.equal(raw["version"], 4);
  const movements = raw["movements"];
  if (!isUnknownList(movements)) throw new Error("movements");
  const first = movements[0];
  if (!isRecord(first) || typeof first["id"] !== "string")
    throw new Error("movement");
  delete first["peakResetAt"];
  const parsed = parseSnapshot(raw, program);
  assert.equal(
    parsed.movements.find((item) => item.id === first["id"])?.peakResetAt,
    null,
  );
  first["peakResetAt"] = "nope";
  assert.equal(
    parseSnapshot(raw, program).movements.find(
      (item) => item.id === first["id"],
    )?.peakResetAt,
    null,
  );
});

void test("peakResetAt round-trips through the snapshot", () => {
  const state = initialState(program);
  const lat = state.movements.find((item) => item.name === "高位下拉");
  const other = state.movements.find((item) => item.name === "引體向上");
  if (!lat || !other) throw new Error("movement");
  const reset = resetPeak(state, {
    movementId: lat.id,
    now: "2026-12-02T08:10:00.000Z",
    visitId: visitNamed("visit_1"),
    blockId: blockNamed("block_1"),
  });
  const snap = toSnapshot(reset);
  assert.equal(snap.version, 4);
  assert.equal(
    snap.movements.find((item) => item.id === lat.id)?.peakResetAt,
    "2026-12-02T08:10:00.000Z",
  );
  assert.equal(
    snap.movements.find((item) => item.id === other.id)?.peakResetAt,
    null,
  );
  const parsed = parseSnapshot(snap, program);
  assert.equal(
    parsed.movements.find((item) => item.id === lat.id)?.peakResetAt,
    "2026-12-02T08:10:00.000Z",
  );
  assert.equal(
    parsed.movements.find((item) => item.id === other.id)?.peakResetAt,
    null,
  );
  assert.deepEqual(parsed, reset);
});

void test("a movement note round-trips through the snapshot", () => {
  const state = initialState(program);
  const lat = state.movements.find((item) => item.name === "高位下拉");
  const other = state.movements.find((item) => item.name === "引體向上");
  if (!lat || !other) throw new Error("movement");
  const noted = setMovementNote(state, {
    movementId: lat.id,
    note: "  窄握  ",
  });
  if (!noted.ok) throw new Error(noted.reason);
  const snap = toSnapshot(noted.state);
  assert.equal(snap.version, 4);
  assert.equal(
    snap.movements.find((item) => item.id === lat.id)?.note,
    "  窄握  ",
  );
  assert.equal(snap.movements.find((item) => item.id === other.id)?.note, "");
  const parsed = parseSnapshot(snap, program);
  assert.equal(
    parsed.movements.find((item) => item.id === lat.id)?.note,
    "  窄握  ",
  );
  assert.equal(parsed.movements.find((item) => item.id === other.id)?.note, "");
  assert.deepEqual(parsed, noted.state);
});

function storedBlocks(raw: Record<string, unknown>): Record<string, unknown>[] {
  const plan = raw["plan"];
  if (
    !isRecord(plan) ||
    !isRecord(plan["week"]) ||
    !isUnknownList(plan["week"]["days"])
  )
    throw new Error("plan");
  const blocks: Record<string, unknown>[] = [];
  for (const day of plan["week"]["days"]) {
    if (!isRecord(day) || !isUnknownList(day["blocks"])) throw new Error("day");
    for (const block of day["blocks"]) {
      if (!isRecord(block)) throw new Error("block");
      blocks.push(block);
    }
  }
  return blocks;
}

void test("a stored block without an id or reps loads a stable id and the category reps", () => {
  const raw = jsonOf(adoptPlan(initialState(program), planFor(3)));
  const blocks = storedBlocks(raw);
  const first = present(blocks[0], "blocks");
  const kept = present(blocks[1], "blocks");
  const last = present(blocks[2], "blocks");
  delete first["id"];
  delete first["reps"];
  kept["id"] = "block_4";
  kept["reps"] = [0, 4];
  delete last["id"];
  last["reps"] = [10, 6];
  const once = parseSnapshot(raw, program);
  const cloned: unknown = JSON.parse(JSON.stringify(raw));
  const twice = parseSnapshot(cloned, program);
  assert.deepEqual(once.plan?.week, twice.plan?.week);
  const loaded = once.plan?.week.days.flatMap((day) => [...day.blocks]) ?? [];
  assert.deepEqual(
    loaded.map((block) => ({
      id: block.id,
      reps: [block.reps[0], block.reps[1]],
    })),
    [
      { id: "block_5", reps: [6, 10] },
      { id: "block_4", reps: [6, 10] },
      { id: "block_6", reps: [6, 10] },
    ],
  );
  const written = storedBlocks(jsonOf(once));
  assert.equal(written[0]?.["id"], "block_5");
  assert.deepEqual(written[0]["reps"], [6, 10]);
  assert.equal(written[1]?.["id"], "block_4");
  assert.deepEqual(written[1]["reps"], [6, 10]);
  assert.deepEqual(
    parseSnapshot(jsonOf(once), program).plan?.week,
    once.plan?.week,
  );
});

void test("a draft round-trips and a broken draft is dropped", () => {
  const chest = program.categories.find(
    (item) => item.id === "chest_horizontal",
  );
  if (!chest) throw new Error("chest");
  const board = addCategory(program, emptyBoard(program, 3), {
    dayIndex: 0,
    categoryId: chest.id,
  });
  const state = setDraft(adoptPlan(initialState(program), planFor(4)), board);
  assert.deepEqual(parseSnapshot(toSnapshot(state), program).draft, board);
  const raw = jsonOf(state);
  const missing = { ...raw };
  delete missing["draft"];
  const kept = parseSnapshot(missing, program);
  assert.equal(kept.draft, null);
  assert.equal(kept.plan?.id, state.plan?.id);
  const broken = parseSnapshot(
    { ...raw, draft: { dayCount: 9, days: [] } },
    program,
  );
  assert.equal(broken.draft, null);
  assert.equal(broken.plan?.id, state.plan?.id);
  assert.equal(broken.movements.length, state.movements.length);
});

void test("parseSnapshot drops a bad current gym, a non-list visit table, and a repeated visit", () => {
  const opened = loggedUpper(initialState(program));
  const raw = jsonOf(opened);
  const unknownGym = parseSnapshot(
    { ...raw, currentGymId: "gym_missing" },
    program,
  );
  assert.equal(unknownGym.currentGymId, null);
  const numericGym = parseSnapshot({ ...raw, currentGymId: 1 }, program);
  assert.equal(numericGym.currentGymId, null);
  const noVisits = parseSnapshot({ ...raw, visits: "nope" }, program);
  assert.deepEqual(noVisits.visits, []);
  if (!isUnknownList(raw["visits"]) || !isRecord(raw["visits"][0])) {
    throw new Error("visit");
  }
  const repeated = parseSnapshot(
    { ...raw, visits: [raw["visits"][0], raw["visits"][0]] },
    program,
  );
  assert.equal(repeated.visits.length, 1);
  assert.equal(repeated.visits[0]?.id, opened.visits[0]?.id);
});

void test("parseSnapshot keeps a current gym that still exists", () => {
  const gym = addGym(initialState(program), { name: "北館" });
  if (!gym.ok) throw new Error(gym.reason);
  const raw = jsonOf(gym.state);
  raw["currentGymId"] = gym.gymId;
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.currentGymId, gym.gymId);
  assert.equal(parsed.gyms[0]?.name, "北館");
});

void test("a version 2 visit on the stored plan day keeps repaired slots", () => {
  const opened = loggedUpper(initialState(program));
  const raw = jsonOf(opened);
  raw["version"] = 2;
  if (!isRecord(raw["plan"])) throw new Error("plan");
  delete raw["plan"]["id"];
  delete raw["library"];
  delete raw["gyms"];
  delete raw["ranks"];
  delete raw["currentGymId"];
  if (!isUnknownList(raw["visits"]) || !isRecord(raw["visits"][0]))
    throw new Error("visit");
  delete raw["visits"][0]["planId"];
  raw["visits"].push("skip", { id: "nope" }, raw["visits"][0]);
  const parsed = parseSnapshot(raw, program);
  const visit = parsed.visits[0];
  if (!visit) throw new Error("visit");
  assert.equal(parsed.visits.length, 1);
  assert.equal(visit.weekId, "four_day");
  assert.equal(visit.slots[0]?.rows[0]?.weight, "80");
  assert.equal(parsed.plan?.week.id, "four_day");
});

void test("a version 1 visit keeps known slots when the day is not in the catalog", () => {
  const opened = loggedUpper(initialState(program));
  const raw = jsonOf(opened);
  raw["version"] = 1;
  delete raw["plan"];
  delete raw["library"];
  delete raw["gyms"];
  delete raw["ranks"];
  delete raw["currentGymId"];
  if (!isUnknownList(raw["visits"]) || !isRecord(raw["visits"][0]))
    throw new Error("visit");
  raw["visits"][0]["weekId"] = "four_day";
  raw["visits"][0]["dayId"] = "missing_day";
  delete raw["visits"][0]["planId"];
  const parsed = parseSnapshot(raw, program);
  const visit = parsed.visits[0];
  if (!visit) throw new Error("visit");
  assert.equal(parsed.plan, null);
  assert.equal(parsed.visits.length, 1);
  assert.equal(visit.dayId, "missing_day");
  assert.equal(visit.slots[0]?.rows[0]?.weight, "80");
});

void test("a stored rank appends a member the saved order omitted", () => {
  const category = present(program.categories[0], "category");
  const gym = mustOk(addGym(initialState(program), { name: "北館" }));
  const first = mustOk(
    addMovement(program, gym.state, {
      categoryId: category.id,
      name: "甲",
      gymId: gym.gymId,
    }),
  );
  const second = mustOk(
    addMovement(program, first.state, {
      categoryId: category.id,
      name: "乙",
      gymId: gym.gymId,
    }),
  );
  const raw = jsonOf(second.state);
  raw["ranks"] = [
    {
      gymId: gym.gymId,
      categoryId: category.id,
      movementIds: [first.movementId],
    },
  ];
  const parsed = parseSnapshot(raw, program);
  assert.deepEqual(parsed.ranks[0]?.movementIds, [
    first.movementId,
    second.movementId,
  ]);
});

void test("a visit on a saved plan keeps that plan's day after another plan is adopted", () => {
  const saved = mustOk(
    savePlan(adoptPlan(initialState(program), planFor(4)), {
      name: "四天",
      overwrite: false,
      plan: planFor(4),
    }),
  );
  const upper = saved.state.plan?.week.days.find(
    (item) => item.label === "上肢 A",
  );
  if (!upper) throw new Error("day");
  const opened = mustOpen(
    openVisit(saved.state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const switched = adoptPlan(opened.state, planFor(3));
  const parsed = parseSnapshot(toSnapshot(switched), program);
  const visit = parsed.visits[0];
  if (!visit) throw new Error("visit");
  assert.equal(visit.planId, saved.planId);
  assert.equal(visit.dayId, upper.id);
  assert.equal(visit.slots.length, upper.blocks.length);
  assert.equal(parsed.plan?.week.id, "three_day");
  assert.equal(parsed.library[0]?.id, saved.planId);
});

void test("a visit whose day is gone clears rows that have no movement", () => {
  const opened = loggedUpper(initialState(program));
  const raw = jsonOf(opened);
  raw["version"] = 1;
  delete raw["plan"];
  delete raw["library"];
  if (!isUnknownList(raw["visits"]) || !isRecord(raw["visits"][0]))
    throw new Error("visit");
  raw["visits"][0]["dayId"] = "missing_day";
  const slots = raw["visits"][0]["slots"];
  if (!isUnknownList(slots) || !isRecord(slots[0])) throw new Error("slot");
  slots[0]["movementId"] = null;
  slots[0]["rows"] = [{ weight: "80", reps: "5" }];
  const parsed = parseSnapshot(raw, program);
  const slot = parsed.visits[0]?.slots[0];
  if (!slot) throw new Error("slot");
  assert.equal(slot.movementId, null);
  assert.deepEqual(slot.rows, [{ weight: "", reps: "" }]);
});

void test("snapshot parse drops a rank whose gym id is missing, invalid, or unknown", () => {
  const category = present(program.categories[0], "category");
  const gym = mustOk(addGym(initialState(program), { name: "北館" }));
  const moved = mustOk(
    addMovement(program, gym.state, {
      categoryId: category.id,
      name: "甲",
      gymId: gym.gymId,
    }),
  );
  const raw = jsonOf(moved.state);
  raw["ranks"] = [
    { gymId: 1, categoryId: category.id, movementIds: [moved.movementId] },
  ];
  assert.deepEqual(parseSnapshot(raw, program).ranks, []);
  raw["ranks"] = [
    { gymId: "nope", categoryId: category.id, movementIds: [moved.movementId] },
  ];
  assert.deepEqual(parseSnapshot(raw, program).ranks, []);
  raw["ranks"] = [
    {
      gymId: "gym_9",
      categoryId: category.id,
      movementIds: [moved.movementId],
    },
  ];
  assert.deepEqual(parseSnapshot(raw, program).ranks, []);
  raw["ranks"] = [
    {
      gymId: gym.gymId,
      categoryId: category.id,
      movementIds: [moved.movementId],
    },
  ];
  assert.equal(parseSnapshot(raw, program).ranks[0]?.gymId, gym.gymId);
});

void test("snapshot parse falls back when only one stored rep end is not an integer", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  const { block } = firstPlanBlock(raw);
  const fallback = present(planned.plan, "plan").week.days[0]?.blocks[0]?.reps;
  if (!fallback) throw new Error("reps");
  block["reps"] = [fallback[0], "10"];
  assert.deepEqual(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.reps,
    fallback,
  );
  block["reps"] = ["6", fallback[1]];
  assert.deepEqual(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.reps,
    fallback,
  );
});

void test("snapshot parse falls back when a stored rep end is fractional", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  const { block } = firstPlanBlock(raw);
  const fallback = present(planned.plan, "plan").week.days[0]?.blocks[0]?.reps;
  if (!fallback) throw new Error("reps");
  block["reps"] = [fallback[0], fallback[1] + 0.5];
  assert.deepEqual(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.reps,
    fallback,
  );
});

void test("a stored visit keeps the saved plan day and the stored block id", () => {
  const logged = loggedUpper(initialState(program));
  const raw = jsonOf(logged);
  const plan = recordOf(raw["plan"], "plan");
  const week = recordOf(plan["week"], "week");
  const visit = recordOf(listOf(raw["visits"], "visits")[0], "visit");
  const day = listOf(week["days"], "days")
    .map((item) => recordOf(item, "day"))
    .find((item) => item["id"] === visit["dayId"]);
  if (!day) throw new Error("day");
  const blocks = listOf(day["blocks"], "blocks");
  const first = recordOf(blocks[0], "block");
  first["sets"] = 4;
  const parsed = parseSnapshot(raw, program);
  const parsedDay = parsed.plan?.week.days.find(
    (item) => item.id === visit["dayId"],
  );
  assert.equal(parsedDay?.blocks[0]?.sets, 4);
  const parsedVisit = parsed.visits[0];
  const parsedSlot = parsedVisit?.slots[0];
  if (!parsedVisit || !parsedSlot) throw new Error("visit");
  assert.equal(parsedSlot.rows.length, 4);
  assert.equal(parsedSlot.blockId, first["id"]);
});

void test("a short stored row list repairs to the saved plan sets", () => {
  const logged = loggedUpper(initialState(program));
  const short = jsonOf(logged);
  const shortVisit = recordOf(listOf(short["visits"], "visits")[0], "visit");
  const shortSlots = listOf(shortVisit["slots"], "slots");
  const shortSlot = recordOf(shortSlots[0], "slot");
  shortSlot["rows"] = [{ weight: "", reps: "" }];
  const repaired = parseSnapshot(short, program).visits[0]?.slots[0];
  if (!repaired) throw new Error("slot");
  assert.equal(repaired.rows.length, 3);
  const { plan, block } = firstPlanBlock(short);
  plan["dayCount"] = 4;
  block["sets"] = 1;
  assert.equal(
    parseSnapshot(short, program).plan?.week.days.find(
      (item) => item.id === shortVisit["dayId"],
    )?.blocks[0]?.sets,
    1,
  );
  block["sets"] = 0;
  assert.equal(parseSnapshot(short, program).plan, null);
});

void test("a saved plan day keeps its own sets after another plan is adopted", () => {
  const saved = mustOk(
    savePlan(adoptPlan(initialState(program), planFor(4, 5)), {
      name: "五組",
      overwrite: false,
      plan: planFor(4, 5),
    }),
  );
  const upper = saved.state.plan?.week.days.find(
    (item) => item.label === "上肢 A",
  );
  if (!upper) throw new Error("day");
  const opened = mustOpen(
    openVisit(saved.state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const switched = adoptPlan(opened.state, planFor(3, 3));
  const parsed = parseSnapshot(toSnapshot(switched), program);
  assert.equal(parsed.visits[0]?.slots[0]?.rows.length, 5);
});

void test("a missing catalog day keeps distinct stored block ids", () => {
  const opened = loggedUpper(initialState(program));
  const raw = jsonOf(opened);
  raw["version"] = 1;
  delete raw["plan"];
  delete raw["library"];
  if (!isUnknownList(raw["visits"]) || !isRecord(raw["visits"][0]))
    throw new Error("visit");
  raw["visits"][0]["dayId"] = "missing_day";
  const slots = listOf(raw["visits"][0]["slots"], "slots");
  const first = recordOf(slots[0], "slot");
  raw["visits"][0]["slots"] = [
    first,
    {
      ...first,
      blockId: "block_99",
      rows: [{ weight: "70", reps: "6" }],
    },
  ];
  const parsed = parseSnapshot(raw, program);
  const parsedSlots = parsed.visits[0]?.slots;
  if (!parsedSlots) throw new Error("slots");
  assert.equal(parsedSlots.length, 2);
  assert.equal(parsedSlots[0]?.blockId, first["blockId"]);
  assert.equal(parsedSlots[1]?.blockId, "block_99");
});

void test("two plan blocks keep the slot matched to each block id", () => {
  const logged = loggedUpper(initialState(program));
  const raw = jsonOf(logged);
  const plan = recordOf(raw["plan"], "plan");
  const week = recordOf(plan["week"], "week");
  const visit = recordOf(listOf(raw["visits"], "visits")[0], "visit");
  const day = listOf(week["days"], "days")
    .map((item) => recordOf(item, "day"))
    .find((item) => item["id"] === visit["dayId"]);
  if (!day) throw new Error("day");
  const blocks = listOf(day["blocks"], "blocks");
  const first = recordOf(blocks[0], "block");
  blocks.push({
    id: "block_88",
    categoryId: first["categoryId"],
    sets: 3,
    reps: first["reps"],
  });
  const slots = listOf(visit["slots"], "slots");
  slots.push({
    blockId: "block_88",
    categoryId: first["categoryId"],
    movementId: firstSlot(raw)["movementId"],
    rows: [
      { weight: "60", reps: "5" },
      { weight: "", reps: "" },
      { weight: "", reps: "" },
    ],
  });
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.visits[0]?.slots[1]?.rows[0]?.weight, "60");
});

void test("a saved plan day keeps its set count after another plan is adopted", () => {
  const saved = mustOk(
    savePlan(adoptPlan(initialState(program), planFor(4, 5)), {
      name: "五組",
      overwrite: false,
      plan: planFor(4, 5),
    }),
  );
  const upper = saved.state.plan?.week.days.find(
    (item) => item.label === "上肢 A",
  );
  if (!upper) throw new Error("day");
  const opened = mustOpen(
    openVisit(saved.state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const switched = adoptPlan(opened.state, planFor(3, 3));
  const raw = jsonOf(switched);
  const visit = recordOf(listOf(raw["visits"], "visits")[0], "visit");
  const slots = listOf(visit["slots"], "slots");
  const first = recordOf(slots[0], "slot");
  first["rows"] = [{ weight: "", reps: "" }];
  const parsed = parseSnapshot(raw, program);
  const parsedSlot = parsed.visits[0]?.slots[0];
  if (!parsedSlot) throw new Error("slot");
  assert.equal(parsedSlot.rows.length, 5);
});

void test("a missing day keeps a stored block id and assigns a free id", () => {
  const opened = loggedUpper(initialState(program));
  const raw = jsonOf(opened);
  raw["version"] = 1;
  delete raw["plan"];
  delete raw["library"];
  const visit = recordOf(listOf(raw["visits"], "visits")[0], "visit");
  visit["dayId"] = "missing_day";
  const first = firstSlot(raw);
  visit["slots"] = [
    first,
    {
      categoryId: first["categoryId"],
      movementId: first["movementId"],
      rows: [{ weight: "70", reps: "6" }],
    },
  ];
  const parsed = parseSnapshot(raw, program);
  const slots = parsed.visits[0]?.slots;
  if (!slots) throw new Error("slots");
  assert.equal(slots.length, 2);
  assert.equal(slots[0]?.blockId, first["blockId"]);
  assert.equal(slots[1]?.blockId === first["blockId"], false);
  assert.equal(slots[1]?.rows[0]?.weight, "70");
});

void test("two blocks in one category use a stored slot only once", () => {
  const logged = loggedUpper(initialState(program));
  const raw = jsonOf(logged);
  const plan = recordOf(raw["plan"], "plan");
  const week = recordOf(plan["week"], "week");
  const visit = recordOf(listOf(raw["visits"], "visits")[0], "visit");
  const day = listOf(week["days"], "days")
    .map((item) => recordOf(item, "day"))
    .find((item) => item["id"] === visit["dayId"]);
  if (!day) throw new Error("day");
  const blocks = listOf(day["blocks"], "blocks");
  const first = recordOf(blocks[0], "block");
  blocks.push({
    id: "block_88",
    categoryId: first["categoryId"],
    sets: 3,
    reps: first["reps"],
  });
  const slot = firstSlot(raw);
  delete slot["blockId"];
  const parsed = parseSnapshot(raw, program);
  const slots = parsed.visits[0]?.slots;
  if (!slots) throw new Error("slots");
  assert.equal(slots[0]?.rows[0]?.weight, "80");
  assert.equal(slots[1]?.rows[0]?.weight, "");
});
