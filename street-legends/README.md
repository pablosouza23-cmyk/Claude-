# Street Legends – Ultimate Driving

A browser racing game with an open world, built with **three.js** (WebGL 2) and a small **Node.js** multiplayer server.

> **This is not an Unreal Engine 5 project.** The original brief asked for UE5 and Fab assets. That isn't possible in the environment this was built in, which has no Unreal Editor, no GPU workstation and no Fab account. Instead, everything here is a real, playable web game. Accounts and cloud saves use Supabase, and the site is ready for Netlify. The sections below say exactly what exists and what doesn't.

## Running it

**Single player (no server):** serve the folder with any static web server and open `index.html`. For example:

```
npx serve .        # or: python3 -m http.server 8080
```

**With multiplayer:**

```
cd server
npm install        # installs the "ws" WebSocket package (MIT)
npm start          # http://localhost:8080  (game + WebSocket at /ws)
```

Open `http://localhost:8080` in two browsers, go to *Multiplayer* and press *Connect*.

**Online accounts and publishing:** see [DEPLOY.md](DEPLOY.md) (Supabase project and migrations, Google OAuth, Netlify variables, multiplayer hosting). `node tools/build.mjs` builds `dist/` with the landing page at `/` and the game at `/play/`. The game needs a desktop browser with WebGL 2. A gamepad works too.

**Controls:** W/S throttle and brake · A/D steer · Space handbrake · Shift nitro · E/Q shift up/down · X clutch · C camera · B look back · R reset · L lights · H horn · O hood · F interact · M map · T chat · Esc pause. All keys can be rebound in Settings.

## What is implemented

| Area | Status |
|---|---|
| **Vehicle physics** | 240 Hz rigid body, raycast suspension with springs, dampers and anti-roll bars, combined-slip tyre model, weight transfer. Engine torque curves, rev limiter and engine braking. Gearbox (auto/manual) with a clutch (automatic launch slip or manual on X). Open, LSD and locked differentials. FWD/RWD/AWD. Turbo spool and lag, superchargers, blow-off valve, nitrous. Tyre temperature and wear, brake fade, aerodynamic drag and downforce, wet grip, surfaces (asphalt/grass/dirt/sand). ABS, TCS and ESC (each can be switched off). |
| **Cars** | 14 cars covering all 10 requested categories, all with fictional names. **One is a licensed 3D asset**: the *Aurora GT Concept* (Khronos "Car Concept", CC BY 4.0, about 213k triangles, PBR materials, full interior). It is re-rigged for the physics: steering and spinning wheels with discs and calipers, coilovers, doors, front and rear clams, steering wheel, pedals, live dashboard, and three levels of detail. **The other 13 are procedural** (`js/car/carModel.js`): lofted bodies with formed wheel arches and fender bulges, doors, hood, trunk or tailgate cut from the body surface, a glass greenhouse, lens headlights and taillights, recessed grilles, mirrors, airfoil wings, profiled tyres, spoked rims with lug nuts, vented discs, calipers, coilovers, shaped stitched seats, dash with a live cluster, console and pedals, plus a far level of detail. All cars have a detailed engine bay (`js/car/engineBay.js`) built from the installed engine and induction. |
| **Parts & tuning** | 15 internal engine parts, each with 4 levels. Engine swaps across 10 engines (I4 → V12). NA, single turbo, twin turbo or supercharger, with a boost pressure setting. Intercooler, nitrous, gearbox, clutch, differentials, weight reduction, suspension, brakes, 6 tyre compounds, tyre width and pressure. **Every part changes the physics spec** (`computeSpec` in `js/data/parts.js`). Adjustable tuning: ride height, springs, dampers, ARB, camber, toe, caster, gear ratios, final drive, LSD lock, brake pressure and bias. |
| **Visual customisation** | Paint and 5 finishes, 6 liveries with 2 colours and race number, bumpers, skirts, spoilers and wings (which add real downforce), hoods, mirrors, lights, widebody, rims (9 styles, 15–21″, offset, colour), caliper colour, window tint, neon, licence plate. |
| **Garage** | A 3D workshop with a turntable. Orbit, walk (first person) and sit-in-car views. Open hood and doors, lights, start the engine and rev it (synthesised sound, BOV, pops). Parts preview live on the car with before → after stats (power, torque, weight, 0–100, ¼ mile, top speed, grip, class). Installs play an animation and charge your cash. Also: a dyno chart and dyno pull, repairs, and a **test drive with un-bought parts**. The dealership has buy/sell/select, level locks and comparison with your car. |
| **Open world** | A procedural 3.2 × 3.2 km island: downtown grid city with towers, a harbour with industrial area and containers, coastal highway, a mountain pass with hairpins, rural roads and a dirt trail. Also a race circuit, drag strip, drift arena, tunnel, bridges, parking structure, fuel stations (service and refill) and the garage HQ. Traffic, street lamps, trees and props (cones knock over). |
| **Graphics** | Physically based materials, a sun with shadows, sky, fog, a full day/night cycle (lit windows, street lights, stars and moon), dynamic weather (clear, cloudy, rain, storm with lightning, fog), wet roads with reflections, tyre smoke, dust, sparks, skid marks, nitro flames, bloom, speed-based motion blur, and six camera modes including cockpit. |
| **Audio** | All synthesised in Web Audio: engine sound from firing order per layout (I4 to V12), turbo/supercharger whine, BOV, pops, tyre squeal, gravel, wind, rain, collisions, horn and UI sounds. |
| **Race modes** | Street, circuit, sprint, highway, drag (staging tree, reaction time, ET, trap speed), drift (combo, multiplier, clipping zones), tandem drift, time attack, speed cameras, off-road, and a championship. There are 15 events in total. Each has a countdown with start lights, checkpoints, laps, AI opponents (4 skill profiles), positions, wrong-way detection, reset, results and rewards. |
| **Career** | Cash, XP, levels, reputation, unlocks, 14 achievements, 3 daily challenges, personal records and statistics. Guests save in `localStorage`. Signed-in players save in the cloud. |
| **Accounts & cloud saves** | Google sign-in through Supabase Auth (PKCE), automatic session recovery, profile with avatar, username, player ID, account info, sync status and transaction history, plus sign-out. Data lives in Postgres tables (players, progress, garage with full vehicle configs, economy, purchases, transaction ledger, settings) with **Row Level Security**: each player can read only their own rows and cannot write money, XP, levels or cars directly. **Purchases, upgrades, repairs and rewards run in server-side functions** that price everything from a catalogue generated from the game data, validate configurations, and pay achievements and dailies once. Each operation carries an idempotency key, and versioned saves detect conflicts between devices. The client keeps a persistent retry queue for offline play, autosaves progress, merges conflicting saves and syncs settings. |
| **Multiplayer** | Server-owned rooms (public, or private with a code), friends with online status, room chat, free roam together (interpolated remote cars with name tags) and online races. **Online race results are decided by the server**: it builds the same route, rejects skipped checkpoints, teleports and impossible times, and times the race with its own clock. Also: global rankings, per-event leaderboards and **voice chat** (WebRTC peer-to-peer, starting only after you allow the microphone). |

