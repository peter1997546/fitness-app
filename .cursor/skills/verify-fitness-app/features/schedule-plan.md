# Schedule a plan

Schedule a plan lets a person choose how many days they train, how well they recover, and which muscles to prioritize, maintain, or skip, then use that plan now or store it under a name.

## Sub-features

- `schedule-open` opens the day-count step from home.
- `schedule-days` chooses 3, 4, 5, or 6 days.
- `schedule-recovery-block` stops 5-day and 6-day plans when recovery is ordinary.
- `schedule-skip-muscles` continues through priority and maintain without a selection.
- `schedule-adopt` uses the reviewed plan immediately and returns home.
- `schedule-save` stores a trimmed name and returns home.
- `schedule-save-errors` shows an empty name, a long name, and a duplicate name.

## How to get to it (user POV)

- Choose `排課表` on home when no plan is active.
- Choose `重新排課` on home when a plan is already active.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- The profile has no active plan, so home shows `排課表` and does not show `重新排課`.
- No saved plan is named `驗證課表`.

- **Open the empty flow.** Choose `排課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "排課表"`. The title `每週幾天` is visible and `下一步` is not.
- **Choose three days.** Choose `3 天`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "3 天"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "下一步"`. The `3 天` choice reports `true` from `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser selected --role button --name "3 天" --expect true`.
- **Choose ordinary recovery.** Choose `下一步`, then `普通`, then `下一步`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "下一步"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "恢復"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "普通"`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "下一步"`. The title is `優先 · 上半身`.
- **Skip the muscle steps.** Choose `下一步` six times, and require the titles `優先 · 下半身`, `維持 · 上半身`, `維持 · 下半身`, `不練 · 上半身`, `不練 · 下半身`, and `這一份` in that order. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "下一步"` before each `browser see --text` for those six titles. The review shows `第1天` and `全身 A`.
- **Block a long week.** From a fresh profile, open the flow, choose `5 天`, continue, and choose `普通`. Run the same click commands with `--name "5 天"` and `--name "普通"`. The sentence `5 天和 6 天要恢復好。` is visible and `下一步` is absent. Choose `好` and `下一步` appears.
- **Adopt the three-day plan.** On `這一份`, choose `使用這份課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "使用這份課表"`. Home shows `重新排課`, `第1天`, `全身 A`, and `開始`. `排課表` is absent.
- **Confirm the adopted plan.** Read the snapshot and reload. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs storage --expect "全身 A"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser reload`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "全身 A"`. The snapshot contains `"dayCount":3` and `"label":"全身 A"`. The library array is empty.
- **Save a named copy.** Open `重新排課`, reach `這一份` again with the same answers, and enter `驗證課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入課表名稱" --value "驗證課表"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "儲存課表"`. Home shows `全身 A`. `storage --expect "驗證課表"` includes that name.
- **Reject an empty name.** On a fresh review, choose `儲存課表` without a name. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "儲存課表"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "請輸入課表名稱"`. The title stays `這一份`.
- **Reject a long name.** Fill 41 characters and choose `儲存課表`. The text `名稱太長` appears and the title stays `這一份`.
- **Overwrite a duplicate.** Save `驗證課表` once, build another review, enter `驗證課表`, and choose `儲存課表`. The text `已有同名課表` appears and the button `覆蓋` appears. Choose `覆蓋`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "覆蓋"`. Home shows `全身 A`, and the saved name is still `驗證課表`.
- **Proof.** After adopt, capture home. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/schedule-plan/home.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/schedule-plan/home.png"`. Both show `課表`, `第1天`, and `全身 A`.
- **Clear the system bar.** On `這一份`, `使用這份課表` ends at least 48px above the viewport bottom. Run `bash scripts/check-dock-clearance.sh`. A gap of 16px is the failure.

## Gotchas

- `下一步` is absent on `每週幾天` until a day count is selected. On `恢復` it is absent until recovery is selected and the 5-day or 6-day block is clear.
- Priority, maintain, and off steps show `下一步` even when nothing is selected. The copy says `可以不選` on those steps. `中上背` is its own choice. Selecting `背闊` on the priority step does not select `中上背`.
- `返回` on `恢復` and the later steps goes to the previous step. `返回` on `每週幾天` leaves to home. There is no `上一步` button.
- `使用這份課表` activates the plan and does not add a library name. `儲存課表` activates it and adds the name.
- Names are trimmed. A name of spaces uses the empty-name message. The limit is 40 characters.
- Opening `重新排課` while a plan is active starts on `每週幾天` with that plan's day count already selected, so `下一步` can already be visible. Do not use the empty-flow assertion on that entry.
- Home shows `第1天` and `全身 A` as one text node with a line break. Match them as substrings.
- The `開始` button for that first day is `day-link-full_a` only for this empty-priority 3-day plan. Other briefs can place other day ids first.
