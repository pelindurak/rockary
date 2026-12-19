# Rockary: shared spec

Read this file before working on the website, the Rating API or the agent.
It defines the rating rules and the API that both sides use.

---

## 1. What Rockary is

People upload a photo of a rock. An AI rates the rock out of 10 on four factors, gives it a medal, and makes a downloadable image of the rock "wearing" its medal. Top rocks go on a global leaderboard of 100 entries automatically, with no separate joining step. Players can then add a 3-letter name (arcade style) and a short caveman-style comment about where they found the rock. There are no user accounts.

Rockary has two front doors:

- **Website**, built with Claude Code, hosted on Vercel.
- **ASI:One agent**, built with Claude Code on Fetch.ai / Agentverse.

**One rater.** All rating, image making, validation and leaderboard logic lives in ONE backend: the Rating API (section 6). It runs as server routes in the website's Vercel project, with the database and card storage on Supabase. The website and the agent both call it. The agent holds no rating logic of its own. This guarantees the same rock gets the same score from both.

---

## 2. The AI model

- Provider: ASI:One API (Fetch.ai), OpenAI-compatible.
- Base URL: `https://api.asi1.ai/v1`
- Endpoint: `POST /chat/completions`
- Model: `asi1-mini` (fast). Only switch to `asi1` if quality is poor AND it still answers within the time limit.
- Images must be sent inline as a `data:` URI (base64). ASI:One does not fetch image links.
- `temperature: 0`, ask for JSON output.
- Timeout: 10 seconds. On timeout, return error code `timeout` (section 6).
- The API key (`ASI_ONE_API_KEY`) is a server secret. It never goes to the browser or the agent.

---

## 3. Rating prompt

Send this as the system message. Send the photo as the user message with the text "Judge this rock."

The prompt is built in code (`website/lib/judge.ts`) from the reject rules and the full text of `ROCK-SCORING-RULES.md` at the repo root. Edit that file to change how rocks are judged. The model must return ONLY this JSON, with no explanation:

```
{
  "reject_code": null | "not_rock" | "unsafe" | "face_visible" | "too_blurry" | "too_dark" | "many_rocks",
  "color": number,        // 0-10, one decimal
  "shape": number,        // 0-10, one decimal
  "texture": number,      // 0-10, one decimal
  "pattern": number,      // 0-10, one decimal
  "damage": "none" | "minor" | "major",   // rule G1
  "rock_box": { "x": number, "y": number, "w": number, "h": number } | null,
  "comment_hint": string  // max 5 words, max 50 characters, caveman style, about WHERE the rock was found
}
```

Reject rules (set reject_code, other fields may be 0, "none" or null):
- not_rock, unsafe, face_visible, too_blurry, too_dark, many_rocks: as listed in `judge.ts`.

The AI gives category scores and the damage level only. Code computes the final score.

If the model returns invalid JSON or a `reject_code` not on the list, treat it as rejected with code `other`.

---

## 4. Scoring (done in code, not by the AI)

Round every value to one decimal.

**Color, shape, texture, pattern:** taken from the AI, clamped to 0–10. There is no size score.

**Overall:** the weighted average `0.30 × color + 0.25 × shape + 0.25 × texture + 0.20 × pattern`, then the damage cap (`minor` max 6, `major` max 4; a cap only lowers the score), rounded to one decimal. The full rules are in `ROCK-SCORING-RULES.md`.

**Medal** (uses the rounded overall):

| Overall | Medal value |
|---|---|
| 9.6 – 10.0 | `diamond` |
| 8.0 – 9.5 | `gold` |
| 6.5 – 7.9 | `silver` |
| 5.0 – 6.4 | `bronze` |
| below 5.0 | `bad_rock` |

---

## 5. Rejection messages (hardcoded)

The user always sees one of these exact texts. The AI never writes the message.

