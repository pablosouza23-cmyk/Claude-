-- Street Legends: server-side game logic. Every function that changes money, XP,
-- garage contents or progress runs here with SECURITY DEFINER and validates its input
-- against the catalogue (0003_catalog.sql). Clients call them through supabase.rpc().
--   * p_op: client-generated UUID per operation. A retried call with the same p_op
--     returns the current state without applying anything twice.
--   * Per-player advisory locks serialise concurrent calls from several devices.
--   * Version numbers on progress and garage rows detect stale writes.

create schema if not exists sl_private;
revoke all on schema sl_private from public;

-- ---------- helpers (not callable by clients) ----------
create or replace function sl_private.cat() returns jsonb language sql stable
  set search_path = public, pg_temp as $$ select data from public.catalog where key = 'game' $$;

create or replace function sl_private.uid() returns uuid language plpgsql stable
  set search_path = public, pg_temp as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  return u;
end $$;

create or replace function sl_private.lock(u uuid) returns void language sql
  set search_path = public, pg_temp as $$ select pg_advisory_xact_lock(hashtextextended(u::text, 7)) $$;

create or replace function sl_private.level_xp(lvl int) returns bigint language sql immutable
  as $$ select round(1000 * power(lvl, 1.45))::bigint $$;

create or replace function sl_private.num(j jsonb) returns numeric language sql immutable
  as $$ select case when jsonb_typeof(j) = 'number' then (j #>> '{}')::numeric else null end $$;

-- cash movement + ledger entry. amount < 0 spends (fails if the balance would go negative).
create or replace function sl_private.move_cash(u uuid, op uuid, k text, amount bigint, detail jsonb default '{}'::jsonb, xp bigint default 0)
returns bigint language plpgsql set search_path = public, pg_temp as $$
declare bal bigint;
begin
  select cash into bal from public.player_economy where player_id = u for update;
  if bal is null then raise exception 'no_player'; end if;
  if bal + amount < 0 then raise exception 'insufficient_funds' using errcode = 'P0001'; end if;
  update public.player_economy set cash = cash + amount,
    lifetime_earned = lifetime_earned + greatest(amount, 0), lifetime_spent = lifetime_spent + greatest(-amount, 0), updated_at = now()
    where player_id = u returning cash into bal;
  if bal is null then raise exception 'no_player'; end if;
  if bal < 0 then raise exception 'insufficient_funds' using errcode = 'P0001'; end if;
  insert into public.transactions (player_id, op_id, kind, amount, balance_after, xp, detail) values (u, op, k, amount, bal, xp, detail);
  return bal;
end $$;

-- XP with level-ups (level-up bonus 2500 x new level, as in the client) and vehicle unlocks
create or replace function sl_private.add_xp(u uuid, op uuid, amount bigint, p_rep bigint default 0) returns void
language plpgsql set search_path = public, pg_temp as $$
declare p public.players; c jsonb := sl_private.cat();
begin
  update public.players set xp = xp + greatest(amount, 0), rep = greatest(0, rep + p_rep) where id = u returning * into p;
  while p.xp >= sl_private.level_xp(p.level) loop
    update public.players set xp = xp - sl_private.level_xp(level), level = level + 1 where id = u returning * into p;
    perform sl_private.move_cash(u, md5(op::text || ':lvl:' || p.level)::uuid, 'level_up', 2500 * p.level, jsonb_build_object('level', p.level));
  end loop;
  update public.player_progress set unlocked_vehicles = (
    select coalesce(array_agg(k order by k), '{}') from jsonb_each(c -> 'cars') e(k, v) where (v ->> 'unlock')::int <= p.level)
  where player_id = u;
end $$;

-- Price of turning config a into config b (mirror of upgradePrice() in js/data/parts.js).
create or replace function sl_private.upgrade_price(a jsonb, b jsonb) returns bigint
language plpgsql stable set search_path = public, pg_temp as $$
declare c jsonb := sl_private.cat(); p numeric := 0; k text; va jsonb := a -> 'visual'; vb jsonb := b -> 'visual'; arr jsonb;
begin
  if b ->> 'engine' is distinct from a ->> 'engine' then p := p + (c -> 'engines' -> (b ->> 'engine') ->> 'price')::numeric; end if;
  for k in select jsonb_object_keys(c -> 'parts') loop
    if coalesce((b -> 'parts' ->> k)::int, 0) > coalesce((a -> 'parts' ->> k)::int, 0) then
      p := p + (c -> 'parts' -> k -> 'price' ->> ((b -> 'parts' ->> k)::int))::numeric;
    end if;
  end loop;
  if b ->> 'induction' is distinct from a ->> 'induction' then p := p + (c -> 'induction' -> (b ->> 'induction') ->> 'price')::numeric; end if;
  if coalesce((b ->> 'nitro')::int, 0) > coalesce((a ->> 'nitro')::int, 0) then p := p + (c -> 'nitro' ->> ((b ->> 'nitro')::int))::numeric; end if;
  if b ->> 'tyres' is distinct from a ->> 'tyres' then p := p + (c -> 'tyres' ->> (b ->> 'tyres'))::numeric; end if;
  if coalesce((b #>> '{susp,level}')::int, 0) > coalesce((a #>> '{susp,level}')::int, 0) then p := p + (c -> 'susp' ->> ((b #>> '{susp,level}')::int))::numeric; end if;
  if coalesce((b #>> '{trans,level}')::int, 0) > coalesce((a #>> '{trans,level}')::int, 0) then p := p + (c -> 'gearbox' ->> ((b #>> '{trans,level}')::int))::numeric; end if;
  if coalesce((b #>> '{trans,clutch}')::int, 0) > coalesce((a #>> '{trans,clutch}')::int, 0) then p := p + (c -> 'clutch' ->> ((b #>> '{trans,clutch}')::int))::numeric; end if;
  if b #>> '{trans,diff}' is distinct from a #>> '{trans,diff}' then p := p + (c -> 'diffs' ->> (b #>> '{trans,diff}'))::numeric; end if;
  if coalesce((b #>> '{brakes,level}')::int, 0) > coalesce((a #>> '{brakes,level}')::int, 0) then p := p + (c -> 'brakes' ->> ((b #>> '{brakes,level}')::int))::numeric; end if;
  if coalesce((b ->> 'weight')::int, 0) > coalesce((a ->> 'weight')::int, 0) then p := p + (c -> 'weight' ->> ((b ->> 'weight')::int))::numeric; end if;
  for k, arr in select * from jsonb_each(c -> 'visualPrices') loop
    if jsonb_typeof(arr) = 'array' and (vb -> k) is distinct from (va -> k) then
      p := p + coalesce((arr ->> ((vb ->> k)::int))::numeric, 0);
    end if;
  end loop;
  if coalesce((vb ->> 'widebody')::boolean, false) and not coalesce((va ->> 'widebody')::boolean, false) then p := p + (c #>> '{visualPrices,widebody}')::numeric; end if;
  if vb -> 'paint' is distinct from va -> 'paint' then p := p + (c #>> '{visualPrices,paint}')::numeric; end if;
  if vb -> 'finish' is distinct from va -> 'finish' then p := p + coalesce((c -> 'visualPrices' -> 'finish' ->> (vb ->> 'finish'))::numeric, 0); end if;
  if vb -> 'rims' is distinct from va -> 'rims' or b -> 'rimSize' is distinct from a -> 'rimSize' then p := p + (c #>> '{visualPrices,rims}')::numeric; end if;
  if vb -> 'neon' is distinct from va -> 'neon' and jsonb_typeof(vb -> 'neon') = 'string' then p := p + (c #>> '{visualPrices,neon}')::numeric; end if;
  if vb -> 'tint' is distinct from va -> 'tint' then p := p + (c #>> '{visualPrices,tint}')::numeric; end if;
  if vb -> 'plate' is distinct from va -> 'plate' then p := p + (c #>> '{visualPrices,plate}')::numeric; end if;
  if b -> 'tyreWidth' is distinct from a -> 'tyreWidth' then p := p + 300; end if;
  return round(p)::bigint;
end $$;

-- Reject impossible configurations (unknown parts, out-of-range tuning, boost above the ECU limit...).
create or replace function sl_private.validate_cfg(car text, x jsonb) returns void
language plpgsql stable set search_path = public, pg_temp as $$
declare c jsonb := sl_private.cat(); cd jsonb := c -> 'cars' -> car; k text; v jsonb; n numeric; maxw numeric; maxb numeric; i int;
begin
  if cd is null then raise exception 'unknown_car'; end if;
  if jsonb_typeof(x) <> 'object' or pg_column_size(x) > 12000 then raise exception 'bad_config'; end if;
  if c -> 'engines' -> (x ->> 'engine') is null then raise exception 'bad_config: engine'; end if;
  if jsonb_typeof(x -> 'parts') <> 'object' then raise exception 'bad_config: parts'; end if;
  for k, v in select * from jsonb_each(x -> 'parts') loop
    if c -> 'parts' -> k is null or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric not in (0, 1, 2, 3) then raise exception 'bad_config: part %', k; end if;
  end loop;
  if c -> 'induction' -> (x ->> 'induction') is null then raise exception 'bad_config: induction'; end if;
  maxb := (c -> 'induction' -> (x ->> 'induction') ->> 'maxBoost')::numeric * (c -> 'ecuBoostCtl' ->> coalesce((x #>> '{parts,ecu}')::int, 0))::numeric;
  n := sl_private.num(x -> 'boost'); if n is null or n < 0 or n > maxb + 0.001 then raise exception 'bad_config: boost'; end if;
  n := sl_private.num(x -> 'nitro'); if n is null or n not in (0, 1, 2, 3) then raise exception 'bad_config: nitro'; end if;
  if c -> 'tyres' -> (x ->> 'tyres') is null then raise exception 'bad_config: tyres'; end if;
  maxw := case when coalesce((x #>> '{visual,widebody}')::boolean, false) then 355 else greatest(floor((cd ->> 'wid')::numeric * 150 / 5) * 5, 0) end;
  n := sl_private.num(x -> 'tyreWidth'); if n is null or n < 165 or n > greatest(maxw, (cd #>> '{stock,tyreWidth}')::numeric) then raise exception 'bad_config: tyreWidth'; end if;
  n := sl_private.num(x -> 'pressure'); if n is null or n < 1.6 or n > 2.8 then raise exception 'bad_config: pressure'; end if;
  if not (c -> 'rimSizes') @> (x -> 'rimSize') or jsonb_typeof(x -> 'rimSize') <> 'number' then raise exception 'bad_config: rimSize'; end if;
  n := sl_private.num(x -> 'rimOffset'); if n is null or n < -10 or n > 30 then raise exception 'bad_config: rimOffset'; end if;
  -- suspension
  n := sl_private.num(x #> '{susp,level}'); if n is null or n not in (0, 1, 2, 3) then raise exception 'bad_config: susp'; end if;
  if not (sl_private.num(x #> '{susp,rideHeight}') between -0.06 and 0.04 and sl_private.num(x #> '{susp,springF}') between 0.6 and 1.6
      and sl_private.num(x #> '{susp,springR}') between 0.6 and 1.6 and sl_private.num(x #> '{susp,damper}') between 0 and 1
      and sl_private.num(x #> '{susp,arb}') between 0 and 1 and sl_private.num(x #> '{susp,camberF}') between -5 and 0
      and sl_private.num(x #> '{susp,camberR}') between -4 and 0 and sl_private.num(x #> '{susp,toeF}') between -0.5 and 0.5
      and sl_private.num(x #> '{susp,toeR}') between -0.5 and 0.5 and sl_private.num(x #> '{susp,caster}') between 3 and 9) then
    raise exception 'bad_config: susp setup';
  end if;
  -- transmission
  n := sl_private.num(x #> '{trans,level}'); if n is null or n not in (0, 1, 2, 3) then raise exception 'bad_config: gearbox'; end if;
  n := sl_private.num(x #> '{trans,clutch}'); if n is null or n not in (0, 1, 2, 3) then raise exception 'bad_config: clutch'; end if;
  if c -> 'diffs' -> (x #>> '{trans,diff}') is null then raise exception 'bad_config: diff'; end if;
  n := sl_private.num(x #> '{trans,lsdLock}'); if n is null or n < 0 or n > 1 then raise exception 'bad_config: lsd'; end if;
  if jsonb_typeof(x #> '{trans,ratios}') <> 'array' or jsonb_array_length(x #> '{trans,ratios}') <> (cd ->> 'gears')::int then raise exception 'bad_config: ratios'; end if;
  for i in 0 .. jsonb_array_length(x #> '{trans,ratios}') - 1 loop
    n := sl_private.num(x #> array['trans', 'ratios', i::text]); if n is null or n < 0.45 or n > 5.6 then raise exception 'bad_config: ratio'; end if;
  end loop;
  n := sl_private.num(x #> '{trans,final}'); if n is null or n < 2.4 or n > 5.8 then raise exception 'bad_config: final'; end if;
  -- brakes, weight
  n := sl_private.num(x #> '{brakes,level}'); if n is null or n not in (0, 1, 2) then raise exception 'bad_config: brakes'; end if;
  if not (sl_private.num(x #> '{brakes,pressure}') between 0.7 and 1.3 and sl_private.num(x #> '{brakes,bias}') between 0.45 and 0.8) then raise exception 'bad_config: brake setup'; end if;
  n := sl_private.num(x -> 'weight'); if n is null or n not in (0, 1, 2, 3) then raise exception 'bad_config: weight'; end if;
  -- visual
  for k in select jsonb_array_elements_text('["frontBumper","rearBumper","skirts","spoiler","hood","mirrors","headlights","taillights","livery"]'::jsonb) loop
    n := sl_private.num(x #> array['visual', k]);
    if n is null or n <> floor(n) or n < 0 or n >= jsonb_array_length(c -> 'visual' -> k) then raise exception 'bad_config: visual %', k; end if;
  end loop;
  if not (c -> 'visual' -> 'finish') @> jsonb_build_array(x #>> '{visual,finish}') then raise exception 'bad_config: finish'; end if;
  if not (c -> 'visual' -> 'rims') @> jsonb_build_array(x #>> '{visual,rims}') then raise exception 'bad_config: rims'; end if;
  for k in select jsonb_array_elements_text('["paint","liveryColor","liveryColor2","rimColor","caliperColor"]'::jsonb) loop
    if coalesce(x #>> array['visual', k], '') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'bad_config: colour %', k; end if;
  end loop;
  if jsonb_typeof(x #> '{visual,neon}') not in ('null') and coalesce(x #>> '{visual,neon}', '') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'bad_config: neon'; end if;
  n := sl_private.num(x #> '{visual,tint}'); if n is null or n < 0 or n > 0.95 then raise exception 'bad_config: tint'; end if;
  n := sl_private.num(x #> '{visual,number}'); if n is null or n < 1 or n > 99 then raise exception 'bad_config: number'; end if;
  if coalesce(x #>> '{visual,plate}', '') !~ '^[A-Z0-9 -]{1,8}$' then raise exception 'bad_config: plate'; end if;
  if jsonb_typeof(x #> '{visual,widebody}') <> 'boolean' then raise exception 'bad_config: widebody'; end if;
end $$;

create or replace function sl_private.state(u uuid) returns jsonb language sql stable
  set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'player', (select to_jsonb(p) - 'email' from public.players p where p.id = u),
    'email', (select email from public.players where id = u),
    'economy', (select to_jsonb(e) from public.player_economy e where e.player_id = u),
    'progress', (select to_jsonb(g) from public.player_progress g where g.player_id = u),
    'garage', (select coalesce(jsonb_agg(jsonb_build_object('car_id', car_id, 'config', config, 'damage', damage, 'km', km, 'version', version) order by acquired_at), '[]') from public.player_garage where player_id = u),
    'settings', (select settings from public.player_settings where player_id = u),
    'transactions', (select coalesce(jsonb_agg(t order by t.id desc), '[]') from (select id, kind, amount, balance_after, xp, detail, created_at from public.transactions where player_id = u order by id desc limit 25) t)
  ) $$;

create or replace function sl_private.applied(u uuid, op uuid) returns boolean language sql stable
  set search_path = public, pg_temp as $$ select exists (select 1 from public.transactions where player_id = u and op_id = op) $$;

create or replace function sl_private.new_plate() returns text language sql volatile
  as $$ select 'SL-' || (1000 + floor(random() * 9000))::int $$;

create or replace function sl_private.give_car(u uuid, car text) returns void language plpgsql
  set search_path = public, pg_temp as $$
declare cfg jsonb := sl_private.cat() -> 'cars' -> car -> 'stock';
begin
  cfg := jsonb_set(cfg, '{visual,plate}', to_jsonb(sl_private.new_plate()));
  cfg := jsonb_set(cfg, '{visual,number}', to_jsonb(1 + floor(random() * 98)::int));
  insert into public.player_garage (player_id, car_id, config) values (u, car, cfg);
end $$;

-- ---------- public RPCs ----------

-- First call after every sign-in: creates the account rows if needed, refreshes the profile.
create or replace function public.bootstrap_player() returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); j jsonb := coalesce(auth.jwt(), '{}'::jsonb); meta jsonb := coalesce(j -> 'user_metadata', '{}'::jsonb);
  c jsonb := sl_private.cat(); nm text; av text;
begin
  perform sl_private.lock(u);
  nm := left(regexp_replace(coalesce(meta ->> 'full_name', meta ->> 'name', split_part(j ->> 'email', '@', 1), 'Driver'), '[<>"\\]', '', 'g'), 20);
  if char_length(nm) < 2 then nm := 'Driver'; end if;
  av := meta ->> 'avatar_url'; if av is not null and (av !~ '^https://' or char_length(av) >= 500) then av := null; end if;
  if not exists (select 1 from public.players where id = u) then
    insert into public.players (id, google_id, email, username, avatar_url)
      values (u, coalesce(meta ->> 'provider_id', meta ->> 'sub'), j ->> 'email', nm, av);
    insert into public.player_economy (player_id, cash) values (u, 0);
    perform sl_private.move_cash(u, gen_random_uuid(), 'start', (c ->> 'startCash')::bigint);
    insert into public.player_progress (player_id, current_car, daily) values (u, c ->> 'startCar', null);
    perform sl_private.give_car(u, c ->> 'startCar');
    insert into public.player_settings (player_id) values (u);
    perform sl_private.add_xp(u, gen_random_uuid(), 0);
  else
    update public.players set last_seen = now(), avatar_url = coalesce(av, avatar_url), email = coalesce(j ->> 'email', email) where id = u;
  end if;
  return sl_private.state(u);
end $$;

create or replace function public.get_state() returns jsonb language plpgsql security definer stable
  set search_path = public, pg_temp as $$ begin return sl_private.state(sl_private.uid()); end $$;

create or replace function public.buy_car(p_op uuid, p_car text) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); cd jsonb := sl_private.cat() -> 'cars' -> p_car; lvl int;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  if cd is null then raise exception 'unknown_car'; end if;
  if exists (select 1 from public.player_garage where player_id = u and car_id = p_car) then raise exception 'already_owned'; end if;
  select level into lvl from public.players where id = u;
  if lvl < (cd ->> 'unlock')::int then raise exception 'locked'; end if;
  perform sl_private.move_cash(u, p_op, 'buy_car', -(cd ->> 'price')::bigint, jsonb_build_object('car', p_car));
  perform sl_private.give_car(u, p_car);
  insert into public.purchased_items (player_id, item_type, item_id, car_id, price) values (u, 'car', p_car, p_car, (cd ->> 'price')::bigint);
  update public.player_progress set current_car = p_car, updated_at = now() where player_id = u;
  return sl_private.state(u);
end $$;

create or replace function public.sell_car(p_op uuid, p_car text) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); c jsonb := sl_private.cat(); value bigint; nxt text;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  if not exists (select 1 from public.player_garage where player_id = u and car_id = p_car) then raise exception 'not_owned'; end if;
  if (select count(*) from public.player_garage where player_id = u) <= 1 then raise exception 'last_car'; end if;
  value := round((c -> 'cars' -> p_car ->> 'price')::numeric * (c ->> 'sellRatio')::numeric);
  delete from public.player_garage where player_id = u and car_id = p_car;
  perform sl_private.move_cash(u, p_op, 'sell_car', value, jsonb_build_object('car', p_car));
  select car_id into nxt from public.player_garage where player_id = u order by acquired_at limit 1;
  update public.player_progress set current_car = nxt, updated_at = now() where player_id = u and current_car = p_car;
  return sl_private.state(u);
end $$;

create or replace function public.select_car(p_car text) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid();
begin
  if not exists (select 1 from public.player_garage where player_id = u and car_id = p_car) then raise exception 'not_owned'; end if;
  update public.player_progress set current_car = p_car, updated_at = now() where player_id = u;
  return sl_private.state(u);
end $$;

-- Install parts / visual changes / tuning. Price is computed here, never trusted from the client.
create or replace function public.install_upgrade(p_op uuid, p_car text, p_config jsonb, p_expected_version int) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); g public.player_garage; price bigint;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  select * into g from public.player_garage where player_id = u and car_id = p_car;
  if g is null then raise exception 'not_owned'; end if;
  if g.version <> p_expected_version then raise exception 'conflict' using detail = 'garage row changed on another device'; end if;
  perform sl_private.validate_cfg(p_car, p_config);
  price := sl_private.upgrade_price(g.config, p_config);
  perform sl_private.move_cash(u, p_op, 'upgrade', -price, jsonb_build_object('car', p_car, 'price', price));
  update public.player_garage set config = p_config, version = version + 1, updated_at = now() where player_id = u and car_id = p_car;
  if price > 0 then
    insert into public.purchased_items (player_id, item_type, item_id, car_id, price) values (u, 'upgrade', 'workshop', p_car, price);
    if g.config ->> 'engine' is distinct from p_config ->> 'engine' then
      insert into public.purchased_items (player_id, item_type, item_id, car_id, price) values (u, 'engine', p_config ->> 'engine', p_car, 0);
    end if;
    if g.config ->> 'induction' is distinct from p_config ->> 'induction' and p_config ->> 'induction' <> 'none' then
      insert into public.purchased_items (player_id, item_type, item_id, car_id, price) values (u, 'induction', p_config ->> 'induction', p_car, 0);
    end if;
  end if;
  return sl_private.state(u) || jsonb_build_object('charged', price);
end $$;

-- Damage and distance driven (damage can only go up here; it goes down only by paying for repairs).
create or replace function public.report_drive(p_car text, p_damage real, p_km real) returns void language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid();
begin
  update public.player_garage set damage = greatest(damage, least(1, greatest(0, coalesce(p_damage, 0)))),
    km = km + least(50, greatest(0, coalesce(p_km, 0))), updated_at = now()
    where player_id = u and car_id = p_car;
end $$;

create or replace function public.repair_car(p_op uuid, p_car text) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); g public.player_garage; cost bigint;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  select * into g from public.player_garage where player_id = u and car_id = p_car;
  if g is null then raise exception 'not_owned'; end if;
  if g.damage <= 0.005 then raise exception 'nothing_to_repair'; end if;
  cost := round(250 + g.damage * greatest(8000, (sl_private.cat() -> 'cars' -> p_car ->> 'price')::numeric * 0.12));
  perform sl_private.move_cash(u, p_op, 'repair', -cost, jsonb_build_object('car', p_car, 'damage', g.damage));
  update public.player_garage set damage = 0, updated_at = now() where player_id = u and car_id = p_car;
  insert into public.purchased_items (player_id, item_type, item_id, car_id, price) values (u, 'repair', 'full', p_car, cost);
  return sl_private.state(u) || jsonb_build_object('charged', cost);
end $$;

-- Fuel station: nitro refill + quick repair (same formula as the client).
create or replace function public.service_car(p_op uuid, p_car text, p_nitro_missing real) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); g public.player_garage; cost bigint;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  select * into g from public.player_garage where player_id = u and car_id = p_car;
  if g is null then raise exception 'not_owned'; end if;
  cost := round(least(1, greatest(0, coalesce(p_nitro_missing, 0))) * 400) + round(g.damage * 3000);
  perform sl_private.move_cash(u, p_op, 'service', -cost, jsonb_build_object('car', p_car));
  update public.player_garage set damage = 0, updated_at = now() where player_id = u and car_id = p_car;
  return sl_private.state(u) || jsonb_build_object('charged', cost);
end $$;

-- Single-player event rewards. Races are simulated on the player's machine, so the server cannot
-- re-run them; it enforces what it can: the event exists and is unlocked, the reward comes from the
-- catalogue, and no claim arrives faster than the event can physically be completed.
create or replace function public.claim_event_reward(p_op uuid, p_event text, p_place int, p_clean boolean, p_value real) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); e jsonb := sl_private.cat() -> 'events' -> p_event; lvl int; last timestamptz; rw jsonb;
  cash bigint; xp bigint; rep bigint; n int;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  if e is null or e ->> 'type' = 'championship' then raise exception 'unknown_event'; end if;
  if p_place is null or p_place < 1 or p_place > 8 then raise exception 'bad_place'; end if;
  select level into lvl from public.players where id = u;
  if lvl < (e ->> 'level')::int then raise exception 'locked'; end if;
  select max(created_at) into last from public.event_claims where player_id = u and event_id not like 'daily:%' and event_id <> 'c_legends';
  if last is not null and now() - last < make_interval(secs => (e ->> 'minSec')::numeric + 5) then raise exception 'too_fast' using detail = 'claimed before the event could be completed'; end if;
  rw := e -> 'reward'; n := jsonb_array_length(rw);
  cash := case when p_place <= n then (rw ->> (p_place - 1))::bigint else round((rw ->> (n - 1))::numeric * 0.3) end;
  xp := round((e ->> 'xp')::numeric * case p_place when 1 then 1 when 2 then 0.7 when 3 then 0.5 else 0.3 end);
  rep := case when p_place = 1 then 50 when p_place <= 3 then 20 else 5 end;
  if coalesce(p_clean, false) and p_place = 1 and e ->> 'type' <> 'drift' then cash := round(cash * 1.1); end if;
  insert into public.event_claims (player_id, event_id, place, value) values (u, p_event, p_place, p_value);
  perform sl_private.move_cash(u, p_op, 'event_reward', cash, jsonb_build_object('event', p_event, 'place', p_place), xp);
  perform sl_private.add_xp(u, p_op, xp, rep);
  update public.player_progress set events_done = jsonb_set(events_done, array[p_event], to_jsonb(least(coalesce((events_done ->> p_event)::int, 99), p_place))), updated_at = now() where player_id = u;
  return sl_private.state(u) || jsonb_build_object('cash', cash, 'xp', xp, 'rep', rep);
end $$;

create or replace function public.claim_championship(p_op uuid, p_place int) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); e jsonb := sl_private.cat() -> 'events' -> 'c_legends'; r text; since timestamptz; cash bigint; xp bigint;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  if p_place is null or p_place < 1 or p_place > 8 then raise exception 'bad_place'; end if;
  if (select level from public.players where id = u) < (e ->> 'level')::int then raise exception 'locked'; end if;
  select greatest(now() - interval '3 hours', coalesce(max(created_at), '-infinity')) into since from public.event_claims where player_id = u and event_id = 'c_legends';
  for r in select jsonb_array_elements_text(e -> 'rounds') loop
    if not exists (select 1 from public.event_claims where player_id = u and event_id = r and created_at > since) then raise exception 'rounds_missing'; end if;
  end loop;
  cash := coalesce((e -> 'reward' ->> (p_place - 1))::bigint, 0);
  xp := round((e ->> 'xp')::numeric * case when p_place = 1 then 1 else 0.5 end);
  insert into public.event_claims (player_id, event_id, place) values (u, 'c_legends', p_place);
  perform sl_private.move_cash(u, p_op, 'championship', cash, jsonb_build_object('place', p_place), xp);
  perform sl_private.add_xp(u, p_op, xp, 0);
  if p_place = 1 then update public.player_progress set events_done = jsonb_set(events_done, '{c_legends}', '1') where player_id = u; end if;
  return sl_private.state(u) || jsonb_build_object('cash', cash, 'xp', xp);
end $$;

-- Achievements: paid once. Conditions the server can check itself are checked from server data;
-- the rest (top speed, drift score, distance...) come from the player's saved statistics.
create or replace function public.claim_achievement(p_op uuid, p_id text) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); reward bigint := (sl_private.cat() -> 'achievements' ->> p_id)::bigint; pr public.player_progress; ok boolean;
  wins int; lvl int;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  if reward is null then raise exception 'unknown_achievement'; end if;
  select * into pr from public.player_progress where player_id = u;
  if pr.achievements ? p_id then raise exception 'already_claimed'; end if;
  select count(*) into wins from public.event_claims where player_id = u and place = 1 and event_id <> 'c_legends';
  select level into lvl from public.players where id = u;
  ok := case p_id
    when 'first_win' then wins >= 1
    when 'wins10' then wins >= 10
    when 'garage5' then (select count(*) from public.player_garage where player_id = u) >= 5
    when 'swap' then exists (select 1 from public.purchased_items where player_id = u and item_type = 'engine')
    when 'turbo' then exists (select 1 from public.purchased_items where player_id = u and item_type = 'induction')
    when 'level10' then lvl >= 10
    when 'online' then exists (select 1 from public.online_claims where player_id = u)
    when 'drift50k' then coalesce((pr.records ->> 'bestDrift')::numeric, 0) >= 50000
    when 'speed300' then coalesce((pr.stats ->> 'topSpeed')::numeric, 0) >= 300
    when 'speed200' then coalesce((pr.stats ->> 'topSpeed')::numeric, 0) >= 200
    when 'quarter10' then coalesce((pr.records ->> 'bestQuarter')::numeric, 99) < 10
    when 'distance100' then coalesce((pr.stats ->> 'km')::numeric, 0) >= 100
    when 'nitro' then coalesce((pr.stats ->> 'nitroUsed')::numeric, 0) >= 20
    when 'clean' then coalesce((pr.stats ->> 'cleanWins')::numeric, 0) >= 1 and wins >= 1
    else false end;
  if not ok then raise exception 'not_earned'; end if;
  update public.player_progress set achievements = jsonb_set(achievements, array[p_id], to_jsonb(extract(epoch from now()) * 1000)) where player_id = u;
  perform sl_private.move_cash(u, p_op, 'achievement', reward, jsonb_build_object('id', p_id));
  return sl_private.state(u);
end $$;

-- Daily challenges: one reward per challenge slot per UTC day.
create or replace function public.claim_daily(p_op uuid, p_index int) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); key text := 'daily:' || to_char(now() at time zone 'utc', 'YYYY-MM-DD') || ':' || p_index; reward bigint;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  reward := (sl_private.cat() -> 'daily' -> 'rewards' ->> p_index)::bigint;
  if reward is null then raise exception 'bad_index'; end if;
  if exists (select 1 from public.event_claims where player_id = u and event_id = key) then raise exception 'already_claimed'; end if;
  insert into public.event_claims (player_id, event_id, place) values (u, key, 0);
  perform sl_private.move_cash(u, p_op, 'daily', reward, jsonb_build_object('index', p_index));
  return sl_private.state(u);
end $$;

-- XP from free-roam driving (drift combos): capped at 3,000 XP per 10 minutes.
create or replace function public.add_activity_xp(p_op uuid, p_xp int) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); recent bigint; give bigint;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  select coalesce(sum(xp), 0) into recent from public.transactions where player_id = u and kind = 'activity_xp' and created_at > now() - interval '10 minutes';
  give := greatest(0, least(coalesce(p_xp, 0), 3000 - recent, 1000));
  perform sl_private.move_cash(u, p_op, 'activity_xp', 0, jsonb_build_object('asked', p_xp), give);
  perform sl_private.add_xp(u, p_op, give, 0);
  return sl_private.state(u) || jsonb_build_object('xp', give);
end $$;

-- Online race rewards signed by the multiplayer server (HMAC-SHA256 with a secret the client never sees).
create or replace function public.claim_online_reward(p_op uuid, p_payload text, p_sig text) returns jsonb language plpgsql security definer
  set search_path = public, extensions, pg_temp as $$
declare u uuid := sl_private.uid(); secret text; d jsonb; cash bigint; xp bigint;
begin
  perform sl_private.lock(u);
  if sl_private.applied(u, p_op) then return sl_private.state(u); end if;
  select value into secret from public.server_secrets where name = 'race_result_key';
  if secret is null then raise exception 'online_rewards_disabled'; end if;
  if encode(hmac(convert_to(p_payload, 'utf8'), convert_to(secret, 'utf8'), 'sha256'), 'hex') <> lower(coalesce(p_sig, '')) then raise exception 'bad_signature'; end if;
  d := p_payload::jsonb;
  if d ->> 'pid' is distinct from (select public_id from public.players where id = u) then raise exception 'wrong_player'; end if;
  if (d ->> 'exp')::bigint < extract(epoch from now()) then raise exception 'expired'; end if;
  insert into public.online_claims (race_id, player_id) values (d ->> 'race', u);   -- primary key: no replays
  cash := least(greatest((d ->> 'cash')::bigint, 0), 100000); xp := least(greatest((d ->> 'xp')::bigint, 0), 20000);
  perform sl_private.move_cash(u, p_op, 'online_race', cash, jsonb_build_object('race', d ->> 'race', 'place', d -> 'place'), xp);
  perform sl_private.add_xp(u, p_op, xp, least(greatest(coalesce((d ->> 'rep')::bigint, 0), 0), 100));
  return sl_private.state(u) || jsonb_build_object('cash', cash, 'xp', xp);
end $$;

-- Cloud save of non-economic progress, with optimistic concurrency: the caller sends the
-- version it last saw; if another device saved in between it gets {conflict:true} and the
-- current server copy to merge with.
create or replace function public.save_progress(p_doc jsonb, p_expected_version int) returns jsonb language plpgsql security definer
  set search_path = public, pg_temp as $$
declare u uuid := sl_private.uid(); pr public.player_progress; cur text;
begin
  perform sl_private.lock(u);
  select * into pr from public.player_progress where player_id = u;
  if pr is null then raise exception 'no_player'; end if;
  if pr.version <> p_expected_version then
    return jsonb_build_object('conflict', true, 'progress', to_jsonb(pr));
  end if;
  if pg_column_size(p_doc) > 60000 then raise exception 'too_large'; end if;
  cur := p_doc ->> 'current_car';
  if cur is not null and not exists (select 1 from public.player_garage where player_id = u and car_id = cur) then cur := null; end if;
  update public.player_progress set
    stats = case when jsonb_typeof(p_doc -> 'stats') = 'object' then p_doc -> 'stats' else stats end,
    records = case when jsonb_typeof(p_doc -> 'records') = 'object' then p_doc -> 'records' else records end,
    daily = case when jsonb_typeof(p_doc -> 'daily') = 'object' then p_doc -> 'daily' else daily end,
    unlocked_locations = case when jsonb_typeof(p_doc -> 'unlocked_locations') = 'array'
      then (select coalesce(array_agg(distinct left(x, 40)), '{}') from jsonb_array_elements_text(p_doc -> 'unlocked_locations') x limit 100) else unlocked_locations end,
    current_car = coalesce(cur, current_car),
    version = version + 1, updated_at = now()
  where player_id = u returning * into pr;
  return jsonb_build_object('conflict', false, 'version', pr.version);
end $$;

-- Public profile lookup for the friends list (no private data).
create or replace function public.find_player(p_public_id text) returns jsonb language sql security definer stable
  set search_path = public, pg_temp as $$
  select jsonb_build_object('public_id', public_id, 'username', username, 'avatar_url', avatar_url, 'level', level)
  from public.players where public_id = upper(p_public_id) $$;

-- ---------- execute privileges ----------
revoke all on all functions in schema sl_private from public, anon, authenticated;
revoke all on function public.bootstrap_player, public.get_state, public.buy_car, public.sell_car, public.select_car,
  public.install_upgrade, public.report_drive, public.repair_car, public.service_car, public.claim_event_reward,
  public.claim_championship, public.claim_achievement, public.claim_daily, public.add_activity_xp,
  public.claim_online_reward, public.save_progress, public.find_player from public, anon;
grant execute on function public.bootstrap_player, public.get_state, public.buy_car, public.sell_car, public.select_car,
  public.install_upgrade, public.report_drive, public.repair_car, public.service_car, public.claim_event_reward,
  public.claim_championship, public.claim_achievement, public.claim_daily, public.add_activity_xp,
  public.claim_online_reward, public.save_progress, public.find_player to authenticated;
