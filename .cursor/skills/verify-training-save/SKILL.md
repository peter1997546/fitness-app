---
name: verify-training-save
description: "Check that TrainingProvider does not write an unsaved visit to AsyncStorage. Use when changing src/state/training.tsx, src/storage/snapshot.ts, markSavedVisits, withoutUnsavedVisits, writeDisk, save, commit, or commitSaved."
---

# Verify training save

`openVisit`, `chooseMovement`, and `editSet` stay in memory. `save` is what seals those visit slots and may store them. `commitSaved` (the path `adoptPlan`, `addGym`, and the other saved mutations use) may store everything else, but it stores the last sealed visit slots, not the draft. A break writes a workout the user never saved, or drops a workout they did save when the write chain goes idle.

## Covered code

| Code | What the check executes |
| --- | --- |
| `src/state/training.tsx` `TrainingProvider` | `commit`, `writeDisk`, `save`, `commitSaved`, `withoutUnsavedVisits`, `snapshotText` |
| `src/state/training.tsx` callbacks | `adoptPlan`, `openVisit`, `chooseMovement`, `editSet`, `addGym` |
| `src/domain/session.ts` | `adoptPlan`, `openVisit`, `chooseMovement`, `editSet`, `markSavedVisits` |
| `src/domain/gym.ts` | `addGym` |
| `src/storage/snapshot.ts` | `loadTraining`, `saveTraining` |
| `src/domain/snapshot.ts` | `toSnapshot`, the bytes `writeDisk` compares and stores |

Sync commit: `d44ab1d6e1716b237efb3c2101114884642eb2d8c4c9ae16f305911de8701f4f`

That commit is the product code this checker was last confirmed to describe. Move it forward only after you have read the diff of the covered files, updated this checker so it still describes that code, and rerun the command. A pass by itself is not that confirmation. Verification-only files do not count as covered code.

## Run

From the repo root, after `npm ci` if `node_modules` is missing. Requires Node 22 with `module.registerHooks` (the image used here is 22.23):

```sh
npm run verify:training-save
```

Exit 0 prints `pass`, the state count, and the depth. Exit 1 is a broken seal: the message is the property that failed and a numbered trace in the names above. Exit 2 means the checker lost track of the code. The run is a few seconds.

This is not a TLA+ model. Do not look for a `.tla` file or draw it with `/statechart`. No verifier is wired to this TypeScript. A separate model of the write chain would stay green when `withoutUnsavedVisits` changes, so the checker loads the real `TrainingProvider` and explores orders of its real callbacks. React and AsyncStorage are replaced only at the edges the screen already has: the hook host, and a `saveTraining` promise the checker settles. `react-native` is not loaded.

## Bounds

The search starts from `loadTraining` of an empty store, then one settled `adoptPlan` of the example 4-day plan (`lats` and `side_delts` priority, `calves` maintained). After that it explores every order, up to 8 steps, of:

- `openVisit` for 上肢 A on `2026-12-04`, once
- `chooseMovement` of 高位下拉 on `vertical_pull`, once, while that slot is empty
- `editSet` on that slot's index 0 to `40`×`8`, once
- `editSet` on that slot's index 0 to `60`×`5`, once, and only after the `40` edit and a `save`
- `addGym` named `北館`, once
- `save` while the screen is dirty or a write is in flight, at most twice
- `save` once while memory already matches the sealed snapshot
- the in-flight `saveTraining` resolving, at most three times, or rejecting, once

`save` reads `new Date()`. The checker freezes that clock at `2026-12-04T08:00:00.000Z`, so two sealed snapshots that differ only by a wall-clock `updatedAt` are not distinguished. The seal compared here is visit id plus slot rows, not `updatedAt`.

Two traces that reach the same memory, disk, refs, and write queue are not expanded twice. A trace that reaches that state with more steps left is still expanded. `pruned` in the output is that skip count.

## Read a result

Exit 0: within this bound, every `saveTraining` payload's visit slots are the sealed ones, a `commit`-only callback does not touch `pendingRef` or the disk, and once the write chain is idle the disk still has the sealed slots unless a `saveTraining` rejected after that seal changed.

Exit 1: replay the numbered steps against `TrainingProvider`. If each step can happen, it is a bug in the product code. Say it that way. Do not weaken the seal, delete a step, or shrink the bound to turn the run green.

Exit 2: the usual causes are a hook inserted before the refs in `TrainingProvider`, or `writeDisk`'s `pendingRef` / `writeChain` / `await saveTraining` shape no longer matching the simulator in `scripts/check.ts`. The refs the checker reads are hook indexes 2 `stateRef`, 3 `savedStateRef`, 4 `savedRef`, 5 `pendingRef`, and 6 `writeChain` (the fifth `useRef`, the one whose assignment means `writeDisk` enqueued). Fix the checker from the current functions. A diverged write chain is not, by itself, a product bug; replay it before you call it one.

## Update the checker

Change `scripts/check.ts` when a covered edit does any of these:

- a `commit` callback starts calling `writeDisk`, or a `commitSaved` callback stops using `withoutUnsavedVisits`
- `writeDisk` gains or loses an `await`, or the `pendingRef !== disk` check moves
- a new callback writes visit slots without going through `commit`, `commitSaved`, or `save`
- the hook order before `writeChain` changes

Write that update from the functions, then rerun. Set the sync commit above to the commit you checked, and only then.

For drift that landed without this skill, use `/maintain-formal-verification-skill`.

## Show that it can fail

`withoutUnsavedVisits` is the guard. As the first line of that function, `return next`, then run the command. Exit 1. The trace is `openVisit`, `chooseMovement`, `editSet` to 40×8, then `addGym`, and the payload contains `visit_1` while the seal is `[]`. Put the function back. The command exits 0 again. Do not keep the `return next`.

## Not covered

- actions before `loadTraining` resolves (children are not mounted until then)
- `savePlan`, photos, ranks, renaming, or removing a gym, except that those saved mutations call the same `commitSaved` this alphabet already runs
- a second day, a second gym, a third `save`, or a crash while `setItem` is in flight
- visit ordering by `updatedAt` (`peakBefore`, `winningPeak`)
- `parseSnapshot` repairing a stored file
