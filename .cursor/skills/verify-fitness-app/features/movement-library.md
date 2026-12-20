# Movement library

The movement library lets a person browse exercises by body region and category, add a movement on its own form, and remove a name that has no training record.

## Sub-features

- `library-open` opens the region list from home.
- `library-browse` opens a region, then a category, and shows seeded exercises.
- `library-add` stores a name, the chosen gyms, and photos from that category's add form.
- `library-remove` removes an exercise that has no record.
- `library-remove-blocked` keeps an exercise that already has a saved set.
- `library-edit` opens one exercise.
- `library-note` stores one `備註` on that exercise.

## How to get to it (user POV)

- Choose `動作庫` on home.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- The profile still has the seeded exercises. `槓鈴臥推` is in `胸` / `水平推`.
- No movement is named `暫停臥推` or `窄握臥推`.
- No gym is named `北區`.

- **Open the library.** Choose `動作庫`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "動作庫"`. The title is `動作庫`, and `胸`, `三頭`, `前三角`, `臀`, `背闊`, `中上背`, `二頭`, `股四`, `腿後`, `側三角`, `後三角`, and `腹` are visible.
- **Open chest.** Choose `胸`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "胸"`. The title is `胸`, and `水平推` is visible.
- **Open the horizontal press category.** Choose `水平推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "水平推"`. The title is `胸 · 水平推`, `槓鈴臥推` is visible, and `尚無紀錄` is visible. The placeholder `請輸入動作名稱` is absent. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser absent --text "請輸入動作名稱"`. The dock button is `加入動作`.
- **Open the add form.** Choose `加入動作`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "加入動作"`. The title is `加入動作`. `胸 · 水平推` is visible.
- **Reject an empty name.** Leave the field empty and choose `加入`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "加入"`. The text `請輸入動作名稱` appears. The title stays `加入動作`.
- **Add a name.** Enter `暫停臥推` and choose `加入`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入動作名稱" --value "暫停臥推"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "加入"`. The title is `胸 · 水平推` and `暫停臥推` is visible. `storage --expect "暫停臥推"` contains that name.
- **Proof.** Capture the category after the new name appears and before removal. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/movement-library/added.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/movement-library/added.png"`. Both show `胸 · 水平推`, `槓鈴臥推`, and `暫停臥推`.
- **Remove the new name.** Choose `移除` on `暫停臥推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "移除" --within-text "暫停臥推"`. `暫停臥推` is absent. `槓鈴臥推` remains.
- **Block a logged exercise.** Save a set for a seeded exercise with the log recipe, return to its category, and choose `移除` on that name. The text `已有紀錄，不能移除` appears and the name remains.
- **Open the editor.** Choose `編輯` on `槓鈴臥推`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "編輯" --within-text "槓鈴臥推"`. The title is `槓鈴臥推`. `備註` is visible. With no gyms, `還沒有健身房` and `新增健身房` are visible.
- **Write a note.** Fill `備註` with `驗證備註`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --testid movement-note --value "驗證備註"`. `storage --expect "驗證備註"` contains that note.
- **Step back.** Choose `返回` from the category. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back`. The muscle variants show again. A second `返回` shows the muscles. A third `返回` shows home.
- **Select an existing gym, then add a name.** From home, choose `健身房`, enter `北區`, and choose `新增`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "健身房"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入健身房名稱" --value "北區"`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "新增"`. Choose `返回`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back`. Open `水平推`, choose `加入動作`, choose `北區`, enter `窄握臥推`, and choose `加入`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "動作庫"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "胸"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "水平推"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "加入動作"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "北區"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入動作名稱" --value "窄握臥推"`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "加入"`. The title is `胸 · 水平推`. The `窄握臥推` card caption is `北區`.

## Gotchas

- `返回` on the add form returns to the category list and drops the unsaved name, gym choices, and photos. A movement already saved stays in the library.
- `返回` on the category list steps to the muscle variants, then to the muscles, and only then leaves to home.
- `移除` and `編輯` repeat on every card. Scope them with `--within-text`.
- A category with no movements shows `這個分類還沒有動作`. The dock button is still `加入動作`.
- A name of spaces is empty and shows `請輸入動作名稱`. A longer name is stored after trim.
- A movement card shows that movement's photos in stored order. The first photo is the front photo. A missing file says `找不到這張照片`.
- The name, chosen gyms, and chosen photos are saved when `加入` succeeds. That step does not use the log screen's `儲存` button. The caption lists the selected gyms in the order they were turned on.
- With no gyms, a category says `排名需要一間健身房` and lists every movement. With gyms, a `Choice` per gym starts on the current gym, or the first gym when none is current. Members of that gym are listed in that gym's rank. `上移` and `下移` call that rank and are absent at the ends. Movements that are not members sit under `不在這間` and have no rank buttons. The choice does not change the current gym.
- `加入照片` on the add form and on the editor asks for the photo library. On this web harness the permission is not granted, the screen does not say `無法加入照片`, and no photo is stored. Do not treat that click as a completed photo add.
- Seeded names such as `槓鈴臥推` are already present. Adding the same visible name creates another movement. Assert the new name, not a count of one.
