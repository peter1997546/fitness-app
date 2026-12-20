# Agent instructions

| Rule | Enforced by |
| --- | --- |
| Boot inputs (`.cursor/skills`, `.cursor/agents`, `.cursor/rules`, `.cursor/hooks`, `.cursor/hooks.json`, and every VM file in `.cursor/cloud-agent/vm-manifest.txt`) are visible to the next Cloud Agent only after a draft environment build that runs `scripts/install-cloud-agent-vm.sh` is activated by the user. Writing the home copy alone does not count. | `scripts/check-cloud-agent-boot.sh`, executed in CI and by `.cursor/hooks.json` on `sessionStart` and `stop` |
| The Windows release build passes `-Pexpo.android.cmakeObjectPathMax=250` and, when that still leaves a native object path Ninja cannot create, runs Gradle from a short directory on the same drive. A command-string test does not prove the APK build. | `fittingNativeRoots` in `scripts/apk/plan.mjs`, called by `scripts/apk/build-apk.mjs`, and `node --test scripts/apk/*.test.mjs` in the `mobile` CI job |
| The review actions stay at least 48px above the viewport bottom. `screenPadding` keeps the larger of the reported inset and that 48px bar on every platform, so the web client shows the same clearance as the phone. A unit test that only passes Android inputs does not prove it. | `bash scripts/check-dock-clearance.sh` in the `client` CI job. The script opens the manual review screen and runs `browser clearance --min 48`. |
| After a UI edit, UI/UX dimensions must not get worse than `scripts/uiux-baseline.json`. The user does not run this check. | `npm run check:uiux` in the `client` CI job, and `npm run test:uiux` in the `mobile` CI job. |
