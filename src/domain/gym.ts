import {
  cleanName,
  isGymId,
  nextCountedId,
  type CategoryId,
  type GymId,
  type MovementId,
} from "./program";
import type { AppState, CategoryRank, Gym, Movement } from "./session";

export type AddGymResult =
  | { readonly ok: true; readonly state: AppState; readonly gymId: GymId }
  | { readonly ok: false; readonly reason: "empty_name" };

export type RenameGymResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_gym" | "empty_name" };

export type RemoveGymResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_gym" };

export type SetCurrentGymResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_gym" };

export type SetMembershipResult =
  | { readonly ok: true; readonly state: AppState }
  | { readonly ok: false; readonly reason: "unknown_movement" | "unknown_gym" };

export type MoveInRankResult =
  | { readonly ok: true; readonly state: AppState }
  | {
      readonly ok: false;
      readonly reason:
        | "unknown_gym"
        | "unknown_movement"
        | "not_member"
        | "not_in_category"
        | "at_edge";
    };

export function addGym(state: AppState, input: { name: string }): AddGymResult {
  const cleaned = cleanName(input.name);
  if (!cleaned.ok) return { ok: false, reason: cleaned.reason };
  const gym: Gym = { id: nextGymId(state), name: cleaned.name };
  return {
    ok: true,
    state: { ...state, gyms: [...state.gyms, gym] },
    gymId: gym.id,
  };
}

export function renameGym(
  state: AppState,
  input: { gymId: GymId; name: string },
): RenameGymResult {
  const gym = state.gyms.find((item) => item.id === input.gymId);
  if (!gym) return { ok: false, reason: "unknown_gym" };
  const cleaned = cleanName(input.name);
  if (!cleaned.ok) return { ok: false, reason: cleaned.reason };
  if (gym.name === cleaned.name) return { ok: true, state };
  return {
    ok: true,
    state: {
      ...state,
      gyms: state.gyms.map((item) =>
        item.id === gym.id ? { ...item, name: cleaned.name } : item,
      ),
    },
  };
}

export function removeGym(
  state: AppState,
  input: { gymId: GymId },
): RemoveGymResult {
  if (!state.gyms.some((item) => item.id === input.gymId))
    return { ok: false, reason: "unknown_gym" };
  const membershipChanged = state.movements.some((item) =>
    item.gymIds.includes(input.gymId),
  );
  const movements = membershipChanged
    ? state.movements.map((item) => {
        if (!item.gymIds.includes(input.gymId)) return item;
        return {
          ...item,
          gymIds: item.gymIds.filter((id) => id !== input.gymId),
        };
      })
    : state.movements;
  return {
    ok: true,
    state: {
      ...state,
      gyms: state.gyms.filter((item) => item.id !== input.gymId),
      movements: membershipChanged ? movements : state.movements,
      ranks: state.ranks.filter((item) => item.gymId !== input.gymId),
      currentGymId:
        state.currentGymId === input.gymId ? null : state.currentGymId,
    },
  };
}

export function setCurrentGym(
  state: AppState,
  input: { gymId: GymId | null },
): SetCurrentGymResult {
  if (input.gymId === null) {
    if (state.currentGymId === null) return { ok: true, state };
    return { ok: true, state: { ...state, currentGymId: null } };
  }
  if (!state.gyms.some((item) => item.id === input.gymId))
    return { ok: false, reason: "unknown_gym" };
  if (state.currentGymId === input.gymId) return { ok: true, state };
  return { ok: true, state: { ...state, currentGymId: input.gymId } };
}

export function setMembership(
  state: AppState,
  input: { movementId: MovementId; gymId: GymId; member: boolean },
): SetMembershipResult {
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return { ok: false, reason: "unknown_movement" };
  if (!state.gyms.some((item) => item.id === input.gymId))
    return { ok: false, reason: "unknown_gym" };
  if (movement.gymIds.includes(input.gymId) === input.member)
    return { ok: true, state };
  const gymIds = input.member
    ? [...movement.gymIds, input.gymId]
    : movement.gymIds.filter((id) => id !== input.gymId);
  const ranks = input.member
    ? ranksAfterJoin(state.ranks, {
        gymId: input.gymId,
        categoryId: movement.categoryId,
        movementId: movement.id,
      })
    : ranksAfterLeave(state.ranks, {
        gymId: input.gymId,
        movementId: movement.id,
      });
  return {
    ok: true,
    state: {
      ...state,
      movements: state.movements.map((item) =>
        item.id === movement.id ? { ...item, gymIds } : item,
      ),
      ranks,
    },
  };
}

function rankMoveBlock(
  state: AppState,
  input: {
    gymId: GymId;
    categoryId: CategoryId;
    movementId: MovementId;
  },
): MoveInRankResult | null {
  if (!state.gyms.some((item) => item.id === input.gymId)) {
    return { ok: false, reason: "unknown_gym" };
  }
  const movement = state.movements.find((item) => item.id === input.movementId);
  if (!movement) return { ok: false, reason: "unknown_movement" };
  if (movement.categoryId !== input.categoryId) {
    return { ok: false, reason: "not_in_category" };
  }
  if (!movement.gymIds.includes(input.gymId)) {
    return { ok: false, reason: "not_member" };
  }
  return null;
}

function rankOrder(
  state: AppState,
  gymId: GymId,
  categoryId: CategoryId,
  existing: CategoryRank | undefined,
): readonly MovementId[] {
  if (existing) return existing.movementIds;
  return membersOf(state, gymId, categoryId)
    .slice()
    .sort(compareMovements)
    .map((item) => item.id);
}

