import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { programSource } from "../data/program";
import {
  loadProgram,
  type CategoryId,
  type DayId,
  type MovementId,
  type Program,
  type SlotId,
  type VisitId,
  type WeekId,
} from "../domain/program";
import {
  addMovement as addMovementToState,
  chooseMovement as chooseMovementInState,
  editSet as editSetInState,
  openVisit as openVisitInState,
  removeMovement as removeMovementFromState,
  setWeek as setWeekInState,
  type AddMovementResult,
  type AppState,
  type OpenVisitResult,
  type RemoveMovementResult,
} from "../domain/session";
import { toSnapshot } from "../domain/snapshot";
import { loadTraining, saveTraining } from "../storage/snapshot";
import { theme } from "../ui/theme";

const program = loadProgram(programSource);

type Training = {
  program: Program;
  state: AppState;
  clean: boolean;
  setWeek: (weekId: WeekId) => void;
  openVisit: (input: { dayId: DayId; today: string; now: string }) => OpenVisitResult;
  chooseMovement: (input: { visitId: VisitId; slotId: SlotId; movementId: MovementId }) => void;
  editSet: (input: { visitId: VisitId; slotId: SlotId; index: number; weight: string; reps: string }) => void;
  addMovement: (input: { categoryId: CategoryId; name: string }) => AddMovementResult;
  removeMovement: (input: { movementId: MovementId }) => RemoveMovementResult;
  save: () => Promise<void>;
};

const TrainingContext = createContext<Training | null>(null);

function snapshotText(state: AppState): string {
  return JSON.stringify(toSnapshot(state));
}

export function TrainingProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [savedText, setSavedText] = useState("");
  const stateRef = useRef<AppState | null>(null);
  const savedRef = useRef("");

  const commit = useCallback((next: AppState) => {
    if (next === stateRef.current) return;
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    let alive = true;
    loadTraining().then((loaded) => {
      if (!alive) return;
      const text = snapshotText(loaded);
      stateRef.current = loaded;
      savedRef.current = text;
      setSavedText(text);
      setState(loaded);
    });
    return () => {
      alive = false;
    };
  }, []);

  const setWeek = useCallback(
    (weekId: WeekId) => {
      const current = stateRef.current;
      if (!current) return;
      commit(setWeekInState(current, weekId));
    },
    [commit],
  );

  const openVisit = useCallback(
    (input: { dayId: DayId; today: string; now: string }): OpenVisitResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_day" };
      const result = openVisitInState(program, current, { ...input, weekId: current.weekId });
      if (result.ok) commit(result.state);
      return result;
    },
    [commit],
  );

  const chooseMovement = useCallback(
    (input: { visitId: VisitId; slotId: SlotId; movementId: MovementId }) => {
      const current = stateRef.current;
      if (!current) return;
      commit(chooseMovementInState(program, current, input));
    },
    [commit],
  );

  const editSet = useCallback(
    (input: { visitId: VisitId; slotId: SlotId; index: number; weight: string; reps: string }) => {
      const current = stateRef.current;
      if (!current) return;
      commit(editSetInState(current, input));
    },
    [commit],
  );

  const addMovement = useCallback(
    (input: { categoryId: CategoryId; name: string }): AddMovementResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_category" };
      const result = addMovementToState(program, current, input);
      if (result.ok) commit(result.state);
      return result;
    },
    [commit],
  );

  const removeMovement = useCallback(
    (input: { movementId: MovementId }): RemoveMovementResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown" };
      const result = removeMovementFromState(current, input);
      if (result.ok) commit(result.state);
      return result;
    },
    [commit],
  );

  const save = useCallback(async () => {
    const current = stateRef.current;
    if (!current) return;
    const text = snapshotText(current);
    if (text === savedRef.current) return;
    await saveTraining(current);
    if (!stateRef.current || snapshotText(stateRef.current) !== text) return;
    savedRef.current = text;
    setSavedText(text);
  }, []);

  if (!state) return <View style={styles.blank} />;

  const value: Training = {
    program,
    state,
    clean: snapshotText(state) === savedText,
    setWeek,
    openVisit,
    chooseMovement,
    editSet,
    addMovement,
    removeMovement,
    save,
  };

  return <TrainingContext.Provider value={value}>{children}</TrainingContext.Provider>;
}

export function useTraining(): Training {
  const value = useContext(TrainingContext);
  if (!value) throw new Error("training");
  return value;
}

const styles = StyleSheet.create({
  blank: {
    flex: 1,
    backgroundColor: theme.background,
  },
});
