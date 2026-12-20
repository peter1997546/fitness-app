import AsyncStorage from "@react-native-async-storage/async-storage";
import { programSource } from "../data/program";
import { loadProgram } from "../domain/program";
import { initialState, type AppState } from "../domain/session";
import { parseSnapshot, toSnapshot } from "../domain/snapshot";

const KEY = "fitness-app.snapshot.v1";
const program = loadProgram(programSource);

export async function loadTraining(): Promise<AppState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw === null) return initialState(program);
    const parsed: unknown = JSON.parse(raw);
    return parseSnapshot(parsed, program);
  } catch {
    return initialState(program);
  }
}

export async function saveTraining(state: AppState): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(toSnapshot(state)));
}
