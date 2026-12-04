# fitness-app

This repository will contain the fitness app. Application code is not in the repository yet.

## Status

The repository has editor defaults, contributor files, and a CI check. It has no package manifest.

## Check the repository

Run this from the repository root. The command needs PyYAML.

```
python3 scripts/check-repo.py
```

The command reads `.editorconfig` and checks the contributor files, the editor defaults, and the CI files. It parses the YAML under `.github`.

CI runs that command, then `bash scripts/run-actionlint.sh`. The job name is `hygiene`.

## Layout

| Path | Contents |
| --- | --- |
| `.cursor/skills/` | Vendored agent skills. |
| `.github/` | Issue forms, the pull request template, Dependabot, and CI. |
| `docs/program-design/` | Program-design notes, the layer reference, sources, and one worked week. |
| `scripts/check-repo.py` | Checks the contributor files, editor defaults, and CI files. |
| `scripts/check-program-docs.py` | Checks program-design citations, graded numbers, and the worked week. |
| `scripts/run-actionlint.sh` | Runs the pinned actionlint release. |
| `CONTRIBUTING.md` | How to open a pull request. |
| `SECURITY.md` | How to report a vulnerability. |
| `LICENSE` | MIT License terms. |
| `CODE_OF_CONDUCT.md` | Contributor Covenant 2.1. |

## GitHub settings

Branch protection, merge buttons, and security toggles are repository settings. They are not files in this repository. CI only runs the `hygiene` job.

## License

This repository is under the MIT License. The terms are in [LICENSE](LICENSE).

## Code of conduct

Follow [Code of Conduct](CODE_OF_CONDUCT.md).
