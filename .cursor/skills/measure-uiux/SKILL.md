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

`check:uiux` measures 18 dimensions. Each dimension has a formula, a value, and a unit. Compare the printed table to `scripts/uiux-baseline.json`. Put every dimension in the change summary: formula, value, baseline, and delta. Do not collapse the result to pass or fail. Do not invent a total score. Do not mark `taskOutcome` as pass.

The formulas are:

- `textContrast` and `nonTextContrast`: `(Lmax + 0.05) / (Lmin + 0.05)`
- `touchSize`: `min(width, height)`
- `dockClearance`: `viewportHeight - (y + height)`
- `occlusion`: count of control boxes that intersect the dock
- `typeScale`: `min(size[i] / size[i-1])`
- `spaceScale`: count of space tokens
- `density`: max visible controls on one screen
- `choiceLoad`: `log2(n)`
- `navDepth`: max route depth
- `taskSteps`: `KLM = 1.1P + 1.35M + 0.2K` beside the known step counts
- `backCost`: max 返回 presses to home
- `errorRecovery`, `emptyState`, `stateVisibility`, `consistency`, `a11yName`: the counts named in the report
- `taskOutcome`: completed / attempted, left unmeasured until a trial exists

If a dimension improves and the new table is the one to keep, rewrite the baseline:

```
node scripts/check-uiux.mjs --write-baseline
```

Journey proof stays in [verify-fitness-app](../verify-fitness-app/SKILL.md).
