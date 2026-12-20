import assert from "node:assert/strict";
import { test } from "node:test";
import { resetAsyncStorage } from "../../scripts/unit/mocks/async-storage.mjs";
import { programSource } from "../data/program";
import { loadProgram } from "../domain/program";
import { initialState } from "../domain/session";
import { toSnapshot } from "../domain/snapshot";
import { loadTraining, saveTraining } from "./snapshot";
import AsyncStorage from "@react-native-async-storage/async-storage";

const program = loadProgram(programSource);

void test("loadTraining returns the initial state when the store is empty", async () => {
  resetAsyncStorage();
  const loaded = await loadTraining();
  assert.equal(loaded.plan, null);
  assert.equal(loaded.movements.length, initialState(program).movements.length);
});

void test("saveTraining round-trips a snapshot and a bad file falls back", async () => {
  resetAsyncStorage();
  const state = initialState(program);
  await saveTraining(state);
  const loaded = await loadTraining();
  assert.deepEqual(toSnapshot(loaded), toSnapshot(state));
  await AsyncStorage.setItem("fitness-app.snapshot.v1", "{");
  const repaired = await loadTraining();
  assert.equal(repaired.plan, null);
});

void test("loadTraining falls back when AsyncStorage throws", async () => {
  resetAsyncStorage();
  globalThis.__asyncStorageFail = "get";
  const loaded = await loadTraining();
  assert.equal(loaded.plan, null);
  globalThis.__asyncStorageFail = null;
});
