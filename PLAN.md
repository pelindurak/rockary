# Project Plan (`PLAN.md`)

Keep this file short and current. Your coding agent reads it before every change.

## Identity

- **Project name:** Rockary
- **One-line pitch:** Anyone who picks up rocks sends a photo and gets a score out of 10. Great rocks earn a medal and a shot at the global top 100.
- **Working public URL:** Site and Rating API live at https://rockary.vercel.app (saved as the project's public link on Merry Shipmas, 18 Dec). Agentverse profile is live: https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile (ASI:One link not verified in incognito yet)
- **Team (1 to 2 builders):** @pelin + @adam-2
  - **@pelin:** Fetch.ai agent on Agentverse / ASI:One (`fetch-agent/`), the medal images (`shared/medals/`), and the Rating API backend and website code with Claude Code (`website/`)
  - **@adam-2:** website design elements and styles, which @pelin builds into the pages
  - **Hosting:** website and Rating API on Vercel; database and card storage on Supabase
- **Main Challenge:** Get your agent hired (`fetch-hired`)
- **Optional Power-Up (0 to 2, 1 recommended):** none. Shelled (`shelled-sweat`) was planned, but no Shelled MCP is used: cards are composited with `sharp` and the medal PNGs are drawn by `shared/medals/make_medals.py`. The website and API code are written with Claude Code.

## 30-Second First-Time Test

Describe the exact path a first-time visitor or judge takes with zero login wall:

1. Open the ASI:One link (no login)
2. Attach a rock photo and send "Rate my rock"
3. See the score in under 15 seconds, plus the medal and the rock-wearing-its-medal card if the rock earns one

## Unified Journey Progress

- [x] **Rung 1 (Day 1):** Working public `v1` live (HTTP 200, zero forced login wall); the private-window test of the site and the ASI:One link is done (builder-confirmed)
- [x] **Rung 2 (Tracking):** Outside-user counter connected via `/ms/build` -> **Connect your app** (`/u.js` in `<head>`, or server-side hashed `/api/v1/public/users`) and confirmed **Connected · live**. The agent sends server-side hashed pings and the dashboard shows 4 outside users (18 Dec); worth a glance at the badge on `/ms/build`. The site also loads the counter script (`u.js`), so web visitors count now that the public link matches the site's hostname; the agent pings only for chat messages, so nobody is counted twice
- [ ] **Rung 3 (Outside Users):** Shared with 5 real target users outside the team (4 counted so far)
- [x] **Rung 4 (2/2/1 Feedback):** Merry Shipmas shows 2 notes given, 4 received and 3 changes logged (21 Dec); the loop is complete
- [ ] **Rung 5 (First Dollar, optional):** Live checkout or payment proof from a real paying user (gold badge on `/ms/leaderboard`)
- [ ] **Rung 6 (Submit + Graduation):** Submitted before close (originally `Sat 19 Dec 23:59 PT`; the organizers extended the deadline by one day) and filled in `NEXT-30-DAYS.md`

## Next 1 Milestone

- **Status (2026-12-21):** Merry Shipmas shows 4 shipped versions, 8 real users, 5 testers, and the 2/2/1 feedback loop complete. The project is ready to submit but not submitted yet (builder only; closes Mon 21 Dec 10:59 Istanbul). The ship log was rebuilt from git on 21 Dec; see `SHIP-LOG.md`. Since the last logged leaderboard and scoring work (19 Dec), git shows: rock removal, faster ratings, the judge's reason, a bad-rock Try again flow, a two-column layout and demo page updates. Not checked: whether the 21 Dec commits are deployed to production. Still to do: submit, add the ASI:One proof link in the final submission, then fill in `NEXT-30-DAYS.md`.
- **Goal:** Submit, then use the weekly loop to pick the one change that moves the outside-user count.
- **User signal behind it:** Two of three testers missed the button to upload their own rock on the demo page, so it was relabeled "Upload your own rock". One reviewer found the embedded demo blank at first and suggested a loading hint and a sample rock photo (not built yet).
- **Done when:** The submission is in, `NEXT-30-DAYS.md` is filled in, and the live site and ASI:One link still work in an incognito window.
