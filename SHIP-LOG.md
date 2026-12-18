# Ship Log (`SHIP-LOG.md`)

Public build history (may be summarized for Wrapped). Log every deployed version that real users can try. Keep entries factual and concise. Never include raw PII, external links from peer feedback, or private sponsor tech bugs (Linq, Fetch.ai/Agentverse/ASI:One, Nebius Token Factory, Shelled AI bugs go only in private `sponsor_feedback`).

## v1 (2026-12-18) - live, final checks pending

- **Working public URL:** Rating API and site: https://rockary.vercel.app (home page returns HTTP 200; `/api/rate` is POST-only). Agentverse profile: https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile
- **What shipped:** The first end-to-end slice, built over 17-18 Dec: an agent that takes a rock photo and calls the Rating API; the Rating API (`POST /api/rate`) with scoring, an AI judge, a name blocklist, card generation and Supabase storage (four tables plus a public `cards` bucket); five medal graphics (bad rock, bronze, silver, gold, diamond). Deployed on Vercel and Supabase, with the agent running on Agentverse (revision 7). The site shrinks every photo to about 800 KB before judging. The agent politely declines photos over about 3.2 MB. Only great rocks earn a medal.
- **User or peer signal:** In the builder's own test, a 2.4 MB photo got a score and card, and a 4.5 MB photo got the polite "too big" message. Known gap: photos between about 3.2 MB and 5 MB (common for phone cameras) are turned away; a direct-upload path would fix it.
- **Verification:** Website tests pass (21 tests plus type check, re-run 18 Dec). The agent's tests (17) were reported passing in the deploy session; not re-run here. Home page checked live (HTTP 200). Full incognito 30-second test on the public ASI:One link: not run yet.
- **Telemetry check:** Server-side hashed pings from the agent are sending; the Merry Shipmas dashboard counts 4 outside users on 18 Dec. The "Connected · live" badge on `/ms/build` has not been checked by me.
- **Journey note (optional, for Wrapped):** Deciding early that the website's Rating API does all the rating and the agent only calls it kept the two halves of the team from blocking each other.

## v2 (YYYY-MM-DD)

- **Working public URL:** [https://...]
- **What shipped:** [Concrete improvement driven by real feedback]
- **User or peer signal:** [Paraphrased struggle from real users or peer testers in v1]
- **Verification:** [Checks run + confirmed live in incognito]
- **Journey note (optional, for Wrapped):** [1 honest sentence on what changed your thinking; never sponsor bugs]
