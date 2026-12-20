-- Rockary database: shared spec section 10.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to run again.

create table if not exists ratings (
  id uuid primary key,
  image_hash text not null unique,
  source text not null check (source in ('web', 'asi1')),
  shape numeric(3,1) not null,
  color numeric(3,1) not null,
  texture numeric(3,1),
  pattern numeric(3,1) not null,
  overall numeric(3,1) not null,
  medal text not null check (medal in ('diamond', 'gold', 'silver', 'bronze', 'bad_rock')),
  rock_box jsonb,
  comment_hint text not null,
  reason text,
  card_path text not null,
  card_kind text not null default 'composite' check (card_kind in ('ai', 'composite')),
  claim_token_hash text,
  claim_expires_at timestamptz,
  claimed boolean not null default false,
  created_at timestamptz not null default now()
);

alter table ratings add column if not exists reason text;

create table if not exists leaderboard_entries (
  id uuid primary key default gen_random_uuid(),
  rating_id uuid not null unique references ratings(id) on delete cascade,
  initials text not null check (initials ~ '^([A-Z]{3}|\?\?\?)$'),
  comment text not null,
  overall numeric(3,1) not null,
  medal text not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists leaderboard_rank on leaderboard_entries (hidden, overall desc, created_at asc);

-- An entry is added the moment a rating makes the top 100, before its owner has typed a name:
-- it shows '???' and the AI's comment hint until the owner fills them in (shared spec sections 6 and 7).
alter table leaderboard_entries drop constraint if exists leaderboard_entries_initials_check;
alter table leaderboard_entries add constraint leaderboard_entries_initials_check
  check (initials ~ '^([A-Z]{3}|\?\?\?)$');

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

-- The board (shared spec sections 6 and 7). Nobody "joins": a rating that makes the top 100 is added at once.
drop function if exists claim_rating(uuid, text, text, text);

-- Where an entry stands: visible entries ahead of it (higher score, or same score and older), plus one.
create or replace function entry_rank(p_entry_id uuid) returns int
language sql stable
as $$
  select count(*)::int + 1
  from leaderboard_entries o, leaderboard_entries m
  where m.id = p_entry_id and not o.hidden and o.id <> m.id
    and (o.overall > m.overall or (o.overall = m.overall and o.created_at < m.created_at));
$$;

-- Puts a rating on the board if it qualifies (not a bad rock, and the board has room or it beats the 100th place),
-- one rating at a time so two can't take the same spot. If the entry still shows '???', the rating also gets a fresh
-- edit token (only its hash is stored) so the owner can set the name and comment. Called by /api/rate.
create or replace function board_offer(p_rating_id uuid, p_token_hash text, p_expires timestamptz)
returns table (on_board boolean, entry_id uuid, rank int, token_issued boolean)
language plpgsql
as $$
declare
  r ratings%rowtype;
  e leaderboard_entries%rowtype;
  visible int;
  hundredth numeric;
  issued boolean := false;
begin
  perform pg_advisory_xact_lock(4242);
  select * into r from ratings where id = p_rating_id for update;
  if not found then
    return query select false, null::uuid, null::int, false;
    return;
  end if;
  select * into e from leaderboard_entries where rating_id = r.id;
  if not found then
    if r.medal = 'bad_rock' then
      return query select false, null::uuid, null::int, false;
      return;
    end if;
    select count(*), min(t.overall) into visible, hundredth from (
      select x.overall from leaderboard_entries x where not x.hidden order by x.overall desc, x.created_at asc limit 100
    ) t;
    if visible >= 100 and r.overall <= hundredth then
      return query select false, null::uuid, null::int, false;
      return;
    end if;
    insert into leaderboard_entries (rating_id, initials, comment, overall, medal)
      values (r.id, '???', r.comment_hint, r.overall, r.medal)
      returning * into e;
    update ratings set claimed = true where id = r.id;
  end if;
  if e.initials = '???' then
    update ratings set claim_token_hash = p_token_hash, claim_expires_at = p_expires where id = r.id;
    issued := true;
  end if;
  return query select not e.hidden, e.id, entry_rank(e.id), issued;
end;
$$;
revoke execute on function board_offer(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function board_offer(uuid, text, timestamptz) to service_role;

-- Sets the name and comment of an entry, if the edit token is right and not expired. Called by /api/entry.
-- Returns result = 'ok' | 'bad_token'.
create or replace function update_entry(p_rating_id uuid, p_token_hash text, p_initials text, p_comment text)
returns table (result text, entry_id uuid, rank int)
language plpgsql
as $$
declare
  r ratings%rowtype;
  e leaderboard_entries%rowtype;
begin
  select * into r from ratings where id = p_rating_id for update;
  if not found or r.claim_token_hash is null or r.claim_token_hash <> p_token_hash
     or r.claim_expires_at is null or r.claim_expires_at < now() then
    return query select 'bad_token'::text, null::uuid, null::int;
    return;
  end if;
  update leaderboard_entries set initials = p_initials, comment = p_comment
    where rating_id = r.id returning * into e;
  if not found then
    return query select 'bad_token'::text, null::uuid, null::int;
    return;
  end if;
  return query select 'ok'::text, e.id, entry_rank(e.id);
end;
$$;
revoke execute on function update_entry(uuid, text, text, text) from public, anon, authenticated;
grant execute on function update_entry(uuid, text, text, text) to service_role;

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
