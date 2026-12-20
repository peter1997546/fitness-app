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

`check:uiux` opens the web client at 390×844 in light and dark, measures the dimension list in `scripts/uiux-dimensions.mjs`, and compares the result to `scripts/uiux-baseline.json`. It exits 1 when a hard gate fails or a dimension gets worse. It does not print a total score.

Hard gates:

- every required screen is measured
- every dock button stays at least 48px above the viewport bottom
- every visible control is at least 24px on each side

A dimension gets worse when a higher-is-better number drops, a lower-is-better number rises, or a screen adds failing text, undersized 44px controls, or dock occlusion.

If the change is meant to improve a dimension and the check passes, rewrite the baseline in the same change:

```
node scripts/check-uiux.mjs --write-baseline
```

Do not rewrite the baseline to hide a regression.

`taskOutcome` stays `unmeasured` until a timed user trial exists. Do not mark it pass.

Journey proof still uses `.cursor/skills/verify-fitness-app/SKILL.md`.
