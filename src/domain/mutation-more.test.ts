import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { addGym, setMembership } from "./gym";
import { addCategory, emptyBoard, shiftCategory } from "./placement";
import { placedWeek } from "./placed-week";
import { loadProgram, type CategoryId, type DayCount } from "./program";
import {
  addMovement,
  adoptPlan,
  chooseMovement,
  editSet,
  initialState,
  loadPlan,
  openVisit,
  savePlan,
  setDraft,
  type AppState,
} from "./session";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  const found = program.categories.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found.id;
}

function planFor(dayCount: DayCount, categoryId = "lat_vertical", sets = 3) {
  return {
    week: placedWeek(program, dayCount, {
      categoryId: categoryNamed(categoryId),
      sets,
    }),
  };
}

function jsonOf(state: AppState): Record<string, unknown> {
  return JSON.parse(JSON.stringify(toSnapshot(state))) as Record<
    string,
    unknown
  >;
}

function mustOpen(state: AppState, dayId: string) {
  const opened = openVisit(state, {
    dayId: dayId as AppState["visits"][number]["dayId"],
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!opened.ok) throw new Error(opened.reason);
  return opened;
}

type PlanJson = {
  week: { days: Array<{ blocks: Array<Record<string, unknown>> }> };
};

function planOf(raw: Record<string, unknown>): PlanJson {
  return raw["plan"] as PlanJson;
}

function blockOf(plan: PlanJson, dayIndex: number) {
  const block = plan.week.days[dayIndex]?.blocks[0];
  if (!block) throw new Error("block");
  return block;
}

function visitOf(raw: Record<string, unknown>) {
  const visits = raw["visits"];
  if (!Array.isArray(visits) || !visits[0]) throw new Error("visit");
  return visits[0] as { slots: unknown[] };
}

function gymPull() {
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
  return { state: member.state, pull };
}

void test("chooseMovement leaves a visit whose plan is no longer active", () => {
  const seeded = gymPull();
  const day = seeded.state.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("plan");
  const opened = mustOpen(seeded.state, day.id);
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: seeded.pull.id,
  });
  const bench = addMovement(program, chosen, {
    categoryId: categoryNamed("chest_horizontal"),
    name: "槓鈴臥推",
    gymId: null,
  });
  if (!bench.ok) throw new Error(bench.reason);
  const switched = adoptPlan(bench.state, planFor(4, "chest_horizontal"));
  const next = chooseMovement(program, switched, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: bench.movementId,
  });
  assert.equal(next.visits[0]?.slots[0]?.movementId, seeded.pull.id);
});

void test("setDraft replaces a board whose day count changed and days did not", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const four = emptyBoard(program, 4);
  const drafted = setDraft(planned, four);
  const widened = { ...four, dayCount: 5 as const };
  assert.equal(setDraft(drafted, widened).draft?.dayCount, 5);
});

void test("savePlan keeps the library row when the same name and body are saved again", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const saved = savePlan(planned, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!saved.ok) throw new Error(saved.reason);
  const again = savePlan(saved.state, {
    name: "甲",
    overwrite: true,
    plan: planFor(4),
  });
  if (!again.ok) throw new Error(again.reason);
  assert.equal(again.state, saved.state);
  assert.equal(again.planId, saved.planId);
});

void test("savePlan rewrites a library row that kept the plan id and lost the body", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const saved = savePlan(planned, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!saved.ok) throw new Error(saved.reason);
  const stale = {
    ...saved.state,
    library: saved.state.library.map((item) => ({
      ...item,
      week: planFor(4, "lat_vertical", 4).week,
    })),
  };
  const rewritten = savePlan(stale, {
    name: "甲",
    overwrite: true,
    plan: planFor(4),
  });
  if (!rewritten.ok) throw new Error(rewritten.reason);
  assert.equal(rewritten.state.library[0]?.week.days[0]?.blocks[0]?.sets, 3);
});

void test("snapshot parse drops a draft whose day id is not a day id", () => {
  const seeded = gymPull();
  const raw = jsonOf(seeded.state);
  const plan = raw["plan"] as { week: { days: unknown[] } };
  const days = plan.week.days.map((day, index) =>
    index === 0 ? { ...(day as object), id: "Not A Day" } : day,
  );
  raw["draft"] = { dayCount: 4, days };
  assert.equal(parseSnapshot(raw, program).draft, null);
});

