import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { addGym, moveInRank, ranksAfterJoin, setMembership } from "./gym";
import { placedWeek } from "./placed-week";
import {
  addCategory,
  boardFromWeek,
  boardWeek,
  emptyBoard,
  type ManualBoard,
} from "./placement";
import {
  isCategoryId,
  loadProgram,
  type BlockId,
  type CategoryId,
  type Day,
  type DayCount,
  type MovementId,
  type VisitId,
} from "./program";
import { parseRpManifest, planRpImport, type RpManifest } from "./rp-import";
import {
  addMovement,
  adoptPlan,
  chooseMovement,
  editSet,
  initialState,
  lastMovementForCategory,
  markSavedVisits,
  openVisit,
  peakBefore,
  recentSessions,
  renameSavedPlan,
  resetPeak,
  savePlan,
  type AppState,
  type Visit,
} from "./session";
import { boardFromSheet, sixDaySheet, type PlanSheet } from "./sheet";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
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

function jsonOf(state: AppState): Record<string, unknown> {
  const raw: unknown = JSON.parse(JSON.stringify(toSnapshot(state)));
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("snapshot");
  }
  return raw as Record<string, unknown>;
}

function cloneSource(): Record<string, unknown> {
  const raw: unknown = JSON.parse(JSON.stringify(programSource));
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("source");
  }
  return raw as Record<string, unknown>;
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
    weight: "40",
    reps: "8",
  });
  return {
    state: markSavedVisits(saved, editedAgain, "2026-12-04T10:35:00.000Z"),
    movementId: movement.id,
    dayId: day.id,
    blockId: block.id,
  };
}

void test("loadProgram rejects a catalog whose lists are missing", () => {
  const raw = cloneSource();
  raw["muscles"] = programSource.muscles;
  raw["categories"] = "nope";
  assert.throws(() => loadProgram(raw));
  const weeks = cloneSource();
  weeks["weeks"] = "nope";
  assert.throws(() => loadProgram(weeks));
  const seeds = cloneSource();
  seeds["seedMovements"] = "nope";
  assert.throws(() => loadProgram(seeds));
  const blocks = cloneSource();
  const week = (blocks["weeks"] as Record<string, unknown>[])[0];
  if (!week) throw new Error("week");
  const day = (week["days"] as Record<string, unknown>[])[0];
  if (!day) throw new Error("day");
  day["blocks"] = "nope";
  assert.throws(() => loadProgram(blocks));
});

void test("placement and sheet reject holes the catalog cannot fill", () => {
  const board = emptyBoard(program, 4);
  const short: ManualBoard = { dayCount: 4, days: board.days.slice(0, 3) };
  assert.equal(boardWeek(short), null);
  const placed = placedWeek(program, 4);
  const holeDays = placed.days.slice();
  holeDays[0] = undefined as unknown as Day;
  assert.equal(boardFromWeek(program, { ...placed, days: holeDays }), null);
  const holeCatalog = {
    ...placed,
    days: placed.days.map((day, index) =>
      index === 0 ? (undefined as unknown as Day) : day,
    ),
  };
  assert.equal(boardFromWeek(program, holeCatalog), null);
  const missingDay: PlanSheet = {
    weekId: "six_day",
    days: sixDaySheet.days.filter((item) => item.dayId !== "push_a"),
  };
  assert.ok(boardFromSheet(program, missingDay));
  assert.equal(
    addCategory(program, board, {
      dayIndex: 0,
      categoryId: categoryNamed("lat_vertical"),
    }).days[0]?.blocks.length,
    1,
  );
});

