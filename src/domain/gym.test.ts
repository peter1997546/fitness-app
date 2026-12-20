import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { placedWeek } from "./placed-week";
import {
  addGym,
  compareMovements,
  moveInRank,
  movementsForLog,
  ranksAfterJoin,
  ranksDroppingMovement,
  removeGym,
  renameGym,
  setCurrentGym,
  setMembership,
} from "./gym";
import {
  isCategoryId,
  loadProgram,
  type CategoryId,
  type DayCount,
} from "./program";
import {
  addMovement,
  adoptPlan,
  findVisit,
  initialState,
  loadPlan,
  openVisit,
  removeMovement,
  savePlan,
  type AppState,
  type PlanBody,
} from "./session";

const program = loadProgram(programSource);

function planFor(
  dayCount: DayCount,
  categoryId: CategoryId = categoryNamed("lat_vertical"),
): PlanBody {
  return { week: placedWeek(program, dayCount, { categoryId }) };
}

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

function categoryNamed(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}

function stateOf(
  result: { ok: true; state: AppState } | { ok: false; reason: string },
): AppState {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

void test("two saved 4-day plans keep both names and do not share a visit", () => {
  const planA = planFor(4);
  const planB = planFor(4, categoryNamed("chest_horizontal"));
  const upper = present(
    planA.week.days.find((item) => item.label === "上肢 A"),
    "day",
  );
  assert.equal(
    planB.week.days.some((item) => item.id === upper.id),
    true,
  );
  const savedA = mustOk(
    savePlan(initialState(program), {
      name: "甲",
      overwrite: false,
      plan: planA,
    }),
  );
  const openedA = mustOk(
    openVisit(savedA.state, {
      dayId: upper.id,
      today: "2026-12-04",
      now: "2026-12-04T08:00:00.000Z",
    }),
  );
  const savedB = mustOk(
    savePlan(openedA.state, {
      name: "乙",
      overwrite: false,
      plan: planB,
    }),
  );
  assert.deepEqual(
    savedB.state.library.map((item) => item.name),
    ["甲", "乙"],
  );
  const openedB = openVisit(savedB.state, {
    dayId: upper.id,
    today: "2026-12-04",
    now: "2026-12-04T09:00:00.000Z",
  });
  if (!openedB.ok) throw new Error(openedB.reason);
  assert.equal(openedB.state.visits.length, 2);
  assert.notEqual(openedA.visitId, openedB.visitId);
  assert.equal(
    openedB.state.visits.find((item) => item.id === openedA.visitId)?.planId,
    savedA.planId,
  );
  assert.equal(
    openedB.state.visits.find((item) => item.id === openedB.visitId)?.planId,
    savedB.planId,
  );

  const loadedA = loadPlan(openedB.state, {
    planId: savedA.planId,
    replace: false,
  });
  if (!loadedA.ok) throw new Error(loadedA.reason);
  assert.equal(
    findVisit(loadedA.state, { dayId: upper.id, today: "2026-12-04" })?.id,
    openedA.visitId,
  );
  assert.equal(loadedA.state.visits.length, 2);

  const loadedB = loadPlan(loadedA.state, {
    planId: savedB.planId,
    replace: false,
  });
  if (!loadedB.ok) throw new Error(loadedB.reason);
  assert.equal(
    findVisit(loadedB.state, { dayId: upper.id, today: "2026-12-04" })?.id,
    openedB.visitId,
  );
  assert.equal(loadedB.state.visits.length, 2);

  const redesigned = adoptPlan(loadedB.state, planFor(3));
  assert.deepEqual(
    redesigned.library.map((item) => item.name),
    ["甲", "乙"],
  );
  assert.equal(redesigned.visits.length, 2);
});

void test("removeGym keeps movements and visits", () => {
  const added = addGym(initialState(program), { name: "  社區健身房  " });
  if (!added.ok) throw new Error(added.reason);
  assert.equal(added.state.currentGymId, null);
  assert.equal(added.state.gyms[0]?.name, "社區健身房");
  const movement = added.state.movements[0];
  if (!movement) throw new Error("movement");
  const member = stateOf(
    setMembership(added.state, {
      movementId: movement.id,
      gymId: added.gymId,
      member: true,
    }),
  );
  const again = setMembership(member, {
    movementId: movement.id,
    gymId: added.gymId,
    member: true,
  });
  assert.equal(again.ok && again.state, member);
  const selected = stateOf(setCurrentGym(member, { gymId: added.gymId }));
  const planned = adoptPlan(selected, planFor(4));
  const upper = planned.plan?.week.days.find((item) => item.label === "上肢 A");
  if (!upper) throw new Error("day");
  const opened = openVisit(planned, {
    dayId: upper.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!opened.ok) throw new Error(opened.reason);
  const removed = removeGym(opened.state, { gymId: added.gymId });
  if (!removed.ok) throw new Error(removed.reason);
  assert.deepEqual(removed.state.gyms, []);
  assert.equal(removed.state.currentGymId, null);
  assert.deepEqual(removed.state.ranks, []);
  assert.deepEqual(
    removed.state.movements.map((item) => item.id),
    opened.state.movements.map((item) => item.id),
  );
  assert.deepEqual(
    removed.state.movements.find((item) => item.id === movement.id)?.gymIds,
    [],
  );
  assert.equal(
    removed.state.movements.some(
      (item) => item.id !== movement.id && item.gymIds.length === 0,
    ),
    true,
  );
  assert.deepEqual(removed.state.visits, opened.state.visits);
});

void test("removeGym drops that gym from a member and leaves a non-member", () => {
  const first = addGym(initialState(program), { name: "北館" });
  if (!first.ok) throw new Error(first.reason);
  const second = addGym(first.state, { name: "南館" });
  if (!second.ok) throw new Error(second.reason);
  const memberMove = second.state.movements[0];
  const otherMove = second.state.movements[1];
  if (!memberMove || !otherMove) throw new Error("movement");
  const member = stateOf(
    setMembership(second.state, {
      movementId: memberMove.id,
      gymId: first.gymId,
      member: true,
    }),
  );
  const other = stateOf(
    setMembership(member, {
      movementId: otherMove.id,
      gymId: second.gymId,
      member: true,
    }),
  );
  const removed = removeGym(other, { gymId: first.gymId });
  if (!removed.ok) throw new Error(removed.reason);
  assert.deepEqual(
    removed.state.movements.find((item) => item.id === memberMove.id)?.gymIds,
    [],
  );
  assert.deepEqual(
    removed.state.movements.find((item) => item.id === otherMove.id)?.gymIds,
    [second.gymId],
  );
  assert.deepEqual(
    removed.state.gyms.map((item) => item.id),
    [second.gymId],
  );
});

function mustMove(
  state: AppState,
  input: {
    gymId: Parameters<typeof moveInRank>[1]["gymId"];
    categoryId: CategoryId;
    movementId: Parameters<typeof moveInRank>[1]["movementId"];
  },
): AppState {
  const down = moveInRank(state, { ...input, direction: "down" });
  if (down.ok) return down.state;
  const up = moveInRank(state, { ...input, direction: "up" });
  if (!up.ok) throw new Error(up.reason);
  return up.state;
}

void test("removeGym drops that gym's rank and keeps the other gym's rank", () => {
  const first = addGym(initialState(program), { name: "北館" });
  if (!first.ok) throw new Error(first.reason);
  const second = addGym(first.state, { name: "南館" });
  if (!second.ok) throw new Error(second.reason);
  const category = program.categories[0];
  if (!category) throw new Error("category");
  const north = addMovement(program, second.state, {
    categoryId: category.id,
    name: "北推",
    gymId: first.gymId,
  });
  if (!north.ok) throw new Error(north.reason);
  const northPair = addMovement(program, north.state, {
    categoryId: category.id,
    name: "北飛",
    gymId: first.gymId,
  });
  if (!northPair.ok) throw new Error(northPair.reason);
  const south = addMovement(program, northPair.state, {
    categoryId: category.id,
    name: "南推",
    gymId: second.gymId,
  });
  if (!south.ok) throw new Error(south.reason);
  const southPair = addMovement(program, south.state, {
    categoryId: category.id,
    name: "南飛",
    gymId: second.gymId,
  });
  if (!southPair.ok) throw new Error(southPair.reason);
  const rankedNorth = mustMove(southPair.state, {
    gymId: first.gymId,
    categoryId: category.id,
    movementId: north.movementId,
  });
  const ranked = mustMove(rankedNorth, {
    gymId: second.gymId,
    categoryId: category.id,
    movementId: south.movementId,
  });
  assert.equal(
    ranked.ranks.some((item) => item.gymId === first.gymId),
    true,
  );
  assert.equal(
    ranked.ranks.some((item) => item.gymId === second.gymId),
    true,
  );
  const removed = removeGym(ranked, { gymId: first.gymId });
  if (!removed.ok) throw new Error(removed.reason);
  assert.deepEqual(
    removed.state.ranks.map((item) => item.gymId),
    [second.gymId],
  );
});

void test("a rank is created by a move, not by at_edge, and a new member appends", () => {
  const added = mustOk(addGym(initialState(program), { name: "健身房" }));
  const category = present(program.categories[0], "category");
  const first = mustOk(
    addMovement(program, added.state, {
      categoryId: category.id,
      name: "乙",
      gymId: added.gymId,
    }),
  );
  const second = mustOk(
    addMovement(program, first.state, {
      categoryId: category.id,
      name: "丙",
      gymId: added.gymId,
    }),
  );
  assert.deepEqual(second.state.ranks, []);

  const downFirst = moveInRank(second.state, {
    gymId: added.gymId,
    categoryId: category.id,
    movementId: first.movementId,
    direction: "down",
  });
  const downSecond = moveInRank(second.state, {
    gymId: added.gymId,
    categoryId: category.id,
    movementId: second.movementId,
    direction: "down",
  });
  let created: AppState | null = null;
  let edged = 0;
  for (const outcome of [downFirst, downSecond]) {
    if (outcome.ok) created = outcome.state;
    else {
      assert.equal(outcome.reason, "at_edge");
      edged += 1;
    }
  }
  assert.equal(edged, 1);
  assert.deepEqual(second.state.ranks, []);
  const rankedState = present(created, "rank");
  assert.equal(rankedState.ranks.length, 1);
  const order = present(rankedState.ranks[0]?.movementIds, "order");

  const third = mustOk(
    addMovement(program, rankedState, {
      categoryId: category.id,
      name: "甲",
      gymId: null,
    }),
  );
  const joined = stateOf(
    setMembership(third.state, {
      movementId: third.movementId,
      gymId: added.gymId,
      member: true,
    }),
  );
  const nextOrder = joined.ranks[0]?.movementIds;
  assert.deepEqual(nextOrder?.slice(0, order.length), [...order]);
  assert.equal(nextOrder[nextOrder.length - 1], third.movementId);

  const removed = mustOk(
    removeMovement(joined, { movementId: third.movementId }),
  );
  assert.deepEqual(removed.state.ranks[0]?.movementIds, [...order]);
  assert.equal(
    removed.state.movements.some((item) => item.id === third.movementId),
    false,
  );
});

void test("empty gym ids stay visible until a gym is selected", () => {
  const category = program.categories[0];
  if (!category) throw new Error("category");
  let state = initialState(program);
  while (
    state.movements.filter((item) => item.categoryId === category.id).length < 3
  ) {
    const added = addMovement(program, state, {
      categoryId: category.id,
      name: `動作${String(state.movements.length)}`,
      gymId: null,
    });
    if (!added.ok) throw new Error(added.reason);
    state = added.state;
  }
  const [member, foreign, empty] = state.movements.filter(
    (item) => item.categoryId === category.id,
  );
  if (!member || !foreign || !empty) throw new Error("movements");
  const firstGym = addGym(state, { name: "甲館" });
  if (!firstGym.ok) throw new Error(firstGym.reason);
  const secondGym = addGym(firstGym.state, { name: "乙館" });
  if (!secondGym.ok) throw new Error(secondGym.reason);
  state = stateOf(
    setMembership(secondGym.state, {
      movementId: member.id,
      gymId: firstGym.gymId,
      member: true,
    }),
  );
  state = stateOf(
    setMembership(state, {
      movementId: foreign.id,
      gymId: secondGym.gymId,
      member: true,
    }),
  );

  const everywhere = movementsForLog(state, {
    categoryId: category.id,
    gymId: null,
    lastUsedId: null,
  });
  assert.equal(
    everywhere.some((item) => item.id === empty.id),
    true,
  );
  assert.equal(
    everywhere.some((item) => item.id === member.id),
    true,
  );

  const atGym = movementsForLog(state, {
    categoryId: category.id,
    gymId: firstGym.gymId,
    lastUsedId: foreign.id,
  });
  assert.equal(
    atGym.some((item) => item.gymIds.length === 0),
    false,
  );
  assert.equal(
    atGym.some((item) => item.id === foreign.id),
    false,
  );
  assert.deepEqual(
    atGym.map((item) => item.id),
    [member.id],
  );
});

void test("rename, current gym, and membership reject misses and keep a no-op", () => {
  const blank = addGym(initialState(program), { name: "  " });
  assert.deepEqual(blank, { ok: false, reason: "empty_name" });
  const added = addGym(initialState(program), { name: "北館" });
  if (!added.ok) throw new Error(added.reason);
  assert.deepEqual(
    renameGym(added.state, {
      gymId: "gym_9" as typeof added.gymId,
      name: "南館",
    }),
    {
      ok: false,
      reason: "unknown_gym",
    },
  );
  assert.deepEqual(renameGym(added.state, { gymId: added.gymId, name: " " }), {
    ok: false,
    reason: "empty_name",
  });
  const same = renameGym(added.state, { gymId: added.gymId, name: "北館" });
  assert.equal(same.ok && same.state, added.state);
  const renamed = renameGym(added.state, {
    gymId: added.gymId,
    name: " 南館 ",
  });
  if (!renamed.ok) throw new Error(renamed.reason);
  assert.equal(renamed.state.gyms[0]?.name, "南館");
  assert.deepEqual(
    removeGym(renamed.state, { gymId: "gym_9" as typeof added.gymId }),
    {
      ok: false,
      reason: "unknown_gym",
    },
  );
  const cleared = setCurrentGym(renamed.state, { gymId: null });
  assert.equal(cleared.ok && cleared.state, renamed.state);
  assert.deepEqual(
    setCurrentGym(renamed.state, { gymId: "gym_9" as typeof added.gymId }),
    {
      ok: false,
      reason: "unknown_gym",
    },
  );
  const selected = setCurrentGym(renamed.state, { gymId: added.gymId });
  if (!selected.ok) throw new Error(selected.reason);
  const again = setCurrentGym(selected.state, { gymId: added.gymId });
  assert.equal(again.ok && again.state, selected.state);
  const movement = selected.state.movements[0];
  if (!movement) throw new Error("movement");
  assert.deepEqual(
    setMembership(selected.state, {
      movementId: "mv_missing" as typeof movement.id,
      gymId: added.gymId,
      member: true,
    }),
    { ok: false, reason: "unknown_movement" },
  );
  assert.deepEqual(
    setMembership(selected.state, {
      movementId: movement.id,
      gymId: "gym_9" as typeof added.gymId,
      member: true,
    }),
    { ok: false, reason: "unknown_gym" },
  );
});

void test("log order prefers last used, then rank, then name, and leaving a gym drops the rank slot", () => {
  const category = present(program.categories[0], "category");
  let state = initialState(program);
  const gym = mustOk(addGym(state, { name: "北館" }));
  state = gym.state;
  const names = ["丙", "甲", "乙"];
  const ids: string[] = [];
  for (const name of names) {
    const added = mustOk(
      addMovement(program, state, {
        categoryId: category.id,
        name,
        gymId: gym.gymId,
      }),
    );
    state = added.state;
    ids.push(added.movementId);
  }
  const members = state.movements.filter(
    (item) => item.categoryId === category.id,
  );
  const first = present(members[0], "movements");
  const second = present(members[1], "movements");
  const lastUsed = movementsForLog(state, {
    categoryId: category.id,
    gymId: null,
    lastUsedId: second.id,
  });
  assert.equal(lastUsed[0]?.id, second.id);
  const missingLast = movementsForLog(state, {
    categoryId: category.id,
    gymId: null,
    lastUsedId: "mv_missing" as typeof second.id,
  });
  assert.equal(missingLast.length, lastUsed.length);
  const unranked = movementsForLog(state, {
    categoryId: category.id,
    gymId: gym.gymId,
    lastUsedId: null,
  });
  assert.deepEqual(
    unranked.map((item) => item.name),
    ["丙", "甲", "乙"]
      .slice()
      .sort((left, right) => left.localeCompare(right, "zh-Hant")),
  );
  const unrankedMove = present(unranked[1], "unranked");
  const moved = mustOk(
    moveInRank(state, {
      gymId: gym.gymId,
      categoryId: category.id,
      movementId: unrankedMove.id,
      direction: "up",
    }),
  );
  const ranked = movementsForLog(moved.state, {
    categoryId: category.id,
    gymId: gym.gymId,
    lastUsedId: null,
  });
  assert.equal(ranked[0]?.id, unrankedMove.id);
  const rankedFirst = ranked[0];
  assert.ok(rankedFirst);
  const left = setMembership(moved.state, {
    movementId: rankedFirst.id,
    gymId: gym.gymId,
    member: false,
  });
  const leftOk = mustOk(left);
  assert.equal(
    leftOk.state.ranks[0]?.movementIds.includes(rankedFirst.id),
    false,
  );
  assert.equal(
    compareMovements({ name: "甲", id: "a" }, { name: "甲", id: "b" }),
    -1,
  );
  assert.equal(
    compareMovements({ name: "甲", id: "b" }, { name: "甲", id: "a" }),
    1,
  );
  assert.equal(
    compareMovements({ name: "甲", id: "a" }, { name: "甲", id: "a" }),
    0,
  );
  const rank = leftOk.state.ranks[0];
  assert.ok(rank);
  const rankMovementId = rank.movementIds[0];
  assert.ok(rankMovementId);
  assert.equal(
    ranksAfterJoin(leftOk.state.ranks, {
      gymId: gym.gymId,
      categoryId: category.id,
      movementId: rankMovementId,
    }),
    leftOk.state.ranks,
  );
  const dropped = ranksDroppingMovement(leftOk.state.ranks, rankMovementId);
  assert.equal(dropped[0]?.movementIds.includes(rankMovementId), false);
  assert.equal(ranksDroppingMovement(dropped, rankMovementId), dropped);
  assert.deepEqual(
    moveInRank(state, {
      gymId: "gym_9" as typeof gym.gymId,
      categoryId: category.id,
      movementId: first.id,
      direction: "up",
    }),
    {
      ok: false,
      reason: "unknown_gym",
    },
  );
  assert.deepEqual(
    moveInRank(state, {
      gymId: gym.gymId,
      categoryId: category.id,
      movementId: "mv_missing" as typeof first.id,
      direction: "up",
    }),
    { ok: false, reason: "unknown_movement" },
  );
  const other = program.categories[1];
  if (!other) throw new Error("other");
  assert.deepEqual(
    moveInRank(state, {
      gymId: gym.gymId,
      categoryId: other.id,
      movementId: first.id,
      direction: "up",
    }),
    { ok: false, reason: "not_in_category" },
  );
  const outsider = addMovement(program, state, {
    categoryId: category.id,
    name: "外",
    gymId: null,
  });
  if (!outsider.ok) throw new Error(outsider.reason);
  assert.deepEqual(
    moveInRank(outsider.state, {
      gymId: gym.gymId,
      categoryId: category.id,
      movementId: outsider.movementId,
      direction: "up",
    }),
    { ok: false, reason: "not_member" },
  );
});
