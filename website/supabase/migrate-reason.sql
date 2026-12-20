-- The judge's one-sentence reason for a rating.
-- Run once in Supabase (SQL Editor) BEFORE deploying the new website. Safe to run again.
-- Old ratings keep no reason (null).
alter table ratings add column if not exists reason text;
