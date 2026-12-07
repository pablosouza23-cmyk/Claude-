-- Founder reward: the very first player to press "Play" receives a fully tuned
-- Aurelion Vortex Hyper (best engine, every part at Race level, max boost, race nitrous,
-- slicks, widebody, race suspension/gearbox/clutch/brakes, max weight reduction).
--
-- * Exactly one claim can ever succeed: a single-row table (id = 1) plus a global
--   advisory lock decide who was first. Everybody after that gets 'already_claimed'.
-- * Guests (not signed in) can win too. They receive a one-time secret code (only its
--   SHA-256 is stored here). After signing in with Google the game redeems the code
--   with redeem_founder_code() and the car is added to the account on the server.
-- * The car configuration is built here from the catalogue and checked with the same
--   validate_cfg() as every workshop purchase; nothing is taken from the client.

create table if not exists public.founder_reward (
  id int primary key default 1 check (id = 1),
  player_id uuid references public.players (id) on delete set null,
  device_id uuid not null,
  claim_code_hash text not null,
  car_id text not null,
  claimed_at timestamptz not null default now(),
  redeemed_at timestamptz
);
alter table public.founder_reward enable row level security;
revoke all on public.founder_reward from public, anon, authenticated;

create or replace function sl_private.founder_config() returns jsonb language plpgsql stable
  set search_path = public, pg_temp as $$
declare c jsonb := sl_private.cat(); x jsonb := c -> 'cars' -> 'hyper' -> 'stock'; k text;
begin
  for k in select jsonb_object_keys(c -> 'parts') loop x := jsonb_set(x, array['parts', k], '3'::jsonb); end loop;
  x := x || jsonb_build_object('engine', 'V12_65', 'induction', 'twin', 'nitro', 3, 'tyres', 'slick', 'tyreWidth', 355, 'weight', 3,
    'boost', round((c -> 'induction' -> 'twin' ->> 'maxBoost')::numeric * (c -> 'ecuBoostCtl' ->> 3)::numeric, 2));
  x := jsonb_set(x, '{susp,level}', '3'::jsonb);
  x := jsonb_set(x, '{susp,rideHeight}', '-0.03'::jsonb);
  x := jsonb_set(x, '{trans,level}', '3'::jsonb);
  x := jsonb_set(x, '{trans,clutch}', '3'::jsonb);
  x := jsonb_set(x, '{trans,diff}', '"lsd"'::jsonb);
  x := jsonb_set(x, '{brakes,level}', '2'::jsonb);
  x := jsonb_set(x, '{visual}', (x -> 'visual') || jsonb_build_object(
    'frontBumper', 2, 'rearBumper', 2, 'skirts', 2, 'spoiler', 3, 'hood', 3, 'mirrors', 1, 'headlights', 1, 'taillights', 1,
    'widebody', true, 'livery', 3, 'finish', 'pearl', 'liveryColor', '#ffd400', 'liveryColor2', '#111111', 'neon', '#ffd400',
    'rims', 'turbine', 'rimColor', '#ffd400', 'caliperColor', '#ffd400', 'number', 1, 'plate', 'FOUNDER'));
  perform sl_private.validate_cfg('hyper', x);
  return x;
end $$;

create or replace function sl_private.grant_founder(u uuid) returns void language plpgsql
  set search_path = public, pg_temp as $$
declare cfg jsonb := sl_private.founder_config();
begin
  insert into public.player_garage (player_id, car_id, config) values (u, 'hyper', cfg)
    on conflict (player_id, car_id) do update set config = excluded.config, damage = 0, version = public.player_garage.version + 1, updated_at = now();
  update public.player_progress set current_car = 'hyper', updated_at = now() where player_id = u;
  insert into public.purchased_items (player_id, item_type, item_id, car_id, price) values (u, 'reward', 'founder', 'hyper', 0);
  perform sl_private.move_cash(u, gen_random_uuid(), 'founder', 0, jsonb_build_object('car', 'hyper'));
