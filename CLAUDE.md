# Gridiron 27: start here

Original browser-based 3D American football game (Three.js + Vite, plain JavaScript ES modules). The owner plays it and says what is wrong; he is not a programmer.

This file is the rules and the map. Details are in `docs/notes/`: **before you change a system, search its notes** (`grep -rn "<function, file or word>" docs/notes`) and read
the parts you hit, not whole files. Where notes disagree the newest date wins, and this file wins over all of them.
Keep this file short (under 2,500 words): when a system changes, edit or replace its note in `docs/notes/`; only new owner rules go here.

## Owner's rules
- **No real or other-game IP anywhere in the repo** (code, comments, docs, commits, file names): no league, team or player names, logos, art or menus, and never the name of
  the reference game. One exception (Dec 24): the GitHub page (README, repo description) and the itch page may call it a free alternative to that game. Reference pictures are called `ref04.N` / `ref16.N`. The look to aim for is a 2016-era football game (docs/research-2016-look.md).
- Real names, logos and photos live only in `public/local/` (git-ignored). The repo is public: never commit them.
- **Outside motion, art and sound are fine if we may legally ship them in this public repo (Dec 26, newest; replaces "animations are our own")**: public domain, CC0, CC BY, CMU mocap. List each in `src/assets/CREDITS.md`; CC BY and CMU also get a row in `Screens.credits`. No non-commercial or no-redistribution licenses. Still no real or other-game IP.
- **Camera (Dec 25, newest): in play, no jump cuts** (it glides there, `CameraRig.glide`); **cutscenes cut straight in and out and hold still** (`rig.cuts`), no pan or zoom (one exception, Dec 26: the close-up of a man celebrating pushes in on him). A scene fits what just happened or there is none. **No cutscene twice in a game, at most 5 times a season (Dec 26).**
- **After a throw the left stick does not move the receiver (Dec 24).** The person controls him from the catch on; before it only through the catch buttons (possession, run after catch...).
- **No emojis on anything players see (Dec 27)**: game, website, GitHub and itch pages. It feels cheap.
- Never touch the helmet or the green of the field. No floating mid-screen callouts, commentary or quarter-end banners. Music (Dec 24): rap in menus, marching band between plays, never over a live ball. Confirm dialogs start on No.
- Your own defender never moves by himself: no stick = he stops.
- Field goal needle: never faster than 0.79 s up. Nobody goes down without contact.
- Anything players read (GitHub page, itch page, in-game text) goes through the `humanizer:humanizer` skill (Dec 24).
- Talk simply: short, plain words. Each terminal command in its own `bash` block. Send screenshots of visual changes. Say what was and wasn't checked.
- Build or send the itch zip only when he asks.
- Keep the repo small (Dec 24): each batch removes what it made dead (code, files, assets, one-off scripts). No renders, film or build output in git. `tests/reposize.test.js` guards it.
- When he reports a bug, reproduce it first in the situation he was in, then fix the cause.

## Working rule
Work in batches: a cohesive group of changes, run the gates that fit, read the diff, commit, push to main only when the gates pass. Never force-push, overwrite unrelated work or
commit a half-done piece. After each batch add a line to the Log in `docs/plan-2026-12-11-overnight.md`. Items are done only when their acceptance criteria hold.
Open requests: `docs/todo.md`.

