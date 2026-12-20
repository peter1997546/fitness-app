import type { Category, CategoryId, Muscle, MuscleId } from "../domain/program";

export type CatalogSource = {
  readonly muscles: readonly Muscle[];
  readonly categories: readonly Category[];
};

export type RegionId = MuscleId | "other";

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

export function regionIdForCategory(
  source: CatalogSource,
  categoryId: CategoryId,
): RegionId {
  const found = source.categories.find((item) => item.id === categoryId);
  if (!found) return "other";
  if (source.muscles.some((muscle) => muscle.id === found.muscleId))
    return found.muscleId;
  return "other";
}

export function regionLabel(source: CatalogSource, regionId: RegionId): string {
  for (const muscle of source.muscles) {
    if (muscle.id === regionId) return muscle.label;
  }
  return "其他";
}

export function catalogRegions(
  source: CatalogSource,
): readonly CatalogRegion[] {
  const placed = new Set<string>();
  const grouped: CatalogRegion[] = [];
  for (const muscle of source.muscles) {
    const matched = source.categories.filter((item) => {
      if (placed.has(item.id) || item.muscleId !== muscle.id) return false;
      placed.add(item.id);
      return true;
    });
    if (matched.length === 0) continue;
    grouped.push({ id: muscle.id, label: muscle.label, categories: matched });
  }
  const rest = source.categories.filter((item) => !placed.has(item.id));
  if (rest.length > 0)
    grouped.push({ id: "other", label: "其他", categories: rest });
  return grouped;
}

export function categoriesIn(
  source: CatalogSource,
  regionId: RegionId,
): readonly Category[] {
  return (
    catalogRegions(source).find((region) => region.id === regionId)
      ?.categories ?? []
  );
}

export function retreatCatalog(
  step: CatalogStep,
  source: CatalogSource,
): CatalogStep | null {
  switch (step.kind) {
    case "region":
      return null;
    case "category":
      return { kind: "region" };
    case "detail":
      return {
        kind: "category",
        regionId: regionIdForCategory(source, step.categoryId),
      };
    case "compose":
      return { kind: "detail", categoryId: step.categoryId };
    default: {
      const unreachable: never = step;
      return unreachable;
    }
  }
}
