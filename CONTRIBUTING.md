# Contribute

## Follow the code of conduct

Follow [Code of Conduct](CODE_OF_CONDUCT.md).

## Open a pull request

Create a branch from `main`. Open a pull request into `main`. Use the pull request template.

Before you push, run the repository check from the root. It needs PyYAML.

```
python3 scripts/check-repo.py
```

For the mobile app, also run:

```
npm run lint
npm run typecheck
```

`npm run lint` runs ESLint.

CI jobs are `hygiene`, `mobile`, `audit`, `client`, and `boot`. The steps for each job are in `.github/workflows/ci.yml`.

## Report a vulnerability

Follow [Security](SECURITY.md). Do not open a public issue for a vulnerability.
