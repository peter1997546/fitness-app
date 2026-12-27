import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import {
  addGym,
  moveInRank,
  ranksAfterJoin,
  ranksDroppingMovement,
  setMembership,
} from "./gym";
import { placedWeek } from "./placed-week";
import {
  addCategory,
  boardFromWeek,
  boardWeek,
  emptyBoard,
  removeCategory,
  setBlockReps,
  shiftCategory,
  stepSets,
  type ManualBoard,
} from "./placement";
import {
  categoryLabel,
  dayCountForWeek,
  isBlockId,
  isCategoryId,
  isGymId,
  isMovementId,
  loadProgram,
  nextCountedId,
  week,
  weekIdForDayCount,
  type BlockId,
  type CategoryId,
  type Day,
  type DayCount,
  type GymId,
  type MovementId,
  type VisitId,
  type WeekId,
} from "./program";
import { parseRpManifest, planRpImport, type RpManifest } from "./rp-import";
import {
  addMovement,
  addPhoto,
  adoptPlan,
  chooseMovement,
  editSet,
  findVisit,
  initialState,
  lastMovementForCategory,
  loadPlan,
  markSavedVisits,
  movePhoto,
  nextUserMovementId,
  nextVisitId,
  openVisit,
  peakBefore,
  recentSessions,
  removePhoto,
  renameSavedPlan,
  resetPeak,
  savePlan,
  setDraft,
  type AppState,
  type Visit,
} from "./session";
import { boardFromSheet, sixDaySheet, type PlanSheet } from "./sheet";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);
const HUGE = "9".repeat(400);

function categoryNamed(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}

function gymNamed(id: string): GymId {
  if (!isGymId(id)) throw new Error(id);
  return id;
}

function movementNamed(id: string): MovementId {
  if (!isMovementId(id)) throw new Error(id);
  return id;
}

