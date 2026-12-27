import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { addGym } from "./gym";
import { placedWeek } from "./placed-week";
import { addCategory, emptyBoard, shiftCategory } from "./placement";
import { loadProgram, type CategoryId, type DayCount } from "./program";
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
  samePlanBody,
  savePlan,
  type AppState,
  type PlanBody,
} from "./session";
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

void test("shiftCategory leaves the board when the block is missing or already first", () => {
  let board = emptyBoard(program, 3);
  board = addCategory(program, board, {
    dayIndex: 0,
    categoryId: categoryNamed("lat_vertical"),
  });
  board = addCategory(program, board, {
    dayIndex: 0,
    categoryId: categoryNamed("chest_horizontal"),
  });
  const first = board.days[0]?.blocks[0];
  const second = board.days[0]?.blocks[1];
  if (!first || !second) throw new Error("blocks");
  assert.equal(
    shiftCategory(board, {
      dayIndex: 0,
      blockId: "block_99" as typeof first.id,
      direction: 1,
    }),
    board,
  );
  assert.equal(
    shiftCategory(board, {
      dayIndex: 0,
      blockId: first.id,
      direction: -1,
    }),
    board,
  );
  const moved = shiftCategory(board, {
    dayIndex: 0,
    blockId: first.id,
    direction: 1,
  });
  assert.equal(moved.days[0]?.blocks[0]?.id, second.id);
});

void test("addMovement with no gym leaves ranks unchanged", () => {
  const gym = addGym(initialState(program), { name: "北館" });
  if (!gym.ok) throw new Error(gym.reason);
  const joined = addMovement(program, gym.state, {
    categoryId: categoryNamed("lat_vertical"),
    name: "高位下拉",
    gymId: gym.gymId,
  });
  if (!joined.ok) throw new Error(joined.reason);
  const loose = addMovement(program, joined.state, {
    categoryId: categoryNamed("lat_vertical"),
    name: "反手下拉",
    gymId: null,
  });
  if (!loose.ok) throw new Error(loose.reason);
  assert.deepEqual(loose.state.ranks, joined.state.ranks);
  assert.deepEqual(
    loose.state.movements.find((item) => item.id === loose.movementId)?.gymIds,
    [],
  );
});

function mixedWeek() {
  const week = placedWeek(program, 4, {
    categoryId: categoryNamed("lat_vertical"),
    sets: 1,
  });
  const chest = program.categories.find(
    (item) => item.id === categoryNamed("chest_horizontal"),
  );
  if (!chest) throw new Error("chest");
  return {
    ...week,
    days: week.days.map((item, index) =>
      index === 1
        ? {
            ...item,
            blocks: [
              {
                id: "block_5" as (typeof item.blocks)[0]["id"],
                categoryId: chest.id,
                sets: 1,
                reps: [chest.reps[0], chest.reps[1]] as [number, number],
              },
            ],
          }
        : item,
    ),
  };
}

function logMove(
  state: AppState,
  dayId: string,
  movementName: string,
  weight: string,
  reps: string,
  today: string,
  now: string,
) {
  const day = state.plan?.week.days.find((item) => item.id === dayId);
  const block = day?.blocks[0];
  const movement = state.movements.find((item) => item.name === movementName);
  if (!day || !block || !movement) throw new Error(movementName);
  const opened = mustOpen(state, day.id, today, now);
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  return {
    visitId: opened.visitId,
    state: editSet(chosen, {
      visitId: opened.visitId,
      blockId: block.id,
      index: 0,
      weight,
      reps,
    }),
    movementId: movement.id,
  };
}

void test("peakBefore ignores a slot that belongs to another movement", () => {
  const planned = adoptPlan(initialState(program), { week: mixedWeek() });
  const day = planned.plan?.week.days[0];
  const otherDay = planned.plan?.week.days[1];
  if (!day || !otherDay) throw new Error("day");
  const loggedPull = logMove(
    planned,
    day.id,
    "高位下拉",
    "40",
    "8",
    "2026-12-04",
    "2026-12-04T08:00:00.000Z",
  );
  const loggedPress = logMove(
    loggedPull.state,
    otherDay.id,
    "槓鈴臥推",
    "80",
    "5",
    "2026-12-04",
    "2026-12-04T09:00:00.000Z",
  );
  const current = mustOpen(
    loggedPress.state,
    day.id,
    "2026-12-05",
    "2026-12-05T08:00:00.000Z",
  );
  assert.deepEqual(
    peakBefore(current.state, {
      movementId: loggedPull.movementId,
      excludingVisitId: current.visitId,
    }),
    [{ index: 0, weight: 40, reps: 8 }],
  );
  assert.deepEqual(latestPeak(loggedPress.state, loggedPull.movementId), [
    { index: 0, weight: 40, reps: 8 },
  ]);
});

