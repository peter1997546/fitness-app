# Place categories on days

Place categories on days lets a person choose how many days they train and put movement categories on those days, then use that plan now or store it under a name. Exercises stay a choice at the gym.

## Sub-features

- `manual-open` opens the day-count step from an empty home.
- `manual-days` chooses 3 days and opens the board.
- `manual-place` places `水平推` on day 1 at 3 sets.
- `manual-adopt` uses that plan and shows `胸 · 水平推` on the day.
- `manual-remove` reopens `調整課表` and removes `水平推` from day 1.

## How to get to it (user POV)

- Choose `排課表` on home when no plan is active.
- Choose `調整課表` on home when a plan is already active.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- The profile has no active plan, so home shows `排課表` and does not show `調整課表`.
- No saved plan is named `驗證課表`.

- **Open the empty flow.** Choose `排課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "排課表"`. The title `每週幾天` is visible and `下一步` is not. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser absent --text "下一步"`.
- **Choose three days.** Choose `3 天`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "3 天"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "下一步"`. The `3 天` choice reports `true` from `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser selected --role button --name "3 天" --expect true`.
- **Open the board.** Choose `下一步`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "下一步"`. The title is `自己排`. The helper `排的是種類。進場再選動作。` is visible, along with `第1天` and `全身 A`. Day 1 reports selected from `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser selected --testid manual-day-full_a --expect true`. `下一步` is absent until a category is placed.
- **Place 水平推 on day 1.** Choose `加入種類`, then `胸`, then `水平推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid manual-add`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid manual-region-chest`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid manual-category-chest_horizontal`. The title is `胸`. `水平推` stays in that list.
- **Return to the board.** Choose `返回` twice. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back`. The title is `自己排`. The board shows `胸 · 水平推`, `3 組`, `最少次數` `6`, and `最多次數` `10`.
- **Review the week.** Choose `下一步`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "下一步"`. The title is `這一份`. The review shows `胸 · 水平推`, `3 組`, and `已存的課表會留著`.
- **Adopt the plan.** Choose `使用這份課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "使用這份課表"`. Home shows `調整課表`, `第1天`, and `全身 A`. `排課表` is absent.
- **See the category on the day.** Choose `開始` for day 1. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid day-link-full_a`. The day shows `胸 · 水平推`.
- **Confirm the adopted plan.** Read the snapshot and reload. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs storage --expect "chest_horizontal"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser reload`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "胸 · 水平推"`. The snapshot contains `"categoryId":"chest_horizontal"` and `"label":"全身 A"`. The library array is empty.
- **Remove the category.** Return home, choose `調整課表`, and choose `移除` on `胸 · 水平推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser open`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "調整課表"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "胸 · 水平推"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid manual-remove-chest_horizontal`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser absent --text "胸 · 水平推"`. `下一步` is absent because the board has no categories left.
- **Proof.** After adopt, capture home. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/manual-schedule/home.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/manual-schedule/home.png"`. Both show `課表`, `調整課表`, `第1天`, and `全身 A`.

## Gotchas

- `下一步` is absent on `每週幾天` until a day count is selected. On `自己排` it is absent until at least one category is placed. An empty board cannot be adopted.
- Placing a category stays on that category list. `下一步` is absent there. `返回` goes to the muscle list, then to the board.
- A new category starts at `3 組`. `少一組` is absent at 2 sets. `多一組` is absent at 10 sets. `上移` is absent on the first category. `下移` is absent on the last. One category shows neither move button.
- `加入種類` lists every muscle that has a variant. A variant stays in the list after it is placed, so the same day can hold two `水平推`. The second row uses the block id in `manual-remove-<blockId>` and `category-<blockId>`. One row of that variant keeps `manual-remove-chest_horizontal` and `category-chest_horizontal`.
- Each placed row has `最少次數` and `最多次數`. A new `水平推` starts at 6 and 10. `下一步` stays hidden while either field is empty, reversed, or outside 1 through 99.
- `返回` on the board opened from `每週幾天` returns to `每週幾天` and keeps the board. `返回` on `調整課表` opened from an active plan leaves to home. A board edit is stored before that leave. Opening `排課表` or `調整課表` again shows the edited board, including after a reload. Home keeps the adopted plan until `使用這份課表`. `改天數` opens `每週幾天` with the current count selected. Confirming that count keeps the board. Confirming another count starts an empty board.
- `移除` drops the category from the selected day only. The same category can sit on several days. Removing the last category does not change the active plan until a later review is adopted, and that review does not open while every day is empty.
- `使用這份課表` activates the plan and does not add a library name. `儲存課表` uses the name rules on the review. There is no separate automatic week.
- Home shows `第1天` and `全身 A` as one text node with a line break. The day choice on the board does the same. Match them as substrings. The `開始` button for day 1 of this 3-day board is `day-link-full_a`.
- On `這一份`, `使用這份課表` ends at least 48px above the viewport bottom. Run `bash scripts/check-dock-clearance.sh`. A gap of 16px is the failure.