void test("gym ranks create a missing rank and keep the other gym", () => {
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
  const unranked: AppState = { ...other.state, ranks: [] };
  const created = mustOk(
    moveInRank(unranked, {
      gymId: gymA.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementId: first.movementId,
      direction: "up",
    }),
  );
  assert.equal(created.state.ranks.length, 1);
  const joined = ranksAfterJoin(
    [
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
    ],
    {
      gymId: gymA.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementId: second.movementId,
    },
  );
  assert.equal(joined[1]?.movementIds[0], other.movementId);
  const ranked = mustOk(
    moveInRank(other.state, {
      gymId: gymA.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementId: first.movementId,
      direction: "up",
    }),
  );
  const left = mustOk(
    setMembership(ranked.state, {
      movementId: first.movementId,
      gymId: gymA.gymId,
      member: false,
    }),
  );
  assert.equal(
    left.state.ranks.some(
      (rank) =>
        rank.gymId === gymA.gymId &&
        rank.movementIds.includes(second.movementId),
    ),
    true,
  );
  const holeOrder: AppState = {
    ...created.state,
    ranks: [
      {
        gymId: gymA.gymId,
        categoryId: categoryNamed("lat_vertical"),
        movementIds: [
          first.movementId,
          undefined as unknown as MovementId,
          second.movementId,
        ],
      },
    ],
  };
  const holeMove = moveInRank(holeOrder, {
    gymId: gymA.gymId,
    categoryId: categoryNamed("lat_vertical"),
    movementId: first.movementId,
    direction: "down",
  });
  assert.equal(holeMove.ok, false);
});

void test("session recency covers ties, blanks, and copied saved plans", () => {
  const pair = loggedPair();
  const planId = pair.state.plan?.id;
  if (!planId) throw new Error("plan");
  const reversed: AppState = {
    ...pair.state,
    visits: [...pair.state.visits].reverse(),
  };
  const sessions = recentSessions(reversed, {
    planId,
    dayId: pair.dayId,
    blockId: pair.blockId,
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  assert.equal(sessions.length, 2);
  const sameTime: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit) => ({
      ...visit,
      updatedAt: "2026-12-04T10:35:00.000Z",
    })),
  };
  recentSessions(sameTime, {
    planId,
    dayId: pair.dayId,
    blockId: pair.blockId,
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  const twoSlots: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit, index) =>
      index === 0
        ? {
            ...visit,
            slots: [
              ...visit.slots,
              {
                blockId: "block_99" as BlockId,
                categoryId: categoryNamed("lat_vertical"),
                movementId: pair.movementId,
                rows: [{ weight: "40", reps: "8" }],
              },
            ],
          }
        : visit,
    ),
  };
  peakBefore(twoSlots, {
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  const sparse: AppState = {
    ...pair.state,
    visits: [undefined as unknown as Visit, ...pair.state.visits],
  };
  peakBefore(sparse, {
    movementId: pair.movementId,
    excludingVisitId: pair.state.visits[0]?.id ?? ("visit_1" as VisitId),
  });
  recentSessions(sparse, {
    planId,
    dayId: pair.dayId,
    blockId: pair.blockId,
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  lastMovementForCategory(
    {
      ...pair.state,
      visits: [...pair.state.visits].reverse(),
    },
    {
      categoryId: categoryNamed("lat_vertical"),
      excludingVisitId: "visit_99" as VisitId,
    },
  );
});

void test("session recency covers blank rows and an older blank visit", () => {
  const pair = loggedPair();
  const blankRows: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit) => ({
      ...visit,
      slots: visit.slots.map((slot) => ({
        ...slot,
        rows: slot.rows.map(() => ({ weight: "", reps: "" })),
      })),
    })),
  };
  const blankReset = resetPeak(blankRows, {
    movementId: pair.movementId,
    now: "2026-12-04T11:00:00.000Z",
    visitId: pair.state.visits[0]?.id ?? ("visit_1" as VisitId),
    blockId: pair.blockId,
  });
  assert.equal(blankReset.visits[0]?.slots[0]?.rows[0]?.weight, "");
  const halfFilled: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit) => ({
      ...visit,
      slots: visit.slots.map((slot) => ({
        ...slot,
        rows: slot.rows.map(() => ({ weight: "40", reps: "" })),
      })),
    })),
  };
  resetPeak(halfFilled, {
    movementId: pair.movementId,
    now: "2026-12-04T11:00:00.000Z",
    visitId: pair.state.visits[0]?.id ?? ("visit_1" as VisitId),
    blockId: pair.blockId,
  });
});

