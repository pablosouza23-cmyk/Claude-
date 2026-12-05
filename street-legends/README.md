# Street Legends – Ultimate Driving

A browser racing game with an open world, built with **three.js** (WebGL 2) and a small **Node.js** multiplayer server.

> **This is not an Unreal Engine 5 project.** The original brief asked for UE5 and Fab assets. That isn't possible in the environment this was built in, which has no Unreal Editor, no GPU workstation and no Fab account. Instead, everything here is a real, playable web game written from scratch. The sections below say exactly what exists and what doesn't.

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

Open `http://localhost:8080` in two browsers, go to *Multiplayer* and press *Connect*. The game needs a desktop browser with WebGL 2. A gamepad works too.

**Controls:** W/S throttle and brake · A/D steer · Space handbrake · Shift nitro · E/Q shift up/down · X clutch · C camera · B look back · R reset · L lights · H horn · O hood · F interact · M map · T chat · Esc pause. All keys can be rebound in Settings.

## What is implemented

| Area | Status |
|---|---|
| **Vehicle physics** | 240 Hz rigid body, raycast suspension with springs, dampers and anti-roll bars, combined-slip tyre model, weight transfer. Engine torque curves, rev limiter and engine braking. Gearbox (auto/manual) with a clutch (automatic launch slip or manual on X). Open, LSD and locked differentials. FWD/RWD/AWD. Turbo spool and lag, superchargers, blow-off valve, nitrous. Tyre temperature and wear, brake fade, aerodynamic drag and downforce, wet grip, surfaces (asphalt/grass/dirt/sand). ABS, TCS and ESC (each can be switched off). |
| **Cars** | 13 cars covering all 10 requested categories (JDM, Drift, Muscle, Classic, Sports, Luxury, SUV, Supercar, Hypercar, Racing), all with fictional names. The models are **procedural** (generated from dimensions in `js/data/cars.js`). Each has an interior with a working dashboard, a steering wheel, opening hood and doors, an engine bay, working head/tail/brake/reverse lights, exhausts and visible damage (dents and scratches). |
| **Parts & tuning** | 15 internal engine parts, each with 4 levels. Engine swaps across 10 engines (I4 → V12). NA, single turbo, twin turbo or supercharger, with a boost pressure setting. Intercooler, nitrous, gearbox, clutch, differentials, weight reduction, suspension, brakes, 6 tyre compounds, tyre width and pressure. **Every part changes the physics spec** (`computeSpec` in `js/data/parts.js`). Adjustable tuning: ride height, springs, dampers, ARB, camber, toe, caster, gear ratios, final drive, LSD lock, brake pressure and bias. |
| **Visual customisation** | Paint and 5 finishes, 6 liveries with 2 colours and race number, bumpers, skirts, spoilers and wings (which add real downforce), hoods, mirrors, lights, widebody, rims (9 styles, 15–21″, offset, colour), caliper colour, window tint, neon, licence plate. |
| **Garage** | A 3D workshop with a turntable. Orbit, walk (first person) and sit-in-car views. Open hood and doors, lights, start the engine and rev it (synthesised sound, BOV, pops). Parts preview live on the car with before → after stats (power, torque, weight, 0–100, ¼ mile, top speed, grip, class). Installs play an animation and charge your cash. Also: a dyno chart and dyno pull, repairs, and a **test drive with un-bought parts**. The dealership has buy/sell/select, level locks and comparison with your car. |
| **Open world** | A procedural 3.2 × 3.2 km island: downtown grid city with towers, a harbour with industrial area and containers, coastal highway, a mountain pass with hairpins, rural roads and a dirt trail. Also a race circuit, drag strip, drift arena, tunnel, bridges, parking structure, fuel stations (service and refill) and the garage HQ. Traffic, street lamps, trees and props (cones knock over). |
| **Graphics** | Physically based materials, a sun with shadows, sky, fog, a full day/night cycle (lit windows, street lights, stars and moon), dynamic weather (clear, cloudy, rain, storm with lightning, fog), wet roads with reflections, tyre smoke, dust, sparks, skid marks, nitro flames, bloom, speed-based motion blur, and six camera modes including cockpit. |
| **Audio** | All synthesised in Web Audio: engine sound from firing order per layout (I4 to V12), turbo/supercharger whine, BOV, pops, tyre squeal, gravel, wind, rain, collisions, horn and UI sounds. |
| **Race modes** | Street, circuit, sprint, highway, drag (staging tree, reaction time, ET, trap speed), drift (combo, multiplier, clipping zones), tandem drift, time attack, speed cameras, off-road, and a championship. There are 15 events in total. Each has a countdown with start lights, checkpoints, laps, AI opponents (4 skill profiles), positions, wrong-way detection, reset, results and rewards. |
| **Career** | Cash, XP, levels, reputation, unlocks, 14 achievements, 3 daily challenges, personal records and statistics. Saved in `localStorage`. |
| **Multiplayer** | Server-owned rooms (public, or private with a code), friends with online status, room chat, free roam together (interpolated remote cars with name tags) and online races. **Online race results are decided by the server**: it builds the same route, rejects skipped checkpoints, teleports and impossible times, and times the race with its own clock. Also: global rankings, per-event leaderboards and **voice chat** (WebRTC peer-to-peer, starting only after you allow the microphone). |

## What is *not* here (honest limits)

- **No UE5, Lumen, Nanite or Fab assets.** Lighting is three.js's real-time PBR with shadow maps, not global illumination.
- **No downloaded models, textures or sounds.** Every car, building, texture and sound is generated in code. The cars are clearly stylised and low-poly, not photo-real licensed vehicles.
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
node tests/browser.e2e.mjs      # optional: Playwright end-to-end (two browsers, garage, online race)
```

`dev/cars.html` and `dev/world.html` are developer preview pages for the car models and the world.

## Layout

```
index.html, css/          UI shell and styles
js/main.js                boot, render loop, state machine
js/physics/vehicle.js     vehicle simulation
js/data/                  cars, engines, parts → physics spec
js/car/carModel.js        procedural car models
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
- Everything else in this folder was written for this project. Car, brand and place names are fictional.
