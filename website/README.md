# Rockary website

The website and the Rating API, built with Claude Code and hosted on Vercel. The database and card storage are on Supabase. Card images use Eye.Art and the medal jingles were made with Sheep Music, both MCPs from Shelled's Merry Shipmas list.

Read [ROCKARY-WEBSITE-SPEC.md](ROCKARY-WEBSITE-SPEC.md) together with [`../shared/ROCKARY-SHARED-SPEC.md`](../shared/ROCKARY-SHARED-SPEC.md).

## Leaderboard

- `POST /api/claim` and `GET /api/leaderboard` are the leaderboard routes; `/leaderboard` is the page. Run [`supabase/schema.sql`](supabase/schema.sql) again to add the `claim_rating` function (it checks the claim token and the top-100 rule and saves the entry in one step).
- The rude-comment check uses `ASI_ONE_API_KEY` (same as the judge). If that call fails, the comment is let through; the character and length rules still apply.
- Claims are limited to 5 per hour per IP.

## Look

The cave-wall styling lives in `app/globals.css` and `app/CaveBackdrop.tsx` (look only, no copy or behavior). Remove the `painted` class on `<html>` in `app/layout.tsx` for the plain look.

Keep every API key (`ASI_ONE_API_KEY`, `AGENT_KEY`, `ADMIN_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `IMAGE_GEN_API_KEY`) in Vercel's environment variables, never in this repo.

## Before deploying a change

1. Run [`supabase/schema.sql`](supabase/schema.sql) again in the Supabase SQL editor (it is safe to repeat). The API now needs the `rate_allow` function and the private `uploads` bucket, and it fails without them.
2. In Vercel, set the function region to the one closest to your Supabase project. Each rating makes several Supabase calls, and a far-away region adds delay to every one.
3. Deploy, then run `npm test` and `npm run typecheck` first.

## Speed and cost

- Every rating logs one line, `rate timing ms {...}`, with the time spent reading, limiting and shrinking, looking up repeats, asking the AI, making the card, and storing the card and saving the row (done together). Look there before guessing what is slow.
- Repeat photos skip the AI, the costly step. The hash is of the shrunk photo, so a re-saved copy of a rated photo is a repeat too.
- The AI sees a 1024 px copy and its reply is capped at 250 tokens. To try another size, set `AI_IMAGE_SIDE` (512 to 1600) in Vercel and compare the `ai` time and a few scores. The card is a JPEG. The rate-limit check runs while the photo shrinks.
- **Photos by link (fastest for the agent).** Set `PHOTO_HOSTS` in Vercel to the host ASI:One serves photos from (comma-separated; an entry also allows its subdomains). Then the agent sends only the photo's link and the server downloads it directly, skipping the upload to Supabase. Find the host in the agent logs, on the line `Rockary photo host: ...`. With it empty, the agent falls back to the slower way, and nothing breaks. The server refuses any other host, any non-`https` link, redirects, and anything over 8 MB.
- A first request after the site has been idle is slower, because the function has to start and load `sharp`.

## Daily cleanup

Old cards would pile up in storage, so `GET /api/cron/cleanup` runs every day at 03:00 UTC (see [`vercel.json`](vercel.json)). It deletes ratings older than 7 days that never joined the leaderboard, and their card files, up to 2000 per run. A rating on the leaderboard is never deleted. It also removes files left in the private `uploads` bucket for over 24 hours.

To turn it on:
1. Run [`supabase/schema.sql`](supabase/schema.sql) again (it adds the `delete_expired_ratings` function).
2. In Vercel, add `CRON_SECRET` (a long random string) to the environment variables and redeploy. Vercel sends it to the route automatically. Without it the route refuses every request.
3. Make sure the Vercel project's Root Directory is `website`, so Vercel finds `vercel.json`. Then check Settings → Cron Jobs.

To run it by hand (replace the secret and address), and see the counts it returns:
```powershell
curl.exe -H "Authorization: Bearer YOUR_CRON_SECRET" https://rockary.vercel.app/api/cron/cleanup
```
The reply looks like `{"status":"ok","ratings_deleted":12,"cards_failed":0,"uploads_deleted":0}`. If `cards_failed` is above 0, those rows are gone but their card files stay in storage, unused.