void test("openVisit starts a new visit when the latest row only has reps", () => {
  const planned = adoptPlan(initialState(program), planFor(4, 1));
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("seed");
  const opened = mustOpen(
    planned,
    day.id,
    "2026-12-04",
    "2026-12-04T08:00:00.000Z",
  );
  const half = editSet(opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "",
    reps: "8",
  });
  const again = mustOpen(
    half,
    day.id,
    "2026-12-04",
    "2026-12-04T10:00:00.000Z",
  );
  assert.equal(again.state.visits.length, 2);
  assert.equal(again.visitId === opened.visitId, false);
});

function loggedPair(firstReps: string, secondReps: string) {
  const planned = adoptPlan(initialState(program), planFor(4, 1));
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = planned.movements.find((item) => item.name === "高位下拉");
  if (!day || !block || !movement) throw new Error("seed");
  const first = mustOpen(
    planned,
    day.id,
    "2026-12-04",
    "2026-12-04T08:00:00.000Z",
  );
  const chosen = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  const logged = editSet(chosen, {
    visitId: first.visitId,
    blockId: block.id,
    index: 0,
    weight: "40",
    reps: firstReps,
  });
  const second = mustOpen(
    logged,
    day.id,
    "2026-12-05",
    "2026-12-05T08:00:00.000Z",
  );
  const chosenAgain = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  const sameSet = editSet(chosenAgain, {
    visitId: second.visitId,
    blockId: block.id,
    index: 0,
    weight: "40",
    reps: secondReps,
  });
  return { movement, sameSet, second };
}

void test("latestPeak prefers the later clock when one timestamp is not a date", () => {
  const { movement, sameSet } = loggedPair("6", "8");
  const raw = jsonOf(sameSet);
  const visits = raw["visits"];
  if (!Array.isArray(visits) || !visits[0] || !visits[1]) {
    throw new Error("visits");
  }
  (visits[0] as { updatedAt: string }).updatedAt = "2026-12-04T08:00:00.000Z";
  (visits[1] as { updatedAt: string }).updatedAt = "zzzz";
  const parsed = parseSnapshot(raw, program);
  assert.deepEqual(latestPeak(parsed, movement.id), [
    { index: 0, weight: 40, reps: 8 },
  ]);
});

void test("latestPeak uses clock order when date strings sort the other way", () => {
  const { movement, sameSet } = loggedPair("6", "8");
  const raw = jsonOf(sameSet);
  const visits = raw["visits"];
  if (!Array.isArray(visits) || !visits[0] || !visits[1]) {
    throw new Error("visits");
  }
  (visits[0] as { updatedAt: string }).updatedAt = "2026-01-10";
  (visits[1] as { updatedAt: string }).updatedAt = "2026-01-2";
  const parsed = parseSnapshot(raw, program);
  assert.deepEqual(latestPeak(parsed, movement.id), [
    { index: 0, weight: 40, reps: 6 },
  ]);
});

void test("latestPeak uses visit order when neither timestamp is a date", () => {
  const { movement, sameSet } = loggedPair("6", "8");
  const raw = jsonOf(sameSet);
  const visits = raw["visits"];
  if (!Array.isArray(visits) || !visits[0] || !visits[1]) {
    throw new Error("visits");
  }
  (visits[0] as { updatedAt: string }).updatedAt = "zzzz";
  (visits[1] as { updatedAt: string }).updatedAt = "aaaa";
  const parsed = parseSnapshot(raw, program);
  assert.deepEqual(latestPeak(parsed, movement.id), [
    { index: 0, weight: 40, reps: 6 },
  ]);
});

void test("latestPeak keeps the later visit when two bad clocks are equal", () => {
  const { movement, sameSet } = loggedPair("6", "8");
  const raw = jsonOf(sameSet);
  const visits = raw["visits"];
  if (!Array.isArray(visits) || !visits[0] || !visits[1]) {
    throw new Error("visits");
  }
  (visits[0] as { updatedAt: string }).updatedAt = "zzzz";
  (visits[1] as { updatedAt: string }).updatedAt = "zzzz";
  const parsed = parseSnapshot(raw, program);
  assert.deepEqual(latestPeak(parsed, movement.id), [
    { index: 0, weight: 40, reps: 8 },
  ]);
});