void test("snapshot parse drops a rank whose gym is missing", () => {
  const seeded = gymPull();
  const raw = jsonOf(seeded.state);
  raw["ranks"] = [
    {
      gymId: "gym_99",
      categoryId: "lat_vertical",
      movementIds: [seeded.pull.id],
    },
  ];
  assert.deepEqual(parseSnapshot(raw, program).ranks, []);
});

void test("snapshot parse keeps catalog reps when a stored rep is not an integer", () => {
  const seeded = gymPull();
  const raw = jsonOf(seeded.state);
  const block = blockOf(planOf(raw), 0);
  block["reps"] = [1.5, 8];
  assert.deepEqual(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.reps,
    [6, 10],
  );
});

void test("snapshot parse uses the fallback id when blockId is not a block id", () => {
  const seeded = gymPull();
  const raw = jsonOf(seeded.state);
  const block = blockOf(planOf(raw), 0);
  const kept = block["id"];
  if (typeof kept !== "string") throw new Error("block");
  block["blockId"] = "nope";
  assert.equal(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.id,
    kept,
  );
});

void test("snapshot parse keeps a valid blockId when the fallback id differs", () => {
  const seeded = gymPull();
  const raw = jsonOf(seeded.state);
  const block = blockOf(planOf(raw), 0);
  const kept = block["id"];
  if (typeof kept !== "string") throw new Error("block");
  block["blockId"] = kept;
  block["id"] = "block_99";
  assert.equal(
    parseSnapshot(raw, program).plan?.week.days[0]?.blocks[0]?.id,
    kept,
  );
});

void test("snapshot parse rewrites both copies of a repeated block id", () => {
  const seeded = gymPull();
  const raw = jsonOf(seeded.state);
  const plan = planOf(raw);
  const first = blockOf(plan, 0)["id"];
  if (typeof first !== "string") throw new Error("block");
  blockOf(plan, 1)["id"] = first;
  const parsed = parseSnapshot(raw, program);
  const ids = parsed.plan?.week.days.map((day) => day.blocks[0]?.id) ?? [];
  assert.notEqual(ids[0], ids[1]);
  assert.deepEqual(ids.slice(2), ["block_3", "block_4"]);
});

void test("snapshot parse reads a visit from the library plan that owns it", () => {
  const seeded = gymPull();
  const first = savePlan(seeded.state, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!first.ok) throw new Error(first.reason);
  const chest = planFor(4, "chest_horizontal");
  const second = savePlan(adoptPlan(first.state, chest), {
    name: "乙",
    overwrite: false,
    plan: chest,
  });
  if (!second.ok) throw new Error(second.reason);
  const day = first.state.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("day");
  const opened = mustOpen(first.state, day.id);
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: seeded.pull.id,
  });
  const raw = jsonOf({
    ...chosen,
    plan: second.state.plan,
    library: second.state.library,
  });
  const slot = parseSnapshot(raw, program).visits[0]?.slots[0];
  if (!slot) throw new Error("slot");
  assert.equal(slot.movementId, seeded.pull.id);
  assert.equal(slot.categoryId, "lat_vertical");
});

function reversedSlots() {
  const seeded = gymPull();
  const dayId = seeded.state.plan?.week.days[0]?.id;
  if (!dayId) throw new Error("day");
  const raw = jsonOf(mustOpen(seeded.state, dayId).state);
  const day = planOf(raw).week.days[0];
  const first = day?.blocks[0];
  if (!day || !first || typeof first["id"] !== "string") throw new Error("day");
  day.blocks.push({
    id: "block_9",
    categoryId: "chest_horizontal",
    sets: 3,
    reps: [6, 10],
  });
  visitOf(raw).slots = [
    {
      blockId: "block_9",
      categoryId: "chest_horizontal",
      movementId: null,
      rows: [],
    },
    {
      blockId: first["id"],
      categoryId: "lat_vertical",
      movementId: seeded.pull.id,
      rows: [{ weight: "40", reps: "8" }],
    },
  ];
  return { raw, pullId: seeded.pull.id };
}

void test("snapshot parse matches a later slot by its block id", () => {
  const logged = reversedSlots();
  const slots = parseSnapshot(logged.raw, program).visits[0]?.slots;
  if (!slots?.[0] || !slots[1]) throw new Error("slots");
  assert.equal(slots[0].movementId, logged.pullId);
  assert.equal(slots[1].movementId, null);
});

