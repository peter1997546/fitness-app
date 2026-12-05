# Movement library

The movement library lets a person browse exercises by body region and category, add a name, and remove a name that has no training record.

## Sub-features

- `library-open` opens the region list from home.
- `library-browse` opens a region, then a category, and shows seeded exercises.
- `library-add` stores a new exercise in that category.
- `library-remove` removes an exercise that has no record.
- `library-remove-blocked` keeps an exercise that already has a saved set.
- `library-edit` opens one exercise.

## How to get to it (user POV)

- Choose `動作庫` on home.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- The profile still has the seeded exercises. `槓鈴臥推` is in `平推`.
- No movement is named `暫停臥推`.

- **Open the library.** Choose `動作庫`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "動作庫"`. The title is `動作庫`, and `背`, `肩`, `胸`, `臂`, and `腿` are visible.
- **Open chest.** Choose `胸`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "胸"`. The title is `胸`, and `平推` is visible.
- **Open the flat press category.** Choose `平推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "平推"`. The title is `平推`, `槓鈴臥推` is visible, and `尚無紀錄` is visible.
- **Add a name.** Enter `暫停臥推` and choose `加入`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入動作名稱" --value "暫停臥推"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "加入"`. `暫停臥推` is visible. `storage --expect "暫停臥推"` contains that name.
- **Reject an empty name.** Clear the field and choose `加入`. The text `請輸入動作名稱` appears.
- **Remove the new name.** Choose `移除` on `暫停臥推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "移除" --within-text "暫停臥推"`. `暫停臥推` is absent. `槓鈴臥推` remains.
- **Block a logged exercise.** Save a set for a seeded exercise with the log recipe, return to its category, and choose `移除` on that name. The text `已有紀錄，不能移除` appears and the name remains.
- **Open the editor.** Choose `編輯` on `槓鈴臥推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "編輯" --within-text "槓鈴臥推"`. The title is `槓鈴臥推`. With no gyms, `還沒有健身房` and `新增健身房` are visible.
- **Step back.** Choose `返回` from the category. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back`. The region categories show again. A second `返回` shows the five regions. A third `返回` shows home.
- **Proof.** Capture the category after the new name appears and before removal. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/movement-library/added.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/movement-library/added.png"`. Both show `平推`, `槓鈴臥推`, and `暫停臥推`.

## Gotchas

- `返回` inside the library steps from exercise list to category, then to regions, and only then leaves to home.
- `移除` and `編輯` repeat on every card. Scope them with `--within-text`.
- A name of spaces is empty. The limit is 40 characters, which shows `名稱太長`.
- The new name is saved when `加入` succeeds. It does not need the log screen's `儲存` button.
- `加入照片` on the editor asks for the photo library. On this web harness the permission is not granted, the screen does not say `無法加入照片`, and no photo is stored. Do not treat that click as a completed photo add.
- Seeded names such as `槓鈴臥推` are already present. Adding the same visible name creates another movement; assert the new name, not a count of one.
