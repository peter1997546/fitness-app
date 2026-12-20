# Log a set

Log a set lets a person open a training day, choose an exercise for one category, enter weight and reps, and see that entry again after saving.

## Sub-features

- `log-open-day` opens a day from home.
- `log-pick-movement` chooses a seeded exercise for the category.
- `log-note` stores one `備註` on the chosen exercise.
- `log-enter-set` fills the first set.
- `log-save` writes the visit and switches the dock label to `已儲存`.
- `log-persist` shows the same weight after reload, once `高位下拉` is chosen again. The day row stays `選動作`.
- `log-switch` returns to the picker with `換動作`.
- `log-gym-filter` hides exercises that are not in the selected gym.
- `log-reset-peak` clears the caption `最佳` after a saved peak, keeps `歷史紀錄`, and leaves `動作庫` at `尚無紀錄` until a new session is saved.

## How to get to it (user POV)

- On home, choose `開始` on a day card.
- On that day, choose the category row.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- The active plan is a 3-day manual plan with `背闊 · 垂直拉` on day 1, adopted and not merely typed.
- No gym is current, so the picker lists every seeded exercise in the category.
- The machine's local date is the training date. Do not assert a hard-coded calendar day.

- **Open the first day.** Choose `開始` on `第1天`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid day-link-full_a`. The title contains `第1天` and `全身 A`, and the first category contains `背闊 · 垂直拉` and `選動作`.
- **Open the category.** Choose that row. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid category-lat_vertical`. The title is `選動作`, the category `背闊 · 垂直拉` is visible, and `高位下拉` is visible.
- **Choose the exercise.** Choose `高位下拉`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid movement-lat_pulldown`. The title contains `高位下拉`, `換動作` is visible, `第1組` is visible, the caption is `沒有最佳`, `備註` is visible, and `歷史紀錄` with `還沒有紀錄` is visible.
- **Write a note.** Fill `備註` with `窄握`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --testid movement-note --value "窄握"`. `storage --expect "窄握"` contains that note.
- **Enter the first set.** Fill weight `40` and reps `8`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --testid set-weight-0 --value "40"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --testid set-reps-0 --value "8"`. `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser value --testid set-weight-0 --expect "40"` prints `40`.
- **Save.** Choose the dock button. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid save-log` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "已儲存"`. The label is no longer the unsaved `儲存` state.
- **Confirm the stored visit.** Read the snapshot. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs storage --expect "\"weight\":\"40\""`. The JSON also contains `"reps":"8"` and the local training date.
- **Reload.** Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser reload`. The title is `選動作`. Choose `高位下拉` again. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid movement-lat_pulldown` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser value --testid set-weight-0 --expect "40"`. The field is `40` and `已儲存` is visible.
- **See the day row.** After reload, `返回` leaves to home because the log URL has no day route under it. Reopen day 1. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid screen-back`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid day-link-full_a`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "背闊 · 垂直拉"`. The `背闊 · 垂直拉` row shows `選動作`.
- **Switch exercise.** Open the row, choose `高位下拉`, then choose `換動作`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid category-lat_vertical`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid movement-lat_pulldown`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "換動作"`. The title is `選動作`.
- **Gym filter.** With a current gym that does not contain this category, open the same row. The text `這間沒有這個種類的動作` is visible and `高位下拉` is absent until `不限健身房` is chosen.
- **Proof.** Capture the saved set before leaving the log. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/log-set/saved.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/log-set/saved.png"`. Both show `高位下拉`, `第1組`, and `已儲存`.
- **Adopt a two-day pull plan.** From a fresh home, adopt a 3-day plan with `背闊 · 垂直拉` on day 1 and day 2 (`full_a` and `full_b`). Day 1 is `day-link-full_a`. Day 2 is `day-link-full_b`.
- **Save a day 1 peak.** Open day 1, choose `高位下拉`, fill `40` and `8`, and save. Run the same commands as **Open the first day**, **Open the category**, **Choose the exercise**, **Enter the first set**, and **Save**.
- **See the peak on day 2.** Return home, open day 2, wait for `背闊 · 垂直拉`, open that row, and choose `高位下拉`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser open`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid day-link-full_b`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "背闊 · 垂直拉"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid category-lat_vertical`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid movement-lat_pulldown`. The caption is `最佳 40 kg × 8`. `重設最佳` is visible. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "最佳 40 kg × 8"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "重設最佳"`.
- **Reset the peak.** Choose `重設最佳`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid reset-peak`. The caption is `沒有最佳`. The weight field is empty. `重設最佳` is absent. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "沒有最佳"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser value --testid set-weight-0 --expect ""`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser absent --text "重設最佳"`. Day 2 `歷史紀錄` shows `還沒有紀錄` because that list is this plan, day, and block, and day 2 has no earlier session. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "還沒有紀錄"`. The snapshot still contains the day 1 `"weight":"40"` rows. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs storage --expect "\"weight\":\"40\""`.
- **Reload day 2 after reset.** Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser reload`. The title is `選動作`. Choose `高位下拉` again. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid movement-lat_pulldown`. The caption stays `沒有最佳`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "沒有最佳"`.
- **See the day 1 visit after reset.** Return home, open day 1, wait for the category, open it, and choose `高位下拉`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser open`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid day-link-full_a`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "背闊 · 垂直拉"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid category-lat_vertical`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "高位下拉"`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid movement-lat_pulldown`. The weight field is still `40`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser value --testid set-weight-0 --expect "40"`.
- **See the library after reset.** Open `動作庫` for `高位下拉`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser open`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "動作庫"`, `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "背闊"`, and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "垂直拉"`. `高位下拉` shows `尚無紀錄`.

## Gotchas

- Weight and reps stay in memory until `儲存`. `browser reload` or `browser open` before `已儲存` drops them. The snapshot then has no `"weight":"40"`.
- Click `save-log` rather than the visible label. The label changes from `儲存` to `已儲存` after the write.
- Several days render `開始`. `day-link-full_a` is the first day of this specific plan only.
- The category title is `第1個` and `背闊 · 垂直拉` in one text node. Match `背闊 · 垂直拉` as a substring, and click `category-lat_vertical`.
- This manual plan stores 3 sets for that category, so the log shows `第1組`, `第2組`, and `第3組`.
- `沒有最佳` is the caption when that set index has no earlier completed set. `歷史紀錄` shows `還沒有紀錄` until this plan, day, block, and selected movement has a saved session.
- Reload opens on `選動作`. The saved weight is on the set form after the same movement is chosen again. Reloading the log URL drops the day route, so `返回` goes home. Open `開始` again to see the day row.
- The day row stays `選動作` after a save.
- `備註` writes through as soon as the field changes. It does not wait for `儲存`.
- A current gym filters the picker. The baseline has no current gym. `不限健身房` appears only while a gym is current.
- Each movement choice shows that movement's photos in stored order. A missing file says `找不到這張照片`.
- The training date is the computer's local date, not UTC.
- `peakBefore` excludes the current visit, and `openVisit` continues the same visit for 60 minutes, so a same-day reload of day 1 does not show `最佳`. Drive the reset path on day 2 after a day 1 save.
- `重設最佳` is absent while the caption is `沒有最佳`.
- `歷史紀錄` lists earlier sessions for this plan, day, block, and selected movement, and it excludes the current visit. A same-day reset on day 2 leaves day 2 history at `還沒有紀錄`. The day 1 visit is still in storage, and reopening day 1 still shows `40`.
- The first open of a day or log route can still be bundling. Wait for the category or movement text before the next click.
