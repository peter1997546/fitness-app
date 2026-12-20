# Gyms

Gyms lets a person add a gym, mark it as the gym for this session, rename it, and delete it without deleting exercises or logs.

## Sub-features

- `gym-empty` shows the empty state.
- `gym-add` stores a gym name.
- `gym-current` marks one gym as the current gym.
- `gym-rename` changes the name.
- `gym-delete` removes the gym after confirmation.
- `gym-membership` marks an exercise as present in that gym.

## How to get to it (user POV)

- Choose `健身房` on home.
- On an exercise with no gyms, choose `新增健身房`.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- The profile has no gyms, so the list shows `還沒有健身房`.
- No gym is named `北區` or `東區`.

- **Open the empty list.** Choose `健身房`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "健身房"`. The title is `健身房` and `還沒有健身房` is visible.
- **Reject an empty name.** Choose `新增` with an empty field. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "新增"`. The text `請輸入健身房名稱` appears.
- **Add a gym.** Enter `北區` and choose `新增`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入健身房名稱" --value "北區"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "新增"`. `北區` is visible and `還沒有健身房` is absent. `storage --expect "北區"` contains that name.
- **Make it current.** Choose `使用這間` on `北區`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "使用這間" --in-button "北區"`. `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser selected --role button --name "使用這間" --in-button "北區" --expect true` prints `true`. `不限健身房` is visible.
- **Proof.** Capture the list after `北區` is current. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/gyms/current.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/gyms/current.png"`. Both show `北區` and `不限健身房`.
- **Open the gym.** Choose the `北區` button. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "北區"`. The title is `北區`, and `改名` and `刪除` are visible.
- **Rename it.** Choose `改名`, replace the name with `東區`, and choose `完成`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "改名"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入健身房名稱" --value "東區"`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "完成"`. The title is `東區`. `storage --expect "東區"` contains the new name and not the old one as a gym name.
- **Browse membership.** Choose `胸`, then `水平推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "胸"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "水平推"`. `槓鈴臥推` shows `在這間`. Choose it with `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "在這間" --within-text "槓鈴臥推"`. The same card then shows `已在這間`. `刪除` is absent on this category.
- **Clear the current gym.** Return to the list with `返回` until `新增` is visible, then choose `不限健身房`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back` until the list title `健身房` is visible, then `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "不限健身房"`. `不限健身房` disappears and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser selected --role button --name "使用這間" --in-button "東區" --expect false` prints `false`.
- **Delete it.** Choose `東區`, choose `刪除`, and choose the confirmation `刪除`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "東區"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "刪除"`, require `刪除這間健身房後，動作和紀錄都還在。`, then click `--name "刪除"` again. The list does not show `東區`. `槓鈴臥推` still exists in the movement library.

## Gotchas

- `使用這間` is the accessible name of every gym's choice. Scope it with `--in-button` and the gym name. After more than one gym exists, an unscoped click fails.
- The gym name itself is a button. `使用這間` is a sibling, not the name button.
- `返回` on a region or category inside the gym steps back through that catalog. On the gym title it returns to the gym list. On the list it returns home. Nested gym routes keep the list `screen-back` mounted; the harness clicks the visible one.
- Rename keeps the list field `請輸入健身房名稱` mounted under the gym route. Fill the visible field.
- `改名` and `刪除` show on the gym title. They are absent after `胸` or `水平推`.
- Deleting the current gym clears `不限健身房`. Clear the current gym while that gym still exists.
- An empty name shows `請輸入健身房名稱`. A longer name is stored after trim.
- A movement row shows that movement's photos in stored order. A missing file says `找不到這張照片`.
- Deleting a gym does not delete movements or saved sets. The confirmation sentence is the proof of that copy; the movement library is the proof of the remaining exercise.
- Home shows `這次在 <name>` only while that gym is current and a plan is active. The gym screen itself shows `不限健身房`.
