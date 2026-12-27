import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { boardWeek, emptyBoard, type ManualBoard } from "./placement";
import { placedWeek } from "./placed-week";
import {
  loadProgram,
  type BlockId,
  type CategoryId,
  type DayCount,
  type MovementId,
  type VisitId,
} from "./program";
import { present } from "./present";
import { parseRpManifest, planRpImport } from "./rp-import";
import {
  addMovement,
  adoptPlan,
  chooseMovement,
  editSet,
  initialState,
  movementProgress,
  openVisit,
  recentSessions,
  savePlan,
  setDraft,
  type AppState,
} from "./session";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);

function categoryNamed(id: string): CategoryId {
  return id as CategoryId;
}

function planFor(dayCount: DayCount) {
  return { week: placedWeek(program, dayCount) };
}

function jsonOf(state: AppState): Record<string, unknown> {
  const raw: unknown = JSON.parse(JSON.stringify(toSnapshot(state)));
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("snapshot");
  }
  return raw as Record<string, unknown>;
}

void test("snapshot repair keeps matched rows, links, and leftover ids", () => {
  const planned = adoptPlan(initialState(program), {
    week: placedWeek(program, 4, {
      categoryId: categoryNamed("lat_vertical"),
    }),
  });
  if (!planned.plan) throw new Error("plan");
  const day = planned.plan.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("day");
  const twoBlocks = adoptPlan(planned, {
    week: {
      ...planned.plan.week,
      days: planned.plan.week.days.map((item, index) =>
        index === 0
          ? {
              ...item,
              blocks: [
                present(item.blocks[0], "block"),
                {
                  ...present(item.blocks[0], "block"),
                  id: "block_2" as BlockId,
                  categoryId: categoryNamed("chest_horizontal"),
                },
              ],
            }
          : item,
      ),
    },
  });
  const raw = jsonOf(twoBlocks);
  raw["rpLinks"] = [null, { rpId: "press", movementId: "lat_pulldown" }];
  raw["visits"] = [
    {
      id: "visit_1",
      planId: twoBlocks.plan?.id,
      weekId: "four_day",
      dayId: day.id,
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      rpLogId: "9007199254740993",
      slots: [
        {
          blockId: block.id,
          categoryId: block.categoryId,
          movementId: "lat_pulldown",
          rows: "nope",
        },
        {
          blockId: "block_99",
          categoryId: "chest_horizontal",
          movementId: "lat_pulldown",
          rows: [{ weight: 40, reps: 8 }],
        },
      ],
    },
    {
      id: "visit_2",
      planId: twoBlocks.plan?.id,
      weekId: "four_day",
      dayId: day.id,
      trainingDate: "nope",
      updatedAt: "2026-12-04T09:00:00.000Z",
      slots: [],
    },
  ];
  const parsed = parseSnapshot(raw, program);
  assert.equal(parsed.visits.length, 1);
  const slot = parsed.visits[0]?.slots[0];
  assert.equal(
    slot?.rows.every((row) => row.weight === "" && row.reps === ""),
    true,
  );
});

void test("snapshot repair blanks numeric set rows", () => {
  const planned = adoptPlan(initialState(program), {
    week: placedWeek(program, 4, {
      categoryId: categoryNamed("lat_vertical"),
    }),
  });
  if (!planned.plan) throw new Error("plan");
  const day = planned.plan.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("day");
  const twoBlocks = adoptPlan(planned, {
    week: {
      ...planned.plan.week,
      days: planned.plan.week.days.map((item, index) =>
        index === 0
          ? {
              ...item,
              blocks: [
                present(item.blocks[0], "block"),
                {
                  ...present(item.blocks[0], "block"),
                  id: "block_2" as BlockId,
                  categoryId: categoryNamed("chest_horizontal"),
                },
              ],
            }
          : item,
      ),
    },
  });
  const numeric = jsonOf(twoBlocks);
  numeric["visits"] = [
    {
      id: "visit_1",
      planId: twoBlocks.plan?.id,
      weekId: "four_day",
      dayId: day.id,
      trainingDate: "2026-12-04",
      updatedAt: "2026-12-04T08:00:00.000Z",
      slots: [
        {
          blockId: block.id,
          categoryId: block.categoryId,
          movementId: "lat_pulldown",
          rows: [{ weight: 40, reps: 8 }],
        },
      ],
    },
  ];
  const repaired = parseSnapshot(numeric, program).visits[0]?.slots[0];
  if (!repaired) throw new Error("slot");
  const row = repaired.rows[0];
  if (!row) throw new Error("row");
  assert.equal(row.weight, "");
  assert.equal(row.reps, "");
});

void test("snapshot repair drops a fractional set count and a missing category", () => {
  const planned = adoptPlan(initialState(program), {
    week: placedWeek(program, 4, {
      categoryId: categoryNamed("lat_vertical"),
    }),
  });
  const badSets = jsonOf(planned);
  if (
    typeof badSets["plan"] !== "object" ||
    badSets["plan"] === null ||
    typeof (badSets["plan"] as { week?: unknown }).week !== "object"
  ) {
    throw new Error("plan");
  }
  const week = (
    badSets["plan"] as { week: { days: Record<string, unknown>[] } }
  ).week;
  const firstDay = week.days[0];
  if (!firstDay || !Array.isArray(firstDay["blocks"]))
    throw new Error("blocks");
  (firstDay["blocks"][0] as { sets: number }).sets = 1.5;
  assert.equal(parseSnapshot(badSets, program).plan, null);

  const thin = {
    ...program,
    categories: program.categories.filter((item) => item.id !== "lat_vertical"),
  };
  parseSnapshot(jsonOf(planned), thin);
});

