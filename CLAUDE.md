Read @AGENTS.md before making changes.

## Commits

- Keep commit messages short: one line.
- Do not add AI attribution, such as "made by Claude" or `Co-Authored-By` lines.

## Vercel

- `vercel` CLI is installed and logged in. Use it yourself to deploy and manage the website and Rating API (live at https://rockary.vercel.app); never tell the user to use the Vercel dashboard.
- The site lives in `website/`. Run `vercel` commands from there. If `website/.vercel/` is missing, run `vercel link` first (`.vercel/` is gitignored).
- Deploy to production with `vercel --prod`. Check with `vercel ls`, `vercel inspect <url>` and `vercel logs <url>`. Manage env vars with `vercel env` (never print or commit secret values). Run `vercel <command> --help` for flags.
- If `vercel whoami` fails, ask the user to run `vercel login`.

## Agentverse

- `avctl` is installed and logged in. Use it to deploy and manage the Rockary agent; never tell the user to paste files into the Agentverse editor.
- Agent address: `agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u` (handle `rockary`).
- Deploy from `fetch-agent/` with `avctl hosting deploy -f agent.py,rockary.py`. It reads the address from `fetch-agent/.avctl/config.toml`, updates the existing agent, uploads `README.md` as its profile, and stops and restarts it by itself, so never stop or start it by hand. `avctl hosting push` is refused (400) while the agent is running; do not use it. Then check `avctl hosting status <address>` and `avctl hosting logs <address>`. Run `avctl <command> --help` for flags.
- If `avctl auth status` says logged out, ask the user to run `avctl auth login`.