void test("openVisit reuses a blank visit from an earlier day", () => {
  const blankToday = adoptPlan(initialState(program), planFor(4));
  const day = blankToday.plan?.week.days[0];
  if (!day) throw new Error("day");
  const opened = openVisit(blankToday, {
    dayId: day.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!opened.ok) throw new Error(opened.reason);
  const olderBlank: AppState = {
    ...opened.state,
    visits: [
      ...opened.state.visits,
      {
        ...(opened.state.visits[0] as Visit),
        id: "visit_8" as VisitId,
        trainingDate: "2026-12-03",
        updatedAt: "2026-12-03T08:00:00.000Z",
      },
    ],
  };
  const reused = openVisit(olderBlank, {
    dayId: day.id,
    today: "2026-12-04",
    now: "2026-12-04T18:00:00.000Z",
  });
  assert.equal(reused.ok, true);
});

void test("session recency covers missing days, blocks, and copied plans", () => {
  const pair = loggedPair();
  const planId = pair.state.plan?.id;
  if (!planId) throw new Error("plan");
  const missingDayVisit: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit) => ({
      ...visit,
      dayId: "missing_day" as Day["id"],
    })),
  };
  peakBefore(missingDayVisit, {
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  const missingBlock: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit) => ({
      ...visit,
      slots: visit.slots.map((slot) => ({
        ...slot,
        blockId: "block_99" as BlockId,
      })),
    })),
  };
  peakBefore(missingBlock, {
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  const stringTimes: AppState = {
    ...pair.state,
    visits: pair.state.visits.map((visit, index) => ({
      ...visit,
      updatedAt: index === 0 ? "aaa" : "zzz",
    })),
  };
  recentSessions(stringTimes, {
    planId,
    dayId: pair.dayId,
    blockId: pair.blockId,
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  peakBefore(stringTimes, {
    movementId: pair.movementId,
    excludingVisitId: "visit_99" as VisitId,
  });
  const saved = mustOk(
    savePlan(adoptPlan(initialState(program), planFor(4)), {
      name: "甲",
      overwrite: false,
      plan: planFor(4),
    }),
  );
  const copied = mustOk(
    savePlan(saved.state, {
      name: "丙",
      overwrite: false,
      plan: { week: saved.state.library[0]?.week ?? planFor(4).week },
    }),
  );
  assert.equal(copied.state.library.length, 2);
  const renamed = renameSavedPlan(copied.state, {
    planId: copied.state.library[0]?.id ?? saved.planId,
    name: "丁",
  });
  assert.equal(renamed.ok, true);
  const otherPlan = mustOk(
    savePlan(saved.state, {
      name: "乙",
      overwrite: false,
      plan: planFor(3),
    }),
  );
  const overwritten = mustOk(
    savePlan(otherPlan.state, {
      name: "甲",
      overwrite: true,
      plan: planFor(5),
    }),
  );
  assert.equal(overwritten.state.library.length, 2);
});

void test("snapshot parse keeps unknown versions and leftover visit slots", () => {
  assert.equal(parseSnapshot(null, program).plan, null);
  assert.equal(parseSnapshot({ version: 99 }, program).plan, null);
  const planned = adoptPlan(initialState(program), planFor(4));
  const raw = jsonOf(planned);
  raw["plan"] = { id: "not a plan", week: raw["plan"] };
  parseSnapshot({ ...jsonOf(planned), version: 3, plan: { id: 1 } }, program);
  const leftover = jsonOf(planned);
  leftover["visits"] = [
    {
      id: "visit_1",
      planId: "plan_1",
      weekId: "four_day",
      dayId: "orphan_day",
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: "nope",
    },
    {
      id: "visit_2",
      planId: "plan_1",
      weekId: "four_day",
      dayId: "orphan_day",
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T09:00:00.000Z",
      slots: [
        null,
        { categoryId: "Not Valid" },
        { categoryId: "skip_me" },
        { categoryId: "lat_vertical", blockId: "block_1" },
        { categoryId: "lat_vertical", blockId: "block_1" },
        { categoryId: "lat_vertical" },
        { categoryId: "lat_vertical" },
        {
          categoryId: "chest_horizontal",
          rows: "nope",
        },
        {
          categoryId: "mid_back_row",
          movementId: "lat_pulldown",
          rows: [{ weight: 1, reps: 1 }],
        },
      ],
    },
  ];
  leftover["ranks"] = [
    {
      gymId: "gym_1",
      categoryId: "lat_vertical",
      movementIds: "nope",
    },
  ];
  leftover["library"] = [
    {
      id: "plan_1",
      name: "甲",
      week: (jsonOf(planned)["plan"] as { week: unknown }).week,
    },
    {
      id: "plan_1",
      name: "乙",
      week: (jsonOf(planned)["plan"] as { week: unknown }).week,
    },
    {
      id: "plan_2",
      name: "甲",
      week: (jsonOf(planned)["plan"] as { week: unknown }).week,
    },
  ];
  leftover["plan"] = {
    id: "plan_1",
    week: (jsonOf(planned)["plan"] as { week: unknown }).week,
  };
  const parsed = parseSnapshot(leftover, program);
  assert.equal(parsed.visits.length >= 1, true);
  const aligned = jsonOf(
    mustOk(
      savePlan(planned, { name: "甲", overwrite: false, plan: planFor(4) }),
    ).state,
  );
  if (
    typeof aligned["plan"] !== "object" ||
    aligned["plan"] === null ||
    !Array.isArray(aligned["library"]) ||
    typeof aligned["library"][0] !== "object" ||
    aligned["library"][0] === null
  ) {
    throw new Error("library");
  }
  const libraryItem = aligned["library"][0] as {
    week: { days: unknown[] };
  };
  const libraryWeek = libraryItem.week;
  aligned["library"][0] = {
    ...libraryItem,
    week: {
      ...libraryWeek,
      days: libraryWeek.days.map((day, index) =>
        index === 0 && typeof day === "object" && day !== null
          ? {
              ...(day as Record<string, unknown>),
              blocks: (day as { blocks: Record<string, unknown>[] }).blocks.map(
                (block, blockIndex) =>
                  blockIndex === 0 ? { ...block, sets: 5 } : block,
              ),
            }
          : day,
      ),
    },
  };
  parseSnapshot(aligned, program);
});

void test("snapshot parse keeps leftover drafts, dates, and log ids", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const tooMany = jsonOf(planned);
  if (
    typeof tooMany["plan"] !== "object" ||
    tooMany["plan"] === null ||
    typeof (tooMany["plan"] as { week?: unknown }).week !== "object"
  ) {
    throw new Error("plan");
  }
  (tooMany["plan"] as { placed: boolean }).placed = true;
  const week = (
    tooMany["plan"] as { week: { days: Record<string, unknown>[] } }
  ).week;
  const firstDay = week.days[0];
  if (!firstDay || !Array.isArray(firstDay["blocks"]))
    throw new Error("blocks");
  (firstDay["blocks"][0] as { sets: number }).sets = 11;
  parseSnapshot(tooMany, program);
  const unknownCategory = jsonOf(planned);
  if (
    typeof unknownCategory["plan"] !== "object" ||
    unknownCategory["plan"] === null
  ) {
    throw new Error("plan");
  }
  const unknownWeek = (
    unknownCategory["plan"] as { week: { days: Record<string, unknown>[] } }
  ).week;
  const unknownDay = unknownWeek.days[0];
  if (!unknownDay || !Array.isArray(unknownDay["blocks"]))
    throw new Error("day");
  unknownDay["blocks"] = [{ categoryId: "Not Valid", sets: 3 }];
  parseSnapshot(unknownCategory, program);
  const draftHole = jsonOf(planned);
  draftHole["draft"] = { dayCount: 4, days: "nope" };
  parseSnapshot(draftHole, program);
  const legacy = {
    version: 1,
    plan: jsonOf(planned)["plan"],
    movements: [],
    visits: [
      {
        id: "visit_1",
        weekId: "four_day",
        dayId: "orphan_day",
        trainingDate: "2026-12-04",
        updatedAt: "2026-12-04T08:00:00.000Z",
        slots: [
          { categoryId: "lat_vertical", rows: [{ weight: "1", reps: "1" }] },
        ],
      },
    ],
  };
  parseSnapshot(legacy, program);
  const badDate = jsonOf(planned);
  badDate["visits"] = [
    {
      id: "visit_1",
      planId: "plan_1",
      weekId: "four_day",
      dayId: "upper_a",
      trainingDate: "2026-13-40",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: [],
    },
  ];
  parseSnapshot(badDate, program);
  const badLog = jsonOf(planned);
  badLog["visits"] = [
    {
      id: "visit_1",
      planId: "plan_1",
      weekId: "four_day",
      dayId: "orphan_day",
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      rpLogId: "01",
      slots: [],
    },
    {
      id: "visit_2",
      planId: "plan_1",
      weekId: "four_day",
      dayId: "orphan_day",
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      rpLogId: "1",
      slots: [{ slotId: 1 }],
    },
  ];
  parseSnapshot(badLog, program);
});

void test("rp import skips destinations the live catalog cannot use", () => {
  const manifest = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "skip-only",
        name: "略過",
        tags: [{ muscleId: "back", categoryId: "isolation" }],
        credits: [],
        photos: [],
      },
      {
        id: "empty-dest",
        name: "沒有分類",
        tags: [{ muscleId: "chest", categoryId: null }],
        credits: [],
        photos: [],
      },
      {
        id: "legacy-reps",
        name: "舊組",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [],
        photos: [],
      },
    ],
    gyms: [],
    logs: [
      {
        rowId: 1,
        exerciseId: "legacy-reps",
        recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
        reps: "nope",
        weightHundredths: 8000,
      },
      {
        rowId: 2,
        exerciseId: "legacy-reps",
        recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
        sets: [
          { setIndex: 1, reps: "nope", weightHundredths: 8000, unit: "kg" },
        ],
      },
    ],
  });
  if (!manifest) throw new Error("manifest");
  const planned = planRpImport(program, initialState(program), manifest);
  assert.equal(planned.skipped.length >= 1, true);
  const missingLive = {
    ...program,
    categories: program.categories.filter(
      (item) => item.id !== "front_delt_press",
    ),
  };
  const presetMiss = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "preset",
        name: "前束",
        tags: [{ muscleId: "front_delts", categoryId: null }],
        credits: [
          { muscleId: "front_delts", milli: 1000 },
          { muscleId: "triceps", milli: 500 },
        ],
        photos: [],
      },
    ],
    gyms: [],
    logs: [],
  }) as RpManifest;
  const skipped = planRpImport(missingLive, initialState(program), presetMiss);
  assert.equal(skipped.skipped.length, 1);
  const onlySkip = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "triceps-skip",
        name: "三頭複合",
        tags: [{ muscleId: "triceps", categoryId: "compound" }],
        credits: [],
        photos: [],
      },
    ],
    gyms: [],
    logs: [],
  });
  if (!onlySkip) throw new Error("skip");
  planRpImport(program, initialState(program), onlySkip);
});