end $$;

-- Has the reward been taken? (no personal data)
create or replace function public.founder_status() returns jsonb language plpgsql security definer stable
  set search_path = public, pg_temp as $$
declare f public.founder_reward;
begin
  select * into f from public.founder_reward where id = 1;
  return jsonb_build_object('claimed', f.id is not null, 'car', 'hyper', 'mine', f.id is not null and auth.uid() is not null and f.player_id = auth.uid());
end $$;

-- The first caller wins. p_device: random id the game keeps in localStorage.
create or replace function public.claim_founder_reward(p_device uuid) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := auth.uid(); f public.founder_reward; code text := encode(extensions.gen_random_bytes(18), 'hex');
  h text := encode(extensions.digest(code, 'sha256'), 'hex');
begin
  if p_device is null then raise exception 'bad_device' using errcode = 'P0001'; end if;
  if u is not null and not exists (select 1 from public.players where id = u) then u := null; end if;
  perform pg_advisory_xact_lock(hashtextextended('founder_reward', 7));
  select * into f from public.founder_reward where id = 1;
  if f.id is not null then
    if u is not null and f.player_id = u then
      return jsonb_build_object('ok', true, 'again', true, 'car', f.car_id, 'state', sl_private.state(u));
    end if;
    if f.device_id = p_device then
      if f.redeemed_at is not null then return jsonb_build_object('ok', false, 'reason', 'already_redeemed'); end if;
      if u is not null then
        perform sl_private.lock(u);
        update public.founder_reward set player_id = u, redeemed_at = now() where id = 1;
        perform sl_private.grant_founder(u);
        return jsonb_build_object('ok', true, 'again', true, 'car', f.car_id, 'config', sl_private.founder_config(), 'state', sl_private.state(u));
      end if;
      -- same guest device asking again (e.g. lost its code): issue a fresh code
      update public.founder_reward set claim_code_hash = h where id = 1;
      return jsonb_build_object('ok', true, 'again', true, 'car', f.car_id, 'config', sl_private.founder_config(), 'code', code);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;
  insert into public.founder_reward (id, player_id, device_id, claim_code_hash, car_id, redeemed_at)
    values (1, u, p_device, h, 'hyper', case when u is not null then now() end);
  if u is not null then
    perform sl_private.lock(u);
    perform sl_private.grant_founder(u);
    return jsonb_build_object('ok', true, 'car', 'hyper', 'config', sl_private.founder_config(), 'state', sl_private.state(u));
  end if;
  return jsonb_build_object('ok', true, 'car', 'hyper', 'config', sl_private.founder_config(), 'code', code);
end $$;

-- A guest winner signs in: move the reward into the account (once).
create or replace function public.redeem_founder_code(p_code text) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); f public.founder_reward;
begin
  perform sl_private.lock(u);
  perform pg_advisory_xact_lock(hashtextextended('founder_reward', 7));
  select * into f from public.founder_reward where id = 1;
  if f.id is null or f.claim_code_hash is distinct from encode(extensions.digest(coalesce(p_code, ''), 'sha256'), 'hex') then
    raise exception 'bad_code' using errcode = 'P0001';
  end if;
  if f.player_id = u then return sl_private.state(u); end if;
  if f.redeemed_at is not null then raise exception 'already_claimed' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.players where id = u) then raise exception 'no_player' using errcode = 'P0001'; end if;
  update public.founder_reward set player_id = u, redeemed_at = now() where id = 1;
  perform sl_private.grant_founder(u);
  return sl_private.state(u);
end $$;

revoke all on function sl_private.founder_config(), sl_private.grant_founder(uuid) from public, anon, authenticated;
revoke all on function public.founder_status(), public.claim_founder_reward(uuid), public.redeem_founder_code(text) from public, anon, authenticated;
grant execute on function public.founder_status(), public.claim_founder_reward(uuid) to anon, authenticated;
grant execute on function public.redeem_founder_code(text) to authenticated;
