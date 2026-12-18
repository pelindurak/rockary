# Ship Log (`SHIP-LOG.md`)

Public build history (may be summarized for Wrapped). Log every deployed version that real users can try. Keep entries factual and concise. Never include raw PII, external links from peer feedback, or private sponsor tech bugs (Linq, Fetch.ai/Agentverse/ASI:One, Nebius Token Factory, Shelled AI bugs go only in private `sponsor_feedback`).

## v1 (2026-12-18) - in progress, not yet verified live

- **Working public URL:** Agentverse profile is live: https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile (ASI:One link and Vercel deploy of the Rating API still to be confirmed)
- **What shipped:** The first end-to-end slice, built over 17-18 Dec: an agent that takes a rock photo and calls the Rating API; the Rating API (`POST /api/rate`) with scoring, an AI judge, a name blocklist, card generation and Supabase storage; five medal graphics (bad rock, bronze, silver, gold, diamond). Photos are shrunk to 800 KB and agent uploads are capped to keep replies fast. Only great rocks earn a medal.
- **User or peer signal:** None yet. Hypothesis: people who pick up rocks will send a photo for a quick score, and a medal on the card makes them share it.
- **Verification:** Unit tests exist for scoring, the judge and the rate flow (`website/tests/`) and for the agent (`fetch-agent/test_rockary.py`). Incognito 30-second test on the public link: not run yet.
- **Telemetry check:** Not connected yet (outside-user counter pending).
- **Journey note (optional, for Wrapped):** Deciding early that the website's Rating API does all the rating and the agent only calls it kept the two halves of the team from blocking each other.

## v2 (YYYY-MM-DD)

- **Working public URL:** [https://...]
- **What shipped:** [Concrete improvement driven by real feedback]
- **User or peer signal:** [Paraphrased struggle from real users or peer testers in v1]
- **Verification:** [Checks run + confirmed live in incognito]
- **Journey note (optional, for Wrapped):** [1 honest sentence on what changed your thinking; never sponsor bugs]
