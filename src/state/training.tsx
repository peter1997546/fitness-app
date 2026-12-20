import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { View } from "react-native";
import { programSource } from "../data/program";
import {
  addGym as addGymToState,
  moveInRank as moveInRankInState,
  removeGym as removeGymFromState,
  renameGym as renameGymInState,
  setCurrentGym as setCurrentGymInState,
  setMembership as setMembershipInState,
  type AddGymResult,
  type MoveInRankResult,
  type RemoveGymResult,
  type RenameGymResult,
  type SetCurrentGymResult,
  type SetMembershipResult,
} from "../domain/gym";
import type { ManualBoard } from "../domain/placement";
import {
  loadProgram,
  type BlockId,
  type CategoryId,
  type DayId,
  type GymId,
  type MovementId,
  type PhotoId,
  type PlanId,
  type Program,
  type VisitId,
} from "../domain/program";
import {
  addMovement as addMovementToState,
  addPhoto as addPhotoToState,
  adoptPlan as adoptPlanInState,
  chooseMovement as chooseMovementInState,
  editSet as editSetInState,
  loadPlan as loadPlanInState,
  markSavedVisits,
  storedVisits,
  movePhoto as movePhotoInState,
  openVisit as openVisitInState,
  removeMovement as removeMovementFromState,
  removePhoto as removePhotoFromState,
  removeSavedPlan as removeSavedPlanFromState,
  renameSavedPlan as renameSavedPlanInState,
  savePlan as savePlanInState,
  setDraft as setDraftInState,
  resetPeak as resetPeakInState,
  setMovementNote as setMovementNoteInState,
  type AddMovementResult,
  type AddPhotoResult,
  type AppState,
  type LoadPlanResult,
  type MovePhotoResult,
  type OpenVisitResult,
  type PlanBody,
  type RemoveMovementResult,
  type RemovePhotoResult,
  type RemoveSavedPlanResult,
  type RenameSavedPlanResult,
  type SavePlanResult,
  type SetMovementNoteResult,
} from "../domain/session";
import {
  planRpImport,
  rpImportCounts,
  type RpImportPlan,
  type RpManifest,
} from "../domain/rp-import";
import { toSnapshot } from "../domain/snapshot";
import { loadTraining, saveTraining } from "../storage/snapshot";
import { useTheme } from "../ui/theme";

const program = loadProgram(programSource);

type Training = {
  program: Program;
  state: AppState;
  clean: boolean;
  adoptPlan: (plan: PlanBody) => void;
  openVisit: (input: {
    dayId: DayId;
    today: string;
    now: string;
  }) => OpenVisitResult;
  chooseMovement: (input: {
    visitId: VisitId;
    blockId: BlockId;
    movementId: MovementId;
  }) => void;
  editSet: (input: {
    visitId: VisitId;
    blockId: BlockId;
    index: number;
    weight: string;
    reps: string;
  }) => void;
  resetPeak: (input: {
    movementId: MovementId;
    visitId: VisitId;
    blockId: BlockId;
  }) => void;
  addMovement: (input: {
    categoryId: CategoryId;
    name: string;
    gymId: GymId | null;
  }) => AddMovementResult;
  removeMovement: (input: { movementId: MovementId }) => RemoveMovementResult;
  addGym: (input: { name: string }) => AddGymResult;
  renameGym: (input: { gymId: GymId; name: string }) => RenameGymResult;
  removeGym: (input: { gymId: GymId }) => RemoveGymResult;
  setCurrentGym: (input: { gymId: GymId | null }) => SetCurrentGymResult;
  setMembership: (input: {
    movementId: MovementId;
    gymId: GymId;
    member: boolean;
  }) => SetMembershipResult;
  setMovementNote: (input: {
    movementId: MovementId;
    note: string;
  }) => SetMovementNoteResult;
  moveInRank: (input: {
    gymId: GymId;
    categoryId: CategoryId;
    movementId: MovementId;
    direction: "up" | "down";
  }) => MoveInRankResult;
  removePhoto: (input: {
    movementId: MovementId;
    photoId: PhotoId;
  }) => RemovePhotoResult;
  movePhoto: (input: {
    movementId: MovementId;
    photoId: PhotoId;
    direction: "up" | "down";
  }) => MovePhotoResult;
  preparePhoto: (input: { movementId: MovementId }) => AddPhotoResult;
  commitPhoto: (input: { movementId: MovementId; photoId: PhotoId }) => void;
  savePlan: (input: {
    name: string;
    overwrite: boolean;
    plan: PlanBody;
  }) => SavePlanResult;
  loadPlan: (input: { planId: PlanId; replace: boolean }) => LoadPlanResult;
  renameSavedPlan: (input: {
    planId: PlanId;
    name: string;
  }) => RenameSavedPlanResult;
  removeSavedPlan: (input: { planId: PlanId }) => RemoveSavedPlanResult;
  importRp: (manifest: RpManifest) => ImportedRp | null;
  setDraft: (draft: ManualBoard | null) => void;
  save: () => Promise<void>;
};

