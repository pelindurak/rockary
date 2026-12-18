# Rockary agent: spec for Claude Code

Give this file to Claude Code together with ROCKARY-SHARED-SPEC.md.
Build a Fetch.ai uAgent that lets people rate rocks inside ASI:One, for the Merry Shipmas "Get your agent hired" (fetch-hired) challenge.

---

## 1. Key rule: the agent is a thin client

The agent does NOT rate rocks itself and holds no rating logic. It:
1. Gets the photo from ASI:One.
2. Sends it to the Rating API (`POST {ROCKARY_API_URL}/rate`, shared spec section 6).
3. Shows the result.
4. When the rock is on the leaderboard (the API puts it there by itself), asks for the 3-letter name and comment with an ASI:One interactive card, and sends them to `POST {ROCKARY_API_URL}/entry`.

All scores, medals, card images, rejection texts and name/comment checks come from the API. Show the API's `message` texts exactly as sent. Never write your own.

The one exception is casual chat (section 7A): the agent may answer free text itself, in a stone-collector voice, through asi1-mini. That never touches scores or rankings.

---

## 2. Starting point

- Start from the hackathon starter: `github.com/nerdconf/shipmas-starter`, folder `fetch-agent/`. Keep its timeout guard, ChatAcknowledgement handling and `fetch_users_ping.py` telemetry.
- Use the Agent Chat Protocol from `uagents_core.contrib.protocols.chat` (`ChatMessage`, `ChatAcknowledgement`, `TextContent`, `ResourceContent`, `StartSessionContent`, `EndSessionContent`, `MetadataContent`, `chat_protocol_spec`). Include it with `publish_manifest=True`.
- Use the uagents / uagents-core versions the starter pins. Check imports against the current Fetch.ai docs (innovationlab.fetch.ai, chat protocol and image analysis agent examples) before writing code.

---

## 3. Hosting

- Must stay online 24/7 until voting closes: **Thu 24 Dec, 02:59** (Istanbul time). Judging runs 21–23 Dec, and People's Choice voting runs in ASI:One.
- The account has Agentverse premium.
  - Preferred: a hosted agent on Agentverse, if the starter's code and dependencies run there.
  - Otherwise: run `agent.py` on an always-on machine or server with the Agentverse mailbox connected.
  - A sleeping laptop is not acceptable. "Offline local process" is a disqualifier.
- **Register the agent and get it live today (Thu 17 Dec), even before the rating works.** Agentverse-to-ASI:One indexing takes 8–24 hours.
- `AGENT_SEED` comes from env, is private, and must never change, so the `agent1q...` address stays the same.

---

## 4. Environment variables

| Name | What |
|---|---|
| `AGENT_SEED` | Stable private seed. Never commit it |
| `AGENT_NAME` | `Rockary` |
| `NEXT_PUBLIC_FETCH_HANDLE` | The ASI:One handle (for example `rockary`) |
| `AGENT_SLA_SECONDS` | `15` |
| `LLM_TIMEOUT_SECONDS` | `12` (used for the Rating API call) |
| `ASI_ONE_API_KEY` | Key for asi1-mini chat replies (7A). Optional: without it the agent sends the fixed intro |
| `CHAT_TIMEOUT_SECONDS` | `8` (asi1-mini chat call; must stay under `AGENT_SLA_SECONDS`) |
| `ASI_ONE_MODEL` | Optional. Defaults to `asi1-mini` |
| `ROCKARY_API_URL` | For example `https://<site>/api` |
| `ROCKARY_SITE_URL` | For example `https://<site>` |
| `AGENT_KEY` | Same value as the backend's `AGENT_KEY`, sent as `X-Agent-Key` |
| `MS_PROJECT_ID`, `MS_INGEST_KEY` | Merry Shipmas telemetry (from the starter) |
| `AGENTVERSE_API_KEY` | Only if needed to read or write Agentverse storage from a mailbox agent |

Keep `.env` in `.gitignore`. Never print key values in logs.

---

## 5. Hard requirements (from the challenge rules)

1. Send a `ChatAcknowledgement` immediately for every `ChatMessage`, before any slow work.
2. Wrap the whole job in `asyncio.wait_for(..., AGENT_SLA_SECONDS)`. On timeout, reply with the timeout text (section 7). There must never be a silent hang.
3. End-to-end time from photo to result: under 20 seconds, aiming for under 12.
4. Telemetry: for each real user interaction, call the starter's `fetch_users_ping.py`. It hashes the sender locally with HMAC-SHA256 into `hashed_person_id` (`u_<24 hex>`) and posts `project_id`, `channel: fetch` and `hashed_person_id` to `POST https://app.merryshipmas.com/api/v1/public/users` with header `X-MS-Ingest-Key`. Do it in the background so it never slows a reply. Ping only for chat messages: web visitors are counted by the website's `u.js` script, so never ping for a web request as well.
5. Every reply names the agent ("Rockary"), so users see they reached the specialist and not the general assistant.

---

## 6. Getting the photo from ASI:One