void test("snapshot parse ignores a category fallback slot that already has a block id", () => {
  const seeded = gymPull();
  const dayId = seeded.state.plan?.week.days[0]?.id;
  if (!dayId) throw new Error("day");
  const opened = mustOpen(seeded.state, dayId);
  const raw = jsonOf(opened.state);
  visitOf(raw).slots = [
    {
      blockId: "block_8",
      categoryId: "lat_vertical",
      movementId: seeded.pull.id,
      rows: [{ weight: "40", reps: "8" }],
    },
  ];
  assert.equal(
    parseSnapshot(raw, program).visits[0]?.slots[0]?.movementId,
    null,
  );
});

void test("snapshot parse drops a kept slot whose category is missing", () => {
  const seeded = gymPull();
  const dayId = seeded.state.plan?.week.days[0]?.id;
  if (!dayId) throw new Error("day");
  const opened = mustOpen(seeded.state, dayId);
  const raw = jsonOf(opened.state);
  const visit = visitOf(raw) as { dayId: string; slots: unknown[] };
  visit.dayId = "no_such_day";
  visit.slots = [
    { categoryId: null, movementId: seeded.pull.id, rows: [] },
    {
      categoryId: "lat_vertical",
      movementId: seeded.pull.id,
      rows: [{ weight: "40", reps: "8" }],
    },
  ];
  const slots = parseSnapshot(raw, program).visits[0]?.slots;
  if (!slots?.[0]) throw new Error("slots");
  assert.equal(slots.length, 1);
  assert.equal(slots[0].categoryId, "lat_vertical");
});

void test("snapshot parse drops a photo id that is not a photo id", () => {
  const seeded = gymPull();
  const raw = jsonOf(seeded.state);
  const movements = raw["movements"];
  if (!Array.isArray(movements) || !movements[0]) throw new Error("movement");
  (movements[0] as { photoIds: unknown[] }).photoIds = ["nope"];
  assert.deepEqual(parseSnapshot(raw, program).movements[0]?.photoIds, []);
});

void test("manual board edits ignore a day index that is not an integer", () => {
  let board = emptyBoard(program, 3);
  board = addCategory(program, board, {
    dayIndex: 0,
    categoryId: categoryNamed("lat_vertical"),
  });
  const dayIndex = "0" as unknown as number;
  assert.equal(
    shiftCategory(board, {
      dayIndex,
      blockId: board.days[0]?.blocks[0]?.id ?? ("block_1" as never),
      direction: 1,
    }),
    board,
  );
  assert.equal(
    addCategory(program, board, {
      dayIndex,
      categoryId: categoryNamed("chest_horizontal"),
    }),
    board,
  );
});

void test("editSet ignores a row index that is not an integer", () => {
  const seeded = gymPull();
  const day = seeded.state.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("plan");
  const opened = mustOpen(seeded.state, day.id);
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: seeded.pull.id,
  });
  assert.equal(
    editSet(chosen, {
      visitId: opened.visitId,
      blockId: block.id,
      index: "0" as unknown as number,
      weight: "9",
      reps: "9",
    }),
    chosen,
  );
});

void test("snapshot parse drops a plan whose day id is not a string", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  const plan = raw["plan"] as {
    week: { days: Array<Record<string, unknown>> };
  };
  const day = plan.week.days[0];
  if (!day) throw new Error("day");
  day["id"] = { toString: () => "upper_a" };
  assert.equal(parseSnapshot(raw, program).plan, null);
});

void test("addMovement joins an existing gym rank", () => {
  const gym = addGym(adoptPlan(initialState(program), planFor(4)), {
    name: "北館",
  });
  if (!gym.ok) throw new Error(gym.reason);
  const first = addMovement(program, gym.state, {
    categoryId: categoryNamed("lat_vertical"),
    name: "高位下拉",
    gymId: gym.gymId,
  });
  if (!first.ok) throw new Error(first.reason);
  const raw = jsonOf(first.state);
  raw["ranks"] = [
    {
      gymId: gym.gymId,
      categoryId: "lat_vertical",
      movementIds: [first.movementId],
    },
  ];
  const parsed = parseSnapshot(raw, program);
  const added = addMovement(program, parsed, {
    categoryId: categoryNamed("lat_vertical"),
    name: "窄握下拉",
    gymId: gym.gymId,
  });
  if (!added.ok) throw new Error(added.reason);
  assert.deepEqual(added.state.ranks[0]?.movementIds, [
    first.movementId,
    added.movementId,
  ]);
});

