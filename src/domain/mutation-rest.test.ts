import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { addGym, ranksAfterJoin, setMembership } from "./gym";
import { placedWeek } from "./placed-week";
import {
  isGymId,
  loadProgram,
  type CategoryId,
  type DayCount,
  type GymId,
  type MovementId,
  type VisitId,
} from "./program";
import { parseRpManifest, planRpImport } from "./rp-import";
import {
  addMovement,
  adoptPlan,
  chooseMovement,
  editSet,
  initialState,
  lastMovementForCategory,
  latestPeak,
  openVisit,
  peakBefore,
  recentSessions,
  resetPeak,
  savePlan,
  setDraft,
  type AppState,
} from "./session";
import { emptyBoard } from "./placement";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  const found = program.categories.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found.id;
}

function planFor(dayCount: DayCount, sets = 3) {
  return {
    week: placedWeek(program, dayCount, {
      categoryId: categoryNamed("lat_vertical"),
      sets,
    }),
  };
}

function presentPlanId(state: AppState) {
  const planId = state.plan?.id;
  if (!planId) throw new Error("plan");
  return planId;
}

function jsonOf(state: AppState): Record<string, unknown> {
  return JSON.parse(JSON.stringify(toSnapshot(state))) as Record<
    string,
    unknown
  >;
}

function mustOpen(state: AppState, dayId: string, today: string, now: string) {
  const opened = openVisit(state, {
    dayId: dayId as AppState["visits"][number]["dayId"],
    today,
    now,
  });
  if (!opened.ok) throw new Error(opened.reason);
  return opened;
}

function gymId(value: string): GymId {
  if (!isGymId(value)) throw new Error(value);
  return value;
}

function movementId(value: string): MovementId {
  return value as MovementId;
}

void test("ranksAfterJoin appends only on the matching gym and category", () => {
  const ranks = [
    {
      gymId: gymId("gym_2"),
      categoryId: categoryNamed("lat_vertical"),
      movementIds: [movementId("lat_pulldown")],
    },
    {
      gymId: gymId("gym_1"),
      categoryId: categoryNamed("chest_horizontal"),
      movementIds: [movementId("barbell_bench")],
    },
    {
      gymId: gymId("gym_1"),
      categoryId: categoryNamed("lat_vertical"),
      movementIds: [movementId("lat_pulldown")],
    },
  ];
  const next = ranksAfterJoin(ranks, {
    gymId: gymId("gym_1"),
    categoryId: categoryNamed("lat_vertical"),
    movementId: movementId("user_1"),
  });
  assert.deepEqual(next[0]?.movementIds, ["lat_pulldown"]);
  assert.deepEqual(next[1]?.movementIds, ["barbell_bench"]);
  assert.deepEqual(next[2]?.movementIds, ["lat_pulldown", "user_1"]);
});

function rankedPair() {
  const north = addGym(initialState(program), { name: "北館" });
  const south = north.ok ? addGym(north.state, { name: "南館" }) : north;
  if (!north.ok || !south.ok) throw new Error("gym");
  const pull = south.state.movements.find((item) => item.name === "高位下拉");
  const press = south.state.movements.find((item) => item.name === "槓鈴臥推");
  if (!pull || !press) throw new Error("seed");
  return { north, south, pull, press, state: south.state };
}

function rankGym(
  state: AppState,
  gym: GymId,
  pull: AppState["movements"][number],
  press: AppState["movements"][number],
  extraName: string,
) {
  const extra = addMovement(program, state, {
    categoryId: pull.categoryId,
    name: extraName,
    gymId: gym,
  });
  if (!extra.ok) throw new Error(extra.reason);
  const joinedPull = setMembership(extra.state, {
    movementId: pull.id,
    gymId: gym,
    member: true,
  });
  if (!joinedPull.ok) throw new Error(joinedPull.reason);
  const joinedPress = setMembership(joinedPull.state, {
    movementId: press.id,
    gymId: gym,
    member: true,
  });
  if (!joinedPress.ok) throw new Error(joinedPress.reason);
  return {
    ...joinedPress.state,
    ranks: [
      ...joinedPress.state.ranks.filter(
        (rank) => !(rank.gymId === gym && rank.categoryId === pull.categoryId),
      ),
      {
        gymId: gym,
        categoryId: pull.categoryId,
        movementIds: [pull.id, extra.movementId],
      },
    ],
  };
}

