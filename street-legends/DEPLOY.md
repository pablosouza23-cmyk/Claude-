# Deploying Street Legends

## Current deployment
- **Site:** https://street-legends-game-k2nc.netlify.app (landing page at `/`, game at `/play/`), Netlify project `street-legends-game-k2nc`.
- **Backend:** Lovable Cloud project "Street Legends Backend" (Supabase under the hood, `https://c--cca598fe-6488-4e80-9dfe-83bb7d094797-prod.lovable.cloud`). The migrations in `supabase/migrations/` were applied to it with SQL, and their checksums match the tested local database exactly. The game itself is not built in Lovable; the Lovable project only provides the database, auth and a small status page.
- **Google sign-in** is enabled in Lovable Cloud. In Lovable → More → Users → Auth settings → Advanced, add `https://street-legends-game-k2nc.netlify.app/**` to **Redirect URLs** (and set it as the Site URL). The game cannot complete a Google login on that domain until this is done.
- **Netlify visitor access:** new projects in this team start with "Require team login" on. Turn it off under Project configuration → Access & security → Visitor access, otherwise the public sees a Netlify login page.

The rest of this guide describes how to set the same thing up from scratch with your own Supabase project.

The browser game is a static site (three.js) published on **Netlify**. Accounts, cloud saves and player data use **Supabase** (Auth with Google + Postgres). Online races need the small **Node multiplayer server** (`server/`). Netlify cannot host it because it holds WebSocket connections open, so it runs on any Node host.

```
Browser ──HTTPS──► Netlify (landing page /, game /play/)
   │
   ├──► Supabase Auth (Google OAuth, PKCE)  ─┐
   ├──► Supabase Postgres via RPC + RLS     ─┴─ anon key + the player's JWT only
   └──► Multiplayer server (wss://…/ws) ──signs online results──► claim_online_reward()
```

## 1. Supabase project

1. Create a project at supabase.com. Note the **Project URL** and the **anon / publishable key** (Project Settings → API). These are public values.
2. Run the migrations in order, either in the SQL editor or with the Supabase CLI (`supabase db push` from `street-legends/`):
   - `supabase/migrations/0001_schema.sql`: tables, Row Level Security policies, privileges
   - `supabase/migrations/0002_functions.sql`: server-side game logic (purchases, upgrades, rewards, saves)
   - `supabase/migrations/0003_catalog.sql`: prices and rewards generated from the game data
3. After changing game data (`js/data`, `js/race/events.js`), run `npm run gen:catalog` and re-run `0003_catalog.sql`. The server always prices things from this catalogue.
4. Optional, for online race rewards: create a random secret and store it **only** in the database and on the multiplayer server:
   ```sql
   insert into public.server_secrets (name, value) values ('race_result_key', '<long random string>');
   ```
   Clients cannot read `server_secrets` (RLS enabled, no policy, no grants).

**Never** put the `service_role` key in the game, in `config.js`, or in Netlify variables. The game does not need it: every write goes through `SECURITY DEFINER` functions that check the caller's JWT. `tools/build.mjs` refuses to build with a service-role key.

## 2. Google sign-in

1. In Google Cloud Console → APIs & Services → Credentials, create an **OAuth client ID** of type *Web application*.
   - Authorized JavaScript origins: your site, e.g. `https://streetlegends.example.com`
   - Authorized redirect URI: `https://<project>.supabase.co/auth/v1/callback`
2. In Supabase → Authentication → Providers → **Google**: enable it and paste the client ID and secret.
3. In Supabase → Authentication → URL Configuration:
   - Site URL: `https://<your-site>/play/`
   - Additional redirect URLs: `https://<your-site>/play/`, `https://deploy-preview-*--<netlify-site>.netlify.app/play/` (for deploy previews) and `http://localhost:8080/` (local testing)

The game asks Google only for the default profile scopes (name, email, avatar).

## 3. Netlify

1. New site from Git → this repository. Set **Base directory** to `street-legends`. `netlify.toml` provides the build command (`node tools/build.mjs`) and the publish directory (`dist`).
2. Site settings → Environment variables:
   | Variable | Value |
   |---|---|
   | `SUPABASE_URL` | `https://<project>.supabase.co` |
   | `SUPABASE_ANON_KEY` | the anon / publishable key |
   | `SL_MULTIPLAYER_URL` | `wss://<multiplayer-host>/ws` (optional) |
3. Deploy. The landing page is at `/` and the game at `/play/`. HTTPS is automatic. Add a **custom domain** under Domain management, then add it to the Google OAuth origins and the Supabase redirect URLs above.
4. Deploy previews are built for every pull request. To keep preview data separate, point the preview context at a second Supabase project (set the variables per deploy context).

The build writes `dist/_headers` with a Content-Security-Policy that only allows the game's own scripts (the import map by hash), Supabase, Google avatar images and the multiplayer host.

Without the Supabase variables the site still builds and works in guest mode. Progress then stays in the browser, and the menu says that online accounts are not configured.

## 4. Multiplayer server

On any Node 20+ host (Fly.io, Render, a VPS, …):

```
cd street-legends/server
npm install
SL_RESULT_SECRET=<same string as race_result_key> PORT=8080 npm start
```

Put it behind TLS and set `SL_MULTIPLAYER_URL=wss://<host>/ws` on Netlify. The server also serves the game itself, which is handy for local testing at `http://localhost:8080`.

## 5. Checks before going live

- `npm test` runs the physics, AI, races, multiplayer server, database (RLS, pricing, validation, concurrency) and cloud-save suites. The database tests need PostgreSQL server binaries (`initdb`).
- Sign in with Google on two browsers or devices, buy a car on one, reload the other, and check that it appears. Sign out and in again.
- In Supabase → Table editor, check that RLS is on for every table, and that `select * from player_economy` as a second test user returns only their own row.

## About Unreal Engine 5

This project is a browser game. A native UE5 build cannot run on Netlify. If a UE5 version is made later, Netlify would host the website and downloads, and the same Supabase project (auth, tables, RLS and functions) can serve it through Supabase's REST/RPC API with the player's JWT.
