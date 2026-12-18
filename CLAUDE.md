Read @AGENTS.md before making changes.

## Commits

- Keep commit messages short: one line.
- Do not add AI attribution, such as "made by Claude" or `Co-Authored-By` lines.

## Agentverse

- `avctl` is installed and logged in. Use it to deploy and manage the Rockary agent; never tell the user to paste files into the Agentverse editor.
- Agent address: `agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u` (handle `rockary`).
- Deploy from `fetch-agent/`: `avctl hosting push <address> -f agent.py,rockary.py`. Pushing deploys and restarts the agent by itself, so never stop or start it by hand. Then check `avctl hosting status <address>` and `avctl hosting logs <address>`. Run `avctl <command> --help` for flags.
- If `avctl auth status` says logged out, ask the user to run `avctl auth login`.