type ImportedRp = {
  readonly movementCount: number;
  readonly gymCount: number;
  readonly logCount: number;
  readonly photos: RpImportPlan["photos"];
  readonly skipped: RpImportPlan["skipped"];
  readonly gymsSkipped: RpImportPlan["gymsSkipped"];
};

const TrainingContext = createContext<Training | null>(null);

function snapshotText(state: AppState): string {
  return JSON.stringify(toSnapshot(state));
}

function withoutUnsavedVisits(saved: AppState, next: AppState): AppState {
  const visits = storedVisits(saved, next);
  if (
    visits.length === next.visits.length &&
    visits.every((visit, index) => visit === next.visits[index])
  ) {
    return next;
  }
  return { ...next, visits };
}

export function TrainingProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [savedText, setSavedText] = useState("");
  const stateRef = useRef<AppState | null>(null);
  const savedStateRef = useRef<AppState | null>(null);
  const savedRef = useRef("");
  const pendingRef = useRef<AppState | null>(null);
  const writeChain = useRef(Promise.resolve());
  const theme = useTheme();

  const commit = useCallback((next: AppState) => {
    if (next === stateRef.current) return;
    stateRef.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    let alive = true;
    void loadTraining().then((loaded) => {
      if (!alive) return;
      const text = snapshotText(loaded);
      stateRef.current = loaded;
      savedStateRef.current = loaded;
      savedRef.current = text;
      setSavedText(text);
      setState(loaded);
    });
    return () => {
      alive = false;
    };
  }, []);

  const writeDisk = useCallback((disk: AppState) => {
    const text = snapshotText(disk);
    pendingRef.current = disk;
    if (text === savedRef.current) return;
    writeChain.current = writeChain.current.then(async () => {
      if (pendingRef.current !== disk || text === savedRef.current) return;
      try {
        await saveTraining(disk);
      } catch {
        return;
      }
      if (pendingRef.current !== disk) return;
      savedRef.current = text;
      savedStateRef.current = disk;
      setSavedText(text);
    });
  }, []);

  const save = useCallback(() => {
    const current = stateRef.current;
    const saved = pendingRef.current ?? savedStateRef.current;
    if (!current || !saved) return Promise.resolve();
    const stamped = markSavedVisits(saved, current, new Date().toISOString());
    if (snapshotText(stamped) === savedRef.current) return Promise.resolve();
    commit(stamped);
    writeDisk(stamped);
    return Promise.resolve();
  }, [commit, writeDisk]);

  const commitSaved = useCallback(
    (next: AppState) => {
      commit(next);
      const baseline = pendingRef.current ?? savedStateRef.current;
      if (!baseline) return;
      writeDisk(withoutUnsavedVisits(baseline, next));
    },
    [commit, writeDisk],
  );

  const adoptPlan = useCallback(
    (plan: PlanBody) => {
      const current = stateRef.current;
      if (!current) return;
      commitSaved(adoptPlanInState(current, plan));
    },
    [commitSaved],
  );

  const openVisit = useCallback(
    (input: { dayId: DayId; today: string; now: string }): OpenVisitResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_day" };
      const result = openVisitInState(current, input);
      if (result.ok) commit(result.state);
      return result;
    },
    [commit],
  );

  const chooseMovement = useCallback(
    (input: { visitId: VisitId; blockId: BlockId; movementId: MovementId }) => {
      const current = stateRef.current;
      if (!current) return;
      commit(chooseMovementInState(program, current, input));
    },
    [commit],
  );

  const editSet = useCallback(
    (input: {
      visitId: VisitId;
      blockId: BlockId;
      index: number;
      weight: string;
      reps: string;
    }) => {
      const current = stateRef.current;
      if (!current) return;
      commit(editSetInState(current, input));
    },
    [commit],
  );

  const resetPeak = useCallback(
    (input: { movementId: MovementId; visitId: VisitId; blockId: BlockId }) => {
      const current = stateRef.current;
      if (!current) return;
      const now = new Date().toISOString();
      commit(resetPeakInState(current, { ...input, now }));
      const baseline = pendingRef.current ?? savedStateRef.current;
      if (!baseline) return;
      writeDisk(resetPeakInState(baseline, { ...input, now }));
    },
    [commit, writeDisk],
  );

  const addMovement = useCallback(
    (input: {
      categoryId: CategoryId;
      name: string;
      gymId: GymId | null;
    }): AddMovementResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_category" };
      const result = addMovementToState(program, current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const removeMovement = useCallback(
    (input: { movementId: MovementId }): RemoveMovementResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown" };
      const result = removeMovementFromState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const addGym = useCallback(
    (input: { name: string }): AddGymResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "empty_name" };
      const result = addGymToState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const renameGym = useCallback(
    (input: { gymId: GymId; name: string }): RenameGymResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_gym" };
      const result = renameGymInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const removeGym = useCallback(
    (input: { gymId: GymId }): RemoveGymResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_gym" };
      const result = removeGymFromState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const setCurrentGym = useCallback(
    (input: { gymId: GymId | null }): SetCurrentGymResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_gym" };
      const result = setCurrentGymInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const setMembership = useCallback(
    (input: {
      movementId: MovementId;
      gymId: GymId;
      member: boolean;
    }): SetMembershipResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_movement" };
      const result = setMembershipInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const setMovementNote = useCallback(
    (input: {
      movementId: MovementId;
      note: string;
    }): SetMovementNoteResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_movement" };
      const result = setMovementNoteInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const moveInRank = useCallback(
    (input: {
      gymId: GymId;
      categoryId: CategoryId;
      movementId: MovementId;
      direction: "up" | "down";
    }): MoveInRankResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_gym" };
      const result = moveInRankInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const preparePhoto = useCallback(
    (input: { movementId: MovementId }): AddPhotoResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_movement" };
      return addPhotoToState(current, input);
    },
    [],
  );

  const commitPhoto = useCallback(
    (input: { movementId: MovementId; photoId: PhotoId }) => {
      const current = stateRef.current;
      if (!current) return;
      const movement = current.movements.find(
        (item) => item.id === input.movementId,
      );
      if (!movement || movement.photoIds.includes(input.photoId)) return;
      commitSaved({
        ...current,
        movements: current.movements.map((item) =>
          item.id === movement.id
            ? { ...item, photoIds: [...item.photoIds, input.photoId] }
            : item,
        ),
      });
    },
    [commitSaved],
  );

  const removePhoto = useCallback(
    (input: {
      movementId: MovementId;
      photoId: PhotoId;
    }): RemovePhotoResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_movement" };
      const result = removePhotoFromState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const movePhoto = useCallback(
    (input: {
      movementId: MovementId;
      photoId: PhotoId;
      direction: "up" | "down";
    }): MovePhotoResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_movement" };
      const result = movePhotoInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const savePlan = useCallback(
    (input: {
      name: string;
      overwrite: boolean;
      plan: PlanBody;
    }): SavePlanResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "empty_name" };
      const result = savePlanInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const loadPlan = useCallback(
    (input: { planId: PlanId; replace: boolean }): LoadPlanResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_plan" };
      const result = loadPlanInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const renameSavedPlan = useCallback(
    (input: { planId: PlanId; name: string }): RenameSavedPlanResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_plan" };
      const result = renameSavedPlanInState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const removeSavedPlan = useCallback(
    (input: { planId: PlanId }): RemoveSavedPlanResult => {
      const current = stateRef.current;
      if (!current) return { ok: false, reason: "unknown_plan" };
      const result = removeSavedPlanFromState(current, input);
      if (result.ok) commitSaved(result.state);
      return result;
    },
    [commitSaved],
  );

  const importRp = useCallback(
    (manifest: RpManifest): ImportedRp | null => {
      const current = stateRef.current;
      if (!current) return null;
      const plan = planRpImport(program, current, manifest);
      const counts = rpImportCounts(current, plan.state);
      commitSaved(plan.state);
      return {
        movementCount: counts.movementCount,
        gymCount: counts.gymCount,
        logCount: counts.logCount,
        photos: plan.photos,
        skipped: plan.skipped,
        gymsSkipped: plan.gymsSkipped,
      };
    },
    [commitSaved],
  );

  const setDraft = useCallback(
    (draft: ManualBoard | null) => {
      const current = stateRef.current;
      if (!current) return;
      commitSaved(setDraftInState(current, draft));
    },
    [commitSaved],
  );

  if (!state)
    return <View style={{ flex: 1, backgroundColor: theme.color.canvas }} />;

  const value: Training = {
    program,
    state,
    clean: snapshotText(state) === savedText,
    adoptPlan,
    openVisit,
    chooseMovement,
    editSet,
    resetPeak,
    addMovement,
    removeMovement,
    addGym,
    renameGym,
    removeGym,
    setCurrentGym,
    setMembership,
    setMovementNote,
    moveInRank,
    removePhoto,
    movePhoto,
    preparePhoto,
    commitPhoto,
    savePlan,
    loadPlan,
    renameSavedPlan,
    removeSavedPlan,
    importRp,
    setDraft,
    save,
  };

  return (
    <TrainingContext.Provider value={value}>
      {children}
    </TrainingContext.Provider>
  );
}

export function useTraining(): Training {
  const value = useContext(TrainingContext);
  if (!value) throw new Error("training");
  return value;
}