- On `StartSessionContent`, reply with `MetadataContent(metadata={"attachments": "true"})` so ASI:One lets users attach images.
- A photo arrives as `ResourceContent`. To get the bytes:
  1. If `resource.uri` (or metadata `url`, `uri`, `image_url`) is an `http(s)` link, download it, with a 5-second timeout and an 8 MB limit.
  2. Otherwise it's an Agentverse storage asset. Download it with `ExternalStorage` using the agent's identity (hosted) or `AGENTVERSE_API_KEY` (mailbox), and `resource_id`. The result has base64 `contents` and a `mime_type`.
- `resource` can be a single item or a list. Use the first image.
- The agent does not resize photos; the server does.
  - **If the photo has a web link, try it first:** send `/rate` `{ "image_url" }` and let the server download it, so the photo never passes through the agent. Log only the link's host (`Rockary photo host: ...`), never the full link. If the reply is a `bad_image` error (the host isn't trusted yet, or the link can't be fetched), carry on with the download below. Any other reply (a rating, a rejection, a rate limit, a timeout) is shown as it is, with no retry.
  - Otherwise, up to 3.2 MB: send it to `/rate` as `{ "image_base64", "mime_type" }`.
  - Over 3.2 MB (up to 8 MB): call `POST /api/upload-url` (shared spec section 6), `PUT` the raw bytes to the returned `upload_url`, then send `/rate` `{ "image_path", "mime_type" }`. If the upload link is refused, reply with its message. If the upload fails, reply with the generic server error.
  - Over 8 MB: reply "That photo is too big. Send one under 8 MB."
- If the image can't be read, reply with the `bad_image` message from the shared spec.

---

## 7. Conversation flow and exact reply texts

Keep state per sender in agent storage: `{ step, rating_id, edit_token, comment_hint, rank, initials, expires_at }`. State expires after 30 minutes. A new photo always starts over, whatever the step.

Note: ASI:One may add extra context around the user's text. When reading a name or comment, use the user's own message text, trimmed. If it's unclear, ask again; don't guess.

### A. Text with no photo, and no pending step
Send the user's text to asi1-mini (`POST https://api.asi1.ai/v1/chat/completions`, model `asi1-mini`) with a system prompt (`CHAT_PROMPT` in `rockary.py`) that makes the agent a friendly stone collector. Return the model's reply. This covers "hi", small talk and questions like "how does this work?".

The prompt explains the flow in natural language so the model can answer questions about it:
- Send a photo of one rock; Rockary rates color, shape, texture and pattern out of 10.
- Great rocks earn a medal.
- Rocks that score well go on the public leaderboard on the Rockary website by themselves; the owner can then add 3-letter initials and a short note. The website shows each rock's card and the top 100.
- Photos must show a real rock, in focus, with no faces.

Rules for the chat call:
- Replies are 1-3 short sentences, plain text, and gently invite a rock photo.
- Never invent scores or rankings. Unrelated questions get a short steer back to rocks.
- Send only the user's message text (max 500 characters). No sender ID or other personal data.
- Fall back to the fixed intro below if the key is missing, the call fails or times out, or the text is empty.

```
I'm Rockary. Send me a photo of a rock and I'll rate its color, shape, texture and pattern out of 10. Great rocks earn a medal.
```

### B. Photo received → call /rate

**Rejected** (`status: rejected`):
```
Rockary: {message} Send another photo to try again.
```

**Error** (`status: error`, or the API is unreachable):
```
Rockary: {message}
```
(If the API is unreachable: "Rockary: Something went wrong. Please try again.")

**Timeout** (SLA guard):
```
Rockary: The rock judge took too long. Please send the photo again.
```

**OK, medal is not bad_rock:**
```
![Your rock wearing its medal]({card_url})

**Rockary score: {overall} / 10. {Medal} medal.**
Color {color} · Shape {shape} · Texture {texture} · Pattern {pattern}

[Download your rock]({card_url})
```
`{Medal}` is Diamond, Gold, Silver or Bronze.

**OK, medal is bad_rock:**
```
![Your rock]({card_url})

**Rockary score: {overall} / 10. Bad rock.**
Color {color} · Shape {shape} · Texture {texture} · Pattern {pattern}

Send another photo to try a new rock.
```

**Jingle:** if the reply has an `audio_url` that is an https link (medal rocks only), add one line after the scores: `[Play your medal jingle]({audio_url})`. If it's null or missing, add nothing.

**If `on_board` is true**, add to the same message: `Your rock is #{rank} on the Rockary leaderboard!` (there is no joining step: the API already added it, with the placeholder name `???`). If the reply also has an `edit_token`, add:
```
Add your name in the card below, or send 3 letters (like ROK), or send "skip".
```
set step = `name`, and send the **name and comment card** as a second message (section C).

If the markdown image doesn't render in ASI:One, fall back to returning the card as a `ResourceContent`: upload the card (now a JPEG) to Agentverse storage and set permissions for the sender. Test which one works on day one.

### C. The name and comment card (ASI:One interactive card)

