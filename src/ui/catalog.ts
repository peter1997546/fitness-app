import type { Category, CategoryId } from "../domain/program";

const regionTable = [
  {
    id: "back",
    label: "背",
    categoryIds: ["shoulder_adduction_pull", "close_elbow_pull", "open_elbow_row"],
  },
  {
    id: "shoulder",
    label: "肩",
    categoryIds: ["shoulder_abduction", "horizontal_abduction"],
  },
  {
    id: "chest",
    label: "胸",
    categoryIds: ["flat_press", "incline_press"],
  },
  {
    id: "arms",
    label: "臂",
    categoryIds: ["overhead_elbow_extension", "arms_down_elbow_extension", "elbow_flexion"],
  },
  {
    id: "legs",
    label: "腿",
    categoryIds: [
      "squat",
      "knee_extension",
      "hip_hinge",
      "seated_knee_flexion",
      "standing_plantarflexion",
      "hip_abduction",
    ],
  },
] as const satisfies readonly {
  readonly id: string;
  readonly label: string;
  readonly categoryIds: readonly string[];
}[];

export type RegionId = (typeof regionTable)[number]["id"] | "other";

export type CatalogStep =
  | { kind: "region" }
  | { kind: "category"; regionId: RegionId }
  | { kind: "detail"; categoryId: CategoryId }
  | { kind: "compose"; categoryId: CategoryId };

export type CatalogRegion = {
  readonly id: RegionId;
  readonly label: string;
  readonly categories: readonly Category[];
};

export function regionIdForCategory(categoryId: CategoryId): RegionId {
  for (const region of regionTable) {
    if (region.categoryIds.some((id) => id === categoryId)) return region.id;
  }
  return "other";
}

export function regionLabel(regionId: RegionId): string {
  for (const region of regionTable) {
    if (region.id === regionId) return region.label;
  }
  return "其他";
}

export function catalogRegions(categories: readonly Category[]): readonly CatalogRegion[] {
  const placed = new Set<string>();
  const grouped: CatalogRegion[] = [];
  for (const region of regionTable) {
    const matched = categories.filter((category) => {
      if (placed.has(category.id)) return false;
      const hit = region.categoryIds.some((id) => id === category.id);
      if (hit) placed.add(category.id);
      return hit;
    });
    if (matched.length === 0) continue;
    grouped.push({ id: region.id, label: region.label, categories: matched });
  }
  const rest = categories.filter((category) => !placed.has(category.id));
  if (rest.length > 0) grouped.push({ id: "other", label: "其他", categories: rest });
  return grouped;
}

export function categoriesIn(categories: readonly Category[], regionId: RegionId): readonly Category[] {
  return catalogRegions(categories).find((region) => region.id === regionId)?.categories ?? [];
}

export function retreatCatalog(step: CatalogStep): CatalogStep | null {
  switch (step.kind) {
    case "region":
      return null;
    case "category":
      return { kind: "region" };
    case "detail":
      return { kind: "category", regionId: regionIdForCategory(step.categoryId) };
    case "compose":
      return { kind: "detail", categoryId: step.categoryId };
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}
