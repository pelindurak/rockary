# Ship Log (`SHIP-LOG.md`)

Public build history (may be summarized for Wrapped). Log every deployed version that real users can try. Keep entries factual and concise. Never include raw PII, external links from peer feedback, or private sponsor tech bugs (Linq, Fetch.ai/Agentverse/ASI:One, Nebius Token Factory, Shelled AI bugs go only in private `sponsor_feedback`).

**How this log was rebuilt (21 Dec):** Every "What shipped" line below comes from commit messages in `git log`, grouped by day. "Signals" come only from the Merry Shipmas data. Verification notes say what git can show; test results and live checks are not recorded in git, so they are not claimed here. Merry Shipmas shows 4 shipped versions. Its per-version history cannot be read through the MCP, so the entries below are not mapped to its version numbers. The names v2, v3 and v4 are used where a commit message uses them. Git has a `v1` tag on commit `08dfb60` (19 Dec, the demo page).

**Public URL:** https://rockary.vercel.app (Rating API and site). Agentverse profile: https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile

## Real signals (from Merry Shipmas, 21 Dec)

- **Numbers:** 8 real users, 5 testers, 4 shipped versions. Feedback: 2 given, 4 received, 3 changes logged (the 2/2/1 loop is complete).
- **Tester note about the demo page:** Two of three testers did not see the "Upload to website" button on the demo page, so they could not try the flow themselves. The builder relabeled it "Upload your own rock". Git: `e96051f` (20 Dec) adds "Upload your own rock" buttons to the demo page.
- **One reviewer's note (paraphrased):** The embedded demo panel was blank at first, and the demo was clear once opened in its own tab. They liked the cave-painting style and the simulated ASI:One chat. They suggested a loading hint for a slow embed and a sample rock photo for people without one. Git shows no commit for either suggestion yet.
- **Builder's lesson:** People review websites faster than expected.

## 17 Dec - planning, medals, agent README

- **What shipped:** Planning kit and `PLAN.md`. Agent README rewritten for end users, and the agent folder renamed to `fetch-agent/`. Only great rocks earn a medal, so medal levels are hidden in the website spec. Medal graphics and the script that draws them. Banner and profile images. Team split added to `PLAN.md`.
- **Signal:** None recorded.
- **Verification:** Not recorded in git.

## 18 Dec (day) - Rating API and v2 speed work

- **What shipped:** `POST /api/rate` (Next.js, Supabase) with the agent calling it. Switch to Claude Code on Vercel and Supabase. Agent config and rules for `avctl`, agent `pyproject.toml`. Photos shrunk to 800 KB, agent uploads capped, photo size logged. Direct photo upload and speed fixes, agent step timings, the card and the rating saved together, and a configurable AI image size. Photos rated by link from allowed hosts, with a log of why a link was refused. A daily cleanup of unclaimed ratings and old cards. The coin size tip was removed from the agent and website copy. Stone-collector chat for casual text, using `asi1-mini`. `408a98d` is titled "Log v2 as live with measured timings".
- **Signal:** None recorded. The earlier log named the builder's own 4.5 MB photo test as the reason; that is not in git, so treat it as unconfirmed.
- **Verification:** Not recorded in git. The earlier log quoted timings (about 6.3 s for a 4.4 MB photo); those are not in git either.

## 18 Dec (night) - cave-wall look and leaderboard ("v3")

- **What shipped:** Cave-wall look for the website. Leaderboard with claim and leaderboard API, a join panel and a page. Top 10 on the home page with a "See the top 100" button. Top-100 rocks go on the board automatically, and the name and comment are set through a panel or an ASI:One interactive card. ASI:One interactive-cards documentation. Docs for `avctl` and the Vercel CLI added to `CLAUDE.md`. `fc57f37` (19 Dec, 00:59) is titled "Mark leaderboard v3 live".
- **Signal:** None recorded.
- **Verification:** Not recorded in git.

## 19 Dec - rules-based scoring ("v4"), polish, medal placement, demo page

- **What shipped:**
  - Scoring: `ROCK-SCORING-RULES.md` added and refined with good and bad rock examples. The judge uses it, with texture replacing size, a weighted score and a damage cap. `d31bb3e` is titled "Update docs for rules-based scoring: v4 ship log".
  - Agent: shows the medal after saving, remembers the last rock, sends a top-100 name card, links to the leaderboard when a rock makes the board, sends the result and name card in one message, and leads with "send 3 letters". Unnamed rocks show as ROK.
  - Website: a 3-letter name input replaced the letter spinners. Leaderboard rows fixed for small phones. The home top 10 refreshes after an upload makes the board. Scroll performance work (lower flicker rate, fewer blend modes, cached layers). A "Download image" button on the result screen. Logo and hand images on the home page. The medal jingle, sub-scores and scoring panel were dropped from the spec.
  - Cards: medal placement tuned to the rock's front. The ribbon is cut at the rock's real outline with MobileSAM, with an ellipse as fallback. A `card-test` script draws a card from a local photo.
  - A demo page with an animated walkthrough player (`08dfb60`, tagged `v1` in git).
- **Signal:** None recorded.
- **Verification:** Not recorded in git.

## 20 Dec - chat fixes, speed, rock removal, README

- **What shipped:**
  - Chat: fixed name capture, photo retry and error text. Added rock removal and a phone filter. The agent asks before deleting a rock in chat, and the site hides the card after removal. The single-message chat reply was restored. Fingerprint matching for re-saved photos, a per-minute limit, and the default name set to ROK.
  - Speed: the rock is cut out while the AI judges, and chat replies at once.
  - Website: design errors fixed (popup, scrolling, focus, buttons, icons, spec gaps). Scroll-to-top on the leaderboard. The "rate another" button and the home ASI:One link were removed. New OG image.
  - Demo page: "Upload your own rock" buttons (`e96051f`).
  - Docs: root README rewritten and then expanded with scoring, architecture, API and setup. Credits removed. Docs corrected to say cards are composited with `sharp`. `fetch_users_ping.py` added to the agent deploy command. Turbopack tracing warning silenced.
- **Signal:** The tester note about the demo-page button (see above). `e96051f` is the matching change.
- **Verification:** Not recorded in git.

## 21 Dec - judge's reason, bad-rock flow, layout, demo page

- **What shipped:** The judge's reason is saved with each rating and shown in the agent reply. The upload box is replaced by a pending rock card, and a bad rock shows text with a "Try again" button (a fix makes Try again reopen the upload). The upload box is hidden while judging. Two-column layout on desktop, with the home boxes queueing in two columns and the leaderboard spanning the last row. The leaderboard button now reads "Go back to main page". The "Removed" box is gone after deleting a rock. Example ASI:One chat link updated. Demo page: intro and "Try it for real", three columns on wide screens, one column below 1100 px, the rock wearing the medal using the real card placement, and the ribbon running over the rock's top edge.
- **Signal:** None recorded. The reviewer's embed and sample-photo suggestions have no matching commit.
- **Verification:** Not recorded in git. Whether these commits are deployed to production was not checked in this pass.
