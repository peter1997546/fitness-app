# fitness-app

Mobile training app. The client is Expo, and the same project runs on iOS, Android, and the web.

## Run the app

From the repository root:

```
npm install
npm run web
```

`npm run ios` opens the iOS simulator. `npm run android` opens the Android emulator. Both need a local SDK. `npm test` checks the week-length rules. `npm run typecheck` runs TypeScript.

## Status

The shell asks how many days are trained each week and keeps that number on the device. It does not schedule exercises yet.

The repository also has editor defaults, contributor files, and CI. CI jobs are `hygiene` and `mobile`.

## Check the repository

Run this from the repository root. The command needs PyYAML.

```
python3 scripts/check-repo.py
```

The command reads `.editorconfig` and checks the contributor files, the editor defaults, and the CI files. It parses the YAML under `.github`.

CI runs that command, then `bash scripts/run-actionlint.sh`, then the mobile tests and TypeScript. The job names are `hygiene` and `mobile`.

## Layout

| Path | Contents |
| --- | --- |
| `src/app/` | Expo Router screens. |
| `src/plan/` | Week-length rules and the saved day count. |
| `package.json` | App dependencies and scripts. |
| `.cursor/skills/` | Vendored agent skills. |
| `.github/` | Issue forms, the pull request template, Dependabot, and CI. |
| `scripts/check-repo.py` | Checks the contributor files, editor defaults, and CI files. |
| `scripts/run-actionlint.sh` | Runs the pinned actionlint release. |
| `CONTRIBUTING.md` | How to open a pull request. |
| `SECURITY.md` | How to report a vulnerability. |
| `LICENSE` | MIT License terms. |
| `CODE_OF_CONDUCT.md` | Contributor Covenant 2.1. |

## GitHub settings

Branch protection, merge buttons, and security toggles are repository settings. They are not files in this repository.

## License

This repository is under the MIT License. The terms are in [LICENSE](LICENSE).

## Code of conduct

Follow [Code of Conduct](CODE_OF_CONDUCT.md).
