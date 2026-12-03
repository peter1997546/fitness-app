# Agent instructions

| Rule | Enforced by |
| --- | --- |
| Boot inputs (`.cursor/skills`, `.cursor/agents`, `.cursor/rules`, `.cursor/hooks`, `.cursor/hooks.json`, and every VM file in `.cursor/cloud-agent/vm-manifest.txt`) are visible to the next Cloud Agent only after a draft environment build that runs `scripts/install-cloud-agent-vm.sh` is activated by the user. Writing the home copy alone does not count. | `scripts/check-cloud-agent-boot.sh`, executed in CI and by `.cursor/hooks.json` on `sessionStart` and `stop` |
