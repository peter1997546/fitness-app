# fitness-app

Mobile training app. The client is Expo, and the same project runs on iOS, Android, and the web.

## Run the app

From the repository root:

```
npm ci
npm run web
```

`npm run ios` opens the iOS simulator. `npm run android` opens the Android emulator. Both need a local SDK. `npm run lint` runs ESLint. `npm run typecheck` runs TypeScript. `npm run format` writes Prettier. `npm run check:format` checks Prettier. `npm run check:app-json` checks Expo `name` and `slug`.

## Build an APK from Windows cmd

From the repository root in `cmd.exe`:

```
update.cmd
build-apk.cmd
```

`update.cmd` fast-forwards this clone. When the working tree is dirty, or the branch has diverged from its upstream, the command stops and prints the git fact that blocked the update. It does not reset, clean, or discard files.

`build-apk.cmd` builds the current tree. It does not pull. It writes `dist/fitness-app.apk`. The default CPU architecture is `arm64-v8a`. Pass one of `armeabi-v7a`, `x86`, or `x86_64` to build that architecture instead. When the checkout path is too long for Ninja, the native build runs in `<drive>:\fa` (then `fb`, `fc`, or `fd` on that drive), with that directory's own `node_modules`, and the APK is still copied to `dist/fitness-app.apk`.

```
build-apk.cmd x86_64
```

Double-clicking either file leaves the window open until you press a key. Running the file from an open command prompt returns to that prompt.

The first run downloads Node, JDK 17, or the Android SDK into `.toolchain` when the machine does not already have a usable copy. Node is reused when its major version is 22 or newer. A JDK is reused only when its major version is 17. A later run does not download a tool that is already present and valid. `dist/` and `.toolchain/` stay out of git. Expo signs the release APK with its debug keystore. You can install that APK on a phone. The build runs on this computer.

## Status

The home screen is the week of categories. The log screen stores weight and reps for the exercise chosen in the gym against the previous session.

The repository also has editor defaults, contributor files, and CI. CI jobs are `hygiene`, `mobile`, `mutation`, `audit`, `client`, `apk`, and `boot`. Required checks also include `CodeQL (javascript-typescript)` and `CodeQL (actions)`.

## Check the repository

Run this from the repository root. The command needs PyYAML.

```
python3 scripts/check-repo.py
```

The command reads `.editorconfig` and checks the contributor files, the editor defaults, the CI files, and `src/`. It parses the YAML under `.github`.

Unit test product line, statement, branch, and function coverage stay at 100%. Scripts and plugins line, branch, and function coverage stay at 100%. The mutation score stays at 100.

CI has seven jobs.

- `hygiene` runs that command, `python3 scripts/check-program-docs.py`, `python3 scripts/emit-program.py --check`, and `bash scripts/run-actionlint.sh`.
- `mobile` runs `node --test scripts/apk/*.test.mjs`, `node --test scripts/check-apk-artifact.test.mjs`, `npm ci`, `npm ci --prefix .cursor/skills/verify-fitness-app/scripts`, `npm run check:format`, `npm run check:app-json`, `npm run test:app-json`, `npm test`, `npm run lint`, `npm run test:lint`, `npm run check:unit-coverage`, `npm run check:scripts-coverage`, `npm run test:scripts-coverage`, `npm run verify:training-save`, `npm run test:coverage`, `npm run check:coverage`, `npm run test:branch-coverage`, `npm run check:branch-coverage`, `npm run test:line-coverage`, `npm run check:line-coverage`, `npm run test:product-coverage`, `npm run test:complexity`, `npm run check:complexity`, `npm run typecheck`, `npm run check:ui`, and `npm run test:uiux`. `check:scripts-coverage` measures `npm run coverage:scripts` with c8 `--all`.
- `mutation` runs `npm run test:mutation`, `npm run plan:mutation`, and `npm run check:mutation:ci`.
- `audit` runs `npm audit --audit-level=info` for the root lockfile and for `.cursor/skills/verify-fitness-app/scripts`.
- `client` runs `bash scripts/check-dock-clearance.sh`, `npm run check:verify-map`, and `npm run check:uiux`.
- `apk` runs `node scripts/apk/build-apk.mjs` on Windows and then `npm run check:apk-artifact`, which requires `AndroidManifest.xml` inside the zip.
- `boot` runs `bash scripts/check-cloud-agent-boot.test.sh`, `bash scripts/check-cloud-agent-build-handoff.test.sh`, and `bash scripts/check-cloud-agent-boot.sh`.

CodeQL runs as `CodeQL (javascript-typescript)` and `CodeQL (actions)`.

## Layout

| Path                            | Contents                                                             |
| ------------------------------- | -------------------------------------------------------------------- |
| `src/app/`                      | Home week, training day, set log, and movement library.              |
| `src/ui/`                       | Screen, type, and control standard.                                  |
| `src/domain/`                   | Program load, session log, and snapshot parse.                       |
| `src/state/`                    | Training state for the screens.                                      |
| `src/storage/`                  | Saved training snapshot.                                             |
| `src/data/program.ts`           | Movement list generated from `docs/program-design/taxonomy.yaml`.    |
| `scripts/emit-program.py`       | Writes `src/data/program.ts` from the taxonomy.                      |
| `package.json`                  | App dependencies and scripts.                                        |
| `eslint.config.mjs`             | ESLint rules for `src`, `scripts`, `plugins`, and the verify driver. |
| `prettier.config.mjs`           | Prettier defaults that match `.editorconfig`.                        |
| `scripts/check-app-json.mjs`    | Checks that `app.json` has Expo `name` and `slug`.                   |
| `update.cmd`                    | Fast-forward this clone from Windows cmd.                            |
| `build-apk.cmd`                 | Build a release APK from Windows cmd.                                |
| `scripts/apk/`                  | APK plan, tests, and the Windows toolchain bootstrap.                |
| `.cursor/skills/`               | Vendored agent skills.                                               |
| `.github/`                      | Issue forms, the pull request template, Dependabot, and CI.          |
| `docs/program-design/`          | The live movement list, plus the earlier automatic-schedule notes.   |
| `scripts/check-repo.py`         | Checks the contributor files, editor defaults, CI files, and `src/`. |
| `scripts/check-program-docs.py` | Checks program-design citations and the live muscle list.            |
| `scripts/run-actionlint.sh`     | Runs the pinned actionlint release.                                  |
| `CONTRIBUTING.md`               | How to open a pull request.                                          |
| `SECURITY.md`                   | How to report a vulnerability.                                       |
| `LICENSE`                       | MIT License terms.                                                   |
| `CODE_OF_CONDUCT.md`            | Contributor Covenant 2.1.                                            |

## GitHub settings

Branch protection, merge buttons, and security toggles are repository settings. They are not files in this repository.

## License

This repository is under the MIT License. The terms are in [LICENSE](LICENSE).

## Code of conduct

Follow [Code of Conduct](CODE_OF_CONDUCT.md).