void test("leaving a gym keeps ranks when that gym rank does not list the movement", () => {
  const north = addGym(adoptPlan(initialState(program), planFor(4)), {
    name: "北館",
  });
  if (!north.ok) throw new Error(north.reason);
  const first = addMovement(program, north.state, {
    categoryId: categoryNamed("lat_vertical"),
    name: "高位下拉",
    gymId: north.gymId,
  });
  if (!first.ok) throw new Error(first.reason);
  const second = addMovement(program, first.state, {
    categoryId: categoryNamed("lat_vertical"),
    name: "窄握下拉",
    gymId: north.gymId,
  });
  if (!second.ok) throw new Error(second.reason);
  const south = addGym(second.state, { name: "南館" });
  if (!south.ok) throw new Error(south.reason);
  const joined = setMembership(south.state, {
    movementId: first.movementId,
    gymId: south.gymId,
    member: true,
  });
  if (!joined.ok) throw new Error(joined.reason);
  const ranks = [
    {
      gymId: north.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementIds: [second.movementId],
    },
    {
      gymId: south.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementIds: [first.movementId],
    },
  ];
  const state = { ...joined.state, ranks };
  const left = setMembership(state, {
    movementId: first.movementId,
    gymId: north.gymId,
    member: false,
  });
  if (!left.ok) throw new Error(left.reason);
  assert.equal(left.state.ranks, ranks);
  assert.deepEqual(
    left.state.movements.find((item) => item.id === first.movementId)?.gymIds,
    [south.gymId],
  );
});

void test("snapshot parse rewrites a duplicated high block id from the next free number", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  const plan = raw["plan"] as {
    week: { days: Array<{ blocks: Array<{ id: string }> }> };
  };
  const last = plan.week.days[3]?.blocks[0]?.id;
  const first = plan.week.days[0]?.blocks[0];
  if (!last || !first) throw new Error("block");
  first.id = last;
  const parsed = parseSnapshot(raw, program);
  assert.deepEqual(
    parsed.plan?.week.days.map((day) => day.blocks[0]?.id),
    ["block_4", "block_2", "block_3", "block_5"],
  );
});

void test("snapshot parse drops symbol ids instead of throwing", () => {
  const seeded = gymPull();
  const gym = seeded.state.gyms[0];
  const day = seeded.state.plan?.week.days[0];
  if (!gym || !day) throw new Error("plan");
  const opened = mustOpen(seeded.state, day.id);
  const raw = jsonOf(opened.state);
  raw["currentGymId"] = Symbol("gym");
  raw["rpLinks"] = [{ rpId: "a", movementId: Symbol("move") }];
  raw["ranks"] = [
    {
      gymId: Symbol("gym"),
      categoryId: "lat_vertical",
      movementIds: [seeded.pull.id],
    },
    {
      gymId: gym.id,
      categoryId: "lat_vertical",
      movementIds: [Symbol("move"), seeded.pull.id],
    },
  ];
  const visit = visitOf(raw);
  visit.slots[0] = {
    ...(visit.slots[0] as Record<string, unknown>),
    movementId: Symbol("move"),
  };
  (visit as { rpLogId?: unknown }).rpLogId = Symbol("12");
  const parsed = parseSnapshot(raw, program);
  const parsedVisit = parsed.visits[0];
  const rank = parsed.ranks[0];
  if (!parsedVisit || !rank) throw new Error("parsed");
  assert.equal(parsed.currentGymId, null);
  assert.deepEqual(parsed.rpLinks, []);
  assert.equal(parsedVisit.slots[0]?.movementId, null);
  assert.equal(parsedVisit.rpLogId, undefined);
  assert.deepEqual(rank.movementIds, [seeded.pull.id]);
});

void test("snapshot parse keeps a matching library week separate from the plan week", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const saved = savePlan(planned, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!saved.ok) throw new Error(saved.reason);
  const parsed = parseSnapshot(jsonOf(saved.state), program);
  const entry = parsed.library[0];
  if (!parsed.plan || !entry) throw new Error("library");
  assert.equal(entry.week === parsed.plan.week, false);
  assert.deepEqual(entry.week, parsed.plan.week);
});

void test("loadPlan can return to the earlier saved week", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const saved = savePlan(planned, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!saved.ok) throw new Error(saved.reason);
  const loaded = loadPlan(saved.state, { planId: saved.planId, replace: true });
  if (!loaded.ok) throw new Error(loaded.reason);
  assert.equal(loaded.state.plan?.id, saved.planId);
});