function loggedSeed() {
  const planned = adoptPlan(initialState(program), planFor(4));
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = planned.movements.find(
    (item) => item.categoryId === categoryNamed("lat_vertical"),
  );
  if (!day || !block || !movement) throw new Error("seed");
  const opened = openVisit(planned, {
    dayId: day.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!opened.ok) throw new Error(opened.reason);
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  const logged = editSet(chosen, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  return { planned, day, block, movement, opened, logged };
}

void test("session peak ignores a hole in the visit list", () => {
  const seed = loggedSeed();
  const holeVisits = seed.logged.visits.slice();
  holeVisits.length = seed.logged.visits.length + 1;
  movementProgress({ ...seed.logged, visits: holeVisits }, seed.movement.id);
});

void test("session choice ignores a stale day", () => {
  const seed = loggedSeed();
  const other = seed.logged.movements.find(
    (item) =>
      item.categoryId === categoryNamed("lat_vertical") &&
      item.id !== seed.movement.id,
  );
  if (!other) throw new Error("other");
  const staleDay = chooseMovement(
    program,
    {
      ...seed.logged,
      visits: seed.logged.visits.map((visit) => ({
        ...visit,
        dayId: "push_a" as typeof visit.dayId,
      })),
    },
    {
      visitId: seed.opened.visitId,
      blockId: seed.block.id,
      movementId: other.id,
    },
  );
  assert.equal(staleDay.visits[0]?.slots[0]?.movementId, seed.movement.id);
});

void test("session choice ignores a stale block", () => {
  const seed = loggedSeed();
  const other = seed.logged.movements.find(
    (item) =>
      item.categoryId === categoryNamed("lat_vertical") &&
      item.id !== seed.movement.id,
  );
  if (!other) throw new Error("other");
  const staleBlock = chooseMovement(
    program,
    {
      ...seed.logged,
      visits: seed.logged.visits.map((visit) => ({
        ...visit,
        slots: visit.slots.map((slot) => ({
          ...slot,
          blockId: "block_99" as BlockId,
        })),
      })),
    },
    {
      visitId: seed.opened.visitId,
      blockId: "block_99" as BlockId,
      movementId: other.id,
    },
  );
  assert.equal(staleBlock.visits[0]?.slots[0]?.movementId, seed.movement.id);
});

void test("session history keeps twin visits and a hole in the visit list", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = planned.movements.find(
    (item) => item.categoryId === categoryNamed("lat_vertical"),
  );
  if (!day || !block || !movement) throw new Error("seed");
  const opened = openVisit(planned, {
    dayId: day.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!opened.ok) throw new Error(opened.reason);
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  const logged = editSet(chosen, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  const first = logged.visits[0];
  if (!first) throw new Error("visit");
  const twin: AppState = {
    ...logged,
    visits: [
      first,
      {
        ...first,
        id: "visit_2" as VisitId,
        slots: first.slots.map((slot) => ({ ...slot })),
      },
    ],
  };
  recentSessions(twin, {
    planId: first.planId,
    dayId: first.dayId,
    blockId: block.id,
    movementId: movement.id,
    excludingVisitId: "visit_9" as VisitId,
  });
});

void test("draft holes and a short board week stay rejected", () => {
  const planned = adoptPlan(initialState(program), planFor(4));
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  if (!day || !block) throw new Error("seed");
  const board = emptyBoard(program, 4);
  const filled: ManualBoard = {
    ...board,
    days: board.days.map((item, index) =>
      index === 0
        ? {
            ...item,
            blocks: [
              {
                id: block.id,
                categoryId: block.categoryId,
                sets: 3,
                reps: block.reps,
              },
            ],
          }
        : item,
    ),
  };
  const hole: ManualBoard = {
    dayCount: 4,
    days: [
      present(filled.days[0], "day"),
      undefined as unknown as (typeof filled.days)[0],
    ],
  };
  const drafted = setDraft(planned, hole);
  setDraft(drafted, {
    dayCount: 4,
    days: [present(filled.days[0], "day")],
  });
  setDraft(drafted, {
    dayCount: 3,
    days: filled.days,
  });
  assert.equal(boardWeek({ dayCount: 4, days: filled.days.slice(0, 1) }), null);
});

void test("rp import maps a live category miss and an unmapped preset", () => {
  const thin = {
    ...program,
    categories: program.categories.filter(
      (item) => item.id !== "chest_horizontal",
    ),
  };
  const missing = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "press",
        name: "臥推",
        tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        credits: [],
        photos: [],
      },
    ],
    gyms: [],
    logs: [],
  });
  if (!missing) throw new Error("manifest");
  const skipped = planRpImport(thin, initialState(program), missing);
  assert.equal(skipped.skipped[0]?.reason, "unmapped");

  const presetMiss = parseRpManifest({
    format: 1,
    exercises: [
      {
        id: "delt",
        name: "前平舉",
        tags: [{ muscleId: "front_delts", categoryId: null }],
        credits: [],
        photos: [],
      },
    ],
    gyms: [],
    logs: [],
  });
  if (!presetMiss) throw new Error("preset");
  planRpImport(program, initialState(program), presetMiss);

  const saved = savePlan(initialState(program), {
    name: "甲",
    overwrite: false,
    plan: planFor(4),
  });
  if (!saved.ok) throw new Error(saved.reason);
  const added = addMovement(program, saved.state, {
    categoryId: categoryNamed("chest_horizontal"),
    name: "臥推",
    gymId: null,
  });
  if (!added.ok) throw new Error(added.reason);
  planRpImport(
    program,
    {
      ...added.state,
      rpLinks: [
        { rpId: "press", movementId: "missing_movement" as MovementId },
      ],
    },
    missing,
  );
});
