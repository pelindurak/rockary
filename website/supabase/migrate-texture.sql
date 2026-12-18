-- Texture replaces size in the scoring (ROCK-SCORING-RULES.md).
-- Run once in Supabase (SQL Editor) BEFORE deploying the new website. Safe to run again.
-- Old ratings keep their size values; they have no texture score (null).
alter table ratings add column if not exists texture numeric(3,1);
alter table ratings alter column size drop not null;
