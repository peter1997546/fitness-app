import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { designProgram, makeBrief } from "./design";
import {
  addGym,
  moveInRank,
  movementsForLog,
  removeGym,
  setCurrentGym,
  setMembership,
} from "./gym";
import { loadProgram, type DayCount } from "./program";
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

function planFor(dayCount: DayCount, priority: readonly string[] = ["lats", "side_delts"]): PlanBody {
  const made = makeBrief({
    dayCount,
    recovery: dayCount === 5 || dayCount === 6 ? "good" : "ordinary",
    priority,
    maintain: ["calves"],
  });
  if (!made.ok) throw new Error("invalid_brief");
  const designed = designProgram(made.brief);
  if (!designed.ok) throw new Error("needs_good_recovery");
  return { brief: made.brief, week: designed.week };
}

function stateOf(result: { ok: true; state: AppState } | { ok: false; reason: string }): AppState {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

test("two saved 4-day plans keep both names and do not share a visit", () => {
  const planA = planFor(4);
  const planB = planFor(4, ["chest", "side_delts"]);
  const upper = planA.week.days.find((item) => item.label === "上肢 A");
  if (!upper) throw new Error("day");
  assert.equal(
    planB.week.days.some((item) => item.id === upper.id),
    true,
  );
  const savedA = savePlan(initialState(program), { name: "甲", overwrite: false, plan: planA });
  if (!savedA.ok) throw new Error(savedA.reason);
  const openedA = openVisit(savedA.state, {
    dayId: upper.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!openedA.ok) throw new Error(openedA.reason);
  const savedB = savePlan(openedA.state, { name: "乙", overwrite: false, plan: planB });
  if (!savedB.ok) throw new Error(savedB.reason);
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
  assert.equal(openedB.state.visits.find((item) => item.id === openedA.visitId)?.planId, savedA.planId);
  assert.equal(openedB.state.visits.find((item) => item.id === openedB.visitId)?.planId, savedB.planId);

  const loadedA = loadPlan(openedB.state, { planId: savedA.planId, replace: false });
  if (!loadedA.ok) throw new Error(loadedA.reason);
  assert.equal(findVisit(loadedA.state, { dayId: upper.id, today: "2026-12-04" })?.id, openedA.visitId);
  assert.equal(loadedA.state.visits.length, 2);

  const loadedB = loadPlan(loadedA.state, { planId: savedB.planId, replace: false });
  if (!loadedB.ok) throw new Error(loadedB.reason);
  assert.equal(findVisit(loadedB.state, { dayId: upper.id, today: "2026-12-04" })?.id, openedB.visitId);
  assert.equal(loadedB.state.visits.length, 2);

  const redesigned = adoptPlan(loadedB.state, planFor(3));
  assert.deepEqual(
    redesigned.library.map((item) => item.name),
    ["甲", "乙"],
  );
  assert.equal(redesigned.visits.length, 2);
});

test("removeGym keeps movements and visits", () => {
  const added = addGym(initialState(program), { name: "  社區健身房  " });
  if (!added.ok) throw new Error(added.reason);
  assert.equal(added.state.currentGymId, null);
  assert.equal(added.state.gyms[0]?.name, "社區健身房");
  const movement = added.state.movements[0];
  if (!movement) throw new Error("movement");
  const member = stateOf(setMembership(added.state, { movementId: movement.id, gymId: added.gymId, member: true }));
  const again = setMembership(member, { movementId: movement.id, gymId: added.gymId, member: true });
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
  assert.deepEqual(removed.state.movements.find((item) => item.id === movement.id)?.gymIds, []);
  assert.deepEqual(removed.state.visits, opened.state.visits);
});

test("a rank is created by a move, not by at_edge, and a new member appends", () => {
  const added = addGym(initialState(program), { name: "健身房" });
  if (!added.ok) throw new Error(added.reason);
  const category = program.categories[0];
  if (!category) throw new Error("category");
  const first = addMovement(program, added.state, { categoryId: category.id, name: "乙", gymId: added.gymId });
  if (!first.ok) throw new Error(first.reason);
  const second = addMovement(program, first.state, { categoryId: category.id, name: "丙", gymId: added.gymId });
  if (!second.ok) throw new Error(second.reason);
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
  if (!created) throw new Error("rank");
  assert.equal(created.ranks.length, 1);
  const order = created.ranks[0]?.movementIds;
  if (!order) throw new Error("order");

  const third = addMovement(program, created, { categoryId: category.id, name: "甲", gymId: null });
  if (!third.ok) throw new Error(third.reason);
  const joined = stateOf(
    setMembership(third.state, { movementId: third.movementId, gymId: added.gymId, member: true }),
  );
  const nextOrder = joined.ranks[0]?.movementIds;
  assert.deepEqual(nextOrder?.slice(0, order.length), [...order]);
  assert.equal(nextOrder?.[nextOrder.length - 1], third.movementId);

  const removed = removeMovement(joined, { movementId: third.movementId });
  if (!removed.ok) throw new Error(removed.reason);
  assert.deepEqual(removed.state.ranks[0]?.movementIds, [...order]);
  assert.equal(
    removed.state.movements.some((item) => item.id === third.movementId),
    false,
  );
});

test("empty gym ids stay visible until a gym is selected", () => {
  const category = program.categories[0];
  if (!category) throw new Error("category");
  let state = initialState(program);
  while (state.movements.filter((item) => item.categoryId === category.id).length < 3) {
    const added = addMovement(program, state, {
      categoryId: category.id,
      name: `動作${state.movements.length}`,
      gymId: null,
    });
    if (!added.ok) throw new Error(added.reason);
    state = added.state;
  }
  const [member, foreign, empty] = state.movements.filter((item) => item.categoryId === category.id);
  if (!member || !foreign || !empty) throw new Error("movements");
  const firstGym = addGym(state, { name: "甲館" });
  if (!firstGym.ok) throw new Error(firstGym.reason);
  const secondGym = addGym(firstGym.state, { name: "乙館" });
  if (!secondGym.ok) throw new Error(secondGym.reason);
  state = stateOf(setMembership(secondGym.state, { movementId: member.id, gymId: firstGym.gymId, member: true }));
  state = stateOf(setMembership(state, { movementId: foreign.id, gymId: secondGym.gymId, member: true }));

  const everywhere = movementsForLog(state, { categoryId: category.id, gymId: null, lastUsedId: null });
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
