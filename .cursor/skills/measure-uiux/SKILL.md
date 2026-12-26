---
name: measure-uiux
description: "Measure fitness-app UI layout and UX flow with the 18 formula dimensions after a UI edit or a UI/UX change request. The user does not run this check."
---

# Measure UI UX

The user does not run this check. After a UI edit, run it yourself.

```
npm run check:ui
npm run check:uiux
```

`check:uiux` measures 18 dimensions. Each dimension has a formula, a value, and a unit. Compare the printed table to `scripts/uiux-baseline.json`. Put every dimension in the change summary: formula, value, baseline, and delta. Do not invent a total score. `taskOutcome` is completed / attempted from the 7 verify-fitness-app features. 7/7 is 1.

The web client renders CJK copy with `Droid Sans Fallback`. Measurement fails if that font is missing. GitHub `ubuntu-latest` does not ship it, so the `client` job installs `fonts-droid-fallback` first. Without that font, Chrome draws `返回` with Liberation Sans and `touchSize` becomes 24.703125 instead of 33.203125.

`scripts/uiux-gates.json` holds two limits for every measured dimension. The repo bound is the floor or ceiling the tree cannot cross. `maxDrop` is how far one change may worsen that dimension against `scripts/uiux-baseline.json`. `taskOutcome` uses a floor of 1 and a `maxDrop` of 0.

The formulas are:

- `textContrast` and `nonTextContrast`: `(Lmax + 0.05) / (Lmin + 0.05)`
- `touchSize`: `min(width, height)`
- `dockClearance`: `viewportHeight - (y + height)`
- `occlusion`: count of control boxes that intersect the dock
- `typeScale`: `min(size[i] / size[i-1])`. A larger smallest step is better.
- `spaceScale`: count of space tokens
- `density`: max visible controls on one screen
- `choiceLoad`: `log2(n)`
- `navDepth`: max route depth
- `taskSteps`: `KLM = 1.1P + 1.35M + 0.2K` beside the known step counts
- `backCost`: max 返回 presses to home
- `errorRecovery`, `emptyState`, `stateVisibility`, `consistency`, `a11yName`: the counts named in the report
- `taskOutcome`: completed / attempted from the 7 verify-fitness-app features. `check:uiux` reads `/tmp/fitness-verify-map-outcome.json` from `npm run check:verify-map`, and runs that map when the file is missing or stale

If a dimension improves and the new table is the one to keep, rewrite the baseline:

```
node scripts/check-uiux.mjs --write-baseline
```

Journey proof stays in [verify-fitness-app](../verify-fitness-app/SKILL.md).
