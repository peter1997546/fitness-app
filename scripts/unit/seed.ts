import AsyncStorage from "@react-native-async-storage/async-storage";
import { programSource } from "../../src/data/program";
import { addGym, setCurrentGym, setMembership } from "../../src/domain/gym";
import { placedWeek } from "../../src/domain/placed-week";
import {
  isCategoryId,
  loadProgram,
  type CategoryId,
  type DayCount,
  type DayId,
  type GymId,
  type MovementId,
} from "../../src/domain/program";
import {
  addMovement,
  addPhoto,
  adoptPlan,
  chooseMovement,
  editSet,
  initialState,
  markSavedVisits,
  openVisit,
  savePlan,
  type AppState,
} from "../../src/domain/session";
import { toSnapshot } from "../../src/domain/snapshot";

export const program = loadProgram(programSource);
export const SNAPSHOT_KEY = "fitness-app.snapshot.v1";

export function categoryNamed(id: string): CategoryId {
  if (!isCategoryId(id)) throw new Error(id);
  return id;
}

export function planFor(
  dayCount: DayCount,
  categoryId: CategoryId = categoryNamed("lat_vertical"),
) {
  return { week: placedWeek(program, dayCount, { categoryId }) };
}

export async function seedState(state: AppState) {
  await AsyncStorage.setItem(SNAPSHOT_KEY, JSON.stringify(toSnapshot(state)));
}

export function withPlan(dayCount: DayCount = 4): AppState {
  return adoptPlan(initialState(program), planFor(dayCount));
}

export function withSavedPlan(name = "甲", dayCount: DayCount = 4): AppState {
  const saved = savePlan(initialState(program), {
    name,
    overwrite: false,
    plan: planFor(dayCount),
  });
  if (!saved.ok) throw new Error(saved.reason);
  return saved.state;
}

export function withGymMovement(
  gymName = "北館",
  movementName = "高位下拉",
  memberMovementId?: MovementId,
  currentGymId?: GymId,
): AppState {
  const gym = addGym(initialState(program), { name: gymName });
  if (!gym.ok) throw new Error(gym.reason);
  const movement = addMovement(program, gym.state, {
    categoryId: categoryNamed("lat_vertical"),
    name: movementName,
    gymId: gym.gymId,
  });
  if (!movement.ok) throw new Error(movement.reason);
  const member = setMembership(movement.state, {
    movementId: memberMovementId ?? movement.movementId,
    gymId: gym.gymId,
    member: true,
  });
  if (!member.ok) throw new Error(member.reason);
  const current = setCurrentGym(member.state, {
    gymId: currentGymId ?? gym.gymId,
  });
  if (!current.ok) throw new Error(current.reason);
  return adoptPlan(current.state, planFor(4));
}

export function withRankedGym(
  base: AppState = withGymMovement(),
  secondName = "窄握下拉",
): AppState {
  const gym = base.gyms[0];
  if (!gym) throw new Error("gym");
  const second = addMovement(program, base, {
    categoryId: categoryNamed("lat_vertical"),
    name: secondName,
    gymId: gym.id,
  });
  if (!second.ok) throw new Error(second.reason);
  return second.state;
}

export function withPhoto(
  base: AppState = withGymMovement(),
  movementName = "高位下拉",
  photoMovementId?: MovementId,
  secondPhotoMovementId?: MovementId,
): AppState {
  const movement = base.movements.find(
    (item) => item.name === movementName && item.gymIds.length > 0,
  );
  if (!movement) throw new Error("movement");
  const first = addPhoto(base, {
    movementId: photoMovementId ?? movement.id,
  });
  if (!first.ok) throw new Error(first.reason);
  const second = addPhoto(first.state, {
    movementId: secondPhotoMovementId ?? photoMovementId ?? movement.id,
  });
  if (!second.ok) throw new Error(second.reason);
  return second.state;
}

export function withLoggedSet(
  planned: AppState = withGymMovement(),
  dayId?: DayId,
): AppState {
  const day = planned.plan?.week.days[0];
  const block = day?.blocks[0];
  const movement = planned.movements.find(
    (item) => item.name === "高位下拉" && item.gymIds.length > 0,
  );
  if (!day || !block || !movement) throw new Error("seed");
  const opened = openVisit(planned, {
    dayId: dayId ?? day.id,
    today: "2026-12-04",
    now: "2026-12-04T08:00:00.000Z",
  });
  if (!opened.ok) throw new Error(opened.reason);
  const chosen = chooseMovement(program, opened.state, {
    visitId: opened.visitId,
    blockId: block.id,
    movementId: movement.id,
  });
  const edited = editSet(chosen, {
    visitId: opened.visitId,
    blockId: block.id,
    index: 0,
    weight: "40",
    reps: "8",
  });
  return markSavedVisits(planned, edited, "2026-12-04T08:05:00.000Z");
}
