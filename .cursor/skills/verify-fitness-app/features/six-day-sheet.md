# Load the six-day sheet

Load the six-day sheet fills the schedule editor with Push A through Leg B. The active plan stays until the review is adopted.

## Sub-features

- `sheet-open` opens the filled board from home.
- `sheet-keep` leaves that board in place after 返回 and after a reload, while home still has no active plan.
- `sheet-adopt` uses the board and shows the six catalog days.

## How to get to it (user POV)

- Choose `載入六日課表` on home.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- The profile has no active plan, so home shows `排課表` and `載入六日課表`.

- **Open the sheet.** Choose `載入六日課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid load-six-day`. The title is `自己排`. `推 A` and `胸 · 水平推` are visible. The first block shows `3 組`.
- **Leave without adopting.** Choose `返回`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back`. Home shows `排課表`. `調整課表` is absent.
- **Return to the board.** Choose `排課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "排課表"`. `胸 · 水平推` and `3 組` are visible.
- **Confirm the stored board.** Read the snapshot, then reload the open board. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs storage --expect "chest_horizontal"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser reload`. The URL stays on the editor and `胸 · 水平推` is still visible. Choose `返回`. Home shows `排課表`.
- **Adopt the sheet.** From the board, choose `下一步`, then `使用這份課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "下一步"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "使用這份課表"`. Home shows `調整課表`, `推 A`, `拉 A`, `腿 A`, `推 B`, `拉 B`, and `腿 B`.
- **Proof.** Capture home after adopt. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/six-day-sheet/home.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/six-day-sheet/home.png"`. Both show `推 A` and `調整課表`.

## Gotchas

- `載入六日課表` replaces the in-progress board with the sheet. It does not change the active plan.
- `返回` on that board leaves home because the sheet opens as an edit of a stored board, not as the day-count step.
- Reps on each block are the category default. `胸 · 水平推` starts at 6 and 10. Side delt is `側三角 · 孤立` at `5 組`. On `腿 A`, the second block is `臀 · 弓步` at `2 組`. Select `第3天` and the row is `manual-sets-glute_lunge`.
- A second press of `載入六日課表` on the board puts the sheet back, including after a set count was changed. Home stays mounted under `/manual`, so `load-six-day` matches twice in the DOM. Click the visible control.
- `manual-sets-glute_lunge` is the `2 組` text, not a field. Read it with `see`, not `value`.
