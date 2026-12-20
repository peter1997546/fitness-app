---
name: measure-uiux
description: "Run the fitness-app UI/UX check after a UI edit or a UI/UX change request. Use when changing screens, tokens, layout, navigation, or copy. The user does not run this check."
---

# Measure UI UX

The user does not run this check. After a UI edit, run it yourself.

```
npm run check:ui
npm run check:uiux
```

`check:uiux` measures the 18 dimensions and compares them to `scripts/uiux-baseline.json`. It exits 1 when a hard gate fails or a dimension gets worse. It does not print a total score. Do not mark `taskOutcome` as pass.

Hard gates:

- every required screen is measured
- every dock button stays at least 48px above the viewport bottom
- every visible control is at least 24px on each side

If the change is meant to improve a dimension and the check passes, rewrite the baseline in the same change:

```
node scripts/check-uiux.mjs --write-baseline
```

Do not rewrite the baseline to hide a regression.

Journey proof stays in [verify-fitness-app](../verify-fitness-app/SKILL.md).