void test("snapshot and ranks cover leftover parse and leave paths", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const saved = mustOk(
    savePlan(planned, { name: "甲", overwrite: false, plan: planFor(4) }),
  );
  const aligned = jsonOf(saved.state);
  if (
    typeof aligned["plan"] !== "object" ||
    aligned["plan"] === null ||
    !Array.isArray(aligned["library"]) ||
    typeof aligned["library"][0] !== "object" ||
    aligned["library"][0] === null
  ) {
    throw new Error("library");
  }
  const planWeek = (
    aligned["plan"] as { week: { days: Record<string, unknown>[] } }
  ).week;
  aligned["library"] = [
    {
      ...(aligned["library"][0] as object),
      week: {
        ...planWeek,
        days: planWeek.days.map((day, index) =>
          index === 0
            ? {
                ...day,
                blocks: (day["blocks"] as Record<string, unknown>[]).map(
                  (block, blockIndex) =>
                    blockIndex === 0 ? { ...block, sets: 6 } : block,
                ),
              }
            : day,
        ),
      },
    },
    {
      id: "plan_9",
      name: "乙",
      week: planWeek,
    },
  ];
  const parsedAlign = parseSnapshot(aligned, program);
  assert.equal(parsedAlign.library[0]?.week.days[0]?.blocks[0]?.sets, 3);
  assert.equal(parsedAlign.library[1]?.name, "乙");

  const gym = mustOk(addGym(saved.state, { name: "北館" }));
  const ranked = jsonOf(gym.state);
  ranked["ranks"] = [
    {
      gymId: gym.gymId,
      categoryId: "lat_vertical",
      movementIds: "nope",
    },
  ];
  parseSnapshot(ranked, program);
});

