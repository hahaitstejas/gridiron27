# Notes: Project history, owner rules as first written, commands, controls, conventions, targets

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

## Gridiron 27 — developer guide

Original browser-based 3D American football game (Three.js + Vite, plain JavaScript ES modules).
**No NFL / NFLPA / EA / other video game names, logos, teams or other IP anywhere** — all teams, players,
logos and branding are original or procedurally generated.
Outside art / animation data is allowed only if it is public domain or free for any use (CC0), and every such asset is listed with its source and license in `src/assets/CREDITS.md`.

Visual target (the user's call, Dec 2026; asset / download plan in docs/research-2016-look.md): the user's reference pictures are now from a 2016-era football game instead
of a 2026 one: a reachable next step, since the game looks about late-1990s today. Aim graphics / animation / presentation work
at that era's look and work up from there; still copy nothing (no names, logos, menus or trade dress).
Never write the reference game's name anywhere in the repo (code, comments, docs, file names): the reference pictures
are `ref04.N` (2003 era) and `ref16.N` (2016 era), numbered like the files in the Drive folder.

## Working rule from the owner (Dec 11 2026, revised after his review)
Long unattended sessions run in bounded batches with checkpoints, not one endless stream: do a cohesive group of changes, run the
gates that fit (vitest; sim / bot / games for gameplay; smoke and a look at film for visuals), read the diff, commit locally, and push
to main only when the gates pass. Never force-push, overwrite unrelated work or commit a half-done piece. After each batch write a
short checkpoint in the plan's Log (docs/plan-2026-12-11-overnight.md) and start the next batch: the session itself doesn't end
early. Items are done only when their acceptance criteria (in the plan) hold. Priorities: a tackle system first (A0), then
readable plays (catching / incompletions / picks / fumbles, the plan's readability table), then play art like the reference shots.

Owner rules that apply everywhere: talk simply (short, plain words; each terminal command in its own `bash` block); send screenshots of
visual changes and say what was and wasn't checked; never touch the helmet; build / send the itch zip only when he asks; confirm dialogs start on No; no floating mid-screen
callouts, commentary, quarter-end banners or field-green changes; the camera zooms but never swings.
Dec 22 2026 cleanup: old plans, handoffs, progress pictures (`docs/renders`), `tools/buildhuman.mjs`, `tools/bakefolds.mjs`, UPDATE_PLAN.md and
the commentary code were deleted. Notes below may still name them; they are in git history (commit 096010d).

## Run / test

```bash
npm install          # once
npm run dev          # http://localhost:5173 (Chrome or Safari)
npm test             # Vitest unit tests (tests/*.test.js), headless
npm run sim -- --plays 1000 --seed 3   # headless CPU-vs-CPU play runner with invariant checks + stats
npm run games -- --games 16 --quarter 15  # headless full CPU-vs-CPU games (rules/clock invariants, box-score averages)
npm run export-league  # write editable league spreadsheets to public/local/ (see below)
npm run fetch-faces  # download the face-photo links in public/local/*.csv into public/local/faces/ and point the CSVs at them
npm run bot          # scripted 'human' exploits vs CPU defense  (-- --difficulty rookie|pro|allpro|legend)
npm run fuzz         # random-input (button masher) human / career / 2-player games: no crashes, every game ends
npm run build        # production build to dist/
npm run build:offline  # ONE self-contained file: dist-offline/Gridiron27.html (double-click, no server, no wifi)
```

URL flags (dev server):
- `?auto&speed=6` — full CPU-vs-CPU game in the browser at 6x real time (debug); `&q=1` = 1-minute quarters.
- `?play` — skip the menus straight into a game (`&side=home|away|cpu`). `?seed=N` — fixed RNG seed.
- `?home=9&away=28` — team index or abbreviation (`?home=CHI`).

Optional browser smoke test (needs Playwright: `npm i -D playwright && npx playwright install chromium`):
`node tools/smoke.mjs http://localhost:5173/ test-output` — drives the menus, a stretch of a human game (play
calls, snaps, kicks), the pause menu and a full 1-minute-quarter CPU game; fails on console errors.
`node tools/shots/menu-crawl.mjs [url] [dir]` — opens every home card (and one row inside), backs out, fails on console errors.

Credits (`Screens.credits`: Settings → Credits…, and the home screen's Settings cards; UPDATE 6.0: the Controls screen look, `.cr-*`, rows grouped by `GROUP`) show the attribution CC BY assets require; add a row there for any new asset that asks for credit.

In-game: `H` pauses and opens the controls screen, `` ` `` toggles the FPS / draw-call overlay.
Phone (Dec 27): PRE-PLAY button = every call at the line in one panel (`preCalls` in main.js presses the controller button for him, `touch.pre`); THROW AWAY / PITCH only while they work (`ctxButton`); celebration rows are tappable. Keep new pad calls on that list. PUMP FAKE is its own button while passing (touch throws on lift, so no double tap).

Controller layout (Dec 14 2026, the owner's list, matched exactly; older notes below that name other buttons for these are out of date):
at the line on offense A snap, B switch player (QB → receivers / backs; back to the QB at the snap unless locked), X audible, Y hot route,
RB fake snap (hard count), LB custom adjustments (flip), LT protection, RT play art, hold LS sideways = motion the picked man, LS twice =
player lock (`session.userLock` → `sim.lockId`), RS click pre-play menu (spike), D-pad ▲▼ camera zoom / ◀ coach vision (play art stays up)
/ ▶ subs, View timeout. Defense: A hot route, B switch, X audible (other plays in the formation), Y coverage audibles, RB defensive keys
(`KEY_CALLS`), LB custom adjustments (`CUSTOM_CALLS` → coverage / front sub-menus), LT global coverage (`GLOBAL_CALLS`), RS ←→ shifts your
man's group (line or backers), RS click pre-play (reset). Passing: receivers A B X Y RB (the play's own Y man is always on Y, its X man on X: `iconMap`, tests/passButtons.test.js; tap lob, hold bullet, double tap = pump fake:
a tap waits `DOUBLE_TAP` 0.2 s), LB high, stick pulled back low, LT free-form lead, LT + RS playmaker (`sim.playmaker` → scrambleDrill),
RT + RS QB moves, RS click throw away. Ball in air: A possession / play receiver, X RAC / swat, Y aggressive / ball hawk, LB spectacular
catch (`catchType 'spectacular'`) / defensive assist, B switch, LT strafe. Running: A stiff arm, B spin, X tap slide / give up (anyone),
hold dive, Y hurdle, LB pitch, RB protect, RS ↑ truck, ↓ dead leg (`stopgo`), ←→ juke, rotate spin, LT + RS ↑ effort reach (`c.reachT`),
LT + RT + A celebrate (the taunt). Blocking: RT effort, RS ↑ impact / ↓ cut block (`userBlockMove`). Defense engaged: A disengage, Y swat
(`batHands`), RS ↑ bull, ↑◀▶ club, ←→ rip, rotate spin, ↓◀▶ swim, ↓ long arm. Pursuit: A breakdown tackle (`breakdownT`), X dive, RB strip,
RS ↑ hit stick (before the throw, in coverage: any flick = switch stick), ↓ cut stick (`move.low` → tackle style low), other flicks blow up a blocker (`blowUpBlocker`); coverage A chucks. RS
gestures: input/actions.js `FLICKS` (8 directions on release / after 0.09 s, a 120+ deg sweep = spinL / spinR; tests/gestures.test.js).
Controls screen tabs follow the same list (screens.js `controls`); tests/presnapControls.test.js.
Keyboard (Dec 25, the owner: one simple layout, input/keyboard.js `DEFAULT_KEYMAP`): WASD or arrows move, Shift sprints, Space is A, the mouse
throws; Q E R F = right stick; other buttons sit around the left hand, I J K L O stay as receiver keys. `prefs.controls` only picks mouse
throwing and which names hints show.

The final screen has a Rate Gridiron 27 button (screens.js `openRating`: itch page; not in the offline build; hidden once opened).

## Architecture

The core rule: **simulation is pure logic and never touches Three.js or the DOM.** `src/core`, `src/sim`,
`src/ai`, `src/data`, `src/game` must stay importable from Node (the autosim and the tests depend on this).
Rendering (`src/render`), UI (`src/ui`), input and audio only *read* sim state.

- Fixed 60 Hz simulation step (`STEP` in `core/constants.js`); the renderer interpolates between ticks
  using each entity's `px/pz/pfacing` (previous tick) and `x/z/facing`.
- All randomness goes through the seeded `RNG` (`core/rng.js`). **Never use `Math.random()` in sim/ai/game
  code** — determinism is what makes the autosim reproducible and replays possible.
- Input edges (pressed/released/flick) are latched until a sim step consumes them, so taps aren't lost.
- A flick arms whenever the right stick is back in neutral (not only on the previous frame): a finger swipe takes several frames to travel, and on phones juke, truck and dead leg swipes never registered. A carrier's move tapped while the last one is finishing is held 0.3 s (`queueMove`, sim/human.js). A broken tackle by your runner: scorebug note, shake, pad rumble, phone buzz (`yourBreak`, main.js; iPhone browsers have no buzz). A back with a pitch in the air turns to it and reaches (`pitchCatchPose`, render/poseCues.js). Your ball carrier plants on a cut of 30 degrees or more at a run (`CUT_BITE`, sim/human.js: a square cut takes 0.4 s, it banked round in 0.6; CPU runners unchanged). A finger within 90 px of the stick is the stick; before the snap a finger left down waits for the stick (a receiver is picked on a quick lift). `tools/touchcheck.mjs` presses every phone control with real touches (in gates.sh): add a check there for any new control.
- Menus (`ui/nav.js`): backing out of a screen you opened with A lands on the row you picked (`Nav.memory`, keyed by
  screen + title + row count; B out of a list forgets it); only real mouse movement takes focus (`onmousemove` compared with the last pointer position), so
  rows sliding under a resting pointer while the stick scrolls a list don't yank focus back.

### Coordinates
World units are **yards**. `x` runs along the field (goal lines at x = ±50, end lines at ±60), `z` across it
(sidelines at ±26.67, hashes at ±3.08), `y` up. Each play has an offense direction `dir` (+1 attacks +x).
Plays and formations are authored in the **offense frame**: `[downfield, lateral]` relative to the ball,
lateral positive = offense's right. `PlaySim.toWorld(down, lat)` / `toLocal(x, z)` convert.
The human's stick maps relative to the camera direction `camDir` (camera sits behind the human's side).

### Play lifecycle (`sim/play.js` → `PlaySim`)
`presnap` → `snap()` → `live` → whistle → `dead` (1.6 s wind-down, then `finished`).
Each tick: ball update → offense AI → defense AI → human input → moves → blocking → integrate → collisions
→ tackles → rules (out of bounds, TD, safety, QB past LOS). `result` holds spot, yards, scoring, turnover
and stat attributions (passer, receiver, tackler…). `sim.events` lists what happened this tick (snap, throw,
catch, tackle, bigHit, brokenTackle, interception, touchdown…) for UI/audio.

## File layout

```
index.html, vite.config.js, package.json
src/main.js            boot, app states (title/menu/game/paused/over), fixed-step session loop, render, HUD
src/core/              constants (field dims), rng (seeded), math helpers
src/input/             gamepad.js (Xbox standard mapping, dead zones, rumble), keyboard.js (fallback),
                       actions.js (ControllerState with latched edges + RS flicks), input.js (manager, "Press A")
src/sim/               play.js (PlaySim), entities.js, movement.js (accel/agility steering, collisions),
                       blocking.js (engagements, shedding, pass-rush moves), passing.js (throws, flight,
                       catch/INT/deflection), tackling.js (tackles, broken tackles, ball-carrier moves),
                       human.js (controller → player), anim.js (animation state selection), kicking.js (kick
                       meter, kick flight, returns, special-teams AI), fouls.js (in-play penalty flags)
src/ai/                offense.js (QB drop/handoff, protection, run blocking, routes, escort), qb.js (reads),
                       carrier.js (lane finding + moves), defense.js (man matching, zones, rush, pursuit),
                       zones.js (zone landmarks), playcaller.js (CPU play calling), difficulty.js (tiers)
src/game/              match.js (rules, clock, score, stats), penalties.js (enforcement), session.js (game loop),
                       fatigue.js (player energy + rotation), audibles.js (audibles + hot routes), boxscore.js (stat tables)
src/data/              teams.js (32 original teams), names.js, csv.js (teams/roster/depth CSV), localLeague.js (loads public/local/),
                       league.js (save format), storage.js (IndexedDB saves, file download/upload), rosterOps.js (roster edits),
                       positions.js (ratings, templates, overall),
                       generator.js (players/rosters), depthChart.js, routes.js, playbook.js (loader + mirror),
                       playbooks/*.json (formations, offense, defense, special)
src/franchise/         season.js (schedule, standings, playoffs, stats), quicksim.js (fast results + box scores),
                       franchise.js (season state machine), offseason.js (progression, contracts, FA, draft, cuts)
src/replay/replay.js   instant replay recorder + ghost-sim player
src/audio/audio.js     synthesized crowd, whistles, hits, kicks, menu clicks (Web Audio)
src/render/            renderer.js (WebGL, lights, adaptive pixel ratio), stadium.js, fieldTexture.js,
                       players.js (instanced low-poly players + procedural poses), camera.js, lines.js, logo.js
src/render/renderer.js also draws the kick aim arrow, penalty flag and the menu orbit camera.
src/ui/                nav.js (controller/keyboard menu focus), screens.js (title, main menu, Play Now setup,
                       controls, settings, pause, game-over box score; prefs in localStorage `g27.settings`),
                       playcall.js (play-call screen), playgroups.js (its tabs' lists), playart.js (canvas play diagrams), depthEditor.js (pause →
                       Coaching: Depth Chart; edits team.depth live via data/depthChart.js helpers), statsScreen.js (full
                       player stats), league.js (League menu + saves), rosterEditor.js, teamEditor.js (+ logo builder),
                       spreadsheets.js (CSV import/export), franchise.js (franchise menu, hub, standings, schedule,
                       bracket, leaders), offseason.js (offseason steps), hud.js (score bug,
                       banners, flag box, ticker, post-play stat card, name tags, receiver icons, kick meter, help, FPS), style.css
tools/autosim.js       headless CPU-vs-CPU plays;  tools/gamesim.js  full games;  tools/humanbot.js  exploit checks;
                       tools/separation.js  receiver openness;  tools/export-league.js;  tools/smoke.mjs  browser smoke test
tests/                 Vitest unit tests
```

## Phase status
- [x] **Phase 1** — Vite/Three.js setup, stadium (field paint, end zones, goalposts, stands, animated crowd,
  light towers, video boards), instanced players with procedural animation, Xbox controller + keyboard,
  playable plays (3 pass, 2 run) with snap, passing (lob/bullet, lead), running with moves, blocking,
  coverage, tackling; play defense too; CPU-vs-CPU auto mode; headless autosim + unit tests.
- [x] **Phase 2** — Play Now: menus (title, main, setup, settings, controls, pause, box score), full rules
  (downs, clock + accelerated clock, two-minute warning, halftime, OT, timeouts), kickoffs/punts/FGs/PATs/
  2-pt tries with a 3-press kick meter, returns and fair catches, fumbles, penalties with enforcement,
  play-call screen (formation → play, flip, suggestions), CPU play calling, 4 difficulty tiers, score bug.
- [x] **Phase 3** — 17 offensive / 8 defensive formations, 131 offensive / 53 defensive plays (300 / 300 since UPDATE 6.0) (play action,
  bootlegs, screens), audibles + hot routes, instant replay (manual + auto on big plays),
  Practice mode, settings (camera, name tags, stat card, auto replay); plus fatigue-based rotation.
- [x] **Phase 4** — League menu: save slots with autosave and .json export/import, roster editor (all fields and
  ratings, add/trade/release), team editor + logo builder (shapes, letters, colors, image upload), depth charts for
  any team, in-game CSV export/import.
- [x] **Phase 5** — Franchise mode: seasons (6/10/17 games), play or quick-sim games, standings, schedule & results,
  league leaders, 14-team playoffs and a championship, offseason with progression/retirements, contracts, free
  agency, a 7-round draft and cut-downs, multiple franchises (save slots). Also: broadcast-style score bug,
  no-huddle (Y) and spike (B), timeouts from the pause menu / View / Share.

## Conventions
- Match the existing style: small modules, plain functions, short comments explaining *why*.
- Keep new plays/formations in the JSON playbooks, not in code.
- After changing gameplay logic, run `npm run sim -- --plays 2000` and `npm run bot` and check the numbers
  still look like football and that there are no invariant violations. Current targets (CPU vs CPU):
  completion ~60-65%, INT ~2.5-3%, sack ~6-8%, pressure ~20-30%, median YAC ~1-3, 3.5-4.5 yds/carry.
  Bot targets: blind quick throws should average well under 15 yds/play, a tapped (lob) throw to the open man
  ~55-60% / ~6 yds (bullets ~60% / ~7), mindless QB scrambles ~2-4 yds,
  a QB who just holds the ball should be sacked in ~4-5 s (currently ~5.2 s; mindless upfield runs ~6-7 yds are
  a little high). Full games (`npm run games -- --games 16`): ~22-26
  pts and ~350-410 yds per team, ~4 penalties a game, FG make ~95% inside 30 / ~65% from 50+, no invariant
  violations. Every play is exercised by `npm test` against several opponents; `npm run sim -- --plays 600
  --only "screen|draw"` checks a subset (each play's ypp should look like football). Known high: kickoff-return TDs ~2% of kickoffs. (Oct 2026 retune: catch base 0.57, INT base 0.045, catch-secure step → 66% cmp, 2.0% INT, 24.7 pts. Dec 12 2026: games had crept to 30 pts / 69% cmp, catch base 0.545 → 0.50: sim 61%, games 63% / 27 pts / 392 yds.)
- Forward progress (`PlaySim.forwardProgress`): while a free defender is within 0.9 yd of the runner, the furthest
  point the ball reached is kept (`c.fp`); a tackle behind it is spotted there (`result.forwardProgress`), and being
  driven back 2+ yards in contact blows the whistle (not for a QB in the pocket). 0.35 s free resets it.
- Fall direction (UPDATE 5.5): `PlaySim.tackleCarrier` sets `c.fallDir = { fwd, side }` (his momentum + the tackler's shove,
  his frame); `carrierBallPos` puts the ball ahead / behind / to the side by it and players.js draws the carrier's fall from the
  same `p.fallDir`, so the spot matches the picture (backward falls on sacks were spotted ~2 yds ahead).
- QB slide (UPDATE 5.5): a short tap of X slides (human.js `slidePend`: released before 0.22 s), holding X dives; the slide
  keeps its own pose to the whistle (anim.js / tackleCarrier keep `slide` while `slideSpot` is set): feet first, lead leg out,
  the other folded under, ball in both hands at the chest.
- Fumble recovery in a crowd (UPDATE 5.5): the recoverer dives on the ball (`best.smother`, anim `smother` held to the
  whistle like the slide): a short dive, face down and curled over it, one knee up; defenders close by pile on (gang tackle).
- Ball spotting: the dead-ball spot and the goal-line plane use the **ball's** position
  (`PlaySim.carrierBallPos`), which moves forward as a tackled runner falls (matching the animation). A QB
  slide is spotted where the slide began.
- Runner steering (UPDATE 5.9, carrier.js): the lane pick (10 degree fan) keeps the current lane unless another beats it by 0.12, and
  for 0.3 s after a cut by 0.6 (`t.laneT`): it used to flip lanes every tick in open field (returners wobbled, facing flips 2.0/s,
  now ~1.0 like other runners). The render bank into turns (gait.js `g.roll`) is capped at 0.3 rad (was 0.55) and eases in slower.
- Long snapper (UPDATE 5.7): position `LS` (positions.js: KAC = snap accuracy, KPW = snap speed, so no new CSV columns; one per
  53-man roster, G down to 3), depth slot `LS` (fallback C / G), the punt / field goal / fake formations snap with `LS` d 0 (was the
  backup C). kicking.js: snap quality q = KAC/100 for a real LS, 0.62 for a fill-in; slower snaps for low q and a bad snap
  (0.1% + (1-q)²·12%: +0.35 s, kick noise ×1.6, `badSnap` event). K / P / LS slots strongly prefer their own position
  (`buildDepthChart` step 40); franchise `ensureSpecialists` / offseason sign an LS like a K or P; CSV aliases SNAP / LONG SNAPPER.
- Help (UPDATE 5.7): H in a game = pause + the controls screen (`helpFromKey` in main.js; H again goes back to the game).
- Player speed: `maxSpeed = 3.5 + SPD * 0.0718` yd/s (SPD 56 lineman ~7.5, 90 CB ~10.0); `accel = 3 + ACC * 0.11`.
  Ball carriers run at 95% of top speed. Ratings must create visible differences.

## The game's own website (Dec 25)
`npm run build:site` (tools/site.mjs) builds `dist-site/`: the page in `site/` with the game under `play/`. Cloudflare Pages
builds it on every push to main, live at https://gridiron27.pages.dev (build command `npm run build:site`, output `dist-site`). The owner wants his name on it, with itch and GitHub links
(Dec 24).
The page is one screen, picked piece by piece by the owner: a night shot of our stadium from the goal line, "GRIDIRON 27" in Graduate, a raised white
Play button, small text in Zilla Slab, white and black only, no feature list, no video, no player (he finds the models not good enough up close). `site/hero.webp` is for wide
screens, `site/hero-phone.webp` for tall ones. Everything is placed in `--u` (1% of the picture's shown width), so the name stays clear of
the floodlights on any screen: a new picture needs the same light positions or new numbers.
Settings has a "Count my visits" switch (website build; same flag as `?me=1`, needed in the home screen app, which has its own storage).
Play counts (website build only): `online/playStats.js` sends one row per page load (step 0-4, seconds, mode (first visits screen by screen, docs/notes/first-visit-numbers.md), phone or computer, and `source` = ig/tt/yt if a bio link brought them) to `play_ping`; the owner reads the `play_days` view (supabase/playstats.sql, run once in the SQL editor).
Visits are counted by Cloudflare Web Analytics (no cookies; site/visits.js, added by tools/site.mjs; `?me=1` once stops a browser counting, `?me=0` undoes it, automated browsers never count): `/tt`, `/ig`, `/yt` are the bio
links, `/play/` views are plays. Hosted builds carry a Content-Security-Policy (vite.config.js `csp`), so a new outside
script or server must be listed there. Text from other players goes through `online/clean.js`.
- Jan 1: first visit (live counts: half left inside lesson 1, within about 40 s). Computer lessons and the first drive say what to press (`#hint.lessonhint`, clickable to snap), an early Space is kept, the first visit is Rookie (Dynamic climbs from 0), the lesson card sits at the top and hides while the play is live. Counts: Supabase `play_visits` where mode = 'first visit'.
