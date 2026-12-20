# Rockary

![A row of cartoon rocks, some wearing medals](images/RockaryBannerPic.png)

Send a photo of a rock. An AI rates it out of 10, great rocks earn a medal, and the best 100 rocks go on a global leaderboard.

No account needed.

- **Website:** https://rockary.vercel.app
- **Leaderboard:** https://rockary.vercel.app/leaderboard
- **Demo** (simulated walkthrough, nothing is saved): https://rockary.vercel.app/demo
- **ASI:One agent:** [Rockary on Agentverse](https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile) (`@rockary`)

No faces in photos, please. Photos on the leaderboard are public.

## Contents

- [Try it](#try-it)
- [Scoring and medals](#scoring-and-medals)
- [Leaderboard](#leaderboard)
- [How it's built](#how-its-built)
- [What happens during a rating](#what-happens-during-a-rating)
- [API](#api)
- [Privacy and safety](#privacy-and-safety)
- [What's in the repo](#whats-in-the-repo)
- [Development](#development)

## Try it

**On the website:** open https://rockary.vercel.app, upload a photo of one rock, and wait a few seconds.

**In ASI:One:** send a photo of a rock to `@rockary`.

You get a score out of 10. A rock that scores 5.0 or more also earns a medal, and you get a card of your rock wearing it, which you can download. No rock at hand? The [demo](https://rockary.vercel.app/demo) walks through it.

## Scoring and medals

An AI judge follows the written rules in [`ROCK-SCORING-RULES.md`](ROCK-SCORING-RULES.md). The judge gives four category scores and says how damaged the rock is. The server, not the AI, computes the final score.

| Category | Weight | What scores well |
|---|---|---|
| Colour | 30% | Vivid, several colours, crystal-like |
| Shape | 25% | Round, no sharp edges |
| Texture | 25% | Smooth, shiny, no cracks or holes |
| Pattern | 20% | Consistent bands, spots or swirls |

Size is not scored. A broken rock is capped at 6 (small chip or crack) or 4 (split, large piece missing or crumbling).

| Score | Medal |
|---|---|
| 9.6 and up | Diamond |
| 8.0 to 9.5 | Gold |
| 6.5 to 7.9 | Silver |
| 5.0 to 6.4 | Bronze |
| Below 5.0 | Bad rock |

The judge rejects photos that are not of a natural rock, show a face or unsafe content, are too blurry or dark, or have no single main rock.

To change how rocks are judged, edit the rules file and redeploy. The weights and damage cap are also in [`website/lib/scoring.ts`](website/lib/scoring.ts), so change both together.

## Leaderboard

- A rock that is not a bad rock and makes the top 100 goes on the board by itself. There is no joining step.
- Rocks from the website and from ASI:One share one board.
- For 30 minutes after rating, you can set a 3-letter name and a comment of up to 5 words, or remove the rock.
- Until then the entry shows `???` and a short caveman-style hint from the AI.
- Names are checked against a blocklist. Comments are checked for rude words, links and phone numbers.
- In ASI:One, name and comment are set with an interactive card, with a plain-text fallback. Send `remove` to take the rock down.

## How it's built

```mermaid
sequenceDiagram
    actor U as You
    participant F as Website or ASI:One agent
    participant A as Rating API
    participant J as AI judge
    participant D as Supabase

    U->>F: Send a rock photo
    F->>A: Pass it on
    A->>J: Judge this rock
    J-->>A: Category scores
    A->>D: Save rating and card
    A-->>F: Score, medal and card
    F-->>U: Show it where you started
```

| Piece | What it does | Technology |
|---|---|---|
| Website | Upload, result and leaderboard pages | Next.js and React on Vercel |
| Rating API | All judging, scoring, cards and leaderboard logic | Next.js route handlers on Vercel |
| Agent | Takes photos and messages in ASI:One and calls the Rating API | Python (`uagents`), hosted on Agentverse |
| AI judge and chat | Scores photos; answers casual messages in a stone collector's voice | ASI:One |
| Database and storage | Ratings, leaderboard, card pictures | Supabase |
| Cards | Puts the medal on the photo, following the rock's outline | `sharp` and MobileSAM |

The website's Rating API does all the rating. The agent only calls it, so both places score the same way.

## What happens during a rating

1. The photo arrives from the website or the agent (up to 8 MB). The website shrinks it in the browser first.
2. The API checks the per-minute rate limit and shrinks the photo.
3. A photo that was rated before gets the same result, with no new AI call. The server recognises it by an exact match of its shrunk copy, or else by a visual fingerprint, so a re-saved or resized copy also matches.
4. The AI judge scores a smaller copy of the photo, or rejects it.
5. The server computes the score and medal, then draws the card.
6. The card and rating are saved, and the rock is added to the board if it makes the top 100.

The agent sends the photo's link when the server is allowed to download from that host, and otherwise uploads the photo itself.

A daily job deletes ratings older than 7 days that never joined the leaderboard, along with their cards.

## API

| Route | What it does | Who can call it |
|---|---|---|
| `POST /api/rate` | Rates a photo | Anyone (10 per minute per IP); the agent with its key (300 per minute) |
| `GET /api/leaderboard` | Lists the board | Anyone |
| `POST /api/entry` | Sets a name and comment, or removes a rock | Holder of the edit token from the rating |
| `POST /api/upload-url` | Gives a one-time upload link for a photo | Agent only |
| `GET /api/cron/cleanup` | Runs the daily cleanup | Vercel Cron only |

Request and response formats are in the [shared spec](shared/ROCKARY-SHARED-SPEC.md).

## Privacy and safety

- No account, email or login.
- Photos go to ASI:One to be judged.
- The card, which includes your photo, is stored. It is public on the leaderboard if your rock makes the top 100.
- IP addresses are used for rate limits only as hashes.
- API keys stay in server environment variables and agent secrets, never in the browser or the repo.
- The server downloads photo links only from approved hosts, over `https`.
- Usage is counted with the Merry Shipmas counter: a script on the website, and hashed sender IDs from the agent.

## What's in the repo

| Path | What's in it |
|---|---|
| [`website/`](website/) | The website and Rating API, with [setup notes](website/README.md) and the [spec](website/ROCKARY-WEBSITE-SPEC.md) |
| [`website/app/`](website/app/) | Pages and API routes |
| [`website/lib/`](website/lib/) | Judging, scoring, cards, leaderboard and cleanup logic |
| [`website/supabase/`](website/supabase/) | Database setup |
| [`website/tests/`](website/tests/) | Website and API tests |
| [`fetch-agent/`](fetch-agent/) | The ASI:One agent and its [spec](fetch-agent/ROCKARY-AGENT-SPEC-for-Claude-Code.md) |
| [`agent-tests/`](agent-tests/) | A test for the agent's chat handler. It lives outside `fetch-agent/` on purpose: `avctl hosting deploy` uploads every `.py` file in that folder, and this test would crash the hosted agent |
| [`shared/`](shared/) | What both sides use: the [shared spec](shared/ROCKARY-SHARED-SPEC.md), name blocklist, medal images and segmentation models |
| [`ROCK-SCORING-RULES.md`](ROCK-SCORING-RULES.md) | How rocks are judged |
| [`PLAN.md`](PLAN.md) | Current plan and status |
| [`SHIP-LOG.md`](SHIP-LOG.md) | Version history and how each version was checked |
| [`NEXT-30-DAYS.md`](NEXT-30-DAYS.md) | Post-launch plan |
| [`AGENTS.md`](AGENTS.md) | Rules for coding agents |

## Development

### Website and API

You need Node.js, an ASI:One API key and a Supabase project.

1. Run [`website/supabase/schema.sql`](website/supabase/schema.sql) in the Supabase SQL editor.
2. Install and start, from `website/`:

```bash
npm install
cp .env.example .env.local   # then fill in your own values
npm run dev
```

[`website/.env.example`](website/.env.example) explains each setting. More on deploying, speed and cleanup is in the [website notes](website/README.md).

### Agent

The agent has no local `.env` file. Its secrets are set directly on Agentverse:

| Secret | What it's for |
|---|---|
| `ROCKARY_API_URL` | Address of the Rating API |
| `ROCKARY_SITE_URL` | Address of the website |
| `AGENT_KEY` | Lets the agent call the API. Must match the website's |
| `ASI_ONE_API_KEY` | Replies to casual messages |
| `MS_PROJECT_ID`, `MS_INGEST_KEY` | Usage counting |

### Checks

Each line starts from the repo root.

```bash
(cd website && npm test && npm run typecheck)
(cd fetch-agent && python test_rockary.py)
python agent-tests/test_agent_handler.py
```

### Deploying

From the repo root (the Vercel project's Root Directory is `website`):

```bash
vercel deploy --prod --yes
```

From `fetch-agent/`:

```bash
avctl hosting deploy -f agent.py,rockary.py,fetch_users_ping.py --name "Rockary"
```

Never commit keys or `.env` files.