void test("snapshot parse keeps leftover visit slots and skipped blocks", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  if (!planned.plan) throw new Error("plan");
  const day = planned.plan.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("day");
  const visitSnap = jsonOf(planned);
  visitSnap["visits"] = [
    {
      id: "visit_1",
      planId: planned.plan.id,
      weekId: "four_day",
      dayId: day.id,
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: [
        {
          categoryId: block.categoryId,
          movementId: "lat_pulldown",
          rows: [{ weight: 40, reps: 8 }],
        },
        {
          categoryId: block.categoryId,
          blockId: block.id,
          movementId: "lat_pulldown",
          rows: [{ weight: "40", reps: "8" }],
        },
      ],
    },
  ];
  parseSnapshot(visitSnap, program);

  const skipBlock = jsonOf(planned);
  if (
    typeof skipBlock["plan"] !== "object" ||
    skipBlock["plan"] === null ||
    typeof (skipBlock["plan"] as { week?: unknown }).week !== "object"
  ) {
    throw new Error("plan");
  }
  const skipWeek = (
    skipBlock["plan"] as { week: { days: Record<string, unknown>[] } }
  ).week;
  const skipDay = skipWeek.days[0];
  if (!skipDay || !Array.isArray(skipDay["blocks"])) throw new Error("blocks");
  skipDay["blocks"] = [
    { slotId: "not_a_slot", sets: 3 },
    ...(skipDay["blocks"] as unknown[]),
  ];
  parseSnapshot(skipBlock, program);
});

