# Project Plan (`PLAN.md`)

Keep this file short and current. Your coding agent reads it before every change.

## Identity

- **Project name:** Rockary
- **One-line pitch:** Anyone who picks up rocks sends a photo and gets a score out of 10. Great rocks earn a medal and a shot at the global top 100.
- **Working public URL:** Site and Rating API live at https://rockary.vercel.app (saved as the project's public link on Merry Shipmas, 18 Dec). Agentverse profile is live: https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile (ASI:One link not verified in incognito yet)
- **Team (1 to 2 builders):** @pelin + @adam-2
  - **@pelin:** Fetch.ai agent on Agentverse / ASI:One (`fetch-agent/`), the medal images (`shared/medals/`) and jingles (`shared/jingles/`), and the Rating API backend and website code with Claude Code (`website/`)
  - **@adam-2:** website design elements and styles, which @pelin builds into the pages
  - **Hosting:** website and Rating API on Vercel; database and card storage on Supabase
- **Main Challenge:** Get your agent hired (`fetch-hired`)
- **Optional Power-Up (0 to 2, 1 recommended):** Build with Shelled (`shelled-sweat`), using MCPs from Shelled's Merry Shipmas list. The website and API code are written with Claude Code.
  - **Eye.Art** (image generation, `https://eye.art/api/eye-mcp`): the card image, where the rock wears its medal, and the five medal PNGs. The medal PNG overlay is the fallback when generation is too slow or fails.
  - **Sheep Music** (music generation, `https://sheep.music/mcp`): a short celebration jingle for each medal, made once. Bad rocks get none.

## 30-Second First-Time Test

Describe the exact path a first-time visitor or judge takes with zero login wall:

1. Open the ASI:One link (no login)
2. Attach a rock photo and send "Rate my rock"
3. See the score in under 15 seconds, plus the medal and the rock-wearing-its-medal card if the rock earns one

## Unified Journey Progress

- [ ] **Rung 1 (Day 1):** Working public `v1` live (HTTP 200, zero forced login wall). Site and agent are live and the public link (the site) is saved on Merry Shipmas; still to do: a private-window test of the site and of the ASI:One link, then ship v1 on the Merry Shipmas web page (builder only)
- [x] **Rung 2 (Tracking):** Outside-user counter connected via `/ms/build` -> **Connect your app** (`/u.js` in `<head>`, or server-side hashed `/api/v1/public/users`) and confirmed **Connected · live**. The agent sends server-side hashed pings and the dashboard shows 4 outside users (18 Dec); worth a glance at the badge on `/ms/build`. The site also loads the counter script (`u.js`), so web visitors count now that the public link matches the site's hostname; the agent pings only for chat messages, so nobody is counted twice
- [ ] **Rung 3 (Outside Users):** Shared with 5 real target users outside the team (4 counted so far)
- [ ] **Rung 4 (2/2/1 Feedback):** Gave 2 peer notes, received 2 peer notes, shipped `v2` driven by feedback
- [ ] **Rung 5 (First Dollar, optional):** Live checkout or payment proof from a real paying user (gold badge on `/ms/leaderboard`)
- [ ] **Rung 6 (Submit + Graduation):** Submitted before close (`Sat 19 Dec 23:59 PT` / `Sun 20 Dec 07:59 UTC`) and filled in `NEXT-30-DAYS.md`

## Next 1 Milestone

- **Status (2026-12-19):** Done: the API is deployed on Vercel with Supabase behind it, the agent is live on Agentverse pointing at it, a test photo returned a score and card, and telemetry shows 4 outside users. v2 is also live (details below), but it came from the builder's own test and timings, not peer feedback. Still to do: a private-window test of the site and the ASI:One link, ship v1 on the Merry Shipmas web page (the public link is saved), then the peer feedback of Rung 4 (2 notes given, 2 received, a version shipped from that feedback), which the builder handles, then submit. The website now has the cave-wall look and the leaderboard, built 18 Dec: a rock that makes the top 100 goes on the board automatically (website and ASI:One alike), and its owner then sets a name and comment (a panel on the website, an interactive card in ASI:One). The home page shows the top 10 with a "See the top 100" button. It is live as of 19 Dec: the updated `schema.sql` and `backfill-board.sql` were run in Supabase, the website was deployed to production, and `agent.py` and `rockary.py` were re-uploaded to Agentverse (revision 17); not yet tried end to end (a real rating landing on the board, the interactive card in ASI:One). v4 (19 Dec) is live too: the judge now follows `ROCK-SCORING-RULES.md` (color, shape, texture and pattern, weighted, with a damage cap; no size score), the `texture` column migration was run, and the website and agent were redeployed (agent revision 22); real rock photos have not been judged against the rules yet. Not built yet: the feedback page, the admin page, the medal jingle, and the four sub-scores, download button and "How scoring works" panel on the website. Submission closes Sun 20 Dec 07:59 UTC (10:59 Istanbul).
- **Goal:** Try the deployed leaderboard live (rate a rock, see it on `/leaderboard`, set its name, check the ASI:One card), finish v1 verification, then keep shipping from feedback. v2 is live (18 Dec): photos up to 8 MB via direct upload to Supabase, browser-side shrinking on the website, and speed and cost fixes (smaller AI image, JPEG card, one-call rate limit, step timing logs). A 4.4 MB test photo was rated on the live agent in about 6.3 s of agent time (about 10 s before the link path, where the server downloads the photo straight from the host the chat app serves it from). The `AI_IMAGE_SIDE` setting is there to test a smaller AI image later. A daily cleanup job is live (unclaimed ratings and cards are deleted after 7 days); its first real deletions come about a week after the first ratings. The agent also answers casual text with a short in-character reply; it is deployed but not yet seen working in a live chat.
- **User signal behind it:** The builder's own test: a 4.5 MB phone-size photo got "too big" instead of a rating. Outside-user feedback should now steer what v2 does next.
- **Done when (v1):** In an incognito window, the ASI:One link opens Rockary (not the general assistant), a rock photo gets its score and card in under 15 seconds, and the Agentverse profile returns HTTP 200
