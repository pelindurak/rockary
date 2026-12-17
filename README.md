# Rockary

Send a photo of a rock. An AI rates it out of 10, great rocks earn a medal, and the best 100 rocks go on a global leaderboard.

Built for Merry Shipmas, starting from [nerdconf/shipmas-starter](https://github.com/nerdconf/shipmas-starter).

| Folder | What's in it |
|---|---|
| [`fetch-agent/`](fetch-agent/) | The ASI:One agent, hosted on Agentverse, and its [spec](fetch-agent/ROCKARY-AGENT-SPEC-for-Claude-Code.md) |
| [`website/`](website/) | The website and Rating API, built with Shelled, and its [spec](website/ROCKARY-WEBSITE-SPEC-for-Shelled.md) |
| [`shared/`](shared/) | What both sides use: the [shared spec](shared/ROCKARY-SHARED-SPEC.md), the name blocklist and the medal images |
| [`ai-system/`](ai-system/) | Planning files from the starter |

The website's Rating API does all the rating. The agent only calls it.

Never commit keys or `.env` files.
