# RP backup import

RP backup import lets a person open the import screen from home and choose an `rp-fitness-backup.zip`. The screen reads movements, gyms, photos, and training logs from that backup.

## Sub-features

- `rp-open` opens the import screen from home.
- `rp-pick` shows `選擇備份`.
- `rp-apply` reads a chosen zip and reports how many movements, gyms, and logs were imported.

## How to get to it (user POV)

- Choose `讀入 RP 備份` on home.

## Driving it with fitness-verify

Preconditions:

- Doctor reports `ok=true`.
- Home shows `讀入 RP 備份`.
- No movement is named `自訂平推`.

- **Open the screen.** Choose `讀入 RP 備份`. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "讀入 RP 備份"`. The title is `讀入 RP 備份`. The body is `選擇手機上的 rp-fitness-backup.zip。這個畫面讀備份裡的動作、健身房、照片和訓練紀錄。`. `選擇備份` is visible.
- **Apply the fixture.** Choose `選擇備份` and hand it the fixture zip. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser pick --name "選擇備份" --file .cursor/skills/verify-fitness-app/scripts/fixtures/rp-fitness-backup.zip`. The summary is `讀入 1 個動作、0 間健身房、0 筆紀錄。略過 0 個。`. `storage --expect "自訂平推"` contains that name. A clean import does not open the failure notice.
- **Proof.** Capture the screen after the summary. Run `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/rp-import/imported.aria.txt"` and `node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/rp-import/imported.png"`. Both show `讀入 RP 備份` and the summary. `storage --expect "自訂平推"` is the saved second view.

## Gotchas

- `返回` on this screen goes home.
- Canceling the picker leaves the screen unchanged and stores nothing.
- A file that is not an RP backup shows `讀入失敗` and `這不是 RP 備份`. Dismiss it with `知道了` (`rp-import-notice-dismiss`).
- The fixture zip contains `manifest.json` for one chest press named `自訂平推`. It has no photos.
- The web harness does not grant a photo library. Photo import still depends on the zip contents, not on `加入照片`.
