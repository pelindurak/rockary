# Ship Log (`SHIP-LOG.md`)

Public build history (may be summarized for Wrapped). Log every deployed version that real users can try. Keep entries factual and concise. Never include raw PII, external links from peer feedback, or private sponsor tech bugs (Linq, Fetch.ai/Agentverse/ASI:One, Nebius Token Factory, Shelled AI bugs go only in private `sponsor_feedback`).

## v1 (2026-12-18) - live, final checks pending

- **Working public URL:** Rating API and site: https://rockary.vercel.app (home page returns HTTP 200; `/api/rate` is POST-only). Agentverse profile: https://agentverse.ai/agents/details/agent1qd5q9qvcuyuv7fep9a2dqwugkfhun2zra52ezx4emhn8xqt9jd9rudygy5u/profile
- **What shipped:** The first end-to-end slice, built over 17-18 Dec: an agent that takes a rock photo and calls the Rating API; the Rating API (`POST /api/rate`) with scoring, an AI judge, a name blocklist, card generation and Supabase storage (four tables plus a public `cards` bucket); five medal graphics (bad rock, bronze, silver, gold, diamond). Deployed on Vercel and Supabase, with the agent running on Agentverse (revision 7). The site shrinks every photo to about 800 KB before judging. The agent politely declines photos over about 3.2 MB. Only great rocks earn a medal.
- **User or peer signal:** In the builder's own test, a 2.4 MB photo got a score and card, and a 4.5 MB photo got the polite "too big" message. Known gap: photos between about 3.2 MB and 5 MB (common for phone cameras) are turned away; a direct-upload path would fix it.
- **Verification:** Website tests pass (21 tests plus type check, re-run 18 Dec). The agent's tests (17) were reported passing in the deploy session; not re-run here. Home page checked live (HTTP 200). Full incognito 30-second test on the public ASI:One link: not run yet.
- **Telemetry check:** Server-side hashed pings from the agent are sending; the Merry Shipmas dashboard counts 4 outside users on 18 Dec. The "Connected · live" badge on `/ms/build` has not been checked by me.
- **Journey note (optional, for Wrapped):** Deciding early that the website's Rating API does all the rating and the agent only calls it kept the two halves of the team from blocking each other.

## v2 (2026-12-18) - live

- **Working public URL:** https://rockary.vercel.app
- **What shipped:** Photos of 3.2 to 8 MB are now accepted: the agent sends them straight to private storage and the API rates them from there, deleting the upload as soon as it is read. The website shrinks photos in the browser to about 800 KB before sending. The duplicate check hashes the shrunk photo, so a re-saved copy of a rated photo is a repeat. Faster and cheaper: the AI sees a smaller 1024 px copy with a capped reply, the card is a JPEG instead of a PNG (about 105 KB against about 1.7 MB in a test), the rate-limit check is one database call that runs while the photo shrinks, the card upload and the row save run together, and each rating logs its step timings.
- **User or peer signal:** The builder's own test: a 4.5 MB phone-size photo got "too big" instead of a rating. Speed and cost came from a code review of the rating path and the builder's live timings, not from outside-user feedback.
- **Verification:** Website tests (36) and type check pass; agent tests (21) pass. On 18 Dec the builder sent two 4.3 to 4.6 MB photos through the live agent after merging to `main`; both were rated. The rating call took about 3.0 s on the server (4.7 s before the last two speed changes), and the agent's whole job for a big photo took about 6.5 s (7 to 8 s before). The end-to-end time in the chat app was not re-timed after the speed changes. Not run yet: the incognito 30-second test on the public link, and a photo in the 3.2 to 8 MB range from a phone camera.
- **Journey note (optional, for Wrapped):** Logging how long each step took turned a guess about the slow part (a region mismatch) into a clear answer, and the guess was wrong.