function swappedIds(
  order: readonly MovementId[],
  index: number,
  nextIndex: number,
): MovementId[] | null {
  const movementIds = order.slice();
  const current = movementIds[index];
  const neighbor = movementIds[nextIndex];
  if (current === undefined || neighbor === undefined) return null;
  movementIds[index] = neighbor;
  movementIds[nextIndex] = current;
  return movementIds;
}

export function moveInRank(
  state: AppState,
  input: {
    gymId: GymId;
    categoryId: CategoryId;
    movementId: MovementId;
    direction: "up" | "down";
  },
): MoveInRankResult {
  const blocked = rankMoveBlock(state, input);
  if (blocked) return blocked;
  const existing = state.ranks.find(
    (item) =>
      item.gymId === input.gymId && item.categoryId === input.categoryId,
  );
  const order = rankOrder(state, input.gymId, input.categoryId, existing);
  const index = order.indexOf(input.movementId);
  if (index < 0) return { ok: false, reason: "not_member" };
  const nextIndex = input.direction === "up" ? index - 1 : index + 1;
  if (nextIndex < 0 || nextIndex >= order.length) {
    return { ok: false, reason: "at_edge" };
  }
  const movementIds = swappedIds(order, index, nextIndex);
  if (!movementIds) return { ok: false, reason: "not_member" };
  const rank: CategoryRank = {
    gymId: input.gymId,
    categoryId: input.categoryId,
    movementIds,
  };
  const ranks = existing
    ? state.ranks.map((item) => (item === existing ? rank : item))
    : [...state.ranks, rank];
  return { ok: true, state: { ...state, ranks } };
}

export function movementsForLog(
  state: AppState,
  input: {
    readonly categoryId: CategoryId;
    readonly gymId: GymId | null;
    readonly lastUsedId: MovementId | null;
  },
): readonly Movement[] {
  const inCategory = state.movements.filter(
    (item) => item.categoryId === input.categoryId,
  );
  if (input.gymId === null) {
    if (!input.lastUsedId) return inCategory;
    const last = inCategory.find((item) => item.id === input.lastUsedId);
    if (!last) return inCategory;
    return [last, ...inCategory.filter((item) => item.id !== last.id)];
  }
  const gymId = input.gymId;
  const members = inCategory.filter((item) => item.gymIds.includes(gymId));
  const rank = state.ranks.find(
    (item) => item.gymId === gymId && item.categoryId === input.categoryId,
  );
  if (!rank) return members.slice().sort(compareMovements);
  const byId = new Map(members.map((item) => [item.id, item]));
  const ordered: Movement[] = [];
  for (const id of rank.movementIds) {
    const found = byId.get(id);
    if (found) ordered.push(found);
  }
  return ordered;
}

export function compareMovements(
  left: { name: string; id: string },
  right: { name: string; id: string },
): number {
  const byName = left.name.localeCompare(right.name, "zh-Hant");
  if (byName !== 0) return byName;
  if (left.id < right.id) return -1;
  if (left.id > right.id) return 1;
  return 0;
}

export function ranksAfterJoin(
  ranks: readonly CategoryRank[],
  input: { gymId: GymId; categoryId: CategoryId; movementId: MovementId },
): readonly CategoryRank[] {
  const rank = ranks.find(
    (item) =>
      item.gymId === input.gymId && item.categoryId === input.categoryId,
  );
  if (!rank || rank.movementIds.includes(input.movementId)) return ranks;
  return ranks.map((item) =>
    item === rank
      ? { ...item, movementIds: [...item.movementIds, input.movementId] }
      : item,
  );
}

export function ranksDroppingMovement(
  ranks: readonly CategoryRank[],
  movementId: MovementId,
): readonly CategoryRank[] {
  if (!ranks.some((rank) => rank.movementIds.includes(movementId)))
    return ranks;
  return ranks.flatMap((rank) => {
    if (!rank.movementIds.includes(movementId)) return [rank];
    const movementIds = rank.movementIds.filter((id) => id !== movementId);
    if (movementIds.length === 0) return [];
    return [{ ...rank, movementIds }];
  });
}

function ranksAfterLeave(
  ranks: readonly CategoryRank[],
  input: { gymId: GymId; movementId: MovementId },
): readonly CategoryRank[] {
  if (
    !ranks.some(
      (rank) =>
        rank.gymId === input.gymId &&
        rank.movementIds.includes(input.movementId),
    )
  ) {
    return ranks;
  }
  return ranks.flatMap((rank) => {
    if (
      rank.gymId !== input.gymId ||
      !rank.movementIds.includes(input.movementId)
    )
      return [rank];
    const movementIds = rank.movementIds.filter(
      (id) => id !== input.movementId,
    );
    if (movementIds.length === 0) return [];
    return [{ ...rank, movementIds }];
  });
}

function membersOf(
  state: AppState,
  gymId: GymId,
  categoryId: CategoryId,
): readonly Movement[] {
  return state.movements.filter(
    (item) => item.categoryId === categoryId && item.gymIds.includes(gymId),
  );
}

function nextGymId(state: AppState): GymId {
  const ids: string[] = [];
  for (const gym of state.gyms) ids.push(gym.id);
  for (const movement of state.movements) {
    for (const id of movement.gymIds) ids.push(id);
  }
  for (const rank of state.ranks) ids.push(rank.gymId);
  return nextCountedId("gym", ids, isGymId);
}
