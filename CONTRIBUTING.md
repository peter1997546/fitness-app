# Contribute

## Open a pull request

Create a branch from `main`. Open a pull request into `main`. Use the pull request template.

Before you push, run the repository check from the root. It needs PyYAML.

```
python3 scripts/check-repo.py
python3 scripts/check-program-design.py
```

CI runs those commands, then `bash scripts/run-actionlint.sh`. The job name is `hygiene`.

## Report a vulnerability

Follow [Security](SECURITY.md). Do not open a public issue for a vulnerability.
