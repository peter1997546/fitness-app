import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import {
  isCategoryId,
  isMuscleId,
  loadProgram,
  type Category,
  type CategoryId,
  type MuscleId,
} from "../domain/program";
import {
  catalogRegions,
  categoriesIn,
  regionIdForCategory,
  regionLabel,
  retreatCatalog,
  type CatalogStep,
} from "./catalog";

const program = loadProgram(programSource);

void test("every variant sits in its muscle", () => {
  const regions = catalogRegions(program);
  assert.deepEqual(
    regions.map((region) => [
      region.label,
      region.categories.map((item) => item.label),
    ]),
    program.muscles.map((muscle) => [
      muscle.label,
      program.categories
        .filter((item) => item.muscleId === muscle.id)
        .map((item) => item.label),
    ]),
  );
  const seen = new Set(
    regions.flatMap((region) => region.categories.map((item) => item.id)),
  );
  assert.equal(seen.size, program.categories.length);
});

void test("an unknown variant appears under 其他 and retreats compose, detail, category, region", () => {
  const extra = variant("extra_move", "missing_muscle", "額外");
  const source = {
    muscles: program.muscles,
    categories: [extra, ...program.categories],
  };
  const regions = catalogRegions(source);
  const other = regions.find((region) => region.id === "other");
  assert.ok(other);
  assert.equal(other.label, "其他");
  assert.deepEqual(
    other.categories.map((item) => item.id),
    [extra.id],
  );
  assert.equal(regionIdForCategory(source, extra.id), "other");

  const compose: CatalogStep = { kind: "compose", categoryId: extra.id };
  const detail = retreatCatalog(compose, source);
  assert.deepEqual(detail, { kind: "detail", categoryId: extra.id });
  assert.ok(detail);
  const categoryStep = retreatCatalog(detail, source);
  assert.deepEqual(categoryStep, { kind: "category", regionId: "other" });
  assert.ok(categoryStep);
  const regionStep = retreatCatalog(categoryStep, source);
  assert.deepEqual(regionStep, { kind: "region" });
  assert.ok(regionStep);
  assert.equal(retreatCatalog(regionStep, source), null);
});

void test("retreat from compose returns that variant, then its muscle", () => {
  const row = mustCategory("mid_back_row");
  assert.deepEqual(
    retreatCatalog({ kind: "compose", categoryId: row }, program),
    {
      kind: "detail",
      categoryId: row,
    },
  );
  assert.deepEqual(
    retreatCatalog({ kind: "detail", categoryId: row }, program),
    {
      kind: "category",
      regionId: "mid_back",
    },
  );
  assert.equal(
    regionIdForCategory(program, mustCategory("glute_isolation")),
    "glutes",
  );
  assert.equal(regionLabel(program, mustMuscle("chest")), "胸");
  assert.equal(regionLabel(program, "other"), "其他");
  assert.equal(
    regionIdForCategory(program, mustCategory("missing_category")),
    "other",
  );
  assert.deepEqual(
    categoriesIn(
      program,
      "missing_region" as (typeof program.muscles)[0]["id"],
    ),
    [],
  );
  const emptyMuscle = {
    muscles: program.muscles,
    categories: program.categories.filter((item) => item.muscleId !== "chest"),
  };
  assert.equal(
    catalogRegions(emptyMuscle).some((region) => region.id === "chest"),
    false,
  );
});

function variant(id: string, muscleId: string, label: string): Category {
  return {
    id: mustCategory(id),
    muscleId: mustMuscle(muscleId),
    label,
    reps: [10, 15],
    rir: [1, 2],
    restSec: [60, 90],
  };
}

function mustCategory(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}

function mustMuscle(id: string): MuscleId {
  if (!isMuscleId(id)) throw new Error(id);
  return id;
}
