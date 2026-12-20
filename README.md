# Rockary

![A row of cartoon rocks, some wearing medals](images/RockaryBannerPic.png)

Send a photo of a rock. An AI rates it out of 10, great rocks earn a medal, and the best 100 rocks go on a global leaderboard.

No account needed.

- **Website:** https://rockary.vercel.app
- **Leaderboard:** https://rockary.vercel.app/leaderboard
- **Demo** (simulated walkthrough, nothing is saved): https://rockary.vercel.app/demo
- **ASI:One agent:** [Rockary on Agentverse](https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile) (`@rockary`)

No faces in photos, please. Photos on the leaderboard are public.

## How it works

1. You upload a photo on the website, or send it to the agent in ASI:One.
2. An AI judge scores the rock's color, shape, texture and pattern, following [`ROCK-SCORING-RULES.md`](ROCK-SCORING-RULES.md). Damaged rocks have their score capped.
3. A rock that scores well earns a medal, and you get a card of your rock wearing it.

| Score | Medal |
|---|---|
| 9.6 and up | Diamond |
| 8.0 and up | Gold |
| 6.5 and up | Silver |
| 5.0 and up | Bronze |
| Below 5.0 | Bad rock |

4. A rock that is not a bad rock and makes the top 100 goes on the leaderboard by itself. You can then give it a 3-letter name and a short comment.

## Built with

- **Website and Rating API:** Next.js on Vercel
- **Database and card storage:** Supabase
- **Judge and chat:** ASI:One
- **Agent:** Python, hosted on Agentverse
- **Cards:** composited with `sharp`, using MobileSAM to find the rock's outline

The website's Rating API does all the rating. The agent only calls it.

## What's in the repo

| Folder | What's in it |
|---|---|
| [`website/`](website/) | The website and Rating API, with [setup notes](website/README.md) and the [spec](website/ROCKARY-WEBSITE-SPEC.md) |
| [`fetch-agent/`](fetch-agent/) | The ASI:One agent and its [spec](fetch-agent/ROCKARY-AGENT-SPEC-for-Claude-Code.md) |
| [`agent-tests/`](agent-tests/) | A test for the agent's chat handler. It lives outside `fetch-agent/` on purpose: `avctl hosting deploy` uploads every `.py` file in that folder, and this test would crash the hosted agent |
| [`shared/`](shared/) | What both sides use: the [shared spec](shared/ROCKARY-SHARED-SPEC.md), name blocklist, medal images and segmentation models |
| Root files | `PLAN.md` (current plan), `SHIP-LOG.md` (version history), `NEXT-30-DAYS.md` (post-launch plan), `AGENTS.md` (rules for coding agents) |

## Development

Website, from `website/`:

```bash
npm install
cp .env.example .env.local   # then fill in your own values
npm run dev
```

You need an ASI:One API key and a Supabase project with [`website/supabase/schema.sql`](website/supabase/schema.sql) run in its SQL editor.

Checks:

```bash
cd website && npm test && npm run typecheck
cd fetch-agent && python test_rockary.py
python agent-tests/test_agent_handler.py   # from the repo root
```

The agent's secrets are listed in [`fetch-agent/.env.example`](fetch-agent/.env.example) and are set on Agentverse.

Never commit keys or `.env` files.

## Credits

Built by [@pelindurak](https://github.com/pelindurak) and a teammate for Merry Shipmas, starting from [nerdconf/shipmas-starter](https://github.com/nerdconf/shipmas-starter).
