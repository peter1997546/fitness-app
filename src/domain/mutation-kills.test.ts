import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { addGym, moveInRank, movementsForLog, setMembership } from "./gym";
import { placedWeek } from "./placed-week";
import {
  addCategory,
  boardFromWeek,
  boardWeek,
  emptyBoard,
  setBlockReps,
  shiftCategory,
} from "./placement";
import {
  isPlanId,
  loadProgram,
  type CategoryId,
  type DayCount,
  type GymId,
  type VisitId,
} from "./program";
import { parseRpManifest, planRpImport } from "./rp-import";
import {
  addMovement,
  adoptPlan,
  chooseMovement,
  editSet,
  findVisit,
  initialState,
  lastMovementForCategory,
  latestPeak,
  loadPlan,
  openVisit,
  peakBefore,
  recentSessions,
  resetPeak,
  savePlan,
  withinSession,
  type AppState,
} from "./session";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  const found = program.categories.find((item) => item.id === id);
  if (!found) throw new Error(id);
  return found.id;
}

function planFor(dayCount: DayCount) {
  return {
    week: placedWeek(program, dayCount, {
      categoryId: categoryNamed("lat_vertical"),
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

void test("program ids, records, and ranges reject the values a flipped guard would keep", () => {
  assert.equal(isPlanId("plan_legacy_four_day"), true);
  assert.equal(isPlanId("plan_legacy_five_day"), true);
  assert.equal(isPlanId("plan_legacy_three_day"), true);
  assert.equal(isPlanId("plan_legacy_six_day"), true);
  assert.equal(isPlanId("plan_legacy_two_day"), false);
  assert.throws(() => loadProgram(null), { message: "program" });
  assert.throws(() => loadProgram([]), { message: "program" });
  const raw = JSON.parse(JSON.stringify(programSource)) as {
    categories: Array<{ reps: unknown; id: string }>;
    weeks: Array<{ id: unknown }>;
  };
  const first = raw.categories[0];
  if (!first) throw new Error("category");
  first.reps = [6, 10, 12];
  assert.throws(() => loadProgram(raw), { message: "reps" });
  first.reps = ["6", 10];
  assert.throws(() => loadProgram(raw), { message: "reps" });
  first.reps = [6, "10"];
  assert.throws(() => loadProgram(raw), { message: "reps" });
  first.reps = [6.5, 10];
  assert.throws(() => loadProgram(raw), { message: "reps" });
  first.reps = [6, 10.5];
  assert.throws(() => loadProgram(raw), { message: "reps" });
  first.reps = [-1, 10];
  assert.throws(() => loadProgram(raw), { message: "reps" });
  first.reps = [10, 6];
  assert.throws(() => loadProgram(raw), { message: "reps" });
  first.reps = [6, 10];
  first.id = "Not A Category";
  assert.throws(() => loadProgram(raw), { message: "category" });
  first.id = "chest_horizontal";
  const week = raw.weeks[0];
  if (!week) throw new Error("week");
  week.id = "two_day";
  assert.throws(() => loadProgram(raw), { message: "week" });
  const muscles = JSON.parse(JSON.stringify(programSource)) as {
    muscles: Array<{ id: unknown }>;
    categories: Array<{ sets?: unknown; restSec?: unknown }>;
  };
  const muscle = muscles.muscles[0];
  if (!muscle) throw new Error("muscle");
  muscle.id = "Not A Muscle";
  assert.throws(() => loadProgram(muscles), { message: "muscle" });
  const setsRaw = JSON.parse(JSON.stringify(programSource)) as {
    weeks: Array<{
      days: Array<{ blocks: Array<{ categoryId: string; sets: unknown }> }>;
    }>;
  };
  const day = setsRaw.weeks[1]?.days[0];
  if (!day) throw new Error("day");
  day.blocks.push({ categoryId: "lat_vertical", sets: "3" });
  assert.throws(() => loadProgram(setsRaw), { message: "sets" });
  const firstBlock = day.blocks[0];
  if (!firstBlock) throw new Error("block");
  firstBlock.sets = 1.5;
  assert.throws(() => loadProgram(setsRaw), { message: "sets" });
});

void test("placement keeps a one-sided rep edit and rejects a non-integer bound", () => {
  let board = emptyBoard(program, 3);
  board = addCategory(program, board, {
    dayIndex: 0,
    categoryId: categoryNamed("chest_horizontal"),
  });
  const block = board.days[0]?.blocks[0];
  if (!block) throw new Error("block");
  const highOnly = setBlockReps(board, {
    dayIndex: 0,
    blockId: block.id,
    reps: [6, 12],
  });
  assert.deepEqual(highOnly.days[0]?.blocks[0]?.reps, [6, 12]);
  const lowOnly = setBlockReps(board, {
    dayIndex: 0,
    blockId: block.id,
    reps: [8, 10],
  });
  assert.deepEqual(lowOnly.days[0]?.blocks[0]?.reps, [8, 10]);
  const week = boardWeek(board);
  if (!week) throw new Error("week");
  assert.equal(
    boardFromWeek(program, {
      ...week,
      days: week.days.map((day, index) =>
        index === 0
          ? {
              ...day,
              blocks: day.blocks.map((item) => ({
                ...item,
                reps: [6.5, 10],
              })),
            }
          : day,
      ),
    }),
    null,
  );
  assert.equal(
    shiftCategory(board, {
      dayIndex: 0,
      blockId: "block_99" as typeof block.id,
      direction: 1,
    }),
    board,
  );
});

function mustGym(
  result:
    { ok: true; gymId: GymId; state: AppState } | { ok: false; reason: string },
) {
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function mustMove(
  result: { ok: true; state: AppState } | { ok: false; reason: string },
) {
  if (!result.ok) throw new Error(result.reason);
  return result.state;
}

void test("gym ranks stay on the matching gym and category", () => {
  const first = mustGym(addGym(initialState(program), { name: "北館" }));
  const second = mustGym(addGym(first.state, { name: "南館" }));
  const pull = second.state.movements.find((item) => item.name === "高位下拉");
  const press = second.state.movements.find((item) => item.name === "槓鈴臥推");
  if (!pull || !press) throw new Error("seed");
  let state = second.state;
  for (const gymId of [first.gymId, second.gymId]) {
    state = mustMove(
      setMembership(state, {
        movementId: pull.id,
        gymId,
        member: true,
      }),
    );
    state = mustMove(
      setMembership(state, {
        movementId: press.id,
        gymId,
        member: true,
      }),
    );
  }
  const northPull = movementsForLog(state, {
    categoryId: pull.categoryId,
    gymId: first.gymId,
    lastUsedId: null,
  });
  assert.equal(
    northPull.every((item) => item.categoryId === pull.categoryId),
    true,
  );
  assert.equal(
    northPull.some((item) => item.id === press.id),
    false,
  );
  const extraPull = addMovement(program, state, {
    categoryId: pull.categoryId,
    name: "反手下拉",
    gymId: first.gymId,
  });
  if (!extraPull.ok) throw new Error(extraPull.reason);
  const extraPress = addMovement(program, extraPull.state, {
    categoryId: press.categoryId,
    name: "地板臥推",
    gymId: first.gymId,
  });
  if (!extraPress.ok) throw new Error(extraPress.reason);
  const ranked = mustMove(
    moveInRank(
      mustMove(
        moveInRank(extraPress.state, {
          gymId: first.gymId,
          categoryId: pull.categoryId,
          movementId: extraPull.movementId,
          direction: "down",
        }),
      ),
      {
        gymId: first.gymId,
        categoryId: press.categoryId,
        movementId: extraPress.movementId,
        direction: "down",
      },
    ),
  );
  const joinedAgain = {
    state: mustMove(
      setMembership(ranked, {
        movementId: pull.id,
        gymId: first.gymId,
        member: true,
      }),
    ),
  };
  const northPress = movementsForLog(joinedAgain.state, {
    categoryId: press.categoryId,
    gymId: first.gymId,
    lastUsedId: null,
  });
  assert.equal(
    northPress.some((item) => item.id === press.id),
    true,
  );
  assert.equal(
    northPress.some((item) => item.id === pull.id),
    false,
  );
  const left = {
    state: mustMove(
      setMembership(joinedAgain.state, {
        movementId: pull.id,
        gymId: first.gymId,
        member: false,
      }),
    ),
  };
  assert.equal(
    left.state.ranks.some(
      (rank) =>
        rank.gymId === first.gymId &&
        rank.categoryId === pull.categoryId &&
        rank.movementIds.includes(pull.id),
    ),
    false,
  );
  assert.equal(
    left.state.ranks.some(
      (rank) =>
        rank.gymId === first.gymId && rank.categoryId === press.categoryId,
    ),
    true,
  );
  assert.equal(
    movementsForLog(left.state, {
      categoryId: pull.categoryId,
      gymId: first.gymId,
      lastUsedId: null,
    }).some((item) => item.id === pull.id),
    false,
  );
  assert.equal(
    movementsForLog(left.state, {
      categoryId: press.categoryId,
      gymId: first.gymId,
      lastUsedId: null,
    }).some((item) => item.id === press.id),
    true,
  );
});

function openedPull() {
  const planned = adoptPlan(initialState(program), planFor(4));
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
  return { planned, day, block, movement, opened };
}

void test("session guards reject one bad side and keep a half-filled reset", () => {
  assert.equal(withinSession("not-a-time", "2026-12-04T08:00:00.000Z"), false);
  const { planned, block, movement, opened } = openedPull();
  assert.equal(
    editSet(opened.state, {
      visitId: opened.visitId,
      blockId: block.id,
      index: 1.5,
      weight: "40",
      reps: "8",
    }),
    opened.state,
  );
  assert.equal(
    editSet(opened.state, {
      visitId: opened.visitId,
      blockId: block.id,
      index: -1,
      weight: "40",
      reps: "8",
    }),
    opened.state,
  );
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  const same = editSet(chosen, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "",
    reps: "",
  });
  assert.equal(same, chosen);
  const half = editSet(chosen, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "40",
    reps: "",
  });
  const reset = resetPeak(half, {
    movementId: movement.id,
    now: "2026-12-04T09:00:00.000Z",
    visitId: opened.visitId,
    blockId: block.id,
  });
  assert.equal(reset.visits[0]?.slots[0]?.rows[0]?.weight, "");
  const added = addMovement(program, planned, {
    categoryId: movement.categoryId,
    name: "無館動作",
    gymId: null,
  });
  if (!added.ok) throw new Error(added.reason);
  assert.deepEqual(
    added.state.movements.find((item) => item.name === "無館動作")?.gymIds,
    [],
  );
  assert.equal(
    peakBefore(opened.state, {
      movementId: movement.id,
      excludingVisitId: "visit_99" as VisitId,
    }).length,
    0,
  );
});

function loggedPair() {
  const planned = adoptPlan(initialState(program), planFor(3));
  const firstDay = planned.plan?.week.days[0];
  const secondDay = planned.plan?.week.days[1];
  const movement = planned.movements.find((item) => item.name === "高位下拉");
  if (!firstDay) throw new Error("plan");
  if (!secondDay) throw new Error("plan");
  if (!movement) throw new Error("plan");
  return { planned, firstDay, secondDay, movement };
}

function twoLoggedDays() {
  const { planned, firstDay, secondDay, movement } = loggedPair();
  const first = mustOpen(
    planned,
    firstDay.id,
    "2026-12-01",
    "2026-12-01T08:00:00.000Z",
  );
  const firstBlock = first.state.plan?.week.days[0]?.blocks[0];
  if (!firstBlock) throw new Error("block");
  let state = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: firstBlock.id,
    movementId: movement.id,
  });
  state = editSet(state, {
    visitId: first.visitId,
    blockId: firstBlock.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  const second = mustOpen(
    state,
    secondDay.id,
    "2026-12-02",
    "2026-12-02T08:00:00.000Z",
  );
  const secondBlock = second.state.plan?.week.days[1]?.blocks[0];
  if (!secondBlock) throw new Error("block");
  state = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: secondBlock.id,
    movementId: movement.id,
  });
  state = editSet(state, {
    visitId: second.visitId,
    blockId: secondBlock.id,
    index: 0,
    weight: "40",
    reps: "10",
  });
  return {
    state,
    movement,
    secondDay,
    secondBlock,
    secondVisitId: second.visitId,
  };
}

void test("peak order prefers the later clock, then the later visit, then higher reps", () => {
  const { state, movement, secondDay, secondBlock, secondVisitId } =
    twoLoggedDays();
  assert.deepEqual(latestPeak(state, movement.id), [
    { index: 0, weight: 40, reps: 10 },
  ]);
  assert.equal(
    lastMovementForCategory(state, {
      categoryId: movement.categoryId,
      excludingVisitId: "visit_99" as VisitId,
    }),
    movement.id,
  );
  assert.equal(
    recentSessions(state, {
      planId: presentPlanId(state),
      dayId: secondDay.id,
      blockId: secondBlock.id,
      movementId: movement.id,
      excludingVisitId: "visit_99" as VisitId,
    }).length,
    1,
  );
  assert.equal(
    peakBefore(state, {
      movementId: movement.id,
      excludingVisitId: secondVisitId,
    })[0]?.reps,
    8,
  );
  const blank = adoptPlan(initialState(program), planFor(3));
  const blankDay = blank.plan?.week.days[0];
  if (!blankDay) throw new Error("day");
  const blankVisit = mustOpen(
    blank,
    blankDay.id,
    "2026-12-03",
    "2026-12-03T08:00:00.000Z",
  );
  assert.equal(
    findVisit(blankVisit.state, { dayId: blankDay.id, today: "2026-12-03" })
      ?.id,
    blankVisit.visitId,
  );
});

void test("saved plan identity stays put until the body or name changes", () => {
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
  const loaded = loadPlan(again.state, {
    planId: saved.planId,
    replace: false,
  });
  if (!loaded.ok) throw new Error(loaded.reason);
  assert.equal(loaded.state.plan?.id, saved.planId);
});

function savedPlanState() {
  const planned = adoptPlan(initialState(program), planFor(4));
  const saved = savePlan(planned, {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!saved.ok) throw new Error(saved.reason);
  return saved;
}

void test("snapshot parse drops a movement whose id is not a movement id", () => {
  const saved = savedPlanState();
  const brokenId = jsonOf(saved.state);
  const brokenMovements = brokenId["movements"];
  if (!Array.isArray(brokenMovements) || !brokenMovements[0])
    throw new Error("movements");
  (brokenMovements[0] as Record<string, unknown>)["id"] = "Not An Id";
  assert.equal(
    parseSnapshot(brokenId, program).movements.some(
      (item) => item.id === "Not An Id",
    ),
    false,
  );
  assert.equal(
    parseSnapshot(brokenId, program).movements.length,
    saved.state.movements.length - 1,
  );
});

void test("snapshot parse drops a bad gym and keeps a live gym id", () => {
  const saved = savedPlanState();
  const badGym = jsonOf(saved.state);
  badGym["gyms"] = [{ id: "gym_x", name: "北館" }];
  assert.deepEqual(parseSnapshot(badGym, program).gyms, []);
  const keptGym = jsonOf(saved.state);
  keptGym["gyms"] = [{ id: "gym_1", name: "北館" }];
  assert.equal(parseSnapshot(keptGym, program).gyms[0]?.id, "gym_1");
  const badCurrent = jsonOf(saved.state);
  badCurrent["currentGymId"] = "gym_x";
  assert.equal(parseSnapshot(badCurrent, program).currentGymId, null);
});

void test("snapshot parse drops a repeated library name and a bad visit field", () => {
  const saved = savedPlanState();
  const dupName = jsonOf(saved.state);
  const library = dupName["library"];
  if (!Array.isArray(library) || !library[0]) throw new Error("library");
  dupName["library"] = [
    library[0],
    { ...(library[0] as object), id: "plan_9" },
  ];
  assert.equal(parseSnapshot(dupName, program).library.length, 1);
  const badVisit = jsonOf(saved.state);
  badVisit["visits"] = [
    {
      id: "visit_x",
      weekId: "four_day",
      dayId: "upper_a",
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: [],
    },
  ];
  assert.equal(
    parseSnapshot(badVisit, program).visits.some(
      (visit) => visit.id === "visit_x",
    ),
    false,
  );
  const badWeek = jsonOf(saved.state);
  badWeek["visits"] = [
    {
      id: "visit_1",
      weekId: "two_day",
      dayId: "upper_a",
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: [],
    },
  ];
  assert.deepEqual(parseSnapshot(badWeek, program).visits, []);
  const badDayId = jsonOf(saved.state);
  badDayId["visits"] = [
    {
      id: "visit_1",
      weekId: "four_day",
      dayId: "Not A Day",
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: [],
    },
  ];
  assert.deepEqual(parseSnapshot(badDayId, program).visits, []);
  const badDate = jsonOf(saved.state);
  badDate["visits"] = [
    {
      id: "visit_1",
      weekId: "four_day",
      dayId: "upper_a",
      trainingDate: "2026-02-31",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: [],
    },
  ];
  assert.deepEqual(parseSnapshot(badDate, program).visits, []);
});

void test("snapshot parse drops a bad plan id, label, or set count", () => {
  const saved = savedPlanState();
  const badPlan = jsonOf(saved.state);
  if (!badPlan["plan"] || typeof badPlan["plan"] !== "object")
    throw new Error("plan");
  (badPlan["plan"] as Record<string, unknown>)["id"] = "plan_x";
  assert.equal(parseSnapshot(badPlan, program).plan, null);
  const badDay = jsonOf(saved.state);
  const plan = badDay["plan"] as {
    week: { days: Array<Record<string, unknown>> };
  };
  const day = plan.week.days[0];
  if (!day) throw new Error("day");
  day["label"] = "";
  assert.equal(parseSnapshot(badDay, program).plan, null);
  const kept = parseSnapshot(jsonOf(saved.state), program);
  assert.equal(kept.library[0]?.id, saved.planId);
  assert.equal(kept.plan?.week.days[0]?.id, saved.state.plan?.week.days[0]?.id);
});

void test("snapshot parse drops a string or fractional set count", () => {
  const saved = savedPlanState();
  const badSets = jsonOf(saved.state);
  const setsPlan = badSets["plan"] as {
    week: { days: Array<{ blocks: Array<Record<string, unknown>> }> };
  };
  const block = setsPlan.week.days[0]?.blocks[0];
  if (!block) throw new Error("block");
  block["sets"] = "3";
  assert.equal(parseSnapshot(badSets, program).plan, null);
  const fracSets = jsonOf(saved.state);
  const fracPlan = fracSets["plan"] as {
    week: { days: Array<{ blocks: Array<Record<string, unknown>> }> };
  };
  const fracBlock = fracPlan.week.days[0]?.blocks[0];
  if (!fracBlock) throw new Error("block");
  fracBlock["sets"] = 1.5;
  assert.equal(parseSnapshot(fracSets, program).plan, null);
});

void test("rp manifest drops a credit or gym with one bad field and orders mixed clocks", () => {
  assert.equal(
    parseRpManifest({
      format: 1,
      exercises: [
        {
          id: "press",
          name: "推",
          tags: [],
          credits: "nope",
          photos: [],
        },
      ],
      gyms: [{ id: "", name: "北館", exerciseIds: [], deprecatedIds: [] }],
    })?.exercises.length,
    0,
  );
  assert.equal(
    parseRpManifest({
      format: 1,
      exercises: [],
      gyms: [
        {
          id: "",
          name: "北館",
          exerciseIds: [],
          deprecatedIds: [],
        },
      ],
    })?.gyms.length,
    0,
  );
  const parsed = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "press",
        name: "推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [
          { muscleId: "", milli: 1 },
          { muscleId: "chest", milli: Number.NaN },
          { muscleId: "chest", milli: 1000 },
        ],
        photos: [{ fileName: "a.jpg", sortOrder: "1" }],
      },
    ],
    gyms: [],
    logs: [
      {
        rowId: 8,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 14),
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 4000, unit: "kg" }],
      },
      {
        rowId: 9,
        exerciseId: "press",
        recordedAt: null,
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 4000, unit: "kg" }],
      },
      {
        rowId: 1,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 16),
        sets: [{ setIndex: 0, reps: 8, weightHundredths: 4000, unit: "kg" }],
      },
      {
        rowId: 2,
        exerciseId: 1,
        recordedAt: Date.UTC(2026, 5, 15),
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 4000, unit: "kg" }],
      },
      {
        rowId: 3,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15),
        sets: [
          {
            setIndex: 1,
            reps: 8,
            weightHundredths: -1,
            unit: "kg",
          },
        ],
      },
      {
        rowId: 4,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15),
        sets: [{ setIndex: 1, reps: 1.5, weightHundredths: 4000, unit: "kg" }],
      },
      {
        rowId: 5,
        exerciseId: "press",
        recordedAt: 1.5,
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 4000, unit: "kg" }],
      },
      {
        rowId: 6,
        exerciseId: "press",
        recordedAt: "1718452800000",
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 4000, unit: "kg" }],
      },
      {
        rowId: 7,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15),
        sets: [{ setIndex: 1, reps: "8", weightHundredths: 4000, unit: "kg" }],
      },
      {
        rowId: 10,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15),
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 1.5, unit: "kg" }],
      },
    ],
  });
  if (!parsed) throw new Error("manifest");
  const exercise = parsed.exercises[0];
  if (!exercise) throw new Error("exercise");
  assert.equal(exercise.credits.length, 1);
  assert.equal(exercise.photos.length, 0);
  const planned = planRpImport(
    program,
    adoptPlan(initialState(program), planFor(4)),
    parsed,
  );
  assert.deepEqual(
    planned.state.visits.map((visit) => visit.rpLogId),
    ["9", "8"],
  );
});
