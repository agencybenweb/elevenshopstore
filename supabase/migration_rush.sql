-- ══════════════════════════════════════════════
-- MIGRATION : concours "Eleven Rush" (/rush)
-- À exécuter une fois dans le Supabase SQL Editor
-- ══════════════════════════════════════════════

create table if not exists rush_players (
  id uuid primary key,
  season text not null,
  pseudo text not null,
  pseudo_key text not null,
  email text not null,
  email_key text not null,
  token_hash text not null,                  -- hash du secret du cookie joueur
  bonus_lives integer not null default 0,    -- vies quotidiennes en plus, attribuées dans l'admin
  proof_status text not null default 'none' check (proof_status in ('none', 'pending', 'approved', 'rejected')),
  best_score integer not null default 0,
  best_at timestamp with time zone,
  runs_count integer not null default 0,
  banned boolean not null default false,
  ip text,
  user_agent text,
  created_at timestamp with time zone not null default now(),
  unique (season, pseudo_key),
  unique (season, email_key)
);
create index if not exists idx_rush_players_board on rush_players(season, banned, best_score desc, best_at asc);

create table if not exists rush_runs (
  id uuid primary key,
  player_id uuid not null references rush_players(id) on delete cascade,
  season text not null,
  seed bigint not null,
  day text not null,                         -- AAAA-MM-JJ, heure de Paris
  started_at timestamp with time zone not null,
  ended_at timestamp with time zone,
  score integer,
  frames integer,
  valid boolean
);
create index if not exists idx_rush_runs_player_day on rush_runs(player_id, day);

create table if not exists rush_proofs (
  id uuid primary key,
  player_id uuid not null references rush_players(id) on delete cascade,
  season text not null,
  image text not null,                       -- capture compressée (data URL JPEG)
  status text not null check (status in ('pending', 'approved', 'rejected')),
  reason text,
  created_at timestamp with time zone not null default now()
);
create index if not exists idx_rush_proofs_season on rush_proofs(season, created_at desc);

-- Accès uniquement par l'API serveur (service role)
alter table rush_players enable row level security;
alter table rush_runs enable row level security;
alter table rush_proofs enable row level security;