## Commands
```bash
npm install
npm run dev                             # http://localhost:5173
npm test                                # Vitest, headless
bash tools/gates.sh                     # everything before a push: vitest, fuzz, bots, browser smoke
npm run sim -- --plays 2000 --seed 3    # CPU plays + invariant checks; --only "<regex>" for some plays
npm run games -- --games 16             # full CPU games
npm run bot                             # scripted human exploits
npm run fuzz                            # button masher
npm run build                           # also build:web, build:offline, build:itch
```
URL flags: `?auto&speed=6` CPU game, `&q=1` 1-minute quarters, `?play&side=home|away|cpu`, `?seed=N`, `?home=9&away=28`, `?mockOnline`. Dev hooks: `window.__g27`.
In a game: `H` controls screen, `` ` `` FPS overlay.

Which gates: gameplay = vitest + sim + bot + games; visuals = smoke and a look at film; passing, routes or QB = also `node tools/throwcheck.mjs`; tackles, falls or poses = also
`node tools/shots/fall-check.mjs`, `tools/contactlab.mjs`, `tools/shots/contact-film.mjs`; plays = `node tools/playaudit.mjs --only '<regex>'`. Each tool's first lines explain it.
Film tools need the dev server. The cloud browser draws about 1 frame a second: for tests of flow set `__g27.renderer.draw = (c, dt) => __g27.renderer.rig.glide(dt)` (an empty draw leaves the camera in flight and nobody snaps).

Healthy numbers: 60-65% completions, 2-3% interceptions, 6-8% sacks, about 4.4 yards a carry, about 27 points and 355 yards a team per game, no invariant violations.

## Code rules
- **`src/core sim ai game data franchise` are pure logic**: importable from Node, no DOM, no Three.js. Rendering, UI, input and audio only read sim state.
- **Never `Math.random()` in sim / ai / game code**: use the seeded `RNG` (core/rng.js). Online games and replays depend on the same seed giving the same result.
- Fixed 60 Hz step (`STEP`); the renderer interpolates with `px/pz/pfacing` and `x/z/facing`.
- Units are yards. `x` along the field (goal lines ±50, end lines ±60), `z` across (sidelines ±26.67, hashes ±3.08), `y` up. Plays are authored as `[downfield, lateral]` from the ball,
  lateral + = the offense's right; `PlaySim.toWorld` / `toLocal` convert.
- Play states: `presnap` → `snap()` → `live` → `dead` → `finished`; `sim.events` = what happened this tick, `sim.result` = how it ended. Session states: `playcall → presnap → live → post → over`.
- Players carry a `task` the AI reads; ratings go through `sim.R(player, key)`.
- Pose data: `arms[0]` / `legs[0]` are the player's RIGHT, `[1]` his LEFT.
- Small modules, plain functions, short comments that say why. Plays and formations go in the JSON playbooks, not in code. New pose cues go in `render/poseCues.js`, not players.js.
- In-game dialogs only (`ui/dialog.js`): never `window.prompt` / `confirm` / `alert`.

## Where things are
| What | Code | Notes (`docs/notes/`) |
|---|---|---|
| One play, snap to whistle | `sim/play.js`, `movement.js`, `entities.js` | basics, passing |
| Throws, catches, routes, coverage, CPU QB | `sim/passing.js`, `ai/offense.js`, `defense.js`, `qb.js`, `zones.js`, `data/routes.js` | passing, sim-batches |
| Human controls, moves, button layout | `sim/human.js`, `src/input/` | basics ("Controller layout"), passing, menus |
| Tackles, blocks, runs | `sim/contact.js`, `tackling.js`, `tackleStyle.js`, `blocking.js`, `ai/carrier.js` | tackling, sim-batches |
| Kicks | `sim/kicking.js`, `render/kickAim.js` | game-flow, sim-batches |
| Rules, clock, penalties, game loop | `game/match.js`, `penalties.js`, `session.js`, `review.js` | game-flow |
| Play calling, playbooks, play art | `ai/playcaller.js`, `data/playbooks/`, `game/playArt.js`, `render/playArt.js`, `ui/playart.js`, `ui/playcall.js` | game-flow, data-formats |
| Practice, drills, lessons, scenarios | `game/drills.js`, `scenarios.js` | game-flow |
| Bodies and poses, gait, falls | `render/players.js`, `poseCues.js`, `gait.js`, `ragdoll.js`, `tools/anim/loco.mjs` | animation, scores, visual-batches |
| Celebrations, huddles, officials, sideline | `render/celebrations.js`, `presentation.js`, `sideline.js` | animation, broadcast |
| Player model, uniforms, gear, faces | `render/body.js`, `data/design.js`, `tools/blender/` | player-look, visual-batches |
| Stadium, field, weather, light, speed | `render/stadium.js`, `renderer.js`, `weather.js`, `fieldTexture.js` | stadium-light, updates |
| Camera, HUD, scorebug, replay, sound | `render/camera.js`, `ui/hud.js`, `replay/replay.js`, `audio/audio.js` | broadcast, passing ("Camera flights") |
| Menus and settings | `ui/screens.js`, `nav.js`, `dialog.js`, `tour.js`, `readable.js` | menus |
| Franchise, career, league editing | `src/franchise/`, `ui/franchise*.js`, `ui/league.js`, `data/league.js` | franchise |
| Online | `src/online/`, `ui/online*.js`, `supabase/` | online, docs/online-franchise.md |
| Spreadsheets, rosters, ratings, play JSON | `data/csv.js`, `leagueBook.js`, `positions.js` | data-formats |
| Everything wired together | `src/main.js` | basics |

Older notes grouped by update or batch: `updates.md`, `visual-batches.md`, `sim-batches.md`. The full file layout, conventions and rule history are in `basics.md`.
