# Rockary website

The website and the Rating API, built with Claude Code and hosted on Vercel. The database and card storage are on Supabase. Card images use Eye.Art and the medal jingles were made with Sheep Music, both MCPs from Shelled's Merry Shipmas list.

Read [ROCKARY-WEBSITE-SPEC.md](ROCKARY-WEBSITE-SPEC.md) together with [`../shared/ROCKARY-SHARED-SPEC.md`](../shared/ROCKARY-SHARED-SPEC.md).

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

