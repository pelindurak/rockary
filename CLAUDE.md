Read @AGENTS.md before making changes.

## Commits

- Keep commit messages short: one line.
- Do not add AI attribution, such as "made by Claude" or `Co-Authored-By` lines.

## Vercel

- `vercel` CLI is installed and logged in (team `shippers2`, project `rockary`, production URL https://rockary.vercel.app). Use it yourself to deploy and manage the website and Rating API; never tell the user to use the Vercel dashboard. The Vercel plugin and the Vercel MCP server (`https://mcp.vercel.com`, needs `/mcp` login once) are also set up for Claude Code.
- The project's Root Directory setting is `website`, so deploy from the **repo root**, never from `website/`: `vercel deploy --prod --yes`. The repo root is linked already (`.vercel/` is git-ignored). Then check https://rockary.vercel.app loads.
- Never run `vercel link --yes` without `--project rockary`: it creates a new project.
- Env vars (Supabase keys and others) are set on the project. Manage them with `vercel env`; never print them or put them in files.
- Check with `vercel ls`, `vercel inspect <url>` and `vercel logs <url>`. Run `vercel <command> --help` for flags.
- If `vercel whoami` says logged out, ask the user to run `vercel login`.

## Agentverse

- `avctl` is installed and logged in. Use it to deploy and manage the Rockary agent; never tell the user to paste files into the Agentverse editor.
- Agent address: `agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u` (handle `rockary`).
- Run `avctl auth status` first. Deploy from `fetch-agent/` with `avctl hosting deploy -f agent.py,rockary.py,fetch_users_ping.py --name "Rockary"`; always pass `--name`, because it defaults to "My Locally-Built Agent". It reads the address from `fetch-agent/.avctl/config.toml`, updates the existing agent, uploads `README.md` as its profile, and stops and restarts it by itself, so never stop or start it by hand. `avctl hosting push` is refused (400) while the agent is running; do not use it. Then check `avctl hosting status <address>` and `avctl hosting logs <address>`. Run `avctl <command> --help` for flags.
- Never use `avctl hosting refine`: it regenerates the code on Agentverse and may drop local fixes.
- Keep real keys out of `.env` if it is ever uploaded with the code; use `avctl hosting secret set`.
- If `avctl auth status` says logged out or expired, ask the user to run `avctl auth login`.