void test("leaving a gym drops that movement from the matching rank only", () => {
  const pair = rankedPair();
  const north = rankGym(
    pair.state,
    pair.north.gymId,
    pair.pull,
    pair.press,
    "北館下拉",
  );
  const both = rankGym(
    north,
    pair.south.gymId,
    pair.pull,
    pair.press,
    "南館下拉",
  );
  const left = setMembership(both, {
    movementId: pair.pull.id,
    gymId: pair.north.gymId,
    member: false,
  });
  if (!left.ok) throw new Error(left.reason);
  assert.equal(
    left.state.ranks.some(
      (rank) =>
        rank.gymId === pair.north.gymId &&
        rank.categoryId === pair.pull.categoryId &&
        rank.movementIds.includes(pair.pull.id),
    ),
    false,
  );
  assert.equal(
    left.state.ranks.some(
      (rank) =>
        rank.gymId === pair.south.gymId &&
        rank.categoryId === pair.pull.categoryId &&
        rank.movementIds.includes(pair.pull.id),
    ),
    true,
  );
});

function loggedOneSet() {
  const planned = adoptPlan(initialState(program), planFor(4, 1));
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = planned.movements.find((item) => item.name === "高位下拉");
  if (!day || !block || !movement) throw new Error("plan");
  const opened = mustOpen(
    planned,
    day.id,
    "2026-12-04",
    "2026-12-04T08:00:00.000Z",
  );
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  return { planned, day, block, movement, opened, chosen };
}

void test("resetPeak clears a half-filled row and leaves a blank chosen row", () => {
  const { block, movement, opened, chosen } = loggedOneSet();
  const half = editSet(chosen, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "40",
    reps: "",
  });
  const cleared = resetPeak(half, {
    movementId: movement.id,
    now: "2026-12-04T09:00:00.000Z",
    visitId: opened.visitId,
    blockId: block.id,
  });
  assert.equal(cleared.visits[0]?.slots[0]?.rows[0]?.weight, "");
  const repsOnly = editSet(chosen, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "",
    reps: "8",
  });
  const clearedReps = resetPeak(repsOnly, {
    movementId: movement.id,
    now: "2026-12-04T09:00:00.000Z",
    visitId: opened.visitId,
    blockId: block.id,
  });
  assert.equal(clearedReps.visits[0]?.slots[0]?.rows[0]?.reps, "");
  const blank = resetPeak(chosen, {
    movementId: movement.id,
    now: "2026-12-04T09:00:00.000Z",
    visitId: opened.visitId,
    blockId: block.id,
  });
  const blankSlot = blank.visits[0]?.slots[0];
  if (!blankSlot) throw new Error("slot");
  assert.equal(blankSlot.movementId, movement.id);
  assert.equal(blankSlot.rows[0]?.weight, "");
});

void test("peak order uses reps when the weight matches", () => {
  const first = loggedOneSet();
  let state = editSet(first.chosen, {
    visitId: first.opened.visitId,
    blockId: first.block.id,
    index: 0,
    weight: "40",
    reps: "10",
  });
  const secondDay = state.plan?.week.days[1];
  if (!secondDay) throw new Error("day");
  const second = mustOpen(
    state,
    secondDay.id,
    "2026-12-05",
    "2026-12-05T08:00:00.000Z",
  );
  const secondBlock = second.state.plan?.week.days[1]?.blocks[0];
  if (!secondBlock) throw new Error("block");
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: secondBlock.id,
    movementId: first.movement.id,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: secondBlock.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  assert.deepEqual(latestPeak(state, first.movement.id), [
    { index: 0, weight: 40, reps: 8 },
  ]);
  assert.deepEqual(
    peakBefore(state, {
      movementId: first.movement.id,
      excludingVisitId: "visit_99" as VisitId,
    }),
    [{ index: 0, weight: 40, reps: 10 }],
  );
});

