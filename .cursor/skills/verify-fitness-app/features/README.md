# fitness-app verification map

This directory is the maintained source for verifying the user-facing behavior of fitness-app. Read this index, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch the web client with `fitness-verify.mjs launch` and a new `FITNESS_VERIFY_HOME` under `/tmp`.
- Set `FITNESS_VERIFY_PORT` to a free port. Do not attach to an Expo server this run did not start.
- Leave the Chrome profile empty. The app then shows `排課表`, `載入六日課表`, `動作庫`, `健身房`, `已存課表`, and `讀入 RP 備份`, with seeded movements and no gyms.
- Run `fitness-verify.mjs doctor` and require `ok=true`, the expected URL, and `appReady=true`.
- Never drive a profile or a port that was not started by this verification run.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer `data-testid`, accessible names, and placeholders over coordinates.
- Treat every command as literal. Keep quoted names and flags unchanged.
- Run browser and storage actions through `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs`.
- `browser open` returns to home and drops an unsaved in-memory log. Saved snapshots remain.
- `返回` (`screen-back`) steps backward inside a wizard before it leaves the route.
- Restore a later recipe by launching a new home. Do not delete proof files during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof includes an ARIA snapshot and a screenshot under `$FITNESS_VERIFY_EVIDENCE/<feature>/`.
- Mutation proof includes `storage` output and, after `browser reload`, the same values on screen.
- Record the feature id and the entry point used with every artifact.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with fitness-verify` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

## Features

- [Place categories on days](./manual-schedule.md) covers choosing a day count, placing a category, adopting, and removing that category.
- [Log a set](./log-set.md) covers opening a day, choosing a seeded movement, saving weight and reps, and reloading.
- [Movement library](./movement-library.md) covers region and category browsing, adding a movement, and removal.
- [Gyms](./gyms.md) covers adding a gym, choosing it, renaming it, and deleting it.
- [Saved plans](./saved-plans.md) covers the library list, rename, delete, and replacing an unsaved active plan.
- [Six-day sheet](./six-day-sheet.md) covers loading the bundled six-day board without replacing the active plan until it is adopted.
- [RP backup import](./rp-import.md) covers opening `讀入 RP 備份`, choosing the fixture zip, and seeing the imported movement.
