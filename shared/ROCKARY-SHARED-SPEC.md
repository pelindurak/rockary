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

```
You are the judge for Rockary, a rock rating game.
Look at the photo and return ONLY a JSON object with these keys:

{
  "reject_code": null | "not_rock" | "unsafe" | "face_visible" | "too_blurry" | "too_dark" | "many_rocks",
  "shape": number,        // 0-10, one decimal. 10 = very round and smooth, like a river pebble. Lumpy or jagged = low.
  "color": number,        // 0-10, one decimal. Plain grey or brown = 3-4. Several colors, rich or unusual colors = high.
  "pattern": number,      // 0-10, one decimal. No marks = 2-3. Bands, veins, speckles, crystals, fossils, rings = high.
  "size_cm": number | null, // best guess of the rock's longest side in cm, using hands, coins, shoes, grass, tiles etc. for scale. null if there is no clue.
  "rock_box": { "x": number, "y": number, "w": number, "h": number } | null,
                          // the rock's position in the photo as fractions of the image (0-1), x,y = top-left corner
  "comment_hint": string  // max 5 words, max 50 characters, caveman style, about WHERE the rock was found,
                          // guessed from the background. Example: "Rock from beach. Me find."
}

Reject rules (set reject_code, other fields may be 0 or null):
- not_rock: the main subject is not a natural rock, stone, pebble or mineral. Jewelry, cut gems in settings, toys, food, rock-shaped objects, buildings and drawings are not rocks.
- unsafe: nudity, gore, hate symbols, rude gestures, or rude or hateful text.
- face_visible: a human face is clearly visible.
- too_blurry: the rock can't be judged because the photo is blurry.
- too_dark: the rock can't be judged because the photo is too dark.
- many_rocks: there is no single main rock.

Judge only the main rock. Ignore the background when scoring.
Be consistent: the same photo must always get the same scores.
```

If the model returns invalid JSON or a `reject_code` not on the list, treat it as rejected with code `other`.

---

## 4. Scoring (done in code, not by the AI)

Round every value to one decimal.

**Shape, color, pattern:** taken from the AI, clamped to 0–10.

**Size:** the AI gives `size_cm`, and code turns it into a score.

| size_cm | Size score |
|---|---|
| null (unknown) | 6.0 |
| under 4 | rises in a line from 2.0 at 1 cm to 10 at 4 cm. Under 1 cm keeps falling, never below 0 |
| 4 to 10 | 10.0 |
| over 10 | falls in a line from 10 at 10 cm to 2.0 at 40 cm, never below 0 |

Formulas: under 4 → `2 + (cm - 1) * 8/3`; over 10 → `10 - (cm - 10) * 8/30`; clamp to 0–10.

**Overall:** the average of the four scores (25% each), rounded to one decimal.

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
  "scores": { "shape": 9.1, "color": 8.0, "size": 10.0, "pattern": 7.6 },
  "size_cm": 6.5,
  "card_url": "https://.../cards/<rating_id>.jpg",
  "audio_url": "https://.../jingles/jingle-gold.mp3 or null",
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
4. Make the card image (section 8) and store it at a public URL. Pick the medal's jingle (section 13).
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
| GET | /api/admin/export.csv | CSV of all entries: entry_id, rank, initials, overall, medal, shape, color, size, pattern, comment, source, hidden, created_at, card_url |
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
3. Pick the medal graphic for the medal value (section 9).
4. Place it so the rock "wears" it:
   - Scale the graphic's width to `1.1 × rock_box.w`.
   - Center it horizontally on the rock.
   - Put the graphic's top edge at `rock_box.y + 0.05 × rock_box.h`, so the V-shaped ribbon drapes over the top of the rock and the medal hangs on its front.
   - These numbers are starting values. Tune them on test photos.
5. Fallback: if `rock_box` is null or smaller than 15% of the image width, scale the graphic to 45% of the image width and center it in the lower middle of the image.
6. Store it at a public URL. The same image is used by the website and the agent.

---

## 9. Medal graphics (for the composite card; made once with Eye.Art)

Five transparent PNGs, 1024 × 1024, same style:
`medal-diamond.png`, `medal-gold.png`, `medal-silver.png`, `medal-bronze.png`, `medal-bad-rock.png`.

Layout rule for all five: a ribbon forms a V shape. Its two ends touch the top-left and top-right corners of the image, and it meets at the bottom center, where a round medal hangs. No text or numbers on the medal. Transparent background.

Prompt to start from:
> A front-view award medal hanging from a ribbon shaped like a V, like a medal worn around the neck. The two ribbon ends reach the top-left and top-right corners of the image. The ribbon meets at the bottom center, where a round [GOLD] medal hangs. Clean, simple, flat-shaded style. No text, no numbers. Transparent background. 1024×1024.

Variants:
- diamond: a pale blue, sparkly crystal medal
- gold, silver, bronze: classic metal colors
- bad rock: a dull grey, slightly cracked stone medal on a faded ribbon

---

## 10. Data

**ratings**: id, image_hash (unique), source (web/asi1), shape, color, size, pattern, size_cm, overall, medal, rock_box (json), comment_hint, card_path, card_kind (ai/composite), claim_token_hash and claim_expires_at (the edit token hash and its expiry), claimed (bool, true once the rating has an entry), created_at

**leaderboard_entries**: id, rating_id (unique), initials (3 letters A–Z, or `???` until the owner sets a name), comment, overall, medal, hidden (bool, default false), created_at

**rejections**: id, reject_code, source, created_at

**Storage:** `cards/` (public), in Supabase Storage. Cards are public on purpose: ASI:One and the leaderboard show them by link. The medal PNGs and jingles are static files shipped with the website. Originals are not stored long term. Big photos from the agent wait in the private `uploads` bucket only until the server reads them, then are deleted.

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

## 13. Medal jingles (made once with Sheep Music)

A short celebration jingle for each medal. No words, no voice.

- Four MP3s, 2 to 4 seconds each, made once with Sheep Music's music generation MCP (`https://sheep.music/mcp`) and kept in `shared/jingles/`: `jingle-diamond.mp3`, `jingle-gold.mp3`, `jingle-silver.mp3`, `jingle-bronze.mp3`.
- Same style for all four, rising in excitement from bronze to diamond. Diamond is the biggest and sparkliest.
- Bad rock gets no jingle.
- `POST /api/rate` returns `audio_url` = the public URL of the jingle for the rock's medal, or `null` for a bad rock. Nothing is generated while rating, so audio never slows the reply.
- Rejections and errors have no audio.
