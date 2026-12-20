---
name: verify-fitness-app
description: "Drive the fitness-app web client and prove schedule, set logging, the movement library, gyms, saved plans, the six-day sheet, and RP backup import. Use when verifying fitness-app user-facing behavior, or when /maintain-verification-skill audits this map."
---

# Verify fitness-app

The user-facing surface is the Expo client. The same screens run on iOS, Android, and the web. This skill drives the web client, because that is the surface an agent can launch and click without a simulator or a device. iOS and Android stay out of this harness: `npm run ios` and `npm run android` need local SDKs, and `build-apk.cmd` produces an APK on Windows.

Training state lives in the client. The Expo dev server does not store plans, gyms, or logs. On web, AsyncStorage writes `localStorage` key `fitness-app.snapshot.v1` for the page origin. A fresh Chrome profile is an empty database. The program then seeds the movement library itself. There is no migration step and no login.

## Launch

From the repository root, install once if `node_modules/expo` or the harness dependency is missing:

```
npm ci
npm install --prefix .cursor/skills/verify-fitness-app/scripts
```

If Playwright later reports that its browser is missing, install it from the same prefix:

```
npx --prefix .cursor/skills/verify-fitness-app/scripts playwright install chromium
```

The harness uses the system Chrome when `FITNESS_VERIFY_CHROME` or a known Chrome path exists, and otherwise uses Playwright's Chromium.

Each run needs its own scratch directory and port. Do not reuse a directory, and do not take port 8081 if something else is already serving there.

```
export FITNESS_VERIFY_HOME=/tmp/fitness-verify-$RUN_ID
export FITNESS_VERIFY_PORT=4173
export FITNESS_VERIFY_EVIDENCE=/opt/cursor/artifacts/verify-fitness-app
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs launch
```

`FITNESS_VERIFY_HOME` must be under `/tmp` and its basename must start with `fitness-verify`. `FITNESS_VERIFY_PORT` is an integer from 1024 through 65535.

Launch runs `node node_modules/expo/bin/cli start --web --localhost --port $FITNESS_VERIFY_PORT` in the repository root. That is the same server as `npm run web`, with an explicit port and localhost host. The child environment sets `CI=1`, `BROWSER=none`, `EXPO_NO_TELEMETRY=1`, and `EXPO_NO_DEPENDENCY_VALIDATION=1`. `CI=1` keeps this process non-interactive and turns Fast Refresh off, so editing the app during a run does not change the open page. Relaunch after the app changes.

Ready means the log contains `Waiting on <url>`, the process still owns that port, and a fresh page at that URL shows the home node `app-ready`. Home is usable when it shows `課表` and `排課表`. An empty profile has no active plan, no gyms, and the seeded movements. Launch prints the doctor report and leaves the server running.

These launch choices belong to the web harness. A phone does not do them:

- Playwright opens a headless browser at 390 by 844, locale `zh-TW`, and `colorScheme: light`.
- Chrome is started with `--no-sandbox`, `--disable-dev-shm-usage`, and a disposable user-data directory under the scratch home.
- The page origin is the Expo dev server, not an installed APK or a release bundle.
- Saved training is `localStorage` on that origin. Native builds use the device store under the same key name.
- Web does not apply the iOS keyboard-avoiding padding.
- The photo library permission is not granted, so `加入照片` returns without adding a photo.

Two runs can execute at once only when each has its own `FITNESS_VERIFY_HOME` and `FITNESS_VERIFY_PORT`. Do not point two runs at one server: cleanup kills the server it started. Do not drive a server or a Chrome profile this run did not create. One browser command at a time per home; the script holds `drive.lock` for that.

## Doctor

Run this before the first browser command, and again after a command fails or the page looks stale:

```
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs doctor
```

Doctor is read-only toward training data. It checks that the recorded pid is alive, that this pid's process tree owns the port, that `GET` of the recorded URL returns 200, that the installed Expo version and git HEAD still match the launch record, and that a new tab can render `app-ready`. It does not replace the tab a drive is already using.

`ok=true` is the only passing report. `portOwned=false` or `appReady=false` means do not click. Relaunch when the pid is dead or HEAD changed.

## Drive

The command list is the harness. Run it from the repository root with the same three environment variables.

```
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser open
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "排課表"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --testid day-link-full_a
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "移除" --within-text "暫停臥推"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "使用這間" --in-button "北區"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser click --role button --name "驗證課表" --contains
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --placeholder "請輸入課表名稱" --value "驗證課表"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser fill --testid set-weight-0 --value "40"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser value --testid set-weight-0 --expect "40"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser selected --role button --name "使用這間" --in-button "北區" --expect true
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser see --text "全身 A"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser absent --text "排課表"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser reload
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser url
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser pick --name "選擇備份" --file .cursor/skills/verify-fitness-app/scripts/fixtures/rp-fitness-backup.zip
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs storage --expect "全身 A"
```

Launch starts a browser driver and leaves that Chrome process open. Later `browser` and `storage` commands talk to it, so React state that is not saved yet (the schedule step, an unsaved set) stays on the page. `browser open` loads `/` in that same page and waits until it shows `app-ready`. That drops unsaved on-screen edits. Doctor checks `app-ready` in a second tab and does not reload the page a drive is using. The driver log is `$FITNESS_VERIFY_HOME/driver.log`. Cleanup stops the driver.

