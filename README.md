# fitness-app

This repository will contain the fitness app. Application code is not in the repository yet.

## Status

The repository has editor defaults, contributor files, and a CI check. It has no package manifest and no license.

## Check the repository

Run this from the repository root. The command needs PyYAML.

```
python3 scripts/check-repo.py
```

The command reads `.editorconfig` and checks the contributor files, the editor defaults, and the CI files. It parses the YAML under `.github`.

The program-design check reads `docs/program-design/` and rejects a hard rule with no source, a movement family named after a piece of equipment, and an example program that misses a required muscle.

```
python3 scripts/check-program-design.py
```

CI runs the repository check, the program-design check, then `bash scripts/run-actionlint.sh`. The job name is `hygiene`.

## Layout

| Path | Contents |
| --- | --- |
| `.cursor/skills/` | Vendored agent skills. |
| `.github/` | Issue forms, the pull request template, Dependabot, and CI. |
| `docs/program-design/` | The program-design concept. `explanation.md` is the reasoning. The YAML files are the rules. |
| `scripts/check-repo.py` | Checks the contributor files, editor defaults, and CI files. |
| `scripts/check-program-design.py` | Checks the program-design model and the example week. |
| `scripts/run-actionlint.sh` | Runs the pinned actionlint release. |
| `CONTRIBUTING.md` | How to open a pull request. |
| `SECURITY.md` | How to report a vulnerability. |

## GitHub settings

Branch protection, merge buttons, and security toggles are repository settings. They are not files in this repository. CI only runs the `hygiene` job.

## License

There is no license file. The owner has not granted permission to copy this repository.
