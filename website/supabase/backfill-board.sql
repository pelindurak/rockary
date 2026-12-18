-- Run ONCE, after schema.sql: puts the ratings made before automatic entries existed on the board.
-- Every rating that is not a bad rock and has no entry yet gets one (best 100 first), with '???' and the AI's comment hint.
-- Their owners had no way to claim them, so they keep the placeholder name; sending the same photo again lets the owner set it.
insert into leaderboard_entries (rating_id, initials, comment, overall, medal, created_at)
select r.id, '???', r.comment_hint, r.overall, r.medal, r.created_at
from ratings r
where r.medal <> 'bad_rock'
  and not exists (select 1 from leaderboard_entries e where e.rating_id = r.id)
order by r.overall desc, r.created_at asc
limit 100;

update ratings r set claimed = true
where exists (select 1 from leaderboard_entries e where e.rating_id = r.id);