## What is *not* here (honest limits)

- **No UE5, Lumen, Nanite or Fab assets.** Lighting is three.js's real-time PBR with shadow maps, not global illumination.
- **Only one professionally modelled car.** No other freely licensed, redistributable car models of comparable quality were reachable from the build environment (Sketchfab, Poly Haven and Kenney were unreachable, and commercial UE packs cannot be licensed or downloaded here). The other 13 cars are procedural. They are much more detailed than before, but **not** comparable to the hand-made models of premium racing games. Licensed glTF cars can be dropped in through `tools/build-vehicles.mjs` and `ASSETS` in `js/car/assetCar.js`.
- Asset cars keep their factory bodywork and wheels: bolt-on body kits, painted liveries and rim styles apply to the procedural cars only, and the garage says so.
- **Google sign-in has not been tested end to end against a real Supabase project.** No Supabase project or Google OAuth credentials were available, and supabase.co was not reachable from the build environment. The SQL (RLS, functions, concurrency) and the client sync code were tested against PostgreSQL 16 with a local Supabase auth shim; see Tests.
- Single-player race results are simulated in the browser, so the server cannot re-run them. It enforces event unlocks, catalogue rewards, rate limits by the minimum possible event duration, and one-time achievements and dailies. **Online races** are fully server-validated, and their rewards are signed by the multiplayer server.
- Some achievement conditions (top speed, drift score, distance) come from player-reported statistics. Wins, garage size, engine swaps, turbo installs, level and online races are checked from server data.
- Without driver input, a very powerful RWD car with a turbo and a limited-slip differential can drift a few degrees off line during heavy wheelspin on upshifts. A driver (or the AI) corrects this with steering.
- All sounds are synthesised; no audio files were downloaded.
- **No reference images** were supplied, so nothing was matched to them.
- Car damage is visual (dents, scratches, broken lights) plus mechanical (engine health, tyres). There are no detachable panels.
- Single-player leaderboard scores are reported by the client and only sanity-checked by the server. **Online races** are fully server-validated.
- Voice chat uses a public STUN server and no TURN relay, so it may fail behind strict NATs.
- Performance depends on the GPU. On low-end machines use *Settings → Quality: low*.