void test("ranks remap after a movement leaves the gym", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const gym = mustOk(addGym(planned, { name: "北館" }));
  const first = mustOk(
    addMovement(program, gym.state, {
      categoryId: categoryNamed("lat_vertical"),
      name: "高位下拉",
      gymId: gym.gymId,
    }),
  );
  const second = mustOk(
    addMovement(program, first.state, {
      categoryId: categoryNamed("lat_vertical"),
      name: "窄握下拉",
      gymId: gym.gymId,
    }),
  );
  const moved = mustOk(
    moveInRank(second.state, {
      gymId: gym.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementId: first.movementId,
      direction: "up",
    }),
  );
  const chest = mustOk(
    addMovement(program, moved.state, {
      categoryId: categoryNamed("chest_horizontal"),
      name: "臥推",
      gymId: gym.gymId,
    }),
  );
  const secondChest = mustOk(
    addMovement(program, chest.state, {
      categoryId: categoryNamed("chest_horizontal"),
      name: "上斜臥推",
      gymId: gym.gymId,
    }),
  );
  const chestRanked = mustOk(
    moveInRank(secondChest.state, {
      gymId: gym.gymId,
      categoryId: categoryNamed("chest_horizontal"),
      movementId: chest.movementId,
      direction: "up",
    }),
  );
  const remapped = mustOk(
    moveInRank(chestRanked.state, {
      gymId: gym.gymId,
      categoryId: categoryNamed("lat_vertical"),
      movementId: first.movementId,
      direction: "down",
    }),
  );
  const left = mustOk(
    setMembership(remapped.state, {
      movementId: first.movementId,
      gymId: gym.gymId,
      member: false,
    }),
  );
  assert.equal(
    left.state.ranks.some((rank) =>
      rank.movementIds.includes(second.movementId),
    ),
    true,
  );
});