Follow `documentation/ASI-One Interactive Cards.md`. After the result message, send a second `ChatMessage`: the text "Add your name and where you found your rock." plus one `MetadataContent` with `card_protocol_version` "1", `requires_card_interaction` "true", `card_kind` "custom" and `card_payload` (JSON string). The card is a section with:
- a required text input `initials` ("Your name (3 letters)", placeholder "ROK"),
- a text input `comment` ("Where did you find it?", placeholder = `comment_hint`),
- a primary button "Save" with selection `{"action": "save_entry"}`,
- a button "Not now" with selection `{"action": "skip_entry"}` and `bypass_required_validation: true`.

The answer arrives as chat text. Try `json.loads` first (direct @mention):
- `save_entry`: call `/entry` with `rating_id`, `edit_token`, `initials` and `comment` (empty comment → `comment_hint`). Success: `Rockary: Saved. You're #{rank} on the board! {leaderboard_url}`, then clear state. On `field = initials` or `comment`, reply `Rockary: {message}` and send the card again. On `field = token`, reply `Rockary: {message}` and clear state.
- `skip_entry`: clear state and reply "Rockary: OK, your name stays as it is. Send another rock any time."

When ASI:One's planner answers in prose instead of JSON, the agent does not parse it: the user can send the 3 letters as text (steps D and E below).

### D. step = name (text fallback, no card)
- "skip" (any case): clear state and reply "Rockary: OK, your name stays as it is. Send another rock any time."
- Otherwise: take the trimmed text. If it isn't exactly 3 letters A–Z, reply "Rockary: Use exactly 3 letters." and stay on this step.
- Save it (uppercased) and set step = `comment`. Reply:
```
Where did you find your rock? 5 words max. Caveman talk welcome.
Send "ok" to use: "{comment_hint}"
```
(The server does the blocklist check when the name is saved.)

### E. step = comment (text fallback)
- "skip": same as above.
- "ok": use `comment_hint`.
- Otherwise: use the trimmed text.
- Call `/entry` with rating_id, edit_token, initials and comment.
  - Success: `Rockary: Saved. You're #{rank} on the board! {leaderboard_url}`. Then clear state.
  - `field = initials`: reply `Rockary: {message} Send 3 other letters.` and go back to step = `name`.
  - `field = comment`: reply `Rockary: {message} Try again.` and stay on this step.
  - `field = token`: reply `Rockary: {message}` and clear state.

### F. Rate limit
At most 10 photos per hour per sender. Over the limit: "Rockary: Too many rocks for now. Try again later."

---

## 8. Agentverse profile (for discovery and the judges)

- Name: **Rockary**. Handle: `@rockary`, or the closest one available.
- Short description: "Rate your rock out of 10. Great rocks earn a medal and a shot at the global top 100."
- README is for end users and customers. It should include:
  - What it does, in 3 plain sentences. Not every rock gets a medal.
  - Example prompts: "Rate my rock" (with a photo), "How does my rock look?", "Is this a good rock?", "Rate this stone", "Rate my pebble".
  - Tips for a good photo.
  - Do not publish the scoring weights, scoring rules or medal score levels.
  - The link to the website and leaderboard.
  - Privacy note: no faces; leaderboard photos are public.
- Avatar: the gold medal graphic.
- Keywords/tags: rock, stone, pebble, rating, geology, collecting, game, leaderboard.

---

## 9. Tests (write them, and run them before each deploy)

Use a fake Rating API for unit tests, and the real one for the smoke test.

1. Text only → stone-collector reply from asi1-mini (A). If asi1-mini fails or the text is empty → intro message.
2. Rock photo → result with card, score and medal, under 15 s.
3. Non-rock, face and blurry photos → the right rejection text.
4. Rating API down → error text, no hang.
5. Rating API slower than 15 s → timeout text.
6. Rock on the board → result says its rank and carries the card → card answer saves the name and comment (rank and link). Same flow by text: name → comment "ok".
7. Invalid name ("ab", "1234") → asks again. A blocked name → server message, back to the name step.
8. Comment too long → server message, stays on the comment step.
9. "skip" at each step.
10. Waiting 31 minutes, then sending a name → treated as new text (chat reply or intro), not a name change.
11. A new photo in the middle of the name step → starts over.
12. Telemetry ping fires, and doesn't block the reply.

Manual check 24 hours before the deadline: open `https://asi1.ai/ai/<handle>` in a clean session, send "Rate my rock" with a photo, and time it with a stopwatch.

---

## 10. Hackathon checklist

- [ ] Agent live on Agentverse with the Chat Protocol, today.
- [ ] `agent1q...` address saved in app.merryshipmas.com.
- [ ] Direct link `https://asi1.ai/ai/<handle>` works and opens Rockary (not the general assistant).
- [ ] One-line example prompt for the submission card: "Rate my rock" + a photo.
- [ ] Telemetry has logged at least one outside user.
- [ ] Submit the Agentverse link and the ASI:One link before **Sun 20 Dec, 10:59**.