void test("a chosen empty slot is not reused as a blank visit after the window", () => {
  const first = loggedOneSet();
  const later = openVisit(first.chosen, {
    dayId: first.day.id,
    today: "2026-12-04",
    now: "2026-12-04T10:00:00.000Z",
  });
  if (!later.ok) throw new Error(later.reason);
  assert.equal(later.state.visits.length, 2);
  const half = editSet(first.chosen, {
    visitId: first.opened.visitId,
    blockId: first.block.id,
    index: 0,
    weight: "40",
    reps: "",
  });
  const again = openVisit(half, {
    dayId: first.day.id,
    today: "2026-12-04",
    now: "2026-12-04T10:00:00.000Z",
  });
  if (!again.ok) throw new Error(again.reason);
  assert.equal(again.state.visits.length, 2);
});

void test("history skips another plan, another day, and a blank slot", () => {
  const first = loggedOneSet();
  const logged = editSet(first.chosen, {
    visitId: first.opened.visitId,
    blockId: first.block.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  const otherDay = logged.plan?.week.days[1];
  if (!otherDay) throw new Error("day");
  assert.equal(
    recentSessions(logged, {
      planId: presentPlanId(logged),
      dayId: otherDay.id,
      blockId: first.block.id,
      movementId: first.movement.id,
      excludingVisitId: "visit_99" as VisitId,
    }).length,
    0,
  );
  const blankDay = first.planned.plan?.week.days[0];
  if (!blankDay) throw new Error("day");
  const blank = mustOpen(
    first.planned,
    blankDay.id,
    "2026-12-06",
    "2026-12-06T08:00:00.000Z",
  );
  assert.equal(
    lastMovementForCategory(blank.state, {
      categoryId: first.movement.categoryId,
      excludingVisitId: "visit_99" as VisitId,
    }),
    null,
  );
});

void test("peakBefore ignores a visit at the reset instant and a non-finite clock", () => {
  const first = loggedOneSet();
  const logged = editSet(first.chosen, {
    visitId: first.opened.visitId,
    blockId: first.block.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  const reset = resetPeak(logged, {
    movementId: first.movement.id,
    now: "2026-12-04T08:00:00.000Z",
    visitId: first.opened.visitId,
    blockId: first.block.id,
  });
  assert.equal(
    peakBefore(reset, {
      movementId: first.movement.id,
      excludingVisitId: "visit_99" as VisitId,
    }).length,
    0,
  );
  const broken = {
    ...logged,
    movements: logged.movements.map((item) =>
      item.id === first.movement.id
        ? { ...item, peakResetAt: "2026-12-04T07:00:00.000Z" }
        : item,
    ),
    visits: logged.visits.map((visit) => ({ ...visit, updatedAt: "zzz" })),
  };
  assert.equal(
    peakBefore(broken, {
      movementId: first.movement.id,
      excludingVisitId: "visit_99" as VisitId,
    }).length,
    1,
  );
});

void test("peakBefore prefers the later non-finite clock over visit order", () => {
  const first = loggedOneSet();
  let state = editSet(first.chosen, {
    visitId: first.opened.visitId,
    blockId: first.block.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  const secondDay = state.plan?.week.days[1];
  if (!secondDay) throw new Error("day");
  const second = mustOpen(
    state,
    secondDay.id,
    "2026-12-05",
    "2026-12-05T08:00:00.000Z",
  );
  const secondBlock = second.state.plan?.week.days[1]?.blocks[0];
  if (!secondBlock) throw new Error("block");
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: secondBlock.id,
    movementId: first.movement.id,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: secondBlock.id,
    index: 0,
    weight: "40",
    reps: "5",
  });
  const broken = {
    ...state,
    visits: state.visits.map((visit, index) => ({
      ...visit,
      updatedAt: index === 0 ? "zzz" : "aaa",
    })),
  };
  assert.deepEqual(latestPeak(broken, first.movement.id), [
    { index: 0, weight: 40, reps: 8 },
  ]);
});

void test("savePlan rewrites a same-name plan when the body changes", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const saved = savePlan(planned, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!saved.ok) throw new Error(saved.reason);
  const changed = savePlan(saved.state, {
    name: "甲",
    overwrite: true,
    plan: planFor(4, 4),
  });
  if (!changed.ok) throw new Error(changed.reason);
  assert.equal(changed.state.library[0]?.week.days[0]?.blocks[0]?.sets, 4);
});

void test("setDraft keeps a board whose day count or labels differ", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const four = setDraft(planned, emptyBoard(program, 4));
  const three = setDraft(four, emptyBoard(program, 3));
  assert.equal(three.draft?.dayCount, 3);
  const renamed = emptyBoard(program, 4);
  const labeled = {
    ...renamed,
    days: renamed.days.map((day, index) =>
      index === 0 ? { ...day, label: "改名" } : day,
    ),
  };
  assert.equal(setDraft(four, labeled).draft?.days[0]?.label, "改名");
});

void test("addMovement with a gym joins that gym rank", () => {
  const gym = addGym(initialState(program), { name: "北館" });
  if (!gym.ok) throw new Error(gym.reason);
  const added = addMovement(program, gym.state, {
    categoryId: categoryNamed("lat_vertical"),
    name: "寬握下拉",
    gymId: gym.gymId,
  });
  if (!added.ok) throw new Error(added.reason);
  assert.deepEqual(
    added.state.movements.find((item) => item.id === added.movementId)?.gymIds,
    [gym.gymId],
  );
});

function savedGymState() {
  const gym = addGym(adoptPlan(initialState(program), planFor(4)), {
    name: "北館",
  });
  if (!gym.ok) throw new Error(gym.reason);
  const pull = gym.state.movements.find((item) => item.name === "高位下拉");
  if (!pull) throw new Error("pull");
  const member = setMembership(gym.state, {
    movementId: pull.id,
    gymId: gym.gymId,
    member: true,
  });
  if (!member.ok) throw new Error(member.reason);
  const saved = savePlan(member.state, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!saved.ok) throw new Error(saved.reason);
  const day = saved.state.plan?.week.days[0];
  if (!day) throw new Error("day");
  const opened = mustOpen(
    saved.state,
    day.id,
    "2026-12-04",
    "2026-12-04T08:00:00.000Z",
  );
  return { saved, gym, pull, opened };
}

void test("legacy snapshot drops a movement whose core fields are invalid", () => {
  const parsed = parseSnapshot(
    {
      version: 1,
      movements: [
        {
          id: "Not An Id",
          categoryId: "lat_vertical",
          name: "高位下拉",
          bias: "match",
        },
        {
          id: "lat_pulldown",
          categoryId: "lat_vertical",
          name: "高位下拉",
          bias: "match",
        },
      ],
      visits: [],
    },
    program,
  );
  assert.equal(
    parsed.movements.some((item) => item.id === "lat_pulldown"),
    true,
  );
  assert.equal(
    parsed.movements.some(
      (item) => item.name === "高位下拉" && item.id !== "lat_pulldown",
    ),
    false,
  );
});

void test("snapshot parse drops gym ids, rank ids, and visit ids that fail one check", () => {
  const { saved, gym, pull, opened } = savedGymState();
  const raw = jsonOf(opened.state);
  raw["gyms"] = [
    { id: 1, name: "北館" },
    { id: "gym_x", name: "北館" },
    { id: gym.gymId, name: "北館" },
  ];
  assert.deepEqual(
    parseSnapshot(raw, program).gyms.map((item) => item.id),
    [gym.gymId],
  );
  const current = jsonOf(opened.state);
  current["currentGymId"] = 1;
  assert.equal(parseSnapshot(current, program).currentGymId, null);
  const badCurrent = jsonOf(opened.state);
  badCurrent["currentGymId"] = "gym_x";
  assert.equal(parseSnapshot(badCurrent, program).currentGymId, null);
  const ranks = jsonOf(opened.state);
  ranks["ranks"] = [
    {
      gymId: 1,
      categoryId: "lat_vertical",
      movementIds: [pull.id],
    },
    {
      gymId: "gym_x",
      categoryId: "lat_vertical",
      movementIds: [pull.id],
    },
    {
      gymId: "gym_9",
      categoryId: "lat_vertical",
      movementIds: [pull.id],
    },
    {
      gymId: gym.gymId,
      categoryId: "lat_vertical",
      movementIds: [1, "Not An Id", "user_99", pull.id, pull.id],
    },
  ];
  assert.deepEqual(parseSnapshot(ranks, program).ranks[0]?.movementIds, [
    pull.id,
  ]);
  const visit = jsonOf(opened.state);
  const visits = visit["visits"];
  if (!Array.isArray(visits) || !visits[0] || typeof visits[0] !== "object")
    throw new Error("visit");
  visit["visits"] = [
    { ...(visits[0] as object), id: 1 },
    { ...(visits[0] as object), id: "visit_x" },
    { ...(visits[0] as object), weekId: 1 },
    { ...(visits[0] as object), weekId: "two_day" },
    { ...(visits[0] as object), dayId: 1 },
    { ...(visits[0] as object), dayId: "Not A Day" },
    { ...(visits[0] as object), planId: 1 },
    { ...(visits[0] as object), planId: "plan_x" },
    { ...(visits[0] as object), trainingDate: "2026-13-01" },
  ];
  assert.deepEqual(parseSnapshot(visit, program).visits, []);
  const keptLog = jsonOf(opened.state);
  const keptVisits = keptLog["visits"];
  if (!Array.isArray(keptVisits) || !keptVisits[0]) throw new Error("visit");
  keptLog["visits"] = [
    { ...(keptVisits[0] as object), rpLogId: 1 },
    { ...(keptVisits[0] as object), id: "visit_2", rpLogId: "01" },
    { ...(keptVisits[0] as object), id: "visit_3", rpLogId: "0" },
  ];
  assert.equal(
    parseSnapshot(keptLog, program).visits.every(
      (item) => item.rpLogId === undefined,
    ),
    true,
  );
  assert.equal(saved.planId, opened.state.plan?.id);
});

void test("snapshot parse keeps a live visit and a stored library day", () => {
  const { opened, pull } = savedGymState();
  const raw = jsonOf(opened.state);
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.visits[0]?.id, opened.visitId);
  const library = raw["library"] as Array<{ id: string }>;
  raw["plan"] = null;
  raw["visits"] = [
    {
      ...(parsed.visits[0] as object),
      planId: library[0]?.id,
      slots: [
        {
          blockId: opened.state.plan?.week.days[0]?.blocks[0]?.id,
          categoryId: "lat_vertical",
          movementId: pull.id,
          rows: [{ weight: "40", reps: "8" }],
        },
      ],
    },
  ];
  assert.equal(
    parseSnapshot(raw, program).visits[0]?.slots[0]?.movementId,
    pull.id,
  );
});

void test("snapshot parse drops a fractional set count and a one-sided rep pair", () => {
  const { opened } = savedGymState();
  const frac = jsonOf(opened.state);
  const plan = frac["plan"] as {
    week: { days: Array<{ blocks: Array<Record<string, unknown>> }> };
  };
  const block = plan.week.days[0]?.blocks[0];
  if (!block) throw new Error("block");
  block["sets"] = 2.5;
  assert.equal(parseSnapshot(frac, program).plan, null);
  const reps = jsonOf(opened.state);
  const repsPlan = reps["plan"] as {
    week: { days: Array<{ blocks: Array<Record<string, unknown>> }> };
  };
  const repsBlock = repsPlan.week.days[0]?.blocks[0];
  if (!repsBlock) throw new Error("block");
  repsBlock["reps"] = ["6", 10];
  const parsed = parseSnapshot(reps, program);
  assert.deepEqual(parsed.plan?.week.days[0]?.blocks[0]?.reps, [
    program.categories.find((item) => item.id === "lat_vertical")?.reps[0],
    program.categories.find((item) => item.id === "lat_vertical")?.reps[1],
  ]);
});

function visitSlots(
  state: AppState,
  slots: unknown[],
): Record<string, unknown> {
  const raw = jsonOf(state);
  const visits = raw["visits"];
  if (!Array.isArray(visits) || !visits[0] || typeof visits[0] !== "object")
    throw new Error("visit");
  (visits[0] as Record<string, unknown>)["slots"] = slots;
  return raw;
}

void test("snapshot parse remaps a slot by category when the block id is missing", () => {
  const { opened, pull } = savedGymState();
  const parsed = parseSnapshot(
    visitSlots(opened.state, [
      {
        categoryId: "lat_vertical",
        movementId: pull.id,
        rows: [{ weight: "40", reps: "8" }],
      },
    ]),
    program,
  );
  assert.equal(parsed.visits[0]?.slots[0]?.movementId, pull.id);
});

void test("snapshot parse drops a slot whose movement id is not a string", () => {
  const { opened } = savedGymState();
  const blockId = opened.state.plan?.week.days[0]?.blocks[0]?.id;
  const parsed = parseSnapshot(
    visitSlots(opened.state, [
      {
        blockId,
        categoryId: "lat_vertical",
        movementId: 1,
        rows: [{ weight: "40", reps: "8" }],
      },
    ]),
    program,
  );
  assert.equal(parsed.visits[0]?.slots[0]?.movementId, null);
});

function planBlocks(state: AppState) {
  const raw = jsonOf(state);
  const plan = raw["plan"] as {
    week: { days: Array<{ blocks: Array<Record<string, unknown>> }> };
  };
  return { raw, plan };
}

function dayBlock(
  plan: {
    week: { days: Array<{ blocks: Array<Record<string, unknown>> }> };
  },
  dayIndex: number,
) {
  const block = plan.week.days[dayIndex]?.blocks[0];
  if (!block) throw new Error("block");
  return block;
}

void test("snapshot parse rewrites a repeated block id", () => {
  const { opened } = savedGymState();
  const { raw, plan } = planBlocks(opened.state);
  dayBlock(plan, 1)["id"] = dayBlock(plan, 0)["id"];
  const parsed = parseSnapshot(raw, program);
  assert.notEqual(
    parsed.plan?.week.days[1]?.blocks[0]?.id,
    parsed.plan?.week.days[0]?.blocks[0]?.id,
  );
});

void test("snapshot parse ignores a bad block id and a bad fallback id", () => {
  const { opened } = savedGymState();
  const { raw, plan } = planBlocks(opened.state);
  const block = plan.week.days[0]?.blocks[0];
  if (!block) throw new Error("block");
  block["blockId"] = 1;
  block["id"] = "block_x";
  const rewritten = parseSnapshot(raw, program);
  assert.notEqual(rewritten.plan?.week.days[0]?.blocks[0]?.id, "block_x");
});

void test("snapshot parse drops an rp link whose movement is gone", () => {
  const { opened, pull } = savedGymState();
  const raw = jsonOf(opened.state);
  raw["rpLinks"] = [
    { rpId: "press", movementId: pull.id },
    { rpId: "gone", movementId: "user_99" },
    { rpId: "bad", movementId: "Not An Id" },
    { rpId: "num", movementId: 1 },
  ];
  assert.deepEqual(parseSnapshot(raw, program).rpLinks, [
    { rpId: "press", movementId: pull.id },
  ]);
});

void test("snapshot parse drops a draft day whose id is not a day id", () => {
  const { opened } = savedGymState();
  const raw = jsonOf(opened.state);
  raw["draft"] = {
    dayCount: 4,
    days: [
      { id: 1, label: "上肢 A", blocks: [] },
      { id: "Not A Day", label: "上肢 A", blocks: [] },
    ],
  };
  assert.equal(parseSnapshot(raw, program).draft, null);
});

function rpManifest(logs: unknown[], extras?: Record<string, unknown>) {
  return parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "press",
        name: "推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [{ muscleId: "chest", milli: 1000 }],
        photos: [{ fileName: "a.jpg", sortOrder: 1 }],
        ...extras,
      },
    ],
    gyms: [],
    logs,
  });
}

