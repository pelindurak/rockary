-- Rockary database: shared spec section 10.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again.

create table if not exists ratings (
  id uuid primary key,
  image_hash text not null unique,
  source text not null check (source in ('web', 'asi1')),
  shape numeric(3,1) not null,
  color numeric(3,1) not null,
  size numeric(3,1) not null,
  pattern numeric(3,1) not null,
  size_cm numeric(6,1),
  overall numeric(3,1) not null,
  medal text not null check (medal in ('diamond', 'gold', 'silver', 'bronze', 'bad_rock')),
  rock_box jsonb,
  comment_hint text not null,
  card_path text not null,
  card_kind text not null default 'composite' check (card_kind in ('ai', 'composite')),
  claim_token_hash text,
  claim_expires_at timestamptz,
  claimed boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists leaderboard_entries (
  id uuid primary key default gen_random_uuid(),
  rating_id uuid not null unique references ratings(id) on delete cascade,
  initials text not null check (initials ~ '^[A-Z]{3}$'),
  comment text not null,
  overall numeric(3,1) not null,
  medal text not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists leaderboard_rank on leaderboard_entries (hidden, overall desc, created_at asc);

create table if not exists rejections (
  id bigint generated always as identity primary key,
  reject_code text not null,
  source text not null,
  created_at timestamptz not null default now()
);

-- Rate limits (shared spec section 12). Buckets hold hashed IPs, never raw ones.
create table if not exists rate_hits (
  id bigint generated always as identity primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_hits_bucket on rate_hits (bucket, created_at);

-- One call that counts the last hour and records the hit if allowed, and now and then clears old rows
-- so the table can't grow forever. Replaces two separate round trips from the API.
create or replace function rate_allow(p_bucket text, p_max int) returns boolean
language plpgsql as $$
declare
  recent int;
begin
  if random() < 0.02 then
    delete from rate_hits where created_at < now() - interval '2 hours';
  end if;
  select count(*) into recent from rate_hits
    where bucket = p_bucket and created_at >= now() - interval '1 hour';
  if recent >= p_max then
    return false;
  end if;
  insert into rate_hits (bucket) values (p_bucket);
  return true;
end;
$$;
revoke execute on function rate_allow(text, int) from public, anon, authenticated;
grant execute on function rate_allow(text, int) to service_role;

-- Daily cleanup (shared spec section 10): deletes ratings older than p_cutoff that never joined the board
-- and returns their card paths. A rating with a leaderboard entry is never touched: deleting it would
-- delete the entry too (on delete cascade). Called by /api/cron/cleanup.
create or replace function delete_expired_ratings(p_cutoff timestamptz, p_limit int)
returns table (card_path text)
language sql
as $$
  with doomed as (
    select r.id from ratings r
    where r.created_at < p_cutoff
      and r.claimed = false
      and not exists (select 1 from leaderboard_entries e where e.rating_id = r.id)
    order by r.created_at
    limit p_limit
  )
  delete from ratings
  where id in (select id from doomed)
  returning ratings.card_path;
$$;
revoke execute on function delete_expired_ratings(timestamptz, int) from public, anon, authenticated;
grant execute on function delete_expired_ratings(timestamptz, int) to service_role;

-- Joining the board (shared spec sections 6 and 7), done in one step so two claims can't race.
-- Checks the token (right, unused, not expired) and that the rock still makes the top 100, then saves the entry.
-- Returns result = 'ok' | 'bad_token' | 'missed'. Called by /api/claim.
create or replace function claim_rating(p_rating_id uuid, p_token_hash text, p_initials text, p_comment text)
returns table (result text, entry_id uuid, rank int)
language plpgsql
as $$
declare
  r ratings%rowtype;
  visible int;
  hundredth numeric;
  new_id uuid;
  pos int;
begin
  perform pg_advisory_xact_lock(4242);
  select * into r from ratings where id = p_rating_id for update;
  if not found or r.claimed or r.claim_token_hash is null or r.claim_token_hash <> p_token_hash
     or r.claim_expires_at is null or r.claim_expires_at < now() then
    return query select 'bad_token'::text, null::uuid, null::int;
    return;
  end if;
  select count(*), min(t.overall) into visible, hundredth from (
    select e.overall from leaderboard_entries e where not e.hidden order by e.overall desc, e.created_at asc limit 100
  ) t;
  if r.medal = 'bad_rock' or (visible >= 100 and r.overall <= hundredth) then
    return query select 'missed'::text, null::uuid, null::int;
    return;
  end if;
  insert into leaderboard_entries (rating_id, initials, comment, overall, medal)
    values (r.id, p_initials, p_comment, r.overall, r.medal)
    returning id into new_id;
  update ratings set claimed = true, claim_token_hash = null where id = r.id;
  -- Older entries rank higher on a tie, and this one is the newest.
  select count(*) + 1 into pos from leaderboard_entries e
    where not e.hidden and e.id <> new_id and e.overall >= r.overall;
  return query select 'ok'::text, new_id, pos;
end;
$$;
revoke execute on function claim_rating(uuid, text, text, text) from public, anon, authenticated;
grant execute on function claim_rating(uuid, text, text, text) to service_role;

-- Only the server (service role key) touches these tables. No public access.
alter table ratings enable row level security;
alter table leaderboard_entries enable row level security;
alter table rejections enable row level security;
alter table rate_hits enable row level security;

-- Newer Supabase projects do not grant new tables to service_role by default.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;

-- Public bucket for card images.
insert into storage.buckets (id, name, public)
values ('cards', 'cards', true)
on conflict (id) do update set public = true;

-- Private bucket for big photos the agent uploads straight to Supabase (deleted after rating).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uploads', 'uploads', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];
