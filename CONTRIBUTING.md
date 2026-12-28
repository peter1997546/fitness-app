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
npm run check:format
npm test
npm run check:unit-coverage
npm run check:scripts-coverage
npm run check:coverage
npm run check:branch-coverage
npm run check:line-coverage
npm run check:mutation
```

`npm run lint` runs ESLint. `npm run check:format` checks Prettier. `npm test` runs the unit tests. `npm run check:unit-coverage` keeps product line, statement, branch, and function coverage at 100%. `npm run check:scripts-coverage` keeps scripts and plugins line, branch, and function coverage at 100%. That command measures `npm run coverage:scripts` with c8 `--all`. `npm run check:mutation` scores every mutant and keeps the mutation score at 100. The function, branch, and line drop gates fail when a pull request loses more than `maxDrop` from the recorded baseline.

CI jobs are `hygiene`, `mobile`, `mutation`, `audit`, `client`, `apk`, and `boot`. The steps for each job are in `.github/workflows/ci.yml`. Required checks also include `CodeQL (javascript-typescript)` and `CodeQL (actions)`.

## Report a vulnerability

Follow [Security](SECURITY.md). Do not open a public issue for a vulnerability.
