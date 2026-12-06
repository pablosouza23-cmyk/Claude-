-- Street Legends: player accounts, progress, garage, economy and cloud saves.
-- Security model
--   * Every table has Row Level Security; a signed-in player can only SELECT rows
--     whose player_id = auth.uid().
--   * Clients can never INSERT/UPDATE/DELETE economy, garage, progress or player
--     level/xp rows directly. All writes that matter go through the SECURITY DEFINER
--     functions in 0002_functions.sql, which validate them against the catalogue.
--   * The only direct writes allowed: players.username / avatar_url (own row) and
--     player_settings (own row).
--   * No service-role key is needed by the game client: it uses the public anon key
--     plus the user's session JWT.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- game data (prices, rewards, limits) generated from the JS sources: 0003_catalog.sql
create table if not exists public.catalog (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- PLAYERS -----------------------------------------------------------------------
create table if not exists public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  public_id text not null unique default ('SL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  google_id text,
  email text,
  username text not null default 'Driver' check (char_length(username) between 2 and 20 and username !~ '[<>"\\]'),
  avatar_url text check (avatar_url is null or (char_length(avatar_url) < 500 and avatar_url ~ '^https://')),
  level int not null default 1 check (level >= 1),
  xp bigint not null default 0 check (xp >= 0),
  rep bigint not null default 0 check (rep >= 0),
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

-- PLAYER PROGRESS ---------------------------------------------------------------
create table if not exists public.player_progress (
  player_id uuid primary key references public.players (id) on delete cascade,
  current_car text not null,
  events_done jsonb not null default '{}'::jsonb,        -- event id -> best place (server-written by reward claims)
  achievements jsonb not null default '{}'::jsonb,       -- achievement id -> claimed timestamp (server-written)
  unlocked_locations text[] not null default '{}',        -- regions discovered in free roam
  unlocked_vehicles text[] not null default '{}',         -- derived from level (server-written)
  stats jsonb not null default '{}'::jsonb,
  records jsonb not null default '{}'::jsonb,
  daily jsonb,
  version int not null default 1,                         -- optimistic concurrency for cloud saves
  updated_at timestamptz not null default now()
);

-- PLAYER GARAGE -----------------------------------------------------------------
create table if not exists public.player_garage (
  player_id uuid not null references public.players (id) on delete cascade,
  car_id text not null,
  config jsonb not null,
  -- readable columns derived from the full configuration
  engine text generated always as (config ->> 'engine') stored,
  induction text generated always as (config ->> 'induction') stored,
  nitro int generated always as ((config ->> 'nitro')::int) stored,
  suspension jsonb generated always as (config -> 'susp') stored,
  paint text generated always as (config -> 'visual' ->> 'paint') stored,
  wheels text generated always as (config -> 'visual' ->> 'rims') stored,
  wheel_size int generated always as ((config ->> 'rimSize')::int) stored,
  tyres text generated always as (config ->> 'tyres') stored,
  upgrades jsonb generated always as (config -> 'parts') stored,
  damage real not null default 0 check (damage between 0 and 1),
  km real not null default 0 check (km >= 0),
  version int not null default 1,
  acquired_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, car_id)
);

-- PLAYER ECONOMY ----------------------------------------------------------------
create table if not exists public.player_economy (
  player_id uuid primary key references public.players (id) on delete cascade,
  cash bigint not null check (cash >= 0),
  lifetime_earned bigint not null default 0,
  lifetime_spent bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.purchased_items (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players (id) on delete cascade,
  item_type text not null,   -- car | upgrade | repair | service
  item_id text not null,
  car_id text,
  price bigint not null,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players (id) on delete cascade,
  op_id uuid not null,                 -- client-generated idempotency key: retries never apply twice
  kind text not null,
  amount bigint not null,              -- + earned / - spent
  balance_after bigint not null,
  xp bigint not null default 0,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (player_id, op_id)
);
create index if not exists transactions_player_time on public.transactions (player_id, created_at desc);

-- reward claims (rate limits, championship checks, replay protection)
create table if not exists public.event_claims (
  id bigint generated always as identity primary key,
  player_id uuid not null references public.players (id) on delete cascade,
  event_id text not null,
  place int not null,
  value real,
  created_at timestamptz not null default now()
);
create index if not exists event_claims_player_event on public.event_claims (player_id, event_id, created_at desc);

create table if not exists public.online_claims (
  race_id text not null,
  player_id uuid not null references public.players (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (race_id, player_id)
);

-- PLAYER SETTINGS ---------------------------------------------------------------
create table if not exists public.player_settings (
  player_id uuid primary key references public.players (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb check (pg_column_size(settings) < 16000),
  updated_at timestamptz not null default now()
);

-- server secrets (e.g. the multiplayer server's result-signing key). Never readable by clients.
create table if not exists public.server_secrets (
  name text primary key,
  value text not null
);

-- ROW LEVEL SECURITY ------------------------------------------------------------
alter table public.catalog enable row level security;
alter table public.players enable row level security;
alter table public.player_progress enable row level security;
alter table public.player_garage enable row level security;
alter table public.player_economy enable row level security;
alter table public.purchased_items enable row level security;
alter table public.transactions enable row level security;
alter table public.event_claims enable row level security;
alter table public.online_claims enable row level security;
alter table public.player_settings enable row level security;
alter table public.server_secrets enable row level security;

-- the catalogue is public game data
drop policy if exists catalog_read on public.catalog;
create policy catalog_read on public.catalog for select to anon, authenticated using (true);

drop policy if exists own_player_read on public.players;
create policy own_player_read on public.players for select to authenticated using (id = auth.uid());
drop policy if exists own_player_update on public.players;
create policy own_player_update on public.players for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

do $$ declare t text; begin
  foreach t in array array['player_progress', 'player_garage', 'player_economy', 'purchased_items', 'transactions', 'event_claims', 'online_claims'] loop
    execute format('drop policy if exists own_read on public.%I', t);
    execute format('create policy own_read on public.%I for select to authenticated using (player_id = auth.uid())', t);
  end loop;
end $$;

drop policy if exists own_settings_read on public.player_settings;
create policy own_settings_read on public.player_settings for select to authenticated using (player_id = auth.uid());
drop policy if exists own_settings_write on public.player_settings;
create policy own_settings_write on public.player_settings for insert to authenticated with check (player_id = auth.uid());
drop policy if exists own_settings_update on public.player_settings;
create policy own_settings_update on public.player_settings for update to authenticated using (player_id = auth.uid()) with check (player_id = auth.uid());
-- server_secrets: RLS on and no policies = no client access at all

-- TABLE PRIVILEGES (on top of RLS) -------------------------------------------------
revoke all on public.catalog, public.players, public.player_progress, public.player_garage, public.player_economy,
  public.purchased_items, public.transactions, public.event_claims, public.online_claims, public.player_settings, public.server_secrets
  from anon, authenticated;
grant select on public.catalog to anon, authenticated;
grant select on public.players, public.player_progress, public.player_garage, public.player_economy,
  public.purchased_items, public.transactions, public.event_claims, public.online_claims, public.player_settings to authenticated;
-- the only column a player may edit on their own players row
grant update (username, avatar_url) on public.players to authenticated;
grant insert, update (settings, updated_at) on public.player_settings to authenticated;
