---
name: measure-uiux
description: Use when a UI/UX change or improvement is requested, or when comparing UI before and after.
---

# Measure UI/UX

Measure the 18 dimensions, change the UI, measure again, and compare. Do not invent a total score. Do not mark an unmeasured dimension as pass.

Journey proof stays in [verify-fitness-app](../verify-fitness-app/SKILL.md).

## Commands

From the repository root. If Playwright is missing:

```
npm install --prefix .cursor/skills/verify-fitness-app/scripts
```

Baseline, before the change:

```
node scripts/measure-uiux.mjs measure --out /tmp/uiux-before.json
```

After the change:

```
node scripts/measure-uiux.mjs measure --out /tmp/uiux-after.json
node scripts/measure-uiux.mjs compare --before /tmp/uiux-before.json --after /tmp/uiux-after.json
```

`npm run measure:uiux` writes `/tmp/uiux-report.json`. `npm run test:uiux` runs the unit tests.

## Steps

1. Measure the baseline.
2. Name the dimensions the request is about.
3. Make the change.
4. Measure again.
5. Compare the two reports.
6. Report each dimension delta: better, worse, same, or incomparable.

`measure` exits 0 after a complete report even when some dimensions fail. It is not a merge gate.