`--name` is the exact accessible name. `--contains` matches a button whose name includes that string. `--within-text` clicks the control in the same card as that visible text. `--in-button` clicks the control in the parent of the named button. `--testid` matches `data-testid`. Click, fill, value, selected, and clearance use the visible match. Expo web keeps earlier screens mounted, so a nested route can leave a hidden `screen-back`, `load-six-day`, or placeholder in the DOM. `see` and `absent` match a visible substring; add `--exact` only when the whole text node must equal the string. `see` waits up to 15 seconds.

`storage` prints the raw `fitness-app.snapshot.v1` JSON from the current origin. `null` means nothing has been saved yet. `--expect` waits up to 10 seconds for that substring. Quote the substring so the shell does not eat characters.

Buttons and fields used by the map:

| Handle | Where |
| --- | --- |
| `app-ready` | Home only |
| `screen-back` | The `返回` control. On a wizard it steps back in the screen; on the first step it leaves the route |
| `screen-dock` | The dock under the scroll view |
| `day-link-<dayId>` | Home `開始` for that day. The empty-priority 3-day plan uses `day-link-full_a` for `第1天` / `全身 A` |
| `category-<categoryId>` | A category row on the day. `category-lat_vertical` is `背闊 · 垂直拉` |
| `movement-<movementId>` | A choice in the log picker. `movement-lat_pulldown` is `高位下拉` |
| `set-weight-<index>`, `set-reps-<index>` | The set fields. Index 0 is `第1組` |
| `save-log` | The log dock button. Its visible label is `儲存`, then `已儲存` |
| `reset-peak` | The log `重設最佳` button |
| `movement-note` | The `備註` field on the log form and the movement editor |
| `load-six-day` | Home and the schedule board `載入六日課表` |
| `manual-add` | Board `加入種類` |
| `manual-day-<dayId>` | A day choice on the board. `manual-day-full_a` is day 1 of the 3-day board |
| `manual-region-<regionId>` | A region on `加入種類`. `manual-region-chest` is `胸`. `manual-region-lats` is `背闊` |
| `manual-category-<categoryId>` | A category choice. `manual-category-chest_horizontal` is `水平推`. `manual-category-lat_vertical` is `垂直拉` |
| `manual-remove-<blockKey>` | `移除` on a placed row. One `水平推` uses `manual-remove-chest_horizontal` |
| placeholder `請輸入課表名稱` | Schedule review and plan rename |
| placeholder `請輸入動作名稱` | Add movement |
| placeholder `請輸入健身房名稱` | Add gym and gym rename |
| placeholder `請輸入備註` | Movement note |

`返回` is the only back control. The screens do not render `上一步`.

## Evidence

Write proof under `$FITNESS_VERIFY_EVIDENCE` (default for agents: `/opt/cursor/artifacts/verify-fitness-app`). One directory per feature id. Keep the driving commands in the transcript.

A proof covers the user path, the resulting screen, and the saved snapshot. `storage` is the second view of a mutation. `browser reload` is the user-facing second view. A status string alone is not persistence. Do not call domain functions or write `localStorage` from the harness except to read it.

Capture both of these for the screen that shows the result:

```
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser snapshot --aria --path "$FITNESS_VERIFY_EVIDENCE/<feature>/screen.aria.txt"
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser screenshot --path "$FITNESS_VERIFY_EVIDENCE/<feature>/screen.png"
```

The screenshot and the ARIA snapshot must show the app text for that step, not an earlier screen. Record the feature id and the entry point next to the files.

Mocks are not part of this app. The photo picker is a real device boundary. On web it does not grant a library, and the screen stays quiet when permission is missing. Do not treat that silence as a saved photo. There is no dry-run mode.

Cleanup refuses to delete a path inside `FITNESS_VERIFY_HOME` when it is passed as a proof path. Put proof outside the scratch home.

## Cleanup

Stop only the server and Chrome this home started, then delete the scratch home:

```
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs cleanup
```

Cleanup prints `removed=<home>`. When `FITNESS_VERIFY_EVIDENCE` is set it also prints `evidenceKept=...` and does not delete that directory. Confirm the proof files are still there after cleanup. Run cleanup after a failed launch too; launch itself deletes a home that never became ready.

Do not kill a process by name. The script signals the pid it recorded.

## Helpers

The helper is executable and is the harness above.

```
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs launch
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs doctor
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs browser <action> [flags]
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs storage [--expect <substring>]
node .cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs cleanup
```

Browser actions: `open`, `click`, `fill`, `value`, `selected`, `see`, `absent`, `reload`, `url`, `snapshot`, `screenshot`, `clearance`, `pick`.

`pick --name "選擇備份" --file <path>` clicks that button and hands the file to the picker. The RP import fixture is `.cursor/skills/verify-fitness-app/scripts/fixtures/rp-fitness-backup.zip`.

`clearance --min 48` measures one control and fails when its bottom edge is closer than that many pixels to the viewport bottom. `scripts/check-dock-clearance.sh` opens the manual review screen and runs it on `使用這份課表`. CI runs that script. A passing `screenPadding` unit test is not a substitute.

Exit code `0` is success. Doctor prints `ok=true` or exits `1`. A failed browser command prints the URL, the visible text, the button names, and the test ids to stderr.

Read [features/README.md](features/README.md) before choosing a journey.
