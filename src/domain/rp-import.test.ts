import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { formatTrainingDate } from "./format";
import { addGym, moveInRank, setMembership } from "./gym";
import { placedWeek } from "./placed-week";
import {
  isCategoryId,
  isMovementId,
  loadProgram,
  type CategoryId,
  type MovementId,
} from "./program";
import {
  parseRpManifest,
  planRpImport,
  rpImportCounts,
  type RpImportPlan,
  type RpManifest,
} from "./rp-import";
import {
  addPhoto,
  addMovement,
  adoptPlan,
  findVisit,
  initialState,
  movementProgress,
  openVisit,
  peakBefore,
  removeMovement,
  type AppState,
} from "./session";
import { parseSnapshot, toSnapshot } from "./snapshot";

const program = loadProgram(programSource);
const chestPress = { muscleId: "chest", categoryId: "horizontal_press" };
const chestCredits = [
  { muscleId: "chest", milli: 1000 },
  { muscleId: "front_delts", milli: 500 },
  { muscleId: "triceps", milli: 500 },
];

function backup(
  exercises: readonly unknown[],
  gyms: readonly unknown[] = [],
  logs: readonly unknown[] = [],
): unknown {
  return {
    format: 1,
    exercises,
    gyms,
    program: [],
    slots: [],
    logs,
    ranks: [],
    savedPrograms: [],
  };
}

function exercise(input: {
  id: string;
  name: string;
  tags: readonly { muscleId: string; categoryId: string | null }[];
  credits?: readonly { muscleId: string; milli: number }[];
  photos?: readonly { fileName: string; sortOrder: number }[];
}): unknown {
  return {
    id: input.id,
    name: input.name,
    tags: input.tags,
    credits: input.credits ?? [],
    photos: input.photos ?? [],
  };
}

function gym(
  id: string,
  name: string,
  exerciseIds: readonly string[],
  deprecatedIds: readonly string[] = [],
): unknown {
  return { id, name, exerciseIds, deprecatedIds };
}

function manifestFrom(raw: unknown): RpManifest {
  const manifest = parseRpManifest(raw);
  if (!manifest) throw new Error("manifest");
  return manifest;
}

function plan(
  raw: unknown,
  state: AppState = initialState(program),
): RpImportPlan {
  return planRpImport(program, state, manifestFrom(raw));
}

