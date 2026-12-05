import assert from "node:assert/strict";
import { test } from "node:test";
import { programSource } from "../data/program";
import { isCategoryId, loadProgram, type Category, type CategoryId } from "../domain/program";
import { catalogRegions, regionIdForCategory, retreatCatalog, type CatalogStep } from "./catalog";

const program = loadProgram(programSource);

test("every program category sits in exactly one named region", () => {
  const regions = catalogRegions(program.categories);
  const seen = new Map<string, string>();
  for (const region of regions) {
    for (const category of region.categories) {
      assert.equal(seen.has(category.id), false);
      seen.set(category.id, region.id);
    }
  }
  assert.equal(seen.size, program.categories.length);
  assert.deepEqual(
    regions.map((region) => [region.id, region.label, region.categories.map((category) => category.id)]),
    [
      ["back", "背", ["shoulder_adduction_pull", "close_elbow_pull", "open_elbow_row"]],
      ["shoulder", "肩", ["shoulder_abduction", "horizontal_abduction"]],
      ["chest", "胸", ["flat_press", "incline_press"]],
      ["arms", "臂", ["overhead_elbow_extension", "arms_down_elbow_extension", "elbow_flexion"]],
      [
        "legs",
        "腿",
        ["squat", "knee_extension", "hip_hinge", "seated_knee_flexion", "standing_plantarflexion", "hip_abduction"],
      ],
    ],
  );
});

test("an unknown category appears under 其他 and retreats compose, detail, category, region", () => {
  const extra = category("extra_move", "額外");
  const regions = catalogRegions([extra, ...program.categories]);
  const other = regions.find((region) => region.id === "other");
  assert.ok(other);
  assert.equal(other.label, "其他");
  assert.deepEqual(
    other.categories.map((item) => item.id),
    [extra.id],
  );
  assert.equal(regionIdForCategory(extra.id), "other");

  const compose: CatalogStep = { kind: "compose", categoryId: extra.id };
  const detail = retreatCatalog(compose);
  assert.deepEqual(detail, { kind: "detail", categoryId: extra.id });
  assert.ok(detail);
  const categoryStep = retreatCatalog(detail);
  assert.deepEqual(categoryStep, { kind: "category", regionId: "other" });
  assert.ok(categoryStep);
  const regionStep = retreatCatalog(categoryStep);
  assert.deepEqual(regionStep, { kind: "region" });
  assert.ok(regionStep);
  assert.equal(retreatCatalog(regionStep), null);
});

test("retreat from compose returns that category, then its region", () => {
  const back = mustCategory("open_elbow_row");
  assert.deepEqual(retreatCatalog({ kind: "compose", categoryId: back }), {
    kind: "detail",
    categoryId: back,
  });
  assert.deepEqual(retreatCatalog({ kind: "detail", categoryId: back }), {
    kind: "category",
    regionId: "back",
  });
  const legs = mustCategory("hip_abduction");
  assert.equal(regionIdForCategory(legs), "legs");
});

function category(id: string, label: string): Category {
  return { id: mustCategory(id), label };
}

function mustCategory(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}
