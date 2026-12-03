# Contribute

## Follow the code of conduct

Follow [Code of Conduct](CODE_OF_CONDUCT.md).

## Open a pull request

Create a branch from `main`. Open a pull request into `main`. Use the pull request template.

Before you push, run the repository check from the root. It needs PyYAML.

```
python3 scripts/check-repo.py
```

CI runs that command, then `bash scripts/run-actionlint.sh`. The job name is `hygiene`.

## Report a vulnerability

Follow [Security](SECURITY.md). Do not open a public issue for a vulnerability.
