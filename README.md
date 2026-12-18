# Rockary

Send a photo of a rock. An AI rates it out of 10, great rocks earn a medal, and the best 100 rocks go on a global leaderboard.

Built for Merry Shipmas, starting from [nerdconf/shipmas-starter](https://github.com/nerdconf/shipmas-starter).

| Folder | What's in it |
|---|---|
| [`fetch-agent/`](fetch-agent/) | The ASI:One agent, hosted on Agentverse, and its [spec](fetch-agent/ROCKARY-AGENT-SPEC-for-Claude-Code.md) |
| [`website/`](website/) | The website and Rating API on Vercel and Supabase, and its [spec](website/ROCKARY-WEBSITE-SPEC.md) |
| [`agent-tests/`](agent-tests/) | A test for the agent's chat handler. It lives outside `fetch-agent/` on purpose: `avctl hosting deploy` uploads every `.py` file in that folder, and this test would crash the hosted agent |
| [`shared/`](shared/) | What both sides use: the [shared spec](shared/ROCKARY-SHARED-SPEC.md), the name blocklist and the medal images |
| Root files | `PLAN.md` (current plan and next milestone), `SHIP-LOG.md` (version history), `NEXT-30-DAYS.md` (post-launch plan), `AGENTS.md` (rules for coding agents) |

The website's Rating API does all the rating. The agent only calls it.

Never commit keys or `.env` files.
