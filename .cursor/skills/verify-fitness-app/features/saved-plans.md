# Saved plans

Saved plans lets a person open a named plan, rename it, delete the name, and load it in place of the plan that is active now.

## Sub-features

- `plans-empty` shows the empty library.
- `plans-list` shows each saved name, its day count, and `使用中` on the active one.
- `plans-rename` changes a saved name.
- `plans-delete` removes the name and keeps training records.
- `plans-load` loads a saved plan that is not active.
- `plans-replace-unsaved` asks before replacing an active plan that was never saved.

## How to get to it (user POV)

- Choose `已存課表` on home.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- For the empty state, the library has no names.
- For the named-plan steps, `驗證課表` was stored with `儲存課表` on the manual review and is the active plan.
- For the replace step, the library still contains `驗證課表`, and the active plan was then replaced by `使用這份課表` on a new review so the active plan has no library name.

- **Open an empty library.** From a fresh profile, choose `已存課表`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "已存課表"`. The title is `已存課表` and `還沒有已存課表` is visible.
- **Open a saved name.** With `驗證課表` active, choose `已存課表`. The card shows `驗證課表`, `3 天`, and `使用中`. Open it with `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "驗證課表" --contains`. The title is `驗證課表`. `載入` is absent because this plan is already active.
- **Rename it.** Choose `改名`, enter `比賽週`, and choose `完成`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "改名"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入課表名稱" --value "比賽週"`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "完成"`. The title is `比賽週`. `storage --expect "比賽週"` contains the new name.
- **Reject a duplicate rename.** Save a second name, open the first, and rename it to the second name. The text `已有同名課表` appears and the title stays the same.
- **Delete the name.** Choose `刪除`, require `刪除這個名稱後，紀錄還在。`, and choose `刪除` again. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "刪除"` for both clicks. The list no longer shows that name. A previously saved set for that plan remains in `storage`.
- **Load another saved plan.** When the open plan is not active, choose `載入`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "載入"`. Home shows that plan's first day.
- **Replace an unsaved active plan.** Open the saved card and choose `載入`. The text `目前這份還沒存` appears, with `仍要載入` and `取消`. Choose `仍要載入`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "仍要載入"`. Home shows the loaded plan, and `取消` leaves the confirmation without loading.
- **Step back.** On the open plan, `返回` shows the list. On the list, `返回` shows home. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back` for each step.
- **Proof.** Capture the list while `驗證課表` is in use. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/saved-plans/list.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/saved-plans/list.png"`. Both show `已存課表`, `驗證課表`, and `使用中`.

## Gotchas

- The list card is one button. Its accessible name includes the plan name, the day count, and `使用中` when that plan is active. Click it with `--contains`. An exact name match fails once those extra words are present.
- `載入` is hidden for the plan that is already `使用中`.
- `使用這份課表` does not create a library entry. Loading any saved plan then asks `目前這份還沒存` until `仍要載入` or the active plan is saved.
- Adopting a review whose week matches the active plan keeps that plan id. Change the board, then `使用這份課表`, before the unsaved-replace step. Saving a second name leaves the current active plan in place.
- `返回` on the open plan returns to the list. It does not go straight home.
- An empty or blank name shows `請輸入課表名稱`. A longer name is stored after trim.
- Deleting a name removes the library entry and keeps visits. Assert the name is gone and the visit is still in `storage`.