## Tests

```
node tests/physics.test.mjs     # vehicle physics: acceleration, braking, cornering, drift, reverse
node tests/world_ai.test.mjs    # AI drives the circuit, ring, mountain pass, dirt trail, city and coast
node tests/race.test.mjs        # full events to the finish: street, circuit, drag, drift, speed cameras, grids
node tests/server.test.mjs      # multiplayer server (needs npm install in server/): rooms, chat, presence,
                                # leaderboards, and that cheating clients are disqualified
node tests/db.test.mjs          # Supabase schema on a throwaway PostgreSQL 16: RLS, privileges, server pricing ==
                                # client pricing (520 random configs), config validation, idempotent retries,
                                # conflicts, rewards and rate limits, signed online rewards, concurrent devices
node tests/cloud.test.mjs       # the game's Career + Cloud classes against that database: first sign-in, purchases,
                                # offline queue and retry, reload with pending operations, second device restore,
                                # conflict merge, tampered cash ignored, settings sync, sign-out
node tests/browser.e2e.mjs      # optional: Playwright end-to-end (two browsers, garage, online race)
```

`dev/cars.html`, `dev/asset.html` and `dev/world.html` are developer preview pages for the procedural cars, the rigged asset cars and the world.

## Layout

```
index.html, css/          UI shell and styles
js/main.js                boot, render loop, state machine
js/physics/vehicle.js     vehicle simulation
js/data/                  cars, engines, parts → physics spec
js/car/carModel.js        procedural car models (lofted bodies)
js/car/assetCar.js        rigging for glTF car assets, js/car/engineBay.js detailed engine bays
js/cloud/cloud.js         Supabase auth, cloud save queue, sync
supabase/migrations/      database schema, RLS, server functions, generated catalogue
tools/                    catalogue generator, vehicle asset build, production build
landing/                  landing page
js/world/                 world generation (heightmap, roads, city, colliders) and rendering
js/render/                sky / weather / day-night, post-processing
js/race/                  routes, AI drivers, events, race manager, drift scoring
js/game/                  session (driving), garage, career, traffic, input, cameras
js/audio/audio.js         synthesised audio
js/net/net.js             multiplayer client and WebRTC voice
js/ui/                    HUD and menus
server/server.js          multiplayer server
```

## Licences

- three.js r187: MIT, see `js/vendor/THREE_LICENSE`. The bundled addons (EffectComposer, UnrealBloomPass, Sky, RoomEnvironment, BufferGeometryUtils) are part of three.js under the same licence.
- `ws` (server dependency, installed with npm): MIT.
- supabase-js (`js/vendor/supabase.js`): MIT, see `js/vendor/SUPABASE_LICENSE`. meshopt decoder (`js/vendor/addons/libs`): MIT, part of three.js.
- **Aurora GT Concept model**: "Car Concept" by Eric Chadwick, owned by Darmstadt Graphics Group GmbH (2024), based on a public-domain (CC0) model by Unity Fan. Licensed **CC BY 4.0**. The Khronos and 3D Commerce logos (trademarks, not covered by the licence) were removed and replaced with our own artwork. Details are in `models/cars/aurora/LICENSE.txt`.
- The Google "G" in the sign-in button follows Google's sign-in branding guidelines.
- Everything else in this folder was written for this project. Car, brand and place names are fictional.

## Phones and tablets

The game detects touch screens and shows on-screen controls: an analog steering pad
(left thumb), GAS / BRAKE pedals with N₂O and DRIFT (handbrake) above them (right thumb),
and a top row for pause, camera, reset, map, look-back, lights, horn and full screen.
The HUD shrinks to fit a landscape phone. Any tap enters full screen and locks landscape
(Android Chrome); on iPhone use *Share → Add to Home Screen* (`manifest.webmanifest`,
`display: fullscreen`). Phones start with lighter graphics (Settings can raise them).
Test: `node tests/mobile.e2e.mjs` (emulated Pixel 7, fake backend).

## Founder reward

The very first player to press **PLAY** gets a fully tuned Aurelion Vortex Hyper
(every part at max). `supabase/migrations/0004_founder.sql` decides who was first
(single-row table + lock, so only one claim can ever win) and builds the car's
configuration on the server. A guest winner keeps a one-time code in the browser; after
signing in with Google the car is moved into the account (`redeem_founder_code`).