| reject_code | Text shown |
|---|---|
| `not_rock` | Not a rock. |
| `unsafe` | Unsafe image. |
| `face_visible` | Face visible. |
| `too_blurry` | Too blurry. |
| `too_dark` | Too dark. |
| `many_rocks` | One rock at a time. |
| anything else (`other`) | Photo not accepted. |

The real code is saved privately for the admin's rejection log.

---

## 6. Rating API

All endpoints are JSON. Base path: `/api`.

### Auth headers

- `X-Agent-Key: <AGENT_KEY>`: sent only by the Fetch.ai agent. It marks the request as `source = "asi1"`, and the agent gets its own rate limit instead of the per-IP limit.
- `X-Admin-Key: <ADMIN_KEY>`: required on all `/api/admin/*` endpoints.
- Both keys are long random strings kept in server secrets.

### POST /api/rate

Request:
```json
{ "image_base64": "<base64, no data: prefix>", "mime_type": "image/jpeg" }
```
- Accept `image/jpeg`, `image/png`, `image/webp`. Max 8 MB decoded.
- A request body over about 4.5 MB is rejected by Vercel, and base64 adds a third. So the agent sends the photo one of three ways, fastest first:
  1. `{ "image_url": "https://..." }`: the server downloads the photo itself from the link ASI:One gave the agent. The photo never passes through the agent. **Agent only, and only for hosts in the `PHOTO_HOSTS` list** (below). For any other link the reply is `bad_image`, and the agent falls back to 2 or 3.
  2. `{ "image_base64", "mime_type" }` for photos up to about 3.2 MB.
  3. Bigger photos are uploaded first, see `POST /api/upload-url` below, and sent as `{ "image_path": "<id>", "mime_type": "image/jpeg" }`.
  The website shrinks photos in the browser instead (website spec 3.2), so it always uses `image_base64`.
- **`image_url` safety rules.** The link comes from a chat message, so the server never trusts it. It fetches only plain `https` links on the standard port with no login in them, only from a host on the `PHOTO_HOSTS` list (an entry also allows its subdomains), follows no redirects, stops after 5 seconds, and refuses anything over 8 MB. With `PHOTO_HOSTS` empty, `image_url` is always refused. The agent logs `Rockary photo host: <host>` (the host only, never the full link) so the list can be filled in.
- The server shrinks every photo once to an upright JPEG of about 800 KB (longest side up to 1600 px). The image hash (above) and the card use that copy. The AI gets a smaller copy of it, longest side 1024 px, because fewer image tokens make the call faster and cheaper.
- The server logs one line per rating with the milliseconds spent in each step (`rate timing ms {...}`). It holds no photo data or IDs.

Response when accepted:
```json
{
  "status": "ok",
  "rating_id": "uuid",
  "overall": 8.7,
  "medal": "gold",
  "scores": { "color": 8.0, "shape": 9.1, "texture": 8.4, "pattern": 7.6 },
  "card_url": "https://.../cards/<rating_id>.jpg",
  "comment_hint": "Rock from beach. Me find.",
  "on_board": true,
  "rank": 12,
  "entry_id": "uuid or null",
  "edit_token": "random string or null",
  "edit_expires_at": "ISO time or null"
}
```

Response when rejected:
```json
{ "status": "rejected", "reject_code": "not_rock", "message": "Not a rock." }
```

Errors:
```json
{ "status": "error", "error_code": "timeout" | "rate_limited" | "bad_image" | "server", "message": "..." }
```
| error_code | message |
|---|---|
| `timeout` | The rock judge took too long. Please try again. |
| `rate_limited` | Too many rocks for now. Try again later. |
| `bad_image` | Use a JPG, PNG or WebP photo under 8 MB. |
| `server` | Something went wrong. Please try again. |