function cloneSource(): Record<string, unknown> {
  const raw: unknown = JSON.parse(JSON.stringify(programSource));
  if (!isRecord(raw)) throw new Error("source");
  return raw;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnknownList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function firstWeek(raw: Record<string, unknown>): Record<string, unknown> {
  if (!isUnknownList(raw["weeks"])) throw new Error("weeks");
  const week = raw["weeks"][0];
  if (!isRecord(week)) throw new Error("week");
  return week;
}

function firstDay(week: Record<string, unknown>): Record<string, unknown> {
  if (!isUnknownList(week["days"])) throw new Error("days");
  const day = week["days"][0];
  if (!isRecord(day)) throw new Error("day");
  return day;
}

function firstCategory(raw: Record<string, unknown>): Record<string, unknown> {
  if (!isUnknownList(raw["categories"])) throw new Error("categories");
  const category = raw["categories"][0];
  if (!isRecord(category)) throw new Error("category");
  return category;
}

function firstMuscle(raw: Record<string, unknown>): Record<string, unknown> {
  if (!isUnknownList(raw["muscles"])) throw new Error("muscles");
  const muscle = raw["muscles"][0];
  if (!isRecord(muscle)) throw new Error("muscle");
  return muscle;
}

function firstSeed(raw: Record<string, unknown>): Record<string, unknown> {
  if (!isUnknownList(raw["seedMovements"])) throw new Error("seeds");
  const seed = raw["seedMovements"][0];
  if (!isRecord(seed)) throw new Error("seed");
  return seed;
}

function jsonOf(state: AppState): Record<string, unknown> {
  const raw: unknown = JSON.parse(JSON.stringify(toSnapshot(state)));
  if (!isRecord(raw)) throw new Error("snapshot");
  return raw;
}

function planWeek(raw: Record<string, unknown>): Record<string, unknown> {
  if (!isRecord(raw["plan"]) || !isRecord(raw["plan"]["week"]))
    throw new Error("plan");
  return raw["plan"]["week"];
}

function firstPlanDay(raw: Record<string, unknown>): Record<string, unknown> {
  const week = planWeek(raw);
  if (!isUnknownList(week["days"]) || !isRecord(week["days"][0])) {
    throw new Error("day");
  }
  return week["days"][0];
}

function firstPlanBlock(raw: Record<string, unknown>): Record<string, unknown> {
  const day = firstPlanDay(raw);
  if (!isUnknownList(day["blocks"]) || !isRecord(day["blocks"][0])) {
    throw new Error("block");
  }
  return day["blocks"][0];
}

function firstVisitSlot(raw: Record<string, unknown>): Record<string, unknown> {
  if (
    !isUnknownList(raw["visits"]) ||
    !isRecord(raw["visits"][0]) ||
    !isUnknownList(raw["visits"][0]["slots"]) ||
    !isRecord(raw["visits"][0]["slots"][0])
  ) {
    throw new Error("slot");
  }
  return raw["visits"][0]["slots"][0];
}

function mustOk<T extends { ok: boolean }>(
  result: T,
): Extract<T, { ok: true }> {
  if (!result.ok) {
    throw new Error("reason" in result ? String(result.reason) : "failed");
  }
  return result as Extract<T, { ok: true }>;
}

function planFor(
  dayCount: DayCount,
  categoryId = categoryNamed("lat_vertical"),
) {
  return { week: placedWeek(program, dayCount, { categoryId }) };
}

function loggedPair(): {
  state: AppState;
  movementId: MovementId;
  dayId: Day["id"];
  blockId: BlockId;
} {
  const planned = adoptPlan(initialState(program), planFor(4));
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = planned.movements.find(
    (item) => item.categoryId === categoryNamed("lat_vertical"),
  );
  if (!day || !block || !movement) throw new Error("seed");
  const first = openVisit(planned, {
    dayId: day.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!first.ok) throw new Error(first.reason);
  const chosen = chooseMovement(program, first.state, {
    visitId: first.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  const edited = editSet(chosen, {
    visitId: first.visitId,
    blockId: block.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  const saved = markSavedVisits(planned, edited, "2026-12-04T08:05:00.000Z");
  const second = openVisit(saved, {
    dayId: day.id,
    today: "2026-12-04",
    now: "2026-12-04T10:30:00.000Z",
  });
  if (!second.ok) throw new Error(second.reason);
  const chosenAgain = chooseMovement(program, second.state, {
    visitId: second.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  const editedAgain = editSet(chosenAgain, {
    visitId: second.visitId,
    blockId: block.id,
    index: 0,
    weight: "42",
    reps: "7",
  });
  return {
    state: markSavedVisits(saved, editedAgain, "2026-12-04T10:35:00.000Z"),
    movementId: movement.id,
    dayId: day.id,
    blockId: block.id,
  };
}

void test("program lookups reject unknown ids and bad catalog fields", () => {
  assert.throws(() => weekIdForDayCount(7 as DayCount));
  assert.throws(() => dayCountForWeek("nope" as WeekId));
  assert.throws(() =>
    week(
      {
        ...program,
        weeks: program.weeks.filter((item) => item.id !== "three_day"),
      },
      { weekId: "three_day" },
    ),
  );
  const orphan = {
    ...program,
    muscles: program.muscles.filter((item) => item.id !== "chest"),
  };
  assert.throws(() =>
    categoryLabel(orphan, { categoryId: categoryNamed("chest_horizontal") }),
  );
  assert.equal(
    nextCountedId("block", ["skip", "block_x"], isBlockId),
    "block_1",
  );
  assert.throws(() => nextCountedId("block", [`block_${HUGE}`], isBlockId));
  assert.throws(() => loadProgram({ muscles: "nope" }));
  const emptyLabel = cloneSource();
  firstMuscle(emptyLabel)["label"] = "";
  assert.throws(() => loadProgram(emptyLabel));
  const badRange = cloneSource();
  firstCategory(badRange)["reps"] = [1];
  assert.throws(() => loadProgram(badRange));
  const textRange = cloneSource();
  firstCategory(textRange)["reps"] = ["6", "10"];
  assert.throws(() => loadProgram(textRange));
  const inverted = cloneSource();
  firstCategory(inverted)["reps"] = [10, 6];
  assert.throws(() => loadProgram(inverted));
  const zeroRange = cloneSource();
  firstCategory(zeroRange)["reps"] = [0, 5];
  assert.deepEqual(loadProgram(zeroRange).categories[0]?.reps, [0, 5]);
  const badSets = cloneSource();
  const weekRaw = firstWeek(badSets);
  const dayRaw = firstDay(weekRaw);
  if (!isUnknownList(dayRaw["blocks"])) throw new Error("blocks");
  dayRaw["blocks"].push({ categoryId: "chest_horizontal", sets: 0 });
  assert.throws(() => loadProgram(badSets));
  const badCategory = cloneSource();
  firstCategory(badCategory)["id"] = "Not Valid";
  assert.throws(() => loadProgram(badCategory));
  const badMuscle = cloneSource();
  firstMuscle(badMuscle)["id"] = "Not Valid";
  assert.throws(() => loadProgram(badMuscle));
  const badMovement = cloneSource();
  firstSeed(badMovement)["id"] = "Not Valid";
  assert.throws(() => loadProgram(badMovement));
  const badDay = cloneSource();
  firstDay(firstWeek(badDay))["id"] = "Not Valid";
  assert.throws(() => loadProgram(badDay));
  const badWeek = cloneSource();
  firstWeek(badWeek)["id"] = "nope";
  assert.throws(() => loadProgram(badWeek));
  const badCount = cloneSource();
  firstWeek(badCount)["dayCount"] = 7;
  assert.throws(() => loadProgram(badCount));
  const badBias = cloneSource();
  firstSeed(badBias)["bias"] = "other";
  assert.throws(() => loadProgram(badBias));
  const missingMuscle = cloneSource();
  firstCategory(missingMuscle)["muscleId"] = "missing_muscle";
  assert.throws(() => loadProgram(missingMuscle));
  const missingBlockCategory = cloneSource();
  const blockDay = firstDay(firstWeek(missingBlockCategory));
  if (!isUnknownList(blockDay["blocks"])) throw new Error("blocks");
  blockDay["blocks"].push({ categoryId: "missing_category", sets: 3 });
  assert.throws(() => loadProgram(missingBlockCategory));
  const shortWeek = cloneSource();
  const short = firstWeek(shortWeek);
  if (!isUnknownList(short["days"])) throw new Error("days");
  short["days"].pop();
  assert.throws(() => loadProgram(shortWeek));
  const mismatched = cloneSource();
  firstWeek(mismatched)["id"] = "four_day";
  assert.throws(() => loadProgram(mismatched));
  const fewWeeks = cloneSource();
  if (!isUnknownList(fewWeeks["weeks"])) throw new Error("weeks");
  fewWeeks["weeks"].pop();
  assert.throws(() => loadProgram(fewWeeks));
  const missingSeedCategory = cloneSource();
  firstSeed(missingSeedCategory)["categoryId"] = "missing_category";
  assert.throws(() => loadProgram(missingSeedCategory));
});

void test("placement covers five-day weeks and rejected board edits", () => {
  const five = emptyBoard(program, 5);
  const placed = addCategory(program, five, {
    dayIndex: 0,
    categoryId: categoryNamed("lat_vertical"),
  });
  assert.equal(boardWeek(placed)?.id, "five_day");
  const fiveBlock = placed.days[0]?.blocks[0];
  if (!fiveBlock) throw new Error("five");
  assert.throws(() =>
    boardWeek({
      dayCount: 7 as DayCount,
      days: Array.from({ length: 7 }, (_, index) => ({
        id: `day_${String(index)}` as Day["id"],
        label: "x",
        blocks: [fiveBlock],
      })),
    }),
  );
  const hole: ManualBoard = {
    dayCount: 4,
    days: emptyBoard(program, 4).days,
  };
  const sparse = hole.days.slice();
  sparse[1] = undefined as unknown as Day;
  assert.equal(
    addCategory(
      program,
      { dayCount: 4, days: sparse },
      { dayIndex: 1, categoryId: categoryNamed("lat_vertical") },
    ).days[1],
    undefined,
  );
  assert.equal(
    addCategory(program, five, {
      dayIndex: 99,
      categoryId: categoryNamed("lat_vertical"),
    }),
    five,
  );
  assert.equal(
    addCategory(program, five, {
      dayIndex: 0,
      categoryId: "missing_category" as CategoryId,
    }),
    five,
  );
});

void test("placement rejects missing days and mismatched catalog weeks", () => {
  const five = emptyBoard(program, 5);
  const placed = addCategory(program, five, {
    dayIndex: 0,
    categoryId: categoryNamed("lat_vertical"),
  });
  const board = placed;
  const block = board.days[0]?.blocks[0];
  if (!block) throw new Error("block");
  assert.equal(
    removeCategory(board, { dayIndex: 99, blockId: block.id }),
    board,
  );
  assert.equal(
    shiftCategory(board, { dayIndex: 99, blockId: block.id, direction: 1 }),
    board,
  );
  const two = addCategory(program, board, {
    dayIndex: 0,
    categoryId: categoryNamed("chest_horizontal"),
  });
  const first = two.days[0]?.blocks[0];
  const second = two.days[0]?.blocks[1];
  if (!first || !second) throw new Error("blocks");
  const holeBlocks = two.days[0]?.blocks.slice() ?? [];
  holeBlocks[1] = undefined as unknown as (typeof holeBlocks)[0];
  const holeBoard: ManualBoard = {
    dayCount: two.dayCount,
    days: two.days.map((day, index) =>
      index === 0 ? { ...day, blocks: holeBlocks } : day,
    ),
  };
  assert.equal(
    shiftCategory(holeBoard, {
      dayIndex: 0,
      blockId: first.id,
      direction: 1,
    }),
    holeBoard,
  );
  assert.equal(
    stepSets(board, { dayIndex: 99, blockId: block.id, direction: 1 }),
    board,
  );
  assert.equal(
    setBlockReps(board, {
      dayIndex: 99,
      blockId: block.id,
      reps: [8, 12],
    }),
    board,
  );
  const mismatchedWeek = {
    ...placedWeek(program, 4),
    days: placedWeek(program, 4).days.slice(0, 3),
  };
  assert.equal(boardFromWeek(program, mismatchedWeek), null);
  const catalog = week(program, { weekId: "four_day" });
  const wrongLabel = {
    ...placedWeek(program, 4),
    days: placedWeek(program, 4).days.map((day, index) =>
      index === 0 ? { ...day, label: "別的" } : day,
    ),
  };
  assert.equal(boardFromWeek(program, wrongLabel), null);
  assert.equal(catalog.days.length, 4);
});

void test("sheet rejects an unknown week or day and keeps catalog misses", () => {
  assert.equal(
    boardFromSheet(program, {
      weekId: "nope" as WeekId,
      days: sixDaySheet.days,
    }),
    null,
  );
  const unknownDay: PlanSheet = {
    weekId: "six_day",
    days: [
      {
        dayId: "not_a_catalog_day" as PlanSheet["days"][number]["dayId"],
        blocks: [],
      },
    ],
  };
  assert.equal(boardFromSheet(program, unknownDay), null);
  const emptyProgram = {
    ...program,
    weeks: program.weeks.map((item) =>
      item.id === "six_day"
        ? {
            ...item,
            days: item.days.map((dayPlan, index) =>
              index === 0 ? { ...dayPlan, blocks: [] } : dayPlan,
            ),
          }
        : item,
    ),
  };
  assert.ok(boardFromSheet(emptyProgram, sixDaySheet));
});

void test("placed week rejects a category the program does not have", () => {
  assert.throws(() =>
    placedWeek(program, 4, {
      categoryId: "missing_category" as CategoryId,
    }),
  );
});

void test("gym ranks keep other ranks and drop the last member", () => {
  const gymA = mustOk(addGym(initialState(program), { name: "北館" }));
  const gymB = mustOk(addGym(gymA.state, { name: "南館" }));
  const first = mustOk(
    addMovement(program, gymB.state, {
      categoryId: categoryNamed("lat_vertical"),
      name: "高位下拉",
      gymId: gymA.gymId,
    }),
  );
  const second = mustOk(
    addMovement(program, first.state, {
      categoryId: categoryNamed("lat_vertical"),
      name: "窄握下拉",
      gymId: gymA.gymId,
    }),
  );
  const other = mustOk(
    addMovement(program, second.state, {
      categoryId: categoryNamed("chest_horizontal"),
      name: "臥推",
      gymId: gymB.gymId,
    }),
  );
  const moved = mustOk(
    moveInRank(other.state, {
      gymId: gymA.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementId: first.movementId,
      direction: "up",
    }),
  );
  const again = mustOk(
    moveInRank(moved.state, {
      gymId: gymA.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementId: first.movementId,
      direction: "down",
    }),
  );
  assert.equal(again.state.ranks.length >= 1, true);
  const joined = ranksAfterJoin(again.state.ranks, {
    gymId: gymA.gymId,
    categoryId: categoryNamed("lat_vertical"),
    movementId: other.movementId,
  });
  assert.equal(
    joined.some((rank) => rank.movementIds.includes(other.movementId)),
    true,
  );
  const outsider = ranksAfterJoin(again.state.ranks, {
    gymId: gymNamed("gym_9"),
    categoryId: categoryNamed("lat_vertical"),
    movementId: first.movementId,
  });
  assert.equal(outsider, again.state.ranks);
  const only = [
    {
      gymId: gymA.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementIds: [first.movementId],
    },
    {
      gymId: gymB.gymId,
      categoryId: categoryNamed("chest_horizontal"),
      movementIds: [other.movementId],
    },
  ];
  assert.deepEqual(ranksDroppingMovement(only, first.movementId), [only[1]]);
  const left = mustOk(
    setMembership(again.state, {
      movementId: first.movementId,
      gymId: gymA.gymId,
      member: false,
    }),
  );
  const emptied = mustOk(
    setMembership(left.state, {
      movementId: second.movementId,
      gymId: gymA.gymId,
      member: false,
    }),
  );
  assert.equal(
    emptied.state.ranks.some((rank) => rank.gymId === gymA.gymId),
    false,
  );
  const rankedOnly: AppState = {
    ...initialState(program),
    ranks: [
      {
        gymId: gymNamed("gym_4"),
        categoryId: categoryNamed("lat_vertical"),
        movementIds: [first.movementId],
      },
    ],
  };
  const nextGym = mustOk(addGym(rankedOnly, { name: "從排名" }));
  assert.equal(nextGym.gymId, "gym_5");
  const missingMember = moveInRank(
    {
      ...again.state,
      ranks: [
        {
          gymId: gymA.gymId,
          categoryId: categoryNamed("lat_vertical"),
          movementIds: [second.movementId],
        },
      ],
    },
    {
      gymId: gymA.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementId: first.movementId,
      direction: "up",
    },
  );
  assert.deepEqual(missingMember, { ok: false, reason: "not_member" });
});

void test("session covers remaining visit, photo, plan, and recency paths", () => {
  const empty = initialState(program);
  assert.equal(
    findVisit(empty, { dayId: "upper_a" as Day["id"], today: "2026-12-04" }),
    null,
  );
  const pair = loggedPair();
  const sessions = recentSessions(pair.state, {
    planId: pair.state.plan?.id ?? ("plan_1" as never),
    dayId: pair.dayId,
    blockId: pair.blockId,
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  assert.equal(sessions.length >= 1, true);
  const tied: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit) => ({
      ...visit,
      updatedAt: "not-a-date",
    })),
  };
  recentSessions(tied, {
    planId: pair.state.plan?.id ?? ("plan_1" as never),
    dayId: pair.dayId,
    blockId: pair.blockId,
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  const sparseVisit: AppState = {
    ...pair.state,
    visits: [undefined as unknown as Visit, ...pair.state.visits],
  };
  lastMovementForCategory(sparseVisit, {
    categoryId: categoryNamed("lat_vertical"),
    excludingVisitId: "visit_99" as VisitId,
  });
  const blankSlots: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit) => ({
      ...visit,
      slots: [
        undefined as unknown as Visit["slots"][number],
        ...visit.slots.map((slot) => ({ ...slot, movementId: null })),
      ],
    })),
  };
  lastMovementForCategory(blankSlots, {
    categoryId: categoryNamed("lat_vertical"),
    excludingVisitId: "visit_99" as VisitId,
  });
  peakBefore(pair.state, {
    movementId: pair.movementId,
    excludingVisitId: pair.state.visits[0]?.id ?? ("visit_1" as VisitId),
  });
});

void test("session rejects unknown peak, choice, and set edits", () => {
  const pair = loggedPair();
  const reset = resetPeak(pair.state, {
    movementId: movementNamed("missing_movement"),
    now: "2026-12-04T11:00:00.000Z",
    visitId: pair.state.visits[0]?.id ?? ("visit_1" as VisitId),
    blockId: pair.blockId,
  });
  assert.equal(reset, pair.state);
  const blankReset = resetPeak(pair.state, {
    movementId: pair.movementId,
    now: "2026-12-04T11:00:00.000Z",
    visitId: pair.state.visits[1]?.id ?? ("visit_2" as VisitId),
    blockId: pair.blockId,
  });
  assert.ok(blankReset);
  const unknownChoice = chooseMovement(program, pair.state, {
    visitId: pair.state.visits[0]?.id ?? ("visit_1" as VisitId),
    blockId: pair.blockId,
    movementId: movementNamed("missing_movement"),
  });
  assert.equal(unknownChoice, pair.state);
  const sameEdit = editSet(pair.state, {
    visitId: pair.state.visits[0]?.id ?? ("visit_1" as VisitId),
    blockId: pair.blockId,
    index: 99,
    weight: "1",
    reps: "1",
  });
  assert.equal(sameEdit, pair.state);
});

void test("session continues a same-day visit and refreshes an open one", () => {
  const pair = loggedPair();
  const continued = openVisit(pair.state, {
    dayId: pair.dayId,
    today: "2026-12-04",
    now: "2026-12-04T10:40:00.000Z",
  });
  assert.equal(continued.ok, true);
  const planned = adoptPlan(initialState(program), planFor(4));
  const day = planned.plan?.week.days[0];
  if (!day) throw new Error("day");
  const opened = openVisit(planned, {
    dayId: day.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!opened.ok) throw new Error(opened.reason);
  const refreshed = openVisit(opened.state, {
    dayId: day.id,
    today: "2026-12-04",
    now: "2026-12-04T10:30:00.000Z",
  });
  assert.equal(refreshed.ok, true);
});

void test("session saves, copies, and renames library plans", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const saved = mustOk(
    savePlan(planned, {
      name: "甲",
      overwrite: false,
      plan: planFor(4),
    }),
  );
  const otherBody = mustOk(
    savePlan(saved.state, {
      name: "乙",
      overwrite: false,
      plan: planFor(3),
    }),
  );
  const copied = mustOk(
    savePlan(otherBody.state, {
      name: "丙",
      overwrite: false,
      plan: { week: saved.state.library[0]?.week ?? planFor(4).week },
    }),
  );
  assert.equal(copied.state.library.length, 3);
  const renamed = renameSavedPlan(copied.state, {
    planId: copied.planId,
    name: "丙",
  });
  assert.equal(renamed.ok, true);
  assert.deepEqual(
    renameSavedPlan(copied.state, {
      planId: "plan_99" as never,
      name: "丁",
    }),
    { ok: false, reason: "unknown_plan" },
  );
  assert.deepEqual(
    renameSavedPlan(copied.state, { planId: copied.planId, name: "甲" }),
    { ok: false, reason: "needs_overwrite" },
  );
  assert.deepEqual(
    loadPlan(copied.state, { planId: "plan_99" as never, replace: true }),
    {
      ok: false,
      reason: "unknown_plan",
    },
  );
});

void test("session covers photo holes, id overflow, and draft identity", () => {
  const pair = loggedPair();
  const copied = mustOk(
    savePlan(pair.state, {
      name: "甲",
      overwrite: false,
      plan: planFor(4),
    }),
  );
  const movement = copied.state.movements[0];
  if (!movement) throw new Error("movement");
  assert.deepEqual(
    removePhoto(copied.state, {
      movementId: movementNamed("missing_movement"),
      photoId: "photo_1" as never,
    }),
    { ok: false, reason: "unknown_movement" },
  );
  const photo = mustOk(addPhoto(copied.state, { movementId: movement.id }));
  const secondPhoto = mustOk(
    addPhoto(photo.state, { movementId: movement.id }),
  );
  assert.deepEqual(
    movePhoto(secondPhoto.state, {
      movementId: movementNamed("missing_movement"),
      photoId: photo.photoId,
      direction: "up",
    }),
    { ok: false, reason: "unknown_movement" },
  );
  const sparsePhotos: AppState = {
    ...secondPhoto.state,
    movements: secondPhoto.state.movements.map((item) =>
      item.id === movement.id
        ? {
            ...item,
            photoIds: [
              photo.photoId,
              undefined as unknown as typeof photo.photoId,
            ],
          }
        : item,
    ),
  };
  assert.deepEqual(
    movePhoto(sparsePhotos, {
      movementId: movement.id,
      photoId: photo.photoId,
      direction: "down",
    }),
    { ok: false, reason: "unknown_photo" },
  );
  assert.throws(() =>
    nextVisitId([
      {
        ...(pair.state.visits[0] as Visit),
        id: `visit_${HUGE}` as VisitId,
      },
    ]),
  );
  assert.equal(
    nextVisitId([
      {
        ...(pair.state.visits[0] as Visit),
        id: "visit_x" as VisitId,
      },
    ]),
    "visit_1",
  );
  assert.throws(() =>
    nextUserMovementId([
      {
        ...(pair.state.movements[0] as AppState["movements"][number]),
        id: `user_${HUGE}` as MovementId,
      },
    ]),
  );
  const planned = adoptPlan(initialState(program), planFor(4));
  const drafted = setDraft(planned, emptyBoard(program, 4));
  const same = setDraft(drafted, drafted.draft);
  assert.equal(same.draft, drafted.draft);
  const peakString = {
    ...pair.state,
    movements: pair.state.movements.map((item) =>
      item.id === pair.movementId ? { ...item, peakResetAt: "zzz" } : item,
    ),
    visits: pair.state.visits.map((visit) => ({
      ...visit,
      updatedAt: "aaa",
    })),
  };
  peakBefore(peakString, {
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
});

void test("snapshot parse keeps malformed rows and catalog days with blocks", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  raw["gyms"] = "nope";
  raw["library"] = "nope";
  raw["ranks"] = "nope";
  raw["visits"] = "nope";
  raw["movements"] = "nope";
  parseSnapshot(raw, program);
  const withGym = mustOk(addGym(planned, { name: "北館" }));
  const snap = jsonOf(withGym.state);
  if (!isUnknownList(snap["gyms"]) || !isRecord(snap["gyms"][0]))
    throw new Error("gym");
  snap["gyms"] = [
    null,
    snap["gyms"][0],
    snap["gyms"][0],
    { id: "nope", name: "x" },
    { id: "gym_1", name: 1 },
    { id: "gym_2", name: "  " },
  ];
  snap["currentGymId"] = 1;
  snap["library"] = [null, { id: "plan_1" }];
  snap["ranks"] = [
    null,
    { gymId: 1, categoryId: "lat_vertical", movementIds: [] },
    { gymId: "gym_9", categoryId: "lat_vertical", movementIds: [] },
    { gymId: "gym_1", categoryId: 1, movementIds: [] },
    { gymId: "gym_1", categoryId: "missing", movementIds: [] },
    {
      gymId: "gym_1",
      categoryId: "lat_vertical",
      movementIds: [1, "nope", "lat_pulldown"],
    },
    { gymId: "gym_1", categoryId: "lat_vertical", movementIds: [] },
  ];
  snap["movements"] = [
    null,
    { id: 1 },
    { id: "lat_pulldown", categoryId: 1, name: "高位下拉", bias: "match" },
    { id: "lat_pulldown", categoryId: "lat_vertical", name: 1, bias: "match" },
    {
      id: "lat_pulldown",
      categoryId: "lat_vertical",
      name: "高位下拉",
      bias: "other",
    },
    {
      id: "lat_pulldown",
      categoryId: "lat_vertical",
      name: "高位下拉",
      bias: "match",
      gymIds: "nope",
      photoIds: [1, "photo_1", "photo_1"],
      note: 1,
      peakResetAt: 1,
    },
  ];
  parseSnapshot(snap, program);
});

void test("snapshot parse keeps malformed visits and catalog leftover slots", () => {
  const logged = loggedPair();
  const visitSnap = jsonOf(logged.state);
  if (!isUnknownList(visitSnap["visits"]) || !isRecord(visitSnap["visits"][0]))
    throw new Error("visit");
  visitSnap["visits"] = [
    null,
    { ...visitSnap["visits"][0], weekId: 1 },
    { ...visitSnap["visits"][0], dayId: 1 },
    { ...visitSnap["visits"][0], updatedAt: 1 },
    { ...visitSnap["visits"][0], planId: 1 },
    {
      ...visitSnap["visits"][0],
      slots: "nope",
    },
    {
      ...visitSnap["visits"][0],
      id: "visit_8",
      slots: [
        null,
        { categoryId: "skip_me", blockId: "block_1" },
        { categoryId: "lat_vertical" },
        { categoryId: "lat_vertical" },
        { categoryId: "lat_vertical", blockId: "block_1" },
        { categoryId: "lat_vertical", blockId: "block_1" },
        {
          categoryId: "lat_vertical",
          blockId: "block_2",
          rows: "nope",
        },
        {
          categoryId: "lat_vertical",
          blockId: "block_3",
          rows: [null, { weight: 1, reps: 1 }],
        },
      ],
    },
  ];
  parseSnapshot(visitSnap, program);
  const catalog = cloneSource();
  const catalogDay = firstDay(firstWeek(catalog));
  if (!isUnknownList(catalogDay["blocks"])) throw new Error("blocks");
  catalogDay["blocks"].push({ categoryId: "lat_vertical", sets: 3 });
  const loaded = loadProgram(catalog);
  const catalogVisit = jsonOf(initialState(loaded));
  catalogVisit["plan"] = null;
  catalogVisit["visits"] = [
    {
      id: "visit_1",
      planId: "plan_1",
      weekId: "three_day",
      dayId: String(catalogDay["id"]),
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: [
        { categoryId: "lat_vertical", rows: [{ weight: "40", reps: "8" }] },
      ],
    },
  ];
  const parsed = parseSnapshot(catalogVisit, loaded);
  assert.equal(parsed.visits[0]?.slots[0]?.categoryId, "lat_vertical");
});

void test("snapshot parse rejects malformed plan days and blocks", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const badPlan = jsonOf(planned);
  badPlan["plan"] = { id: 1, week: planWeek(badPlan) };
  parseSnapshot(badPlan, program);
  const manualSets = jsonOf(planned);
  if (!isRecord(manualSets["plan"])) throw new Error("plan");
  manualSets["plan"]["placed"] = true;
  firstPlanBlock(manualSets)["sets"] = 1;
  parseSnapshot(manualSets, program);
  const badWeek = jsonOf(planned);
  if (!isRecord(badWeek["plan"])) throw new Error("plan");
  badWeek["plan"]["week"] = null;
  parseSnapshot(badWeek, program);
  const badDays = jsonOf(planned);
  planWeek(badDays)["days"] = "nope";
  parseSnapshot(badDays, program);
  const badDay = jsonOf(planned);
  const badDayWeek = planWeek(badDay);
  if (!isUnknownList(badDayWeek["days"])) throw new Error("days");
  badDayWeek["days"][0] = null;
  parseSnapshot(badDay, program);
  const badDayId = jsonOf(planned);
  firstPlanDay(badDayId)["id"] = 1;
  parseSnapshot(badDayId, program);
  const badLabel = jsonOf(planned);
  firstPlanDay(badLabel)["label"] = "";
  parseSnapshot(badLabel, program);
  const badBlocks = jsonOf(planned);
  firstPlanDay(badBlocks)["blocks"] = "nope";
  parseSnapshot(badBlocks, program);
  const badBlock = jsonOf(planned);
  const blocks = firstPlanDay(badBlock)["blocks"];
  if (!isUnknownList(blocks)) throw new Error("blocks");
  blocks[0] = null;
  parseSnapshot(badBlock, program);
  const unknownBlock = jsonOf(planned);
  firstPlanBlock(unknownBlock)["categoryId"] = "missing_category";
  parseSnapshot(unknownBlock, program);
  const badReps = jsonOf(planned);
  firstPlanBlock(badReps)["reps"] = ["6", 10];
  parseSnapshot(badReps, program);
});

void test("snapshot parse keeps six-day weeks, aligned libraries, and legacy slots", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const six = jsonOf(
    adoptPlan(initialState(program), planFor(6, categoryNamed("lat_vertical"))),
  );
  parseSnapshot(six, program);
  const saved = mustOk(
    savePlan(planned, { name: "甲", overwrite: false, plan: planFor(4) }),
  );
  const alignedSnap = jsonOf(saved.state);
  if (
    !isRecord(alignedSnap["plan"]) ||
    !isUnknownList(alignedSnap["library"]) ||
    !isRecord(alignedSnap["library"][0]) ||
    !isRecord(alignedSnap["plan"]["week"]) ||
    !isUnknownList(alignedSnap["plan"]["week"]["days"]) ||
    !isRecord(alignedSnap["plan"]["week"]["days"][0]) ||
    !isUnknownList(alignedSnap["plan"]["week"]["days"][0]["blocks"]) ||
    !isRecord(alignedSnap["plan"]["week"]["days"][0]["blocks"][0])
  )
    throw new Error("library");
  alignedSnap["library"][0]["week"] = {
    ...alignedSnap["plan"]["week"],
    days: alignedSnap["plan"]["week"]["days"].map((day, index) =>
      index === 0 && isRecord(day) && isUnknownList(day["blocks"])
        ? {
            ...day,
            blocks: day["blocks"].map((block, blockIndex) =>
              blockIndex === 0 && isRecord(block)
                ? { ...block, sets: 4 }
                : block,
            ),
          }
        : day,
    ),
  };
  parseSnapshot(alignedSnap, program);
  const draft = jsonOf(setDraft(planned, emptyBoard(program, 5)));
  parseSnapshot(draft, program);
});

void test("snapshot parse repairs legacy and unknown visit slots", () => {
  const logged = loggedPair();
  const legacySlot = jsonOf(logged.state);
  const legacy = firstVisitSlot(legacySlot);
  delete legacy["categoryId"];
  legacy["slotId"] = "vertical_pull";
  parseSnapshot(legacySlot, program);
  const unknownSlot = jsonOf(logged.state);
  const unknown = firstVisitSlot(unknownSlot);
  delete unknown["categoryId"];
  unknown["slotId"] = 1;
  parseSnapshot(unknownSlot, program);
});

function manifestFrom(raw: unknown): RpManifest {
  const manifest = parseRpManifest(raw);
  if (!manifest) throw new Error("manifest");
  return manifest;
}

void test("rp import skips an empty gym name and parses remaining junk rows", () => {
  const planned = planRpImport(
    program,
    initialState(program),
    manifestFrom({
      format: 1,
      exercises: [
        {
          id: "press",
          name: "自訂平推",
          tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
          credits: [],
          photos: [],
        },
        {
          id: "skip",
          name: "略過",
          tags: [{ muscleId: "back", categoryId: "isolation" }],
          credits: [],
          photos: [],
        },
        {
          id: "unknown-tag",
          name: "未知",
          tags: [{ muscleId: "chest", categoryId: "nope" }],
          credits: [],
          photos: [],
        },
        {
          id: "two-null",
          name: "兩個空分類",
          tags: [
            { muscleId: "abs", categoryId: null },
            { muscleId: "chest", categoryId: "horizontal_press" },
          ],
          credits: [{ muscleId: "abs", milli: 1000 }],
          photos: [],
        },
        null,
        { id: "", name: "空", tags: [], credits: [], photos: [] },
        { id: "x", name: 1, tags: [], credits: [], photos: [] },
        { id: "x", name: "缺", tags: {}, credits: [], photos: [] },
      ],
      gyms: [
        {
          id: "g1",
          name: "  ",
          exerciseIds: ["press", 1],
          deprecatedIds: [1, "old"],
        },
        null,
        { id: "", name: "空", exerciseIds: [] },
        { id: "g2", name: 1, exerciseIds: [] },
        { id: "g3", name: "南館", exerciseIds: "nope" },
        { id: "g4", name: "西館", exerciseIds: [], deprecatedIds: "nope" },
      ],
      logs: [
        null,
        { rowId: 0, exerciseId: "press", sets: [] },
        { rowId: 1, exerciseId: "", sets: [] },
        { rowId: 2, exerciseId: "press", recordedAt: "nope", sets: [] },
        { rowId: 3, exerciseId: "press", recordedAt: Number.NaN, sets: [] },
        { rowId: 4, exerciseId: "press", sets: "nope" },
        { rowId: 5, exerciseId: "press", sets: [] },
        { rowId: 6, exerciseId: "press", reps: "8" },
        { rowId: 7, exerciseId: "press", reps: 8, weightHundredths: "80" },
        {
          rowId: 8,
          exerciseId: "press",
          sets: [
            null,
            { setIndex: 0, reps: 8, weightHundredths: 8000, unit: "kg" },
          ],
        },
        {
          rowId: 9,
          exerciseId: "press",
          recordedAt: 8.64e15 + 1,
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
        {
          rowId: 10,
          exerciseId: "press",
          sets: [{ setIndex: 1, reps: 0, weightHundredths: 8000, unit: "kg" }],
        },
        {
          rowId: 11,
          exerciseId: "press",
          sets: [{ setIndex: 1, reps: 8, weightHundredths: null, unit: "kg" }],
        },
        {
          rowId: 12,
          exerciseId: "press",
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000 }],
        },
        {
          rowId: 13,
          exerciseId: "press",
          sets: [
            { setIndex: 1, reps: 8, weightHundredths: 8000, unit: "stone" },
          ],
        },
        {
          rowId: 14,
          exerciseId: "press",
          sets: [{ setIndex: 1, reps: 8, weightHundredths: -1, unit: "kg" }],
        },
        {
          rowId: 15,
          exerciseId: "missing",
          recordedAt: Date.UTC(2026, 5, 16, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
        {
          rowId: 16,
          exerciseId: "press",
          recordedAt: null,
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
        {
          rowId: 17,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
        {
          rowId: "18",
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8010, unit: "kg" }],
        },
      ],
    }),
  );
  assert.equal(planned.gymsSkipped[0]?.reason, "empty_name");
  const missingCategory = {
    ...program,
    categories: program.categories.filter(
      (item) => item.id !== "chest_horizontal",
    ),
  };
  const unmapped = planRpImport(
    missingCategory,
    initialState(program),
    manifestFrom({
      format: 1,
      exercises: [
        {
          id: "press",
          name: "自訂平推",
          tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
          credits: [],
          photos: [
            null,
            { fileName: "", sortOrder: 0 },
            { fileName: "a/b.jpg", sortOrder: 0 },
            { fileName: "ok.jpg", sortOrder: "1" },
            { fileName: ".", sortOrder: 0 },
            { fileName: "..", sortOrder: 0 },
            { fileName: "ok.jpg", sortOrder: 0 },
          ],
        },
        {
          id: "preset-miss",
          name: "預設對不上",
          tags: [{ muscleId: "abs", categoryId: null }],
          credits: [{ muscleId: "abs", milli: 1000 }],
          photos: [],
        },
      ],
      gyms: [],
      logs: [],
    }),
  );
  assert.equal(unmapped.skipped.length >= 1, true);
  const tags = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "tags",
        name: "標籤",
        tags: [
          null,
          { muscleId: "", categoryId: null },
          { muscleId: "chest" },
          { muscleId: "chest", categoryId: 1 },
          { muscleId: "chest", categoryId: "horizontal_press" },
        ],
        credits: [
          null,
          { muscleId: "", milli: 1 },
          { muscleId: "chest", milli: Number.NaN },
          { muscleId: "chest", milli: 1000 },
        ],
        photos: [],
      },
    ],
    gyms: [],
  });
  assert.equal(tags?.exercises[0]?.tags.length, 2);
  const saved = mustOk(
    savePlan(initialState(program), {
      name: "甲",
      overwrite: false,
      plan: planFor(4),
    }),
  );
  planRpImport(
    program,
    saved.state,
    manifestFrom({
      format: 1,
      exercises: [
        {
          id: "press",
          name: "自訂平推",
          tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
          credits: [],
          photos: [],
        },
      ],
      gyms: [],
      logs: [
        {
          rowId: 1,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
      ],
    }),
  );
  const brokenLink: AppState = {
    ...saved.state,
    rpLinks: [{ rpId: "press", movementId: movementNamed("missing_movement") }],
  };
  planRpImport(
    program,
    brokenLink,
    manifestFrom({
      format: 1,
      exercises: [
        {
          id: "press",
          name: "自訂平推",
          tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
          credits: [],
          photos: [],
        },
      ],
      gyms: [],
      logs: [
        {
          rowId: 2,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
      ],
    }),
  );
});
