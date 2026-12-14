-- A score the scorer left at par for someone else without touching it. Anyone's own entry beats it,
-- so a player who corrects their own score is not flagged against a partner's untouched default.
alter table play_scores add column if not exists assumed boolean not null default false;
