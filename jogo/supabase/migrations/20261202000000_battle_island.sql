-- Battle Island — banco de dados das contas (Supabase / Lovable Cloud)
-- Quem lê e grava estas tabelas é só a função de borda "contas" (chave de serviço, que fica no servidor).
-- O navegador nunca acessa as tabelas direto: RLS ligado e nenhuma política para anon/authenticated.
-- O ranking público sai pela função get_leaderboard (só colunas públicas).

-- contas: um registro por jogador (dados do perfil em jsonb + colunas calculadas para consulta e ranking)
create table if not exists public.accounts (
  username     text primary key check (username ~ '^[a-z0-9_.]{3,16}$'),
  data         jsonb not null,
  player_id    text generated always as (data->'p'->>'id') stored,
  display_name text generated always as (left(coalesce(data->'p'->>'name', username), 14)) stored,
  level        integer generated always as (coalesce((data->'p'->>'level')::integer, 1)) stored,
  xp           integer generated always as (coalesce((data->'p'->>'xp')::integer, 0)) stored,
  matches      integer generated always as (coalesce((data->'p'->'stats'->>'matches')::integer, 0)) stored,
  wins         integer generated always as (coalesce((data->'p'->'stats'->>'wins')::integer, 0)) stored,
  kills        integer generated always as (coalesce((data->'p'->'stats'->>'kills')::integer, 0)) stored,
  badge        text generated always as (coalesce(data->>'badge', case when (data->'p'->>'verified')::boolean then 'azul' else '' end)) stored,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists accounts_player_id_key on public.accounts (player_id);
create index if not exists accounts_rank_idx on public.accounts (kills desc, wins desc);

-- correio e ajustes do dono que ainda não chegaram ao jogador
create table if not exists public.inbox (
  username   text primary key references public.accounts (username) on delete cascade,
  data       jsonb not null default '{"items": []}'::jsonb,
  updated_at timestamptz not null default now()
);

-- códigos de resgate criados pelo dono (guardados pelo hash sha256 de 'battle-code:' + código)
create table if not exists public.redeem_codes (
  code_hash  text primary key,
  data       jsonb not null,
  created_at timestamptz not null default now()
);

-- quem já resgatou cada código (limite de pessoas por código)
create table if not exists public.code_redemptions (
  code_hash  text primary key,
  data       jsonb not null default '{"users": []}'::jsonb,
  updated_at timestamptz not null default now()
);

-- contas Google ligadas a contas do jogo
create table if not exists public.google_links (
  google_sub text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- configuração do servidor: cargos (dono/administradores), auditoria dos resgates, cache do ranking
create table if not exists public.app_config (
  key        text primary key,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

-- histórico de partidas (gravado pelo servidor quando o número de partidas do jogador aumenta)
create table if not exists public.match_history (
  id         bigint generated always as identity primary key,
  username   text not null references public.accounts (username) on delete cascade,
  kills      integer not null default 0 check (kills between 0 and 99),
  won        boolean not null default false,
  level      integer not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists match_history_user_idx on public.match_history (username, created_at desc);

-- RLS em tudo, sem políticas: anon e authenticated não leem nem gravam nada direto
alter table public.accounts         enable row level security;
alter table public.inbox            enable row level security;
alter table public.redeem_codes     enable row level security;
alter table public.code_redemptions enable row level security;
alter table public.google_links     enable row level security;
alter table public.app_config       enable row level security;
alter table public.match_history    enable row level security;
revoke all on public.accounts, public.inbox, public.redeem_codes, public.code_redemptions, public.google_links, public.app_config, public.match_history from anon, authenticated;

-- ranking global público: só nome, ID, nível, abates, vitórias, partidas e selo
create or replace function public.get_leaderboard(max_rows integer default 100)
returns table (display_name text, player_id text, level integer, kills integer, wins integer, matches integer, badge text)
language sql
stable
security definer
set search_path = public
as $$
  select a.display_name, a.player_id, a.level, a.kills, a.wins, a.matches, a.badge
  from public.accounts a
  order by a.kills desc, a.wins desc
  limit least(greatest(coalesce(max_rows, 100), 1), 200);
$$;
revoke all on function public.get_leaderboard(integer) from public;
grant execute on function public.get_leaderboard(integer) to anon, authenticated;
