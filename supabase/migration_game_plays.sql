-- ══════════════════════════════════════════════
-- MIGRATION : Historique des parties du jeu "Ticket à gratter" (/jeu)
-- À exécuter une fois dans le Supabase SQL Editor
-- ══════════════════════════════════════════════

create table if not exists game_plays (
  id uuid default gen_random_uuid() primary key,
  code text not null unique,                 -- bon JEU-XXXX-XXXX-XXXXX
  kind text not null check (kind in ('win', 'consolation')),
  amount_cents integer not null,
  played_at timestamp with time zone default now() not null,
  expires_at timestamp with time zone not null,
  email text,                                -- adresse saisie pour jouer (obligatoire depuis la session 2)
  email_key text,                            -- adresse normalisée (une partie par adresse)
  ip text,                                   -- x-forwarded-for (données personnelles : voir /confidentialite)
  user_agent text,
  city text,                                 -- géolocalisation approximative Vercel
  region text,
  country text,
  postal_code text,
  order_code text,                           -- dernière commande passée depuis le même navigateur (cookie)
  order_linked_at timestamp with time zone
);

create index if not exists idx_game_plays_played_at on game_plays(played_at desc);
create index if not exists idx_game_plays_ip on game_plays(ip);

-- Mise à jour d'une table déjà créée (session 2 : e-mail obligatoire)
alter table game_plays add column if not exists email text;
alter table game_plays add column if not exists email_key text;
create index if not exists idx_game_plays_email_key on game_plays(email_key);

-- Aucune lecture/écriture via la clé publique : seule l'API serveur (service role) y accède.
alter table game_plays enable row level security;