void test("savePlan copies when another library row already holds the adopted id", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const first = savePlan(planned, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!first.ok) throw new Error(first.reason);
  const otherWeek = placedWeek(program, 4, {
    categoryId: categoryNamed("chest_horizontal"),
  });
  const second = savePlan(adoptPlan(first.state, { week: otherWeek }), {
    name: "乙",
    overwrite: false,
    plan: { week: otherWeek },
  });
  if (!second.ok) throw new Error(second.reason);
  const loaded = {
    ...second.state,
    plan: first.state.plan,
  };
  const copied = savePlan(loaded, {
    name: "乙",
    overwrite: true,
    plan: planFor(4),
  });
  if (!copied.ok) throw new Error(copied.reason);
  assert.equal(copied.state.library.length, 2);
  assert.equal(
    copied.state.library.find((item) => item.name === "甲")?.id,
    first.planId,
  );
  assert.notEqual(
    copied.state.library.find((item) => item.name === "乙")?.id,
    first.planId,
  );
});

void test("legacy snapshot drops a movement whose name is empty", () => {
  const parsed = parseSnapshot(
    {
      version: 1,
      movements: [
        {
          id: "lat_pulldown",
          categoryId: "lat_vertical",
          name: "",
          bias: "match",
        },
        {
          id: "barbell_bench",
          categoryId: "chest_horizontal",
          name: "槓鈴臥推",
          bias: "match",
        },
      ],
    },
    program,
  );
  assert.deepEqual(
    parsed.movements.map((item) => item.id),
    ["barbell_bench"],
  );
});

function namedMovement(state: AppState, name: string) {
  const found = state.movements.find((item) => item.name === name);
  if (!found) throw new Error(name);
  return found;
}

function twoCategoryVisit() {
  const week = mixedWeek();
  const day = week.days[0];
  const chest = week.days[1]?.blocks[0];
  if (!day || !chest) throw new Error("week");
  const planned = adoptPlan(initialState(program), {
    week: {
      ...week,
      days: week.days.map((item, index) =>
        index === 0 ? { ...item, blocks: [...item.blocks, chest] } : item,
      ),
    },
  });
  const opened = mustOpen(
    planned,
    day.id,
    "2026-12-04",
    "2026-12-04T08:00:00.000Z",
  );
  const pullBlock = opened.state.plan?.week.days[0]?.blocks[0];
  const pressBlock = opened.state.plan?.week.days[0]?.blocks[1];
  if (!pullBlock || !pressBlock) throw new Error("blocks");
  const pull = namedMovement(opened.state, "高位下拉");
  const press = namedMovement(opened.state, "槓鈴臥推");
  const chosenPull = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: pullBlock.id,
    movementId: pull.id,
  });
  return {
    dayId: day.id,
    pullId: pull.id,
    state: chooseMovement(program, chosenPull, {
      visitId: opened.visitId,
      blockId: pressBlock.id,
      movementId: press.id,
    }),
  };
}

void test("lastMovementForCategory ignores a later slot from another category", () => {
  const logged = twoCategoryVisit();
  const later = mustOpen(
    logged.state,
    logged.dayId,
    "2026-12-05",
    "2026-12-05T08:00:00.000Z",
  );
  assert.equal(
    lastMovementForCategory(later.state, {
      categoryId: categoryNamed("lat_vertical"),
      excludingVisitId: later.visitId,
    }),
    logged.pullId,
  );
});

void test("samePlanBody rejects two weeks that share days but not ids", () => {
  const left = planFor(4);
  const right = {
    week: { ...left.week, id: "five_day", dayCount: 5 },
  } as PlanBody;
  assert.equal(samePlanBody(left, left), true);
  assert.equal(samePlanBody(left, right), false);
});

void test("snapshot parse drops an rpLogId that is not a safe integer", () => {
  const planned = adoptPlan(initialState(program), planFor(4, 1));
  const day = planned.plan?.week.days[0];
  if (!day) throw new Error("day");
  const opened = mustOpen(
    planned,
    day.id,
    "2026-12-04",
    "2026-12-04T08:00:00.000Z",
  );
  const raw = jsonOf(opened.state);
  const visits = raw["visits"];
  if (!Array.isArray(visits) || !visits[0]) throw new Error("visit");
  (visits[0] as { rpLogId: string }).rpLogId = "9007199254740992";
  assert.equal(parseSnapshot(raw, program).visits[0]?.rpLogId, undefined);
  (visits[0] as { rpLogId: string }).rpLogId = "12";
  assert.equal(parseSnapshot(raw, program).visits[0]?.rpLogId, "12");
});
