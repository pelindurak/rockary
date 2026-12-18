# Rockary website: spec

Read this together with `shared/ROCKARY-SHARED-SPEC.md`. Built with Claude Code.
The shared spec defines the rating rules, the Rating API, the data and the card image. This file defines the website and its backend.

---

## 1. What to build

A multi-view web app for Rockary, a rock rating game. It has:
1. Public website: upload a rock photo, see its score and medal, download the medal image, see the leaderboard (a rock that makes the top 100 is added automatically) and add a name and comment to its entry.
2. The Rating API backend from the shared spec (section 6). This is the only place rating happens. A separate Fetch.ai agent will also call it.
3. An admin page.

There are no user accounts or logins. Only the admin page needs a key.

Stack:
- One Vercel project in this folder: a TypeScript + React front end, and the Rating API as server routes under `/api` (Node runtime).
- Supabase: Postgres for the data, and Storage for the public `cards/` files. The server talks to Supabase with the service role key. The medal PNGs and jingles from `shared/` are served as static files. The browser never touches Supabase directly.
- sharp for cropping and the composite card.
- MCPs from Shelled's Merry Shipmas list. Eye.Art (`https://eye.art/api/eye-mcp`) makes the AI card, called from the server routes with an MCP client. Sheep Music (`https://sheep.music/mcp`) was used once to make the medal jingles; it isn't called at runtime.
- Server-side secrets (Vercel environment variables): `ASI_ONE_API_KEY`, `AGENT_KEY`, `ADMIN_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `IMAGE_GEN_API_KEY`. Optional settings: `CARD_MODE`, `PHOTO_HOSTS` (hosts the server may download agent photos from), `AI_IMAGE_SIDE` (size of the photo copy the AI sees), and the secret `CRON_SECRET` (for the daily cleanup route).

Who builds what:
- @pelin: the Rating API (`/api/*`, shared spec section 6) with Claude Code.
- @adam-2: the screens in section 3, including the leaderboard page, with Claude Code.
- The front end only talks to the endpoints in the shared spec, so both parts can be built at the same time.

Build order:
1. `POST /api/rate` with the composite card, so the agent can ship v1.
2. The AI card (shared spec 8a).
3. The rating screens (3.1 to 3.5, 3.9).
4. `GET /api/leaderboard`, `POST /api/entry`, the entry panel and the leaderboard page.
5. The medal jingles (shared spec section 13), then the admin page.

---

## 2. Design

- Sans-serif font throughout (for example Inter).
- Plain, short, readable copy. No jokes in the interface text, no AI-sounding phrases. The fun comes from the rock photos and players' caveman comments.
- Show scores as numbers. **Never use filled bars or progress-bar visuals for scores.**
- Mobile first: most people will take a photo on their phone outside.
- Medal colors: diamond pale blue, gold, silver, bronze, bad rock grey.
- The rock card image is the hero of the result screen.

---

## Visitor tracking (Merry Shipmas)

Add this tag to the `<head>` of every public page (not `/admin`):

```html
<script defer src="https://app.merryshipmas.com/u.js" data-project="rockary"></script>
```

- It needs no secret key.
- It counts website visitors only. The agent counts ASI:One chats with its own server-side ping, and the Rating API never pings, so nobody is counted twice.
- It only counts visits when the site's address matches the live URL saved for Rockary on app.merryshipmas.com. It is rejected on localhost and preview links, so test on the published site in an incognito window.

---

## 3. Screens and states

### 3.1 Home `/`
- Title: "Rockary"
- One line: "Rate your rock. Earn a medal. Make the top 100."
- Main button: "Upload a rock photo". On mobile it offers the camera or the photo library (`<input type="file" accept="image/*" capture="environment">` plus a library option).
- The top 10 entries (rank, card thumbnail, initials, score, medal, comment), with a big "See the top 100" button underneath that opens the leaderboard.
- Footer: "Also on ASI:One" with a link to the agent (`ASI_AGENT_URL`, set later), and a short "How scoring works" link that opens section 3.8.

### 3.2 Before upload (client side)
- Convert any image (including iPhone HEIC if the browser can decode it) to JPEG with a canvas.
- Shrink it to a longest side of 1600 px, at 85% quality. If the result is over 800 KB, lower the quality (75, 65, 55), then the size, until it fits. This keeps the request well under Vercel's 4.5 MB limit. The helper is `lib/shrink-client.ts`. The server shrinks again and never trusts this step.
- If it's still over 8 MB or can't be read, show: "Use a JPG, PNG or WebP photo under 8 MB."

### 3.3 Judging
- Show the user's photo, dimmed, with a spinner and "Judging your rock…"
- Call `POST /api/rate`.
- If there's no answer after 15 seconds, show the `timeout` error state.

### 3.4 Rejected
- Show the `message` from the API exactly as sent, large: for example "Not a rock."
- Button: "Try another photo"

### 3.5 Result
- Card image (the rock wearing its medal), large.
- If `audio_url` is set, the medal jingle plays once when the result appears, if the browser allows it. A small sound button next to the score plays it again. Bad rocks have no jingle.
- Overall score big: "8.7 / 10"
- Medal name: "Gold medal" / "Silver medal" / "Bronze medal" / "Diamond medal"
- The four scores as plain numbers in a row: Color 8.0 · Shape 9.1 · Texture 8.4 · Pattern 7.6
- Button: "Download image". It downloads the card JPEG as `rockary-<score>.jpg`.
- Button: "Rate another rock"
- If `on_board` is true, show the entry panel (3.6) right below.

**Bad rock** (`medal` = `bad_rock`):
- Show the card (with the bad rock medal), the score, and the four scores.
- Instead of a medal name, show a big button: **"Bad rock"**. It takes the user back to upload. Small text under it: "Try another rock."
- Bad rocks are never on the board, so they get no entry panel.

### 3.6 Entry panel (only when `on_board` is true)
There is no joining step: the rock is already on the leaderboard, with the name `???` and the AI's hint as its comment. This panel lets the owner set the real name and comment.
- Heading: "Your rock is #{rank} on the leaderboard!" If the reply has no `edit_token` (the entry already has a real name), show only the heading and a "See it on the leaderboard" button.
- **Name picker, arcade style:** three letter slots. Each slot has up and down arrows that cycle A–Z and wrap around. Users can also type letters on a keyboard; focus moves to the next slot. Default: "AAA".
- **Where did you find it?** A text box. Placeholder (grey hint text) = `comment_hint` from the API, for example "Rock from beach. Me find." Under the box: "5 words, 50 characters. Caveman talk welcome." Show a live count of words and characters.
- If the box is empty on submit, use the hint text as the comment.
- Button: "Save". It calls `POST /api/entry` with `rating_id`, `edit_token`, `initials` and `comment`.
- Show errors next to the field from the API's `field`, using its `message` exactly. For example, under the name: "Not a valid name."
- On success, show "Saved. You're #{rank} on the leaderboard!" with a "See it on the leaderboard" button that opens the leaderboard at the entry.
- No skip button: leaving the panel alone keeps the placeholder.
- Show a quiet countdown: "You have 30 minutes to add your name."

### 3.7 Leaderboard `/leaderboard`
- A list of up to 100 rows. Each row: rank, card thumbnail, initials (large, monospace-like letters are fine here), score, medal name, comment.
- Tapping a row opens the card full size with a Download button.
- The entry from `#<entry_id>` in the URL scrolls into view and is highlighted.
- Empty state: "No rocks yet. Be the first."
- Data from `GET /api/leaderboard`. Refresh when the page opens.

### 3.8 How scoring works (small modal or section)
Plain text:
- Rockary looks at your rock's color, shape, texture and pattern and scores it out of 10.
- Great rocks earn a medal. Not every rock does.
- Tips for a great photo:
  - Use good light and a plain background.
  - Fill most of the frame with the rock.
  - Show off its best side: colors, bands, speckles, crystals or fossils.
  - One rock per photo.
- No faces in photos, please. Photos on the leaderboard are public.

Do not show the scoring weights, scoring rules or medal score levels anywhere on the site.

### 3.9 Error states (any screen)
Use the API's `message` exactly when there is one. Otherwise:
- No connection: "No connection. Check your internet and try again."
- Always offer a "Try again" button.

---

## 4. Admin page `/admin`

- Asks for the admin key once and stores it in sessionStorage. All admin calls send it as `X-Admin-Key`. A wrong key shows "Wrong key."
- **Entries table:** rank, card thumbnail, initials, score, medal, comment, source (web or asi1), created time, status (Visible or Hidden).
  - "Hide" / "Unhide" button per row.
  - "Delete" button per row. It opens a confirm dialog: "Delete this entry forever? This can't be undone." Buttons: "Delete forever", "Cancel".
  - Filter: All / Visible / Hidden.
- **"Download CSV" button:** calls `GET /api/admin/export.csv` and saves `rockary-leaderboard-<date>.csv`.
- **Rejections tab:** the last 200 rejections (time, code, source).
- Admin pages are excluded from search engines (`noindex`).

---

## 5. Backend tasks (follow the shared spec)

1. Endpoints in shared spec section 6, with the exact messages listed there.
2. AI call per shared spec sections 2–3. Scoring per section 4.
3. Card image per section 8: the AI card first (`CARD_MODE=ai`), with the composite card as the fallback, using the medal PNGs from section 9 (stored as static assets).
4. Medal jingle per section 13: return the static jingle URL for the medal.
5. Leaderboard rules per section 7, data per section 10, blocklist per section 11, limits per section 12.
6. A daily cleanup job (shared spec section 10): `GET /api/cron/cleanup`, run by Vercel Cron from `vercel.json`, protected by `CRON_SECRET`.
7. CORS: allow the website's own origin. The agent calls server to server, so it needs no CORS.
8. Never send any server secret (section 1) to the browser.

---

## 6. Edge cases to handle

- Same photo uploaded twice: returns the same result (by image hash).
- Someone passes the user on the board while they type their name: nothing changes, the entry stays; its rank is recalculated.
- Setting the name after 30 minutes: "Too late to add your name. Rate your rock again."
- Double-click on "Save": the button is disabled while the request runs.
- A very tall or wide photo: the card crops around the rock.
- No `rock_box` from the AI: the card uses the fallback medal position.
- The AI card is slow or fails: the composite card is used, and the reply still arrives on time.
- No `audio_url` (bad rock): no jingle and no sound button.
- The browser blocks autoplay: the result shows normally and the sound button still works.
- Leaderboard with 0, 1 or exactly 100 entries.
- An admin deletes an entry while someone is viewing it: the leaderboard reloads without it.

---

## 7. Done when

- [ ] A rock photo on a phone goes from upload to result in under 15 seconds.
- [ ] A cookie, a mug, a selfie and a blurry photo all show the right short rejection text.
- [ ] The card shows the rock wearing the right medal, with no text on the image, and downloads. With `CARD_MODE=ai`, most cards are AI-made and slow ones fall back to the composite.
- [ ] A medal rock plays its medal's jingle on the result screen. A bad rock plays nothing.
- [ ] A rock that makes the top 100 is on the leaderboard right after it is rated, whether it came from the website or ASI:One, and its owner can set a 3-letter name and comment.
- [ ] A blocked name shows "Not a valid name."
- [ ] The admin can hide, unhide, delete (with confirm) and download a CSV.
- [ ] The public site works in an incognito window with no login wall.