Behaviour:
1. Compute the SHA-256 hash of the original image bytes. If that hash was rated before, return the stored result without calling the AI again (same photo = same score). A repeat checks the board again: if the rock is on it and still has the placeholder name, it gets a fresh edit token.
2. Call the AI (sections 2–3). If rejected, log `{time, reject_code, source}` and return the rejection.
3. Score it (section 4).
4. Make the card image (section 8) and store it at a public URL.
5. Save the rating row.
6. Put the rock on the leaderboard if it qualifies (section 7). If its entry still has the placeholder name, create an edit token. Return the response. If the board step fails, the rating is still returned, with `on_board: false`.
7. Target: the whole request finishes in under 12 seconds.

### POST /api/upload-url (agent only)

Needs `X-Agent-Key`. Without it the reply is 401. Returns a one-time URL for a photo that is too big to send inside `/api/rate`:
```json
{ "status": "ok", "image_path": "<uuid>", "upload_url": "https://<project>.supabase.co/storage/v1/object/upload/sign/uploads/<uuid>?token=..." }
```
- The agent `PUT`s the raw photo bytes to `upload_url` with `Content-Type` set to the photo's type, then calls `/api/rate` with `image_path`.
- `image_path` is accepted only from the agent, and only as a UUID made here, so nobody can name any other file in storage.
- The server deletes the upload as soon as it has read it, whether the rating then succeeds or not. The bucket is private, limited to 8 MB, and takes only JPEG, PNG and WebP.
- It counts toward the agent cap in section 12.
- The agent uses this only when the `image_url` way above is refused or the photo has no web link.

### POST /api/entry

Sets the name and comment of a rock that is already on the leaderboard (section 7). Nobody joins the board by calling this: the rock was added when it was rated, with the placeholder name `???` and the AI's `comment_hint` as its comment.

Request:
```json
{ "rating_id": "uuid", "edit_token": "...", "initials": "ROK", "comment": "Rock from beach. Me find." }
```

Success:
```json
{ "status": "ok", "entry_id": "uuid", "rank": 12, "leaderboard_url": "https://<site>/leaderboard#<entry_id>" }
```

Failure:
```json
{ "status": "invalid", "field": "initials" | "comment" | "token", "message": "..." }
```
| Case | field | message |
|---|---|---|
| Not exactly 3 letters A–Z | initials | Use exactly 3 letters. |
| On the blocklist | initials | Not a valid name. |
| Empty comment | comment | Say where you found it. |
| Over 5 words or 50 characters | comment | 5 words and 50 characters max. |
| Contains a link, @, or characters other than letters, numbers, spaces and . , ! ? ' - | comment | Letters and numbers only. |
| Rude comment (AI text check) | comment | Pick different words. |
| Token wrong or expired | token | Too late to add your name. Rate your rock again. |

Initials are uppercased before checking. The edit token lasts 30 minutes and can be used more than once in that time. Sending the same photo again gives a fresh token while the entry still has `???`; once it has a real name, nobody gets a token for it again.

### GET /api/leaderboard

Returns visible entries only, best first:
```json
{ "entries": [ { "entry_id": "uuid", "rank": 1, "initials": "ROK", "overall": 9.7, "medal": "diamond",
                 "comment": "Big river. Me happy.", "card_url": "https://...", "created_at": "ISO time" } ] }
```

### Admin endpoints (need X-Admin-Key)

| Method | Path | Does |
|---|---|---|
| GET | /api/admin/entries | All entries, including hidden ones, with `hidden` and `source` |
| POST | /api/admin/entries/:id/hide | Body `{ "hidden": true/false }`. Hide or unhide |
| DELETE | /api/admin/entries/:id | Permanently deletes the entry, its rating row and its images |
| GET | /api/admin/export.csv | CSV of all entries: entry_id, rank, initials, overall, medal, color, shape, texture, pattern, comment, source, hidden, created_at, card_url |
| GET | /api/admin/rejections | Last 200 rejections: time, reject_code, source (no images kept) |

---

## 7. Leaderboard rules