function movementFor(state: AppState, rpId: string) {
  const link = state.rpLinks.find((item) => item.rpId === rpId);
  return state.movements.find((item) => item.id === link?.movementId);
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

function movementNamed(id: string): MovementId {
  if (!isMovementId(id)) throw new Error(id);
  return id;
}

void test("chest horizontal_press lands on chest_horizontal even with front_delts and triceps credits", () => {
  const before = initialState(program);
  const planned = plan(
    backup([
      exercise({
        id: "press",
        name: "自訂平推",
        tags: [chestPress],
        credits: chestCredits,
      }),
    ]),
  );
  const movement = movementFor(planned.state, "press");
  assert.equal(movement?.categoryId, "chest_horizontal");
  assert.equal(movement.name, "自訂平推");
  assert.deepEqual(movement.photoIds, []);
  assert.equal(planned.state.movements.length, before.movements.length + 1);
  assert.equal(planned.skipped.length, 0);
});

void test("a front_delts tag with front 1000 and triceps 500 lands on front_delt_press", () => {
  const planned = plan(
    backup([
      exercise({
        id: "press",
        name: "肩推",
        tags: [{ muscleId: "front_delts", categoryId: null }],
        credits: [
          { muscleId: "triceps", milli: 200 },
          { muscleId: "front_delts", milli: 600 },
          { muscleId: "abs", milli: 0 },
          { muscleId: "front_delts", milli: 400 },
          { muscleId: "triceps", milli: 300 },
        ],
      }),
      exercise({
        id: "wrong",
        name: "錯的肩",
        tags: [{ muscleId: "triceps", categoryId: null }],
        credits: [
          { muscleId: "front_delts", milli: 1000 },
          { muscleId: "triceps", milli: 500 },
        ],
      }),
    ]),
  );
  assert.equal(
    movementFor(planned.state, "press")?.categoryId,
    "front_delt_press",
  );
  assert.equal(movementFor(planned.state, "wrong"), undefined);
  assert.deepEqual(
    planned.skipped.find((item) => item.name === "錯的肩"),
    { name: "錯的肩", reason: "unmapped" },
  );
});

void test("quads credits pick squat or isolation from the full signature", () => {
  const planned = plan(
    backup([
      exercise({
        id: "squat",
        name: "深蹲模式",
        tags: [{ muscleId: "quads", categoryId: null }],
        credits: [
          { muscleId: "quads", milli: 1000 },
          { muscleId: "glutes", milli: 500 },
        ],
      }),
      exercise({
        id: "extension",
        name: "腿伸模式",
        tags: [{ muscleId: "quads", categoryId: null }],
        credits: [{ muscleId: "quads", milli: 1000 }],
      }),
    ]),
  );
  assert.equal(movementFor(planned.state, "squat")?.categoryId, "quad_squat");
  assert.equal(
    movementFor(planned.state, "extension")?.categoryId,
    "quad_isolation",
  );
});

void test("hip hinge and glute compound both land on glute_compound as two movements", () => {
  const before = initialState(program);
  const planned = plan(
    backup([
      exercise({
        id: "hinge",
        name: "髖鉸鏈",
        tags: [{ muscleId: "hamstrings", categoryId: "hip_hinge" }],
      }),
      exercise({
        id: "glute",
        name: "臀複合",
        tags: [{ muscleId: "glutes", categoryId: "compound" }],
      }),
    ]),
  );
  assert.equal(
    movementFor(planned.state, "hinge")?.categoryId,
    "glute_compound",
  );
  assert.equal(
    movementFor(planned.state, "glute")?.categoryId,
    "glute_compound",
  );
  assert.notEqual(
    movementFor(planned.state, "hinge")?.id,
    movementFor(planned.state, "glute")?.id,
  );
  assert.equal(planned.state.movements.length, before.movements.length + 2);
});

void test("back isolation and triceps compound are skipped_kind", () => {
  const before = initialState(program);
  const planned = plan(
    backup([
      exercise({
        id: "back",
        name: "背孤立",
        tags: [{ muscleId: "back", categoryId: "isolation" }],
      }),
      exercise({
        id: "tri",
        name: "三頭複合",
        tags: [{ muscleId: "triceps", categoryId: "compound" }],
      }),
    ]),
  );
  assert.deepEqual(planned.skipped, [
    { name: "背孤立", reason: "skipped_kind" },
    { name: "三頭複合", reason: "skipped_kind" },
  ]);
  assert.equal(planned.state.movements.length, before.movements.length);
  assert.deepEqual(planned.state.rpLinks, []);
});

void test("two tags that map to two categories are ambiguous and create nothing", () => {
  const before = initialState(program);
  const planned = plan(
    backup([
      exercise({
        id: "both",
        name: "雙標",
        tags: [chestPress, { muscleId: "chest", categoryId: "incline_press" }],
      }),
      exercise({
        id: "none",
        name: "無標",
        tags: [],
        credits: [{ muscleId: "quads", milli: 1000 }],
      }),
      exercise({
        id: "traps",
        name: "斜方",
        tags: [{ muscleId: "traps", categoryId: "shrug" }],
      }),
    ]),
  );
  assert.deepEqual(planned.skipped, [
    { name: "雙標", reason: "ambiguous" },
    { name: "無標", reason: "unmapped" },
    { name: "斜方", reason: "unmapped" },
  ]);
  assert.equal(planned.state.movements.length, before.movements.length);
  assert.deepEqual(planned.state.rpLinks, []);
});

void test("a name longer than 40 characters is kept and a blank name is empty_name", () => {
  const before = initialState(program);
  const stem = "推".repeat(40);
  const first = `${stem}甲`;
  const second = `${stem}乙`;
  const padded = `  ${"拉".repeat(41)}  `;
  const planned = plan(
    backup([
      exercise({ id: "first", name: first, tags: [chestPress] }),
      exercise({ id: "second", name: second, tags: [chestPress] }),
      exercise({ id: "padded", name: padded, tags: [chestPress] }),
      exercise({ id: "blank", name: "   ", tags: [chestPress] }),
    ]),
  );
  assert.deepEqual(planned.skipped, [{ name: "   ", reason: "empty_name" }]);
  assert.equal(movementFor(planned.state, "first")?.name, first);
  assert.equal(movementFor(planned.state, "second")?.name, second);
  assert.notEqual(
    movementFor(planned.state, "first")?.id,
    movementFor(planned.state, "second")?.id,
  );
  assert.equal(movementFor(planned.state, "padded")?.name, "拉".repeat(41));
  assert.equal(planned.state.movements.length, before.movements.length + 3);
});

void test("running the plan twice does not add a second movement or a second link", () => {
  const raw = backup([
    exercise({
      id: "press",
      name: "自訂平推",
      tags: [chestPress],
      credits: chestCredits,
    }),
  ]);
  const manifest = manifestFrom(raw);
  const before = initialState(program);
  const first = planRpImport(program, before, manifest);
  const second = planRpImport(program, first.state, manifest);
  assert.equal(first.state.rpLinks.length, 1);
  assert.equal(second.state.movements.length, first.state.movements.length);
  assert.equal(second.state.rpLinks.length, 1);
  assert.equal(rpImportCounts(before, first.state).movementCount, 1);
  assert.equal(rpImportCounts(first.state, second.state).movementCount, 0);
  const shifted = plan(
    backup([
      exercise({
        id: "press",
        name: "完全不同",
        tags: [{ muscleId: "chest", categoryId: "incline_press" }],
      }),
    ]),
    first.state,
  );
  const movement = movementFor(shifted.state, "press");
  assert.equal(movement?.name, "自訂平推");
  assert.equal(movement.categoryId, "chest_horizontal");
  assert.equal(shifted.state.movements.length, first.state.movements.length);
  assert.equal(shifted.state.rpLinks.length, 1);
});

void test("a seed with the same trimmed name and category gets the link", () => {
  const before = initialState(program);
  const planned = plan(
    backup([
      exercise({
        id: "rp_bench",
        name: "  槓鈴臥推  ",
        tags: [chestPress],
        credits: chestCredits,
      }),
    ]),
  );
  assert.equal(planned.state.movements.length, before.movements.length);
  assert.equal(movementFor(planned.state, "rp_bench")?.id, "barbell_bench");
  assert.equal(movementFor(planned.state, "rp_bench")?.name, "槓鈴臥推");
  assert.equal(
    movementFor(planned.state, "rp_bench")?.categoryId,
    "chest_horizontal",
  );
  assert.equal(rpImportCounts(before, planned.state).movementCount, 1);
  assert.equal(rpImportCounts(before, planned.state).gymCount, 0);
});

void test("a gym with no deprecatedIds still grants membership", () => {
  const planned = plan(
    backup(
      [exercise({ id: "press", name: "自訂平推", tags: [chestPress] })],
      [{ id: "home", name: "北館", exerciseIds: ["press"] }],
    ),
  );
  assert.deepEqual(movementFor(planned.state, "press")?.gymIds, ["gym_1"]);
  assert.deepEqual(planned.gymsSkipped, []);
});

void test("a deprecated gym does not add membership and a long gym name is kept", () => {
  const before = initialState(program);
  const longName = "館".repeat(41);
  const planned = plan(
    backup(
      [exercise({ id: "press", name: "自訂平推", tags: [chestPress] })],
      [
        gym("old", "北館", ["press"], ["press"]),
        gym("long", `  ${longName}  `, ["press"]),
        gym("blank", "   ", ["press"]),
      ],
    ),
  );
  const longGym = planned.state.gyms.find((item) => item.name === longName);
  assert.ok(longGym);
  assert.deepEqual(movementFor(planned.state, "press")?.gymIds, [longGym.id]);
  assert.deepEqual(planned.gymsSkipped, [
    { name: "   ", reason: "empty_name" },
  ]);
  assert.equal(planned.state.gyms.length, before.gyms.length + 2);
  assert.equal(planned.state.gyms[0]?.name, "北館");
  assert.equal(rpImportCounts(before, planned.state).gymCount, 2);
});

void test("a second read keeps memberships in gyms that are not in this backup", () => {
  const first = plan(
    backup(
      [exercise({ id: "press", name: "自訂平推", tags: [chestPress] })],
      [gym("home", "北館", ["press"])],
    ),
  );
  const second = plan(
    backup(
      [exercise({ id: "press", name: "自訂平推", tags: [chestPress] })],
      [gym("home", "  北館  ", ["press"]), gym("south", "南館", ["press"])],
    ),
    first.state,
  );
  assert.deepEqual(
    second.state.gyms.map((item) => item.name),
    ["北館", "南館"],
  );
  assert.deepEqual(
    movementFor(second.state, "press")?.gymIds.map((id) => id),
    ["gym_1", "gym_2"],
  );
  assert.equal(second.state.rpLinks.length, 1);
  assert.equal(second.state.movements.length, first.state.movements.length);
  assert.equal(rpImportCounts(first.state, second.state).movementCount, 0);
  assert.equal(rpImportCounts(first.state, second.state).gymCount, 1);
});

void test("a new membership is appended to an existing rank", () => {
  const addedGym = mustOk(addGym(initialState(program), { name: "北館" }));
  const categoryId = categoryNamed("chest_horizontal");
  const joined = mustOk(
    setMembership(addedGym.state, {
      movementId: movementNamed("barbell_bench"),
      gymId: addedGym.gymId,
      member: true,
    }),
  );
  const added = mustOk(
    addMovement(program, joined.state, {
      categoryId,
      name: "乙",
      gymId: addedGym.gymId,
    }),
  );
  const up = moveInRank(added.state, {
    gymId: addedGym.gymId,
    categoryId,
    movementId: added.movementId,
    direction: "up",
  });
  const down = up.ok
    ? up
    : moveInRank(added.state, {
        gymId: addedGym.gymId,
        categoryId,
        movementId: added.movementId,
        direction: "down",
      });
  const downOk = mustOk(down);
  const beforeIds = present(
    downOk.state.ranks.find(
      (item) => item.gymId === addedGym.gymId && item.categoryId === categoryId,
    )?.movementIds,
    "rank",
  );
  const planned = plan(
    backup(
      [exercise({ id: "press", name: "自訂平推", tags: [chestPress] })],
      [gym("home", "北館", ["press"])],
    ),
    downOk.state,
  );
  const afterIds = planned.state.ranks.find(
    (item) => item.gymId === addedGym.gymId && item.categoryId === categoryId,
  )?.movementIds;
  const created = movementFor(planned.state, "press");
  assert.deepEqual(afterIds?.slice(0, beforeIds.length), [...beforeIds]);
  assert.equal(afterIds.at(-1), created?.id);
  assert.equal(afterIds.length, beforeIds.length + 1);
});

void test("photo names stay in sort order and an existing photo list is left empty", () => {
  const raw = backup([
    exercise({
      id: "press",
      name: "自訂平推",
      tags: [chestPress],
      photos: [
        { fileName: "second.jpg", sortOrder: 2 },
        { fileName: ".", sortOrder: 0 },
        { fileName: "..", sortOrder: 1 },
        { fileName: "nested/a.jpg", sortOrder: 3 },
        { fileName: "nested\\b.jpg", sortOrder: 4 },
        { fileName: " ", sortOrder: 5 },
        { fileName: "first.jpg", sortOrder: 1 },
      ],
    }),
  ]);
  const manifest = manifestFrom(raw);
  const first = planRpImport(program, initialState(program), manifest);
  const movement = movementFor(first.state, "press");
  assert.deepEqual(movement?.photoIds, []);
  assert.deepEqual(first.photos[0]?.fileNames, ["first.jpg", "second.jpg"]);
  const drafted = addPhoto(first.state, { movementId: movement.id });
  if (!drafted.ok) throw new Error(drafted.reason);
  const second = planRpImport(program, drafted.state, manifest);
  assert.deepEqual(second.photos[0]?.fileNames, []);
  assert.equal(
    second.state.movements.find((item) => item.id === movement.id)?.photoIds
      .length,
    1,
  );
});

void test("the other preset rows and the remaining categorized rows stay on the table", () => {
  const presets: readonly {
    muscleId: string;
    credits: readonly { muscleId: string; milli: number }[];
    categoryId: string;
  }[] = [
    {
      muscleId: "biceps",
      credits: [{ muscleId: "biceps", milli: 1000 }],
      categoryId: "biceps_isolation",
    },
    {
      muscleId: "side_delts",
      credits: [{ muscleId: "side_delts", milli: 1000 }],
      categoryId: "side_delt_isolation",
    },
    {
      muscleId: "rear_delts",
      credits: [{ muscleId: "rear_delts", milli: 1000 }],
      categoryId: "rear_delt_isolation",
    },
  ];
  for (const preset of presets) {
    const planned = plan(
      backup([
        exercise({
          id: preset.muscleId,
          name: preset.muscleId,
          tags: [{ muscleId: preset.muscleId, categoryId: null }],
          credits: preset.credits,
        }),
      ]),
    );
    assert.equal(
      movementFor(planned.state, preset.muscleId)?.categoryId,
      preset.categoryId,
    );
  }
  const rows: readonly {
    muscleId: string;
    categoryId: string;
    destination: string;
  }[] = [
    {
      muscleId: "chest",
      categoryId: "incline_press",
      destination: "chest_incline",
    },
    {
      muscleId: "chest",
      categoryId: "isolation",
      destination: "chest_isolation",
    },
    {
      muscleId: "back",
      categoryId: "vertical_pull",
      destination: "lat_vertical",
    },
    {
      muscleId: "back",
      categoryId: "horizontal_pull",
      destination: "mid_back_row",
    },
    {
      muscleId: "hamstrings",
      categoryId: "knee_flexion",
      destination: "hamstring_isolation",
    },
    { muscleId: "glutes", categoryId: "lunge", destination: "glute_lunge" },
    {
      muscleId: "glutes",
      categoryId: "hip_thrust",
      destination: "glute_isolation",
    },
    {
      muscleId: "triceps",
      categoryId: "horizontal_extension",
      destination: "triceps_pushdown",
    },
    {
      muscleId: "triceps",
      categoryId: "overhead_extension",
      destination: "triceps_overhead",
    },
  ];
  for (const row of rows) {
    const planned = plan(
      backup([
        exercise({
          id: row.destination,
          name: row.destination,
          tags: [{ muscleId: row.muscleId, categoryId: row.categoryId }],
        }),
      ]),
    );
    assert.equal(
      movementFor(planned.state, row.destination)?.categoryId,
      row.destination,
    );
  }
});

void test("an abs exercise with a null category and abs 1000 lands on 腹", () => {
  const before = initialState(program);
  const planned = plan(
    backup([
      exercise({
        id: "crunch",
        name: "  捲腹  ",
        tags: [{ muscleId: "abs", categoryId: null }],
        credits: [
          { muscleId: "quads", milli: 0 },
          { muscleId: "abs", milli: 1000 },
        ],
      }),
      exercise({
        id: "half",
        name: "半腹",
        tags: [{ muscleId: "abs", categoryId: null }],
        credits: [{ muscleId: "abs", milli: 500 }],
      }),
      exercise({
        id: "mixed",
        name: "腹加股",
        tags: [{ muscleId: "abs", categoryId: null }],
        credits: [
          { muscleId: "abs", milli: 1000 },
          { muscleId: "quads", milli: 1000 },
        ],
      }),
      exercise({
        id: "tagged",
        name: "有分類的腹",
        tags: [{ muscleId: "abs", categoryId: "flexion" }],
        credits: [{ muscleId: "abs", milli: 1000 }],
      }),
    ]),
  );
  const movement = movementFor(planned.state, "crunch");
  assert.deepEqual(planned.skipped, [
    { name: "半腹", reason: "unmapped" },
    { name: "腹加股", reason: "unmapped" },
    { name: "有分類的腹", reason: "unmapped" },
  ]);
  assert.equal(movement?.name, "捲腹");
  assert.equal(movement.categoryId, "abs_isolation");
  assert.equal(planned.state.movements.length, before.movements.length + 1);
  assert.equal(planned.state.rpLinks.length, 1);
});

void test("a missing exercise does not null the manifest", () => {
  const manifest = parseRpManifest(
    backup([
      { name: "沒有編號" },
      exercise({ id: "press", name: "自訂平推", tags: [chestPress] }),
    ]),
  );
  assert.equal(manifest?.format, 1);
  assert.equal(manifest.exercises.length, 1);
  assert.equal(manifest.exercises[0]?.id, "press");
});

void test("format other than 1 returns null", () => {
  assert.equal(parseRpManifest({ format: 2, exercises: [], gyms: [] }), null);
  assert.equal(parseRpManifest({ format: "1", exercises: [], gyms: [] }), null);
  assert.equal(parseRpManifest({ format: 1, exercises: {}, gyms: [] }), null);
  assert.equal(parseRpManifest({ format: 1, exercises: [], gyms: null }), null);
  assert.equal(parseRpManifest(null), null);
});

function chestExercise(id = "press", name = "自訂平推"): unknown {
  return exercise({ id, name, tags: [chestPress], credits: chestCredits });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUnknownList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function localDay(ms: number): string {
  const date = new Date(ms);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear())}-${month}-${day}`;
}

void test("a kg log becomes that movement's latest session", () => {
  const recordedAt = Date.UTC(2026, 5, 15, 12, 0, 0);
  const planned = plan(
    backup(
      [chestExercise()],
      [],
      [
        {
          rowId: 9,
          exerciseId: "press",
          rangeName: "ignored",
          recordedAt,
          sets: [
            { setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" },
            { setIndex: 2, reps: 6, weightHundredths: 8050, unit: "kg" },
            { setIndex: 3, reps: 5, weightHundredths: 8010, unit: "kg" },
          ],
        },
      ],
    ),
  );
  const movement = movementFor(planned.state, "press");
  if (!movement) throw new Error("movement");
  assert.deepEqual(movementProgress(planned.state, movement.id), {
    trainingDate: localDay(recordedAt),
    sets: [
      { index: 0, weight: 80, reps: 8 },
      { index: 1, weight: 80.5, reps: 6 },
      { index: 2, weight: 80.1, reps: 5 },
    ],
  });
  const visit = planned.state.visits[0];
  assert.equal(visit?.id, "visit_1");
  assert.equal(visit.rpLogId, "9");
  assert.equal(visit.planId, "plan_legacy_six_day");
  assert.equal(visit.weekId, "six_day");
  assert.equal(visit.dayId, "rp_log");
  assert.equal(visit.updatedAt, new Date(recordedAt).toISOString());
  assert.deepEqual(visit.slots[0]?.rows, [
    { weight: "80", reps: "8" },
    { weight: "80.5", reps: "6" },
    { weight: "80.1", reps: "5" },
  ]);
});

void test("a later log wins over an earlier one and an undated log does not", () => {
  const earlier = Date.UTC(2026, 5, 15, 12, 0, 0);
  const later = Date.UTC(2026, 5, 16, 12, 0, 0);
  const planned = plan(
    backup(
      [chestExercise()],
      [],
      [
        {
          rowId: 1,
          exerciseId: "press",
          recordedAt: null,
          sets: [
            { setIndex: 1, reps: 12, weightHundredths: 10000, unit: "kg" },
          ],
        },
        {
          rowId: 3,
          exerciseId: "press",
          recordedAt: later,
          sets: [{ setIndex: 1, reps: 5, weightHundredths: 9000, unit: "kg" }],
        },
        {
          rowId: 2,
          exerciseId: "press",
          recordedAt: earlier,
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
      ],
    ),
  );
  const movement = movementFor(planned.state, "press");
  if (!movement) throw new Error("movement");
  assert.deepEqual(movementProgress(planned.state, movement.id), {
    trainingDate: localDay(later),
    sets: [{ index: 0, weight: 90, reps: 5 }],
  });
  assert.deepEqual(
    planned.state.visits.map((visit) => visit.rpLogId),
    ["1", "2", "3"],
  );
});

void test("an undated log exposes 1970-01-01 and reads as previously recorded", () => {
  const planned = plan(
    backup(
      [chestExercise()],
      [],
      [
        {
          rowId: 4,
          exerciseId: "press",
          recordedAt: null,
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
      ],
    ),
  );
  const movement = movementFor(planned.state, "press");
  if (!movement) throw new Error("movement");
  const progress = movementProgress(planned.state, movement.id);
  assert.equal(progress?.trainingDate, "1970-01-01");
  assert.equal(formatTrainingDate(progress.trainingDate), "先前記下的");
  assert.equal(planned.state.visits[0]?.updatedAt, "1970-01-01T00:00:00.000Z");
});

void test("100.00 lb shows as weight 45.36", () => {
  const planned = plan(
    backup(
      [chestExercise()],
      [],
      [
        {
          rowId: 1,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 10000, unit: "lb" }],
        },
      ],
    ),
  );
  const movement = movementFor(planned.state, "press");
  if (!movement) throw new Error("movement");
  assert.equal(planned.state.visits[0]?.slots[0]?.rows[0]?.weight, "45.36");
  assert.deepEqual(movementProgress(planned.state, movement.id)?.sets, [
    { index: 0, weight: 45.36, reps: 8 },
  ]);
});

void test("a legacy log with top-level reps and weight is set 1", () => {
  const planned = plan(
    backup(
      [chestExercise()],
      [],
      [
        {
          rowId: 1,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          reps: 8,
          weightHundredths: 8000,
        },
      ],
    ),
  );
  const movement = movementFor(planned.state, "press");
  if (!movement) throw new Error("movement");
  assert.deepEqual(planned.state.visits[0]?.slots[0]?.rows, [
    { weight: "80", reps: "8" },
  ]);
  assert.deepEqual(movementProgress(planned.state, movement.id)?.sets, [
    { index: 0, weight: 80, reps: 8 },
  ]);
});

void test("set indexes 1 and 3 leave index 1 empty", () => {
  const planned = plan(
    backup(
      [chestExercise()],
      [],
      [
        {
          rowId: 1,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [
            { setIndex: 3, reps: 6, weightHundredths: 7000, unit: "kg" },
            { setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" },
          ],
        },
      ],
    ),
  );
  const movement = movementFor(planned.state, "press");
  if (!movement) throw new Error("movement");
  assert.deepEqual(planned.state.visits[0]?.slots[0]?.rows, [
    { weight: "80", reps: "8" },
    { weight: "", reps: "" },
    { weight: "70", reps: "6" },
  ]);
  assert.deepEqual(movementProgress(planned.state, movement.id)?.sets, [
    { index: 0, weight: 80, reps: 8 },
    { index: 2, weight: 70, reps: 6 },
  ]);
});

void test("a log for an unmapped exercise adds no visit", () => {
  const planned = plan(
    backup(
      [exercise({ id: "nope", name: "對不上", tags: [] })],
      [],
      [
        {
          rowId: 1,
          exerciseId: "nope",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
      ],
    ),
  );
  assert.equal(planned.state.visits.length, 0);
  assert.equal(
    planned.skipped.find((item) => item.name === "對不上")?.reason,
    "unmapped",
  );
});

void test("a manifest with no logs key still imports the exercise", () => {
  const exercises = [chestExercise()];
  const planned = plan({ format: 1, exercises, gyms: [] });
  assert.equal(movementFor(planned.state, "press")?.name, "自訂平推");
  assert.equal(planned.state.visits.length, 0);
  const weird = plan({ format: 1, exercises, gyms: [], logs: { rowId: 1 } });
  assert.equal(movementFor(weird.state, "press")?.name, "自訂平推");
  assert.equal(weird.state.visits.length, 0);
});

void test("a second import of the same manifest adds no visit", () => {
  const raw = backup(
    [chestExercise()],
    [],
    [
      {
        rowId: 1,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
        sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
      },
    ],
  );
  const before = initialState(program);
  const first = plan(raw, before);
  const second = planRpImport(program, first.state, manifestFrom(raw));
  assert.equal(first.state.visits.length, 1);
  assert.equal(rpImportCounts(before, first.state).logCount, 1);
  assert.equal(second.state.visits.length, 1);
  assert.equal(rpImportCounts(first.state, second.state).logCount, 0);
});

void test("a history visit with more sets than a block round-trips and does not import again", () => {
  const raw = backup(
    [chestExercise()],
    [],
    [
      {
        rowId: 6,
        exerciseId: "press",
        recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
        sets: [1, 2, 3, 4].map((setIndex) => ({
          setIndex,
          reps: 8,
          weightHundredths: 8000,
          unit: "kg",
        })),
      },
    ],
  );
  const planned = plan(raw);
  const movement = movementFor(planned.state, "press");
  if (!movement) throw new Error("movement");
  const peak = movementProgress(planned.state, movement.id);
  assert.equal(peak?.sets.length, 4);
  const roundTrip = parseSnapshot(toSnapshot(planned.state), program);
  assert.deepEqual(movementProgress(roundTrip, movement.id), peak);
  assert.equal(roundTrip.visits[0]?.slots[0]?.rows.length, 4);
  const again = planRpImport(program, roundTrip, manifestFrom(raw));
  assert.equal(again.state.visits.length, roundTrip.visits.length);
  assert.equal(rpImportCounts(roundTrip, again.state).logCount, 0);
  const stored: unknown = JSON.parse(JSON.stringify(toSnapshot(planned.state)));
  if (
    !isRecord(stored) ||
    !isUnknownList(stored["visits"]) ||
    !isRecord(stored["visits"][0])
  )
    throw new Error("snapshot");
  assert.equal(stored["visits"][0]["rpLogId"], "6");
  stored["visits"][0]["rpLogId"] = "nope";
  const broken = parseSnapshot(stored, program);
  assert.equal(broken.visits[0]?.rpLogId, undefined);
  assert.deepEqual(movementProgress(broken, movement.id), peak);
  delete stored["visits"][0]["rpLogId"];
  assert.deepEqual(
    movementProgress(parseSnapshot(stored, program), movement.id),
    peak,
  );
});

void test("two stored visits that share one rp log id keep the first", () => {
  const planned = plan(
    backup(
      [chestExercise()],
      [],
      [
        {
          rowId: 2,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" }],
        },
      ],
    ),
  );
  const stored: unknown = JSON.parse(JSON.stringify(toSnapshot(planned.state)));
  if (
    !isRecord(stored) ||
    !isUnknownList(stored["visits"]) ||
    !isRecord(stored["visits"][0])
  )
    throw new Error("snapshot");
  stored["visits"] = [
    stored["visits"][0],
    { ...stored["visits"][0], id: "visit_2" },
  ];
  const parsed = parseSnapshot(stored, program);
  assert.equal(parsed.visits.length, 1);
  assert.equal(parsed.visits[0]?.id, "visit_1");
  assert.equal(parsed.visits[0].rpLogId, "2");
});

void test("findVisit for an adopted day does not return the history visit", () => {
  const week = placedWeek(program, 4);
  const upper = week.days.find((day) => day.id === "upper_a");
  if (!upper) throw new Error("day");
  const opened = openVisit(adoptPlan(initialState(program), { week }), {
    dayId: upper.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!opened.ok) throw new Error(opened.reason);
  const recordedAt = Date.UTC(2026, 5, 15, 12, 0, 0);
  const planned = planRpImport(
    program,
    opened.state,
    manifestFrom(
      backup(
        [chestExercise()],
        [],
        [
          {
            rowId: 5,
            exerciseId: "press",
            recordedAt,
            sets: [
              { setIndex: 1, reps: 8, weightHundredths: 8000, unit: "kg" },
            ],
          },
        ],
      ),
    ),
  );
  const history = planned.state.visits.find((visit) => visit.rpLogId === "5");
  const movement = movementFor(planned.state, "press");
  if (!movement) throw new Error("movement");
  assert.equal(history?.id, "visit_2");
  assert.deepEqual(
    peakBefore(planned.state, {
      movementId: movement.id,
      excludingVisitId: opened.visitId,
    }),
    [{ index: 0, weight: 80, reps: 8 }],
  );
  assert.equal(
    findVisit(planned.state, { dayId: upper.id, today: localDay(recordedAt) }),
    null,
  );
  assert.equal(
    findVisit(planned.state, { dayId: upper.id, today: "2026-12-04" })?.id,
    opened.visitId,
  );
  const blockIds = week.days.flatMap((day) =>
    day.blocks.map((block) => block.id),
  );
  const historyBlockId = history.slots[0]?.blockId;
  if (!historyBlockId) throw new Error("history block");
  assert.equal(blockIds.includes(historyBlockId), false);
});

void test("a log with weight and no reps does not create a visit", () => {
  const planned = plan(
    backup(
      [
        exercise({
          id: "press",
          name: "臥推",
          tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        }),
      ],
      [],
      [
        {
          rowId: 3,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 0, weightHundredths: 8000, unit: "kg" }],
        },
      ],
    ),
  );
  assert.equal(planned.state.visits.length, 0);
});

void test("a log with reps and no load does not create a visit", () => {
  const planned = plan(
    backup(
      [
        exercise({
          id: "press",
          name: "臥推",
          tags: [{ muscleId: "chest", categoryId: "horizontal_press" }],
        }),
      ],
      [],
      [
        {
          rowId: 4,
          exerciseId: "press",
          recordedAt: Date.UTC(2026, 5, 15, 12, 0, 0),
          sets: [{ setIndex: 1, reps: 8, weightHundredths: null, unit: "kg" }],
        },
      ],
    ),
  );
  assert.equal(planned.state.visits.length, 0);
});

void test("removing a linked movement drops that rp link", () => {
  const planned = plan(
    backup([
      exercise({
        id: "hinge",
        name: "髖鉸鏈",
        tags: [{ muscleId: "hamstrings", categoryId: "hip_hinge" }],
      }),
    ]),
  );
  const movement = movementFor(planned.state, "hinge");
  if (!movement) throw new Error("movement");
  const removed = removeMovement(planned.state, { movementId: movement.id });
  if (!removed.ok) throw new Error(removed.reason);
  assert.deepEqual(removed.state.rpLinks, []);
});

void test("a null tag beside another tag stays unmapped", () => {
  const planned = plan(
    backup([
      exercise({
        id: "mixed",
        name: "混合標籤",
        tags: [chestPress, { muscleId: "chest", categoryId: null }],
        credits: chestCredits,
      }),
    ]),
  );
  assert.equal(movementFor(planned.state, "mixed"), undefined);
  assert.deepEqual(planned.skipped, [{ name: "混合標籤", reason: "unmapped" }]);
});

void test("a preset whose category is gone stays unmapped", () => {
  const slim = {
    ...program,
    categories: program.categories.filter(
      (item) => item.id !== "abs_isolation",
    ),
  };
  const planned = planRpImport(
    slim,
    initialState(program),
    manifestFrom(
      backup([
        exercise({
          id: "crunch",
          name: "捲腹",
          tags: [{ muscleId: "abs", categoryId: null }],
          credits: [{ muscleId: "abs", milli: 1000 }],
        }),
      ]),
    ),
  );
  assert.equal(movementFor(planned.state, "crunch"), undefined);
  assert.deepEqual(planned.skipped, [{ name: "捲腹", reason: "unmapped" }]);
});
