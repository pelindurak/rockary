# Project Plan (`PLAN.md`)

Keep this file short and current. Your coding agent reads it before every change.

## Identity

- **Project name:** Rockary
- **One-line pitch:** Anyone who picks up rocks sends a photo and gets a score out of 10. Great rocks earn a medal and a shot at the global top 100.
- **Working public URL:** Agentverse profile is live: https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile (ASI:One link not verified yet)
- **Team (1 to 2 builders):** @pelin + @adam-2
  - **@adam-2:** website and Rating API, built in Shelled (`website/`)
  - **@pelin:** Fetch.ai agent on Agentverse / ASI:One (`fetch-agent/`) and the medal images (`shared/medals/`)
- **Main Challenge:** Get your agent hired (`fetch-hired`)
- **Optional Power-Up (0 to 2, 1 recommended):** Build with Shelled (`shelled-sweat`)

## 30-Second First-Time Test

Describe the exact path a first-time visitor or judge takes with zero login wall:

1. Open the ASI:One link (no login)
2. Attach a rock photo and send "Rate my rock"
3. See the score in under 15 seconds, plus the medal and the rock-wearing-its-medal card if the rock earns one

## Unified Journey Progress

- [ ] **Rung 1 (Day 1):** Working public `v1` live (HTTP 200, zero forced login wall)
- [ ] **Rung 2 (Tracking):** Outside-user counter connected via `/ms/build` -> **Connect your app** (`/u.js` in `<head>`, or server-side hashed `/api/v1/public/users`) and confirmed **Connected · live**
- [ ] **Rung 3 (Outside Users):** Shared with 5 real target users outside the team
- [ ] **Rung 4 (2/2/1 Feedback):** Gave 2 peer notes, received 2 peer notes, shipped `v2` driven by feedback
- [ ] **Rung 5 (First Dollar, optional):** Live checkout or payment proof from a real paying user (gold badge on `/ms/leaderboard`)
- [ ] **Rung 6 (Submit + Graduation):** Submitted before close (`Sat 19 Dec 23:59 PT` / `Sun 20 Dec 07:59 UTC`) and filled in `NEXT-30-DAYS.md`

## Next 1 Milestone

- **Goal:** Agent live on Agentverse with the Chat Protocol and reachable at its ASI:One link
- **User signal behind it:** None yet. This is the first working link.
- **Done when:** The link opens Rockary (not the general assistant) in an incognito window, and the Agentverse profile returns HTTP 200