- The board shows the best 100 entries that are not hidden. Order: overall, highest first. On a tie, the older entry ranks higher.
- **There is no joining step.** A rating goes on the board by itself, when it is made, if its medal is NOT `bad_rock` AND (there are fewer than 100 visible entries, OR its overall is higher than the 100th visible entry's overall). Ratings from the website and from the ASI:One agent are treated the same and appear side by side.
- A new entry starts with the name `???` and the AI's `comment_hint` as its comment. The owner can set both with `POST /api/entry` (the website shows a form, the agent sends an ASI:One interactive card).
- Edit tokens are random and last 30 minutes. Only the SHA-256 hash of the token is stored.
- The score always comes from the stored rating. The browser and the agent never send a score.
- One image hash can only be on the board once.
- Hidden entries do not count toward the 100. Unhiding puts them back in ranked order.
- Adding to the board is done in one database step (`board_offer`), one rating at a time, so two ratings can't take the same spot.

---

## 8. The card image (rock wearing its medal)

Output: JPEG (quality 88), 1080 × 1080. A photo card is about a tenth the size of a PNG, so it encodes, uploads and loads faster, and storage and bandwidth cost less. **No text on the image.**

Setting `CARD_MODE`: `ai` (default) or `composite`.

### 8a. AI card (`CARD_MODE=ai`)

1. Crop the photo to a 1080 × 1080 square around the rock (step 1 of 8b).
2. Send it to Eye.Art's image generation MCP (`https://eye.art/api/eye-mcp`), called from the server, with this prompt, filling in the medal:
   > Edit this photo so the rock is wearing a [GOLD] award medal on a V-shaped ribbon, like a medal worn around the neck. The ribbon drapes over the top of the rock and the medal hangs on its front. Keep the rock, its colors, its markings and the background exactly as they are. No text, no numbers, no faces, no people.
   - Medal words: diamond = "pale blue, sparkly crystal", gold, silver, bronze = classic metal, bad rock = "dull grey, slightly cracked stone medal on a faded ribbon".
3. Eye.Art's credentials (`IMAGE_GEN_API_KEY`) are a server secret. If Eye.Art offers more than one model or quality level, pick one that usually finishes in under 6 seconds.
4. Time limit: whatever is left of the 12-second budget, minus 1 second. If it times out, errors, or returns nothing, make the composite card (8b) instead. The user always gets a card.
5. Use the same photo hash as section 6: a repeat photo reuses its stored card and never calls the model again.

### 8b. Composite card (`CARD_MODE=composite`, and the fallback for 8a)

1. Crop the photo to a square centered on the center of `rock_box`. If the rock is bigger than the square, use the largest square that fits. If `rock_box` is null, crop around the image center.
2. Convert `rock_box` into the cropped image's coordinates.
3. Pick the medal for the medal value (section 9). The ribbon is drawn by the server, not taken from the PNG.
4. Draw two ribbon arms that meet at a point 40% of the way down the rock and run up and out at 50° (from the horizontal). Cut them at the rock's edge, so they look like they go around the back of the rock. The ribbon never reaches the edges of the card.
   - **Rock outline:** run MobileSAM (a small segmentation model, `shared/models/*.onnx`, run on the server with ONNX Runtime) on the card photo, with `rock_box` as the prompt. The ribbon is cut at the outline it returns. Use the outline only if it covers the join point and is 20% to 130% of the box's area, and only if the model finishes within 4 seconds (`SEGMENT_TIMEOUT_MS`).
   - **Fallback:** if the model files are missing, it fails, is too slow, or its outline looks wrong, cut at an ellipse fitted to `rock_box` and shrunk to 72%.
5. Hang the medal (the disc PNG, section 9) from the point where the arms meet. Scale it evenly, never stretched: its width is 0.32 × the rock's width, but at least 13% and at most 22% of the card. Keep it fully on the card.
6. Fallback: if `rock_box` is null or smaller than 5% of the image width, use a rock box in the middle of the image (45% of the card wide).
7. Store it at a public URL. The same image is used by the website and the agent.

---

## 9. Medal graphics (for the composite card)

Five transparent PNGs, 1024 × 1024, same style:
`medal-diamond.png`, `medal-gold.png`, `medal-silver.png`, `medal-bronze.png`, `medal-bad-rock.png`.

Layout rule for all five: a ribbon forms a V shape. Its two ends touch the top-left and top-right corners of the image, and it meets at the bottom center, where a round medal hangs. No text or numbers on the medal. Transparent background.

Prompt to start from:
> A front-view award medal hanging from a ribbon shaped like a V, like a medal worn around the neck. The two ribbon ends reach the top-left and top-right corners of the image. The ribbon meets at the bottom center, where a round [GOLD] medal hangs. Clean, simple, flat-shaded style. No text, no numbers. Transparent background. 1024×1024.

The composite card uses a second set, `disc-<name>.png` (the medal and its hanger loop only, no ribbon, cropped tight). `shared/medals/make_medals.py` draws both sets; run it with `python shared/medals/make_medals.py`.

Variants:
- diamond: a pale blue, sparkly crystal medal
- gold, silver, bronze: classic metal colors
- bad rock: a dull grey, slightly cracked stone medal on a faded ribbon

---

## 10. Data

**ratings**: id, image_hash (unique), source (web/asi1), color, shape, texture, pattern, overall, medal, rock_box (json), comment_hint, card_path, card_kind (ai/composite), claim_token_hash and claim_expires_at (the edit token hash and its expiry), claimed (bool, true once the rating has an entry), created_at

**leaderboard_entries**: id, rating_id (unique), initials (3 letters A–Z, or `???` until the owner sets a name), comment, overall, medal, hidden (bool, default false), created_at

**rejections**: id, reject_code, source, created_at

**Storage:** `cards/` (public), in Supabase Storage. Cards are public on purpose: ASI:One and the leaderboard show them by link. The medal PNGs are static files shipped with the website. Originals are not stored long term. Big photos from the agent wait in the private `uploads` bucket only until the server reads them, then are deleted.

**rate_hits:** the rate-limit log. The `rate_allow` database function counts the last hour and records a hit in one call, and now and then deletes rows older than 2 hours so the table stays small. Cards made before the JPEG change are still `.png` files; each rating stores its own `card_path`.

**Cleanup:** `GET /api/cron/cleanup` runs daily at 03:00 UTC (Vercel Cron, `website/vercel.json`) and needs `Authorization: Bearer <CRON_SECRET>`; with `CRON_SECRET` unset it refuses everyone. It deletes ratings older than 7 days that never made the board (no leaderboard entry), then their card files, up to 2000 per run. A rating on the leaderboard is never deleted, however old, because its leaderboard row would go with it. It also clears files left in the private `uploads` bucket for more than 24 hours. The rule lives in the database function `delete_expired_ratings` (`schema.sql`). Side effects: a photo whose rating was deleted is rated again if sent again, and a card link shared outside the board stops working after 7 days.

---

## 11. Names blocklist

- `blocked-initials.json`: a list of 3-letter combinations (A–Z) that are rude, sexual, hateful or slurs in English, Spanish, French, German, Russian (Latin letters), Turkish, Portuguese and Italian, plus offensive acronyms.
- How it's made: run the AI once over all 17,576 combinations, then review the flagged list by hand. The list does not change at runtime.
- Blocked names get the message "Not a valid name." when the owner sets a name.

---

## 12. Limits

- Website: 10 ratings per hour per IP. 5 name changes per hour per IP.
- Agent: 10 ratings per hour per ASI:One sender (enforced by the agent), plus a global agent cap of 300 per hour on the server. Upload links (`/api/upload-url`) count toward the same cap.

---

## 13. Medal jingles (dropped)

Dropped: there are no medal jingles and `POST /api/rate` has no `audio_url`.
