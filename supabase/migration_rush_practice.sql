-- ══════════════════════════════════════════════
-- MIGRATION : classement d'entraînement d'Eleven Rush
-- À exécuter une fois dans le Supabase SQL Editor (après migration_rush.sql)
-- Les parties d'entraînement vont dans rush_runs avec day = 'practice'
-- (elles ne consomment aucune vie).
-- ══════════════════════════════════════════════

alter table rush_players add column if not exists practice_best integer not null default 0;
alter table rush_players add column if not exists practice_at timestamp with time zone;

create index if not exists idx_rush_players_practice_board
  on rush_players(season, banned, practice_best desc, practice_at asc);