function rpLog(rowId: number, recordedAt: number | null, extra?: object) {
  return {
    rowId,
    exerciseId: "press",
    recordedAt,
    sets: [{ setIndex: 1, reps: 8, weightHundredths: 4000, unit: "kg" }],
    ...extra,
  };
}

void test("rp parse drops infinite credits, photos, and one-sided log fields", () => {
  const parsed = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "press",
        name: "推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [
          { muscleId: "triceps", milli: Number.POSITIVE_INFINITY },
          { muscleId: "chest", milli: 1000 },
        ],
        photos: [
          { fileName: "bad.jpg", sortOrder: Number.POSITIVE_INFINITY },
          { fileName: "a.jpg", sortOrder: 1 },
        ],
      },
    ],
    gyms: [],
    logs: [
      rpLog(1, Date.UTC(2026, 5, 15), { exerciseId: "" }),
      rpLog(0, Date.UTC(2026, 5, 15)),
      rpLog(2, Date.UTC(2026, 5, 15), {
        sets: [{ setIndex: 0, reps: 8, weightHundredths: 4000, unit: "kg" }],
      }),
      {
        rowId: 3,
        exerciseId: "press",
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 4000, unit: "kg" }],
      },
      rpLog(4, Date.UTC(2026, 5, 15), {
        sets: [
          {
            setIndex: 1,
            reps: 8,
            weightHundredths: undefined,
            unit: "kg",
          },
        ],
      }),
      rpLog(5, 1.5),
      rpLog(6, Date.UTC(2026, 5, 15), {
        sets: [{ setIndex: 1, reps: 1.5, weightHundredths: 4000, unit: "kg" }],
      }),
    ],
  });
  if (!parsed) throw new Error("manifest");
  const exercise = parsed.exercises[0];
  if (!exercise) throw new Error("exercise");
  assert.deepEqual(exercise.credits, [{ muscleId: "chest", milli: 1000 }]);
  assert.deepEqual(exercise.photos, [{ fileName: "a.jpg", sortOrder: 1 }]);
  assert.deepEqual(
    parsed.logs.map((item) => item.rowId),
    ["3", "4"],
  );
  const fractional = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "press",
        name: "推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [{ muscleId: "chest", milli: 1000 }],
        photos: [],
      },
    ],
    gyms: [],
    logs: [
      rpLog(10, Date.UTC(2026, 5, 15), {
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 1.5, unit: "kg" }],
      }),
      rpLog(11, Date.UTC(2026, 5, 15), {
        sets: [{ setIndex: 1, reps: 8, weightHundredths: -1, unit: "kg" }],
      }),
    ],
  });
  if (!fractional) throw new Error("manifest");
  assert.deepEqual(fractional.logs, []);
});

void test("rp import orders dated logs by clock even when row ids disagree", () => {
  const parsed = rpManifest([
    rpLog(10, Date.UTC(2026, 5, 18)),
    rpLog(40, Date.UTC(2026, 5, 15)),
    rpLog(20, Date.UTC(2026, 5, 17)),
    rpLog(30, Date.UTC(2026, 5, 16)),
    rpLog(9, null),
    rpLog(8, null),
    rpLog(50, Date.UTC(2026, 5, 15)),
    rpLog(45, Date.UTC(2026, 5, 15)),
  ]);
  if (!parsed) throw new Error("manifest");
  const planned = planRpImport(
    program,
    adoptPlan(initialState(program), planFor(4)),
    parsed,
  );
  assert.deepEqual(
    planned.state.visits.map((visit) => visit.rpLogId),
    ["8", "9", "40", "45", "50", "30", "20", "10"],
  );
});
