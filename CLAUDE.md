# Gridiron 27 — developer guide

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
callouts, music, commentary, quarter-end banners or field-green changes; the camera zooms but never swings.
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
Keyboard (UPDATE 5.8, the user's layout, input/keyboard.js `DEFAULT_KEYMAP` / `LEFT` / `RIGHT`): arrows = left stick (move), WASD =
right stick, K = A, L = B, J = X, I = Y, U = LB, O = RB, Y = LT, P = RT, G = View (timeout), Enter / Esc = Menu, Shift = LS click,
E = RS click, 1-4 = D-pad. Saved custom bindings (`prefs.keys`, Settings → Button Mapping) still override; tools/smoke.mjs uses K / L.

The final screen has a Rate Gridiron 27 button (screens.js `openRating`: itch page; not in the offline build; hidden once opened).

### The owner's bugs, Dec 24 evening (tests/passButtons.test.js, tests/navExact.test.js)
- Throws on the move: passing.js `predictPos` follows a receiver in the scramble drill (`task.drill`, `task.spot`), not his dead drawn route. Rolling out, the ball came down 4.6 yds from him (median), now 0.1. A person's
  left stick still leads the throw up to 3 yds.
- The huddle comes first: presentation.js `gathering(team)` holds the play-call screen (main.js) until that side is in (`HUDDLE_IN`, at most `HUDDLE_MAX` 5.5 s); A opens it at once, Y / B / View work meanwhile. Then pick,
  clap, break. Not in online games.
- A replay's bodies follow its own clock, scrubbed too; wound back they start clean (`PlayerRenderer.freshPoses`).
- `Nav.set(..., { exact: true })`: row 0 really means row 0 (else the remembered row wins). Use it for lists that redraw themselves.

### Speed, coverage, bad throws (Dec 24, the owner: "players aren't too fast, coverage is realistic, bad throws are punished"; tests/speedup.test.js)
Top speeds were right (SPD 90 = 20.4 mph) but men reached them in 4 yards. movement.js `integrate`: the push fades as he nears top speed (corner: 10 yd 1.37 -> 1.60 s,
40 yd 4.62, near full speed only after ~10 yd). `npm run bot` badThrow / badTap / badBomb throw at the most covered man: a deep heave used to gain 9.3 yds a try, twice what
the open man did. passing.js: traffic counts from 2.2 yd, more on long balls (`b.flew`) and with two men there; a defender standing in the lane jumps for it, and one
it is thrown right at takes it (`laneTip`); help over there = more balls played; a receiver has little balance under him right after a covered or long catch (`r.bal`).
Now: covered man 36% caught at a yard, 57% at 1.5, 77% open; bad lobs picked 16%, bad bombs 14%, open men 2-4%. 21 games: 25 points, 335 yds, 62% cmp.
Punts: the gunners ran back at their own punter until the kick (their target was the ball); now they leave downfield, the shield gets a clean step at the kick.

### The owner's play test (Dec 24; tests/ownerDec24.test.js)
- Switch stick (human.js `switchStick`): on defense, in coverage, before the throw, a right-stick flick makes you the coverage teammate nearest that direction (`DIRS`, within
  60 deg). Within 3.5 yds of the passer, engaged, or once the ball is out the same flick is the hit stick / rush move. After Y or X / A with the ball in the air your man goes to
  the ball's spot / the receiver by himself from up to 4 yd. A man just switched to keeps doing his job `SWITCH_CARRY` 0.35 s.
- No button row at the line on ordinary snaps (kicks keep theirs). three.js hides only on `visible === false`: never give it null (the kick arc on the opponent's kickoff).
- The neck column and collar fall with the body (`neckColumn` in ragPass); a new rigid part that rides on a bone must be moved there too (they were the floating brown sticks).
- `rebuildPresnap` keeps a defender you walked somewhere (`userMoved`) and the man you control. Versus a CPU offense you have 20 s (9 in a hurry-up) to call a defense, clock running.
- Scramble drill (offense.js): starts when the route is over or the QB leaves the pocket; short men go up, middle ones run with him, deep ones come back. Flat zones see a back
  or tight end coming (a flat man 6+ yds open at 2 s: 32% -> 15%). A drop or a ball off a receiver's fingers falls at his feet, so few picks come off them.
- A QB who runs at the line: the two short-zone men nearest his path come up before he gets there (`run` in runDefenseAI); mindless scrambles 5.2 -> 3.7 yds, wide 6.8 -> 4.6.
- Draw: handoff at 0.9 s (was 1.1), stuffed 22% -> 7%. Runs aimed 6+ wide: backers flow sideways. Kick meter 0.9 s each way; a lifted field goal loses up to 8% distance.
- Every foul gets the referee close-up, a clear signal (`signalArm` poses) and a box saying what it means (`FOUL_WHY` in hud.js). Kick nets are dark and up all game; posts and
  net fade when the camera is behind them (`fadePosts`). No highlight reel at halftime. Replay wipe is black.

### Tackles touch, hands reach (Dec 24; `node tools/shots/tackle-gap.mjs [plays] --seed n`, `catch-reach.mjs`, `live-film.mjs <event> <out.png>`)
Drawing only: `closeIn` (players.js) draws a free man closing on the runner in until the two bodies just touch (`airTo`: the air between their 11 capsules last frame,
render/bodyLines.js), and the defender nearest a catch lunges the same way. A diver in the air isn't a physics doll any more (he trailed a yard behind his spot).
Falls that start with daylight between the men: 55% -> ~6%, dives 75% -> 0. Hit sticks and break-downs get lower. The lab's head-on scenes lead the runner
less than in docs/baseline/contact-old.md. Receivers put their hands out ~0.55 s before the ball; a miss (`drop` pose) starts from where the hands were.
passing.js `deflect(sim, p, how)`: 'knock' slaps it aside and down (one in three pops up), 'tip' glances off fingertips and flies on, 'bat' straight up at the line, 'drop'.
No words on screen for bats, toe taps or diving catches. tools/shots/ready.mjs `toLineup` gets any film tool to a snap in seconds (nothing drawn on the way).

### Sharp breaks and deep help (Dec 24, the owner: "route running ... sharp turns", "coverage accurate"; tests/routes.test.js)
offense.js `route`: a receiver sinks his speed just in time for a break (the sharper, the slower; RTE keeps more), then plants: `p.cut` (movement.js
`integrate`, set each tick, 0.22 s) lets that foot push 1.1 + RTE x 0.01 as hard, sideways and braking. `node tools/routecuts.mjs`: drift past a 70-110 deg corner
1.83 -> 0.22 yd, time in the turn 0.42 -> 0.15 s. defense.js `zone`: deep men aim over where the deepest route will be (`LEAD_DEEP` 0.4 s) and run
flat out once it's past 12: receivers behind the deep man in his zone at 2.5 s 17% -> 1%. Sim 3 x 1,500: 61% cmp, 7.0% sacks, 10.5 yds a catch (was 11.8).

A QB who runs back (Dec 24, the owner: "all the defenders press up including coverage"): `plaster` no longer sends the coverage at 11 yds deep / 5.5 s. The rushers get off
their blocks, up to 2-3 short-zone men with nobody near them come; man and deep defenders stay until 8 / 10 s. `npm run bot` qbBackBomb = back 15 yds, then deep to
the most open man: gap to the nearest defender as the ball arrives 3.5 -> 1.8 yd, 32% -> 25% caught (Legend 18%).

Designed QB runs and hitches (Dec 24): defenders read a kept ball 1.4x later (`how === 'keep'` in setRunner), twice as late on a fake-and-keep-wide run (`PlaySim.nakedBoot`), whose
backers first flow with the fake: draws 2.7 -> 3.4 yds, boots 1.6 -> 2.6 (still low). qb.js `onTime`: a short hitch / stop is thrown half a second before he sits (all-hitch plays were sacked
up to 75%); deep curls thrown that way got picked, so they aren't.

Camera cuts (Dec 24, the owner: never swings; tests/cameraCut.test.js): camera.js cuts whenever the wanted view is 60+ deg away (close-ups 30) or 18+ yds off, and after every cut-away
(`renderer._cutBack`): easing used to fly over the players looking straight down at a change of possession, a kick return or after a touchdown. This replaces the older notes about the
camera swinging / easing back. The official waits beside the scorer during his close-up. Third-down face shots come once a play, coordinator shots only in games with a human.

Between plays (Dec 24; tests/ownSpots.test.js): presentation.js `ownSpots` keys every man's place by `rid` (`p.id` is only his place in that play's list: a new lineup
used to swap men around). Too far to run to the line in time = he starts 6 yds out under a camera cut (`presentation.cut`); a play with no walk to the line cuts too. A tackler
eases onto the pile over 0.25 s (`wrap[i].g`), and a wrap ends with its play (`wrap[i].sim`). live-film.mjs draws each frame once: drawing it again drops the physics bodies.

### Scoring and human throws (Dec 24; tests/humanThrow.test.js)
Games had crept to 30 points: runs were never stuffed. Now backers step up on a run until the handoff (defense.js `runKey`), each run block has a better or worse
first step (`e.rep`, blocking.js, sd 10; +15 for the defense inside the 4), 4th-down margin 0.25 -> 0.7, Pro blitz rate 0.2 -> 0.27, linemen tire less, punts go ~3.5
yds longer, red-zone balls are played more. Same 20 games: 30.0 -> 26.9 points, 376 -> 356 yds; runs for 0 or less 5% -> 11%. The bot's throwers now read like a person
(open, close, past his break; `smart*` sample the whole playbook): bullet ~60%, tapped lob ~54-58%. Buttons aim in bounds; with RT held the stick only leads with LT.

Whole-book audit (Dec 24; all ~8,600 plays x 16, grouped by play name; tests/runFits.test.js). Fixed groups, yards a play: speed option 10.0 -> ~6.5 (defense.js `pitchMan` /
`pitchGuard`: one free man takes the pitch), wide zone to the weak side 0.6 -> ~4 (offense.js `pickRunTarget`: on a wide run the play-side tackle takes the end even 3+ yds outside him),
receiver screens 0.9 -> ~4 (no linemen to wait for = thrown at 0.6 s; split men on 'block' stalk, one defender each), designed QB runs from the gun 2.0 -> ~4.5 (`late` in setRunner),
curl plays 2.8 -> ~4 (qb.js `onTime` wants 8 yds x the flight time from a man under the throw, 6.2 behind it; passing.js `boxedOut`: a man who sits has his body between a defender behind him and the ball).
Man defenders whose receiver only blocks on a pass play the screen (defense.js `man`: the widest sets the edge, `p.force`; bubble screens 10.4 -> 7).
qb.js `sat`: once every receiver has sat down the ball comes out (all-hitch plays: sacks 29% -> 6%).
Jet sweeps read ~0 in `npm run sim` only: it snaps without the motion; playaudit runs it (4.9).

### Celebrations (Dec 24, the owner: "awful ... make a bunch of different ones"; render/celebrations.js, tests/celebrations.test.js)
Our own keyframed clips: a clip = poses at times (`B` / `F` ball / free arm, `P` / `Q` legs, `ball: [when, how]` it leaves his hand, `team` = teammates'
places and parts). The file's header explains every field; a new one = one more entry in `CLIPS`. 12 solo (+ spinball, robot in players.js), 9 with the team
(bowling, rowing, boxing, fishing, a team photo, a train, a jump shot, push-ups, a nap), 6 after sacks and big hits, 4 after picks. presentation.js: the scorer jogs
clear, `castRoles` sends the nearest teammates to their places (`GATHER_T` 1.9 s at most), the act starts (`cel.act`), the ball leaves from where it is drawn
(`releaseBall`: spike, slam, bowl, shot, putt, top, flick). After a sack / pick he gets up first, then has `moment` to himself; the session holds 'post' 3.9 s for it
(8.2 s for a touchdown) in games with a human, not inside 2:00; A skips. Only `cel_slide`, `celebrate`, `cel_first`, `cel_leap` and those two are left of the old
ones, so older notes naming other `cel_*` are out of date. `node tools/shots/celebrate-film.mjs [dir] --only 'bowl|spike'` films them (sheets of moments).
The wide ground plane under the field is drawn first and without depth: it used to win over the painted turf in some frames (end zones and lines flickered).

## Contact rebuild (Dec 22 – Jan 5, docs/plan-2026-12-23-contact.md)
Owner (Dec 22): new animations are designed by us (Blender or the like), never taken from outside. The run cycles are hand-keyed in
`tools/anim/loco.mjs` (writes clips.json; edit the keys there). Shoulder pads are a rigid shell on
the chest (`pads_ride_chest` in build_player.py): they must not swing with the arms. The rebuild needs `bpy==5.2.5`, pillow, fonttools
and the MakeHuman repo; export_game_body.py then `node tools/lod-human-b.mjs`.
`node tools/contactlab.mjs` = the same fixed two / three man hits with no game around them (down %, broken %, speed kept, yards after
contact). The hits live in tools/contact-scenes.js; `node tools/shots/contact-film.mjs [dir]` films the same ones (dev server) and
prints body overlap, joints past limit, sliding feet and get-up pop. Old-rule numbers to beat or hold: docs/baseline/contact-old.md (lab + `tacklemix.mjs --games 16`).

### Falls: limits and checks (Dec 22, the owner: "the player gets flung back")
ragdoll.js `tame`: no body part of a falling man goes up faster than `UP_MAX`, sideways `FLAT_MAX`, or spins past `SPIN_MAX` (a pose that
jumps in one frame, worst in the big-hit slow motion, used to throw everyone in the pile 3-4 yd up). The ball arm holds to his own chest
(`drive(..., tuck)`). After any change to tackles, falls or poses run `node tools/shots/fall-check.mjs` (a human sprinting into the pile;
worst hips height should stay under ~1.4 yd) and look at film. tests/ragdoll.test.js, tests/bodyMesh.test.js (no triangle ties the feet:
the belt buckle shares the cleats' region and was once bound to the toes).

### The hit decides the result (Dec 22; `src/sim/contact.js`)
`readHit` = both weights, closing speed, how far off the middle his line runs (`miss`, the only
roll is a small aim error), footing (`p.stride`), brace → speed taken off, balance lost (`c.bal` 0..1, back in ~1.5 s), grip. tackling.js
`contactTackle`: balance gone = down (style from `pickTackleStyle`), grip > 0.2 = `startHold`, else he runs out of it (`missTackle`).
`c.wrap.grips[]` = every tackler with his own grip (up to 4); `stepHold` = legs against hands each tick; a cut peels the weakest hand off.
Moves, ratings, difficulty, sliders and traits change strengths in there, never a roll. A dive is judged at its closest point, and CPU dives lead the runner.
Open field (ai/defense.js `squareUp`): alone in front of him a tackler slows, reads cuts a beat late, commits at ~2 yd (`commitT`, 0.34 s) and can't
take it back; a juke only beats a committed man (`biteOn`). `node tools/openfield.mjs`: juke at 1.5-2 yd 36-38%, 3-5 yd 16-18%,
spin 46, truck 49, stiff arm 53, no move 0. Measured (16 games / 4,000 plays; old rules in brackets): 4.4 yds a carry (4.5), YAC 1.39 (1.13),
31 broken tackles a game (33), sacks 7.1% (7.9), cmp 61% (60), points on the same 12 games 28.5 (27.6). tests/contact.test.js.

### Hit feel and the whistle (Dec 22)
`contactTackle` emits `contact { player, tackler, force }` for every hit that lands (force = the bigger speed change of the two men / 8, 0..1.2): main.js
scales the pad sound, controller buzz and camera shake with it. `tackle` is only the soft thump of the body landing. `fallT` (play.js
tackleCarrier) 0.33-0.48 s = when a knee or elbow reaches the turf in the drawn falls.

### Lying still (Dec 23, ragdoll.js `drive`)
`REST` 0.35-0.85 s into a fall the pull of the animated pose fades out; from then on the bends he landed in (`restOf`, clamped to `LOOSE`) are his
pose, damping rises to `LIMP` and the engine lets him sleep. Before this, muscles fought the turf for the set lying pose and men twitched.
Hips: `hipLimit` (43 deg out, 25 across, 25 back; one man in ten used to lie in a split). Joint limits are pulled back at a rate, never in one snap (necks fastest, and also at rest).

### Feet (Dec 23)
The drawn feet are the sim's feet: `stepLen` / `dutyOf` / `STAND` in sim/contact.js are the one source for step length and time on the ground, and
gait.js drifts its phase into step with `p.stride` (even = left foot down, odd = right). Replays, walk-offs and dead plays run free. Sideline:
`feetAt(p)` = 'out' / 'in' / null (both feet in the air); play.js `checkRules` uses it for a man on his feet, the middle of the body for a tackled or
sliding one, and nothing until he lands for a dive or hurdle (`c.outX` = where the ball left the field = the spot). `drive` and `wrap` are in
`GAIT_ANIMS`: held men and hanging tacklers take short planted steps. contact-film `slide` still counts feet skimming low around lift-off and landing.

### Time in the pocket (Dec 23; `node tools/pockettime.mjs`, tests/pocket.test.js)
A person drops back and holds the ball. 4 rushers: somebody within 2 yd before 2.0 s on 1% (Rookie), 4% (Pro, All-Pro), 6% (Legend) of plays (was 27-39%),
typical sack 4.7 / 3.8 / 3.6 / 3.4 s. `assignProtection` (ai/offense.js): the line takes its men in order left to right (`inOrder`), down linemen before
men who may only be showing blitz (dropped once they back out); a back beside the QB stays in for a rusher nobody has (`pickup`). `rush` builds up
speed (0.3 + 0.4 t of his top speed, pass plays). A set blocker rarely loses in the first second (blocking.js, the clamp on `sim.t`). The CPU QB
waits longer for a good look (qb.js `threshold`, `readTime`, `routeDeveloped`), 2.15 s a throw. Harder levels get there sooner only through ratings.

### Catches in traffic (Dec 23; passing.js, `node tools/catchlab.mjs`, tests/catch.test.js)
`sees(sim, d)`: a defender plays or picks a ball only after it has been in front of him ~0.27 s (AWR + COV; `b.eyes`; a user's swat / pick press turns
his head). `bodyOnReceiver`: a defender running into the target in the last 0.5 s is a real `readHit` (`b.hits`, emits `contact`); early ones can be DPI.
After the catch `r.secure` (0.3 s, `hold` = how surely he has it) lets a hit in `contactTackle` knock it out (`knockLoose`: incomplete, or picked).
Contested: nearer the ball, `inFront`, `taller`, strength. One catch roll; a miss is shown by its cause: hit (`jarred`), breakup, throw (`fingertips`,
`b.off` = how far the throw missed its spot), hands (`drop`).

### Animation notes (Dec 23)
**Sides:** `pose.arms[0]` / `legs[0]` are the player's RIGHT, `[1]` his LEFT (local +x = left). `sideOf` returns that index; `ballArm` -1 = right arm,
1 = left. Pose `twist` + turns him left, `headYaw` + turns his head right, `rootRoll` + leans him right. In pose code `loc()` / `bodyLoc` `lx` + = left, so
eyes toward a man are `headYaw -= sign(lx)`.
Kicks: `kickPose(pose, T, punt, k)` is one timeline, T = seconds from contact. A new anim's arm fade starts from the arms as last drawn (`_armPrev`);
`catchTuck` holds them where the ball was met. Ball-arm pose: `CRADLE` in poseCues.js. Run arm swing: `GAITS` in tools/anim/loco.mjs, then run it to
rewrite clips.json. `EARLY_UP`: a downed man starts his get-up 0.5 s before the sim's (drawing only). ragPass's teleport check uses his spot (p.x / p.z),
never his hips: turning a lying man swings them 2 yd.

### Controls: mouse or controller (Dec 23)
`prefs.controls` is null (ask, `screens.controlChoice` before the menu), 'mouse' or 'pad' (Settings, "How you play"); rebinds live in
`prefs.mouseKeys` / `prefs.keys`. `applyControls(prefs)` in input/keyboard.js sets the live layout. Write hints as `.btn <button>` or run them through
`padText()`, and they show the right key by themselves. Mouse throw: `frame.aim` {x,z} plus ML / MR, `mouseTarget` / `mouseThrow` in sim/human.js (click =
lob, hold = bullet, right click = pump fake; the receiver is whoever's route gets him closest; full help inside 1 yd, none past 2.5). The aim goes online
in tenths of a yard. Film tools: set `controls` in `g27.settings` to skip the question.
Every tackle is contact (Dec 23, the owner: a QB went down with the diver 2 yd away): a dive counts inside `DIVE_REACH` 1.2 yd between their middles
(was 1.5-2.1), judged at its closest point; CPU dives start only if they can get there. Pass-rush shed rate 2 -> 2.7 to keep sacks at ~6.8%.
`SACKS` in tools/contact-scenes.js = hits on a standing QB; contact-film prints `gap` = the air between the drawn men as he goes down.
Tackle dive: `diveSpeed` (tackling.js) = his speed + 5, at most 1.12 of top speed: ~3.7 yd from a sprint, 4.9 on wet grass (was 4.2 / 6.2).

### Blocks with momentum (Dec 22, blocking.js)
`engage` starts a pair with the speed both men brought (by weight), their closing speed and their turn; `updateEngagement` then changes the
pair's speed at `PAIR_ACC`, closes the gap like bent arms (`gap` / `gapV`) and turns it (`spin`), so nobody snaps to a fixed 0.85 yd spot. Getting
off a block takes `OFF_T` 0.2 s of working round the blocker with his move showing (`e.off`), and he keeps that speed. A run defender notices
the runner is past him a beat late (`pastT`, awareness) and then fights harder to get off. Speed jump in one tick (yd/s): meeting 3.9 -> 1.0,
getting off 2.1 -> 1.7. Sim 4,000 x 2: sacks 6.9-7.1%, 4.6-4.7 yds a carry, 62% completions, pancakes 6.8 a game.
Online games check both sides run the same rules (`__SIM_ID__` in vite.config.js = a hash of src/core, data, sim, ai, game; ui/onlineGame.js).

Dec 24: a doll's joints are measured before its first step along the speed he had (`spawn(..., dt)`): each bone used to step by itself, which locked stretched legs and lost shoes into a fall.
White cloth and prints roll off under the bloom threshold (`NO_GLOW`, body.js); jerseys used to glow. Towels hang from the belt.

### Solid falls (Dec 22, render only; replaces the older "Physics falls" / "Limp" notes below where they differ)
ragdoll.js: dolls collide with each other (a group bit per doll) and with standing men near them (`wall`: a post from the thighs up), weigh
what the player weighs, and are no longer pulled into the animation's lying pose. Each joint keeps its bend relative to its real parent
(`km`), at most `LOOSE` rad away from the pose; only the hips are steered (`kh`), and not at all within `NEAR` 0.45 yd of his spot. A tackler's
hands hold the runner by ropes for `HOLD_T` (`grab`). `pileLift` / `stackLift` only act when physics isn't loaded. A hanging-on (`wrap`)
tackler is drawn `WRAP_BACK` / `WRAP_SIDE` off the runner so his head isn't in his stomach. contact-film.mjs keeps the doll slots for the
men in the hit (the parked men used to take them all, so older film numbers measured no physics); `--numbers` skips the pictures (2 min).
A fall starts from the bones as last SHOWN, at the speed they were last shown moving (`_ragPrev.m / .v`), never from the falling pose: that
pose can hop 0.2 yd into the other man in one frame. Getting up: the body is taken over from just how he lies (`riseFrom` / `riseStep`: his
spot, heading and joint bends give way to the get-up pose, built out from the hips so nothing stretches), on his back or face down as he
really is (`LIE`). Between plays it takes `UP_T` 1.05 s (`upT` on the figure), live 0.6 s and he can't run for 0.45 s (play.js). Two men
getting up on one spot ease apart (`separate`). Film numbers Dec 22: get-up pop 0.30 -> 0.13 yd at most, joints within 6 degrees of
their limit (was 83), overlap in a pile median 0.06. See Dec 23 below for overlaps now.

### Men on the turf are in the way (Dec 23, movement.js, no dice)
A downed man is a line from his spot (feet) 1.1 yd toward his head (`q.lie` = the way he was moving when he went down). Trunk: a man on his feet
slides round it and loses the speed he hit it with (`roundBody`, in `resolveCollisions`); for the first `FALL_T` all of him is solid. Legs: stepped
over, once a body: 12% speed and a bit of balance, and the runner may trip (play.js `bodyTrip`). CPU men bend round a body they can see
(`steerRound`). Hurdles, dives and slides go over. A missed tackler lunges beside the runner, or straight on if that is behind him (missTackle `lunge`): turning
round in the air left his drawn body 3 yd from his real spot. Drawing: gait.js `turf` lifts the swinging foot over the joints of men lying there
and never plants on them. Getting up: a man rises from where his body really lies (presentation.js `separate`, `drawn`), steps off the man beside
him and is lifted clear of anyone under him (`riseClear`). Scenes: `DOWN_MEN` in tools/contact-scenes.js; contact-film gets piles up top man first, as
the game does. Overlap in the film: median 0.054, over 0.15 yd in 2.6% of the touching frames, worst 0.27 (goal 0.15, not met: getting up out of a pile).

### Uniform (Dec 22, body.js, new body = `vPart < -0.5`)
Painted by bind-pose position, not by normals (those gave wavy edges): pants stripe (`vBindZ` around the leg's outer line), belt (top band of
the pants: near black, or the team's stripe color on dark pants; loops in the pants color), two sleeve bands above the cuff, two-color
socks. Numbers are bigger (`decal_patch` sizes in export_game_body.py). The exporter smooths the armpit cloth's shape and weights
(`PIT_SMOOTH`), and region 0 falls back to the drawn surface's direction where the stored normal disagrees. Pose wrinkles are half as
strong, stains lighter and late in dry games. Still open: slight fraying behind the sleeve at a full throw. Close views: pose-live `armpit` / `armpitB`.

### Light on the players and the stands (Dec 22)
The owner's day games looked like night. renderer.js patches two shared shader chunks: `opaque_fragment` adds back what the Neutral tone
mapping takes from dark colors, `lights_fragment_begin` gives 2.4x the sky light. The turf opts out (`fieldMat.defines.RAW_DARKS`): its
green must not change. The grade's contrast leaves darks alone (`dk`), vignette 0.16, day stands x1.8 (`applyDim`), stand shadow max 0.5.

### The 21 bones (Dec 22)
body.js `BONE`: 0..12 as before (hips, chest, head, arms, legs, feet) + 13..20 collarbones, spine (mid back), neck, hands, toes.
drawPlayer: the back bends 40% low / 60% high; neck and head share the turn and nod; collarbones shrug / reach by themselves from the
arm's direction (`arms[s].shrug` / `reach` override) and the arm keeps the asked direction; `arms[s].wrist` / `palm` (defaults by anim in
`HANDS`); toes flatten on push-off. Falls: ragdoll.js still has 13 solid parts (`RAG_BONES`); the other 8 ride on them (`RIDERS`).
The bone texels moved the COL_ columns up by 32 (TEX_W 113). Fingers are still one rigid hand.

## Architecture

The core rule: **simulation is pure logic and never touches Three.js or the DOM.** `src/core`, `src/sim`,
`src/ai`, `src/data`, `src/game` must stay importable from Node (the autosim and the tests depend on this).
Rendering (`src/render`), UI (`src/ui`), input and audio only *read* sim state.

- Fixed 60 Hz simulation step (`STEP` in `core/constants.js`); the renderer interpolates between ticks
  using each entity's `px/pz/pfacing` (previous tick) and `x/z/facing`.
- All randomness goes through the seeded `RNG` (`core/rng.js`). **Never use `Math.random()` in sim/ai/game
  code** — determinism is what makes the autosim reproducible and replays possible.
- Input edges (pressed/released/flick) are latched until a sim step consumes them, so taps aren't lost.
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

### Game layer (`src/game`)
- `match.js` → `Match`: pure rules/game state — quarter, clock, score, possession, `phase`
  (`kickoff | scrimmage | try`), down/distance, yard line (`yardLine` = 0–100 from the possessing team's own
  goal), timeouts, two-minute warning, halftime, overtime (both teams possess, then sudden death), team and
  player stats (an accepted flag wipes the play's stats; `playStatLines()` feeds the post-play stat card). `applyResult(result)` consumes a `PlaySim.result` and moves the game on. `dirOf(team)` /
  `xOf(team, yl)` / `ylOf(team, x)` map between yard lines and world x (home attacks +x in Q1/Q3).
- `penalties.js`: foul table, enforcement (half the distance, automatic first downs, loss of down, spot
  fouls), accept/decline by `expectedPoints()`, pre-snap fouls. In-play fouls by the CPU against the human are the
  human's choice: the session waits in state `penalty` (`pendingPenalty` with `describeChoice()` lines for accept /
  decline and the recommended pick) until A (accept) or X (decline) → `choosePenalty()` → `completePlay()`. Fouls
  by the human, CPU-vs-CPU and fast/headless games still decide automatically.
  More fouls: illegal formation / illegal motion (flagged at the snap in `session.snap()`, a live foul), offensive pass
  interference (`opi`, a strong receiver pushing off at the catch), illegal contact (man defender within a yard of his
  receiver past 5 yds before the throw), unnecessary roughness (a second defender piling on, likelier at the sideline),
  running into / roughing the kicker (`kickerContact` in kicking.js; `KICK_FOULS` are the only fouls enforced on kicks;
  `valueOfPlay` counts a made FG as 3). Contact distance is `CONTACT` = 1 yd in passing.js (bodies can't get closer than
  0.84; DPI used to need 0.75 and never fired). Each foul has a referee signal (`SIGNAL` in presentation.js; new poses
  sig_formation / sig_motion / sig_contact / sig_grounding / sig_kicker). Per game (both teams): holding ~3, facemask ~0.7,
  offsides ~0.7, DPI ~0.5, roughing / grounding ~0.4, the rest 0.05-0.25; ~3.6-4 accepted penalties.
  Home crowd (`crowdNoise(m)` in penalties.js, 0..1 when the visitors — team 1 — have the ball: 3rd/4th down, close 4th
  quarter, red zone; 0 at neutral sites `settings.neutral`): road false starts ×(1 + 1.6·noise), hard-count flinches on
  the road, a livelier crowd (main.js `excite`) and the HUD `#noise` meter at the line (teal box top-left: a display-only dB read-out over a 20-segment bar) (and the crowd audio swells with `excite`).
  Defensive offsides is a live foul (`offsides_live`): `rollPresnapFoul` → the session snaps anyway, puts the jumper across
  the line and flags it (`jumpOffsides`) = a free play for the offense. The scorebug shows FLAG while any foul is on the
  field (`sim.fouls`) and during the accept/decline choice. False start / delay of game still kill the play.
- `session.js` → `GameSession`: drives one game — states `playcall → presnap → live → post` (→ `over`).
  Gets play calls from the human (`humanChoose`) or `ai/playcaller.js`, builds each `PlaySim`, runs the
  play clock / runoff (accelerated clock option), enforces fouls via `penalties.js`, then `match.applyResult`.
  Emits `message`, `flag`, `result`, `gameOver` plus the sim's events. The UI only reads it.
- Blocked kicks (`sim/kicking.js`): `blockCheck` at launch (rusher right at the kicker) plus `flightBlock` (a defender in the
  ball's path while it's still under his reach; a human's A jump / X lay-out `blockJump` raises it). A human kicker who is slow
  on the meter is judged from where the CPU rush was when the kick was due (`markDue`/`dueAt`, `LATE_GRACE`).
  Dec 15 (the owner: too easy, switching from the edge to the MLB): a human can only block a field goal from the edge (`edgeMan`: B1 / B8,
  now corners), an inside man he switches to gets no chance. `node tools/fgblock.js --n 800`: CPU ~3%, a human kicker ~3%, the human edge
  with the X dive ~4-5% (chipped by the wing on ~55% of snaps: `kick.edgeChip`).
  Dec 16 (the owner: rushers walked through the line in FG block and goal-line D, the holder got shoved): `fgWall` (run after the
  collisions) keeps every defender lined up inside the wings from getting past `WALL_DOWN` -1.2 yds before the kick, whatever defense
  was called; only the edge comes round. The holder and kicker are `planted` (movement.js: collisions never move them or the ball). CPU
  DT / DE at the wall get a hand up now and then (blockCheck, 0.0025 x low). `node tools/fgblock.js --n 800`: CPU 35 yd ~1%, 50 yd ~2%,
  human kicker ~2%, an inside human (any defense, goal line incl.) never gets close, the human edge with the X dive ~4-5%.
- Punt coverage (Dec 16, the owner: "2-3 on the returner at once", "the punting team never downs the ball"): cover men break down 8 yds
  short of the catch (was 6); on the safe call the hold men turn and block at the kick like the rush unit; a punt coming down inside the
  16 sends the cover to the goal line and a cover man reaching a bouncing punt short of the goal line downs it (kicking.js `catchable`
  loop); the CPU punter aims to land at the 14 (was the 10). Measured (returner running away, punt from the 48): touchbacks 86% -> 22%,
  downed ~the 4; free cover men within 6 yds of a still returner 0.6 s after the catch: return 0.77 -> 0.20, safe 2.85 -> 0.03.
- Special teams live in the sim (`sim/kicking.js`): kick meter (`METER`), kick physics/flight, field-goal
  plane, returns, fair catches, touchbacks, onside kicks.
  Human kicks (UPDATE 5.x, from the user's reference video / picture): the meter runs AT THE LINE (session.js presnap: A starts
  the needle up, A sets power, A sets accuracy on the way back down; that press, or the needle running out, snaps the ball and
  the kick follows). hud.js draws it as a "J" bar on the turf beside the holder's spot / tee / punter (Dec 16, matched to the owner's
  kickoff-meter picture: `J` / `jPt` over an arc-length table `JLUT`: a fat band with a dark outline, a short flat run, a quarter-ellipse sweep
  into a short upright end with a thin red cap, navy -> blue -> teal; a white start line, the accuracy notch = a dark gap with white
  triangles and a blue glow, the needle a white line with a pointer and the power number outside and the green A button inside).
  Landing spot (Dec 23, `kickSpot` in kicking.js): on punts and kickoffs the stick moves a spot anywhere the kicker's leg reaches (D-pad on punts
  puts it at the normal / coffin / pooch place), kickAim.js draws a ring and a pin, the hint names the yard line. Full power + accuracy on the
  line lands it there (he plays the wind); less power is short, a miss is wide. `launchKick(..., { to })`; the CPU has no `to`. tests/kickSpot.test.js.
  `METER` riseTime 0.9 s up, 0.9 s back (less when power is set early). Field goals scale that by distance (Dec 24, the owner's idea; `fgMeterSpeed`, `meter.speed`, fakes too): 1.3 s up on a
  chip shot, 0.92 at 45 yds, 0.79 from 60, his limit for how fast it may get. An 85 / 85 kicker with a person's 50 ms timing error: 45 yds 97%, 50 92%, 54 72%, 58 62%. tests/fgMeter.test.js. A fixed white line with "100" (`.km-100`, `.km-ptr`) sits ~9% of the bar below the tip like the reference: where to set full power; past it the bar runs on to `METER.top` 1.116 (still full power, launchKick clamps to 1).
  Red cap = overkick (Dec 16, the owner): power set at `METER.red` 1.084+ (or left to run out) sets `meter.over`; launchKick then shanks it:
  a kickoff flies out of bounds (ball at the 40), a punt goes 45-60% power and 17-31 deg off line, a field goal is aimed 2-5 yds outside an upright. tests/overkick.test.js.
  `render/kickAim.js` `KickAim` (via `renderer.setAim`) replaces the old arrow: field goals get a dashed neon arc (tube): the real
  flight of his full-power kick at that aim with the wind (`fgPreview` in kicking.js, same physics, no RNG) from the holder's spot until it
  crosses the goalpost plane or lands short, blue at the ball to teal at the posts (Dec 16, the owner's reference: no green / red), plus three yellow rings (`KickAim.rings`) where it crosses the posts at full / 90% / 80% power (`fgPreview(..., power, loft)`; hidden when that power falls short; each ring faces along the flight where it crosses, so it tilts with the kick). Left stick up / down = the kick's height (`sim.kickLoft` -1..1 → `fgAngle`: 33 ± `FG_LOFT` 7 deg at the same leg speed; params.loft in launchKick; CPU kicks 0; tests/fgLoft.test.js) (LS; UPDATE 5.8: the old tall beam bloomed into a screen-wide glare; colors
  stay <= 1 and untonemapped so bloom ignores it); kickoffs the landing zone (the user's landingzone.jpeg: a neon band with black "LANDING ZONE" block
  letters inside each end of the zone, at the goal line and the 20, thin neon sideline lines, no fill; shown on every kickoff in a
  game with a human, kicking or returning, until the ball comes down) plus, for the kicker, a target ring at the predicted landing
  spot; punts the ring (both locked to the setup spot taken before the snap, `KickAim.anchor`: they used to slide back with the snapped ball). FG camera (camera.js `fg`, Dec 16, fitted to the owner's full-screen clip: holder 70% down the frame, the line 57%, the posts in view at the top): 17 yds behind the holder, 8.25 up, 15 deg down, 50 deg lens; once the kick is away it follows the ball down the field and comes down to 16 yds in front of the posts, 4 up, looking slightly up at them (40 deg). No cuts: the end-zone / behind-the-posts shots (AP2 / N11) are gone. The FG line is tight like the reference (special.json field_goal / fg_fake: 1.0-yd splits, wings at [-1.9, ±4.5]). The FG panel adds an AIM KICK (LS) cell. FG net (Dec 16, the owner: "awful"): stadium.js nets stay up through the whole kick (renderer `setNet` while `kick.type === 'fg'`), a finer 0.17-yd mesh; kicking.js `fgCoast` catches a ball 1.5 yds behind the posts, crossbar up, |z| < 6 (`kick.netHit`), and drops it straight down; the renderer calls `stadium.netHit` and the net bags out ~0.9 yd around the spot and swings back (`netBulge`).
  Kickoffs use the NFL's dynamic kickoff (`dynamicKickoff(sim)`: every kickoff except a declared onside): formation
  `kickoff` puts the kicker's ten teammates at the receiving 40 (25 yds from a kick at the 35), `kick_return` has nine in the
  setup zone (their 30-35) and two returners deep; nobody but the kicker and returners moves until the ball hits the ground
  or a player (`cover_wait` stands, launch gives coverage `task.hold`, `kr_block` waits). First bounce (`k.landYL`, yards
  from the receiving goal): past the 20 (`LANDING_ZONE`) → dead, `kickShort`, ball at the 40; in the end zone → touchback.
  Touchbacks come out to the 35 (in the air / out the back) or the 20 (landed in the zone, then downed in the end zone:
  `kick.touchbackYL` → `result.touchbackYL`); out of bounds → the 40. The CPU aims for the landing zone (deep ~the 5, squib ~the
  15); its returner takes a touchback on a ball caught in the end zone, brings out one that bounced in. Onside kicks
  (`st_onside`, declared any time) keep the old alignment (`kickoff_onside`) against the hands team (`st_onside_return`).
  Measured: avg start ~the 29, ~8% touchbacks, ~1.5% return TDs (was 23.6 / 26% / 5%). Special plays/formations are in
  `playbooks/special.json` (ids `st_*`; `listOffPlays()`/`listDefPlays()` hide them unless `all=true`).
- Reviews (`game/review.js`): after a play without flags, `closeCall(result, sim, rng)` finds a close call (sideline catch
  `stats.catchZ` within 0.7 yd of the sideline, spot within 0.4 yd of the line to gain, runner down < 0.5 yd short of the
  goal line) and the ruling on the field (`call`), wrong `MISS` of the time. `session.startReview`: the booth reviews
  inside 2:00 of a half, in OT and on touchdowns on the field (`boothReviews`); otherwise the team it went against may
  challenge (`canChallenge`: `match.challenges` [2, 2] and a timeout; human: state `review`, Y challenge / A play on within
  `CHALLENGE_T`; CPU: `cpuChallenges`, 65% of wrong calls, 6% of right ones). `settleReview` → reversed (truth) or stands
  (a lost challenge costs the challenge and a timeout). HUD `#reviewbox`; ~3 close calls and ~0.5 reviews a game. Never in
  fast/headless games or practice.
- `fatigue.js`: player energy across a game. Each snap costs energy by position and effort (carriers, routes,
  rushers); players on the sideline recover (more on timeouts, quarter breaks, full at halftime). The session
  passes the energy maps to each `PlaySim`, whose `place()` sits a tired HB/WR/TE/DL/LB for the next fresher
  player on the depth chart (`ROTATE_AT`); tired players lose some speed/strength (`TIRING` ratings). Starters
  stay in longer late in close games, in the two-minute drill and on the goal line. Snap counts are in the
  player stats (`snaps`). Typical shares: HB1 ~70%, WR1/2 ~93%, WR3 ~60%, starting DL ~80-90%; QB/OL ~100%.
- Fronts (defense RB at the line, `FRONT_CALLS` in audibles.js → `defAdj.front` 'pinch'|'spread', `defAdj.show`
  'blitz'|'crowd'; LT resets): `frontAlign(sim)` in defense.js moves the line / backers / safeties pre-snap, `frontBonus` adds
  to the defender's side of the block contest in blocking.js. Measured (yds/play vs base 4.7 inside / 4.9 outside / 7.5 pass,
  7% sacks): pinch 4.5 / 5.5 / 7.1; spread 4.6 / 4.4 / 7.6; show blitz 4.4 / 6.7 / 6.9 with 10% sacks; crowd 4.4 / 5.2 / 7.7.
  The CPU calls them by situation (`cpuCoverageCall(play, rng, m)`).
- Pass protection (offense LB at the line on pass plays, `PROTECTION_CALLS` / `protectCall(play, key)` in audibles.js):
  slide left/right (`play.prot`: the line's lateral cost in offense.js `assignProtection` shifts one gap, backs take the
  other edge), max protect (HB/FB/TE routes → block, `protKey: 'max'`: idle blockers double-team the nearest engaged
  rusher in `passBlock`), everyone out (blocking HB/FB → swing, TE → flat), LT reset (`protFrom`). A QB with ≤3
  receivers out settles and throws away sooner (`few` in qb.js). Human holdBall: max +0.3-0.5 s, all out -0.1-0.5 s.
- `audibles.js`: pre-snap audibles (offense X → A quick / B deep / X run left / Y run right / RB flip, all from
  the current formation; defense X → A zone / B man / X blitz / Y deep shell) and hot routes (Y → receiver
  button → stick up go / down hitch / in slant / out quick out, A = block). The session swaps the play and
  re-lines up (`rebuildPresnap`) without restarting the CPU's snap count; `play.hot` lists hot routes.
  Motion (offense RB → receiver button → stick: toward the ball = across, away = wider): `PlaySim.startMotion(id, across)`
  moves him along the line before the snap (`updateMotion`; man defenders follow via `alignMan(sim, dt)`); he keeps
  his speed at the snap and his route starts where he is. The CPU offense motions ~30% of plays when a human is
  playing. Coverage (defense LB): `session.defAdj = { cover: 'press'|'off', shade: 'in'|'out' }` → `PlaySim.defAdj`;
  press corners line up at 1 yd and jam at the snap (`pressJams`: win = receiver slowed, lose = corner a step
  behind), off = 8 yds; shade sets man leverage (`leverage()`) and pinches/widens underneath zones. The CPU defense
  calls its own (`cpuCoverageCall` in `audibles.js`; it disguises `DISGUISE_RATE` ~25% of snaps).
  Disguised coverage (coverage menu RB, `defAdj.disguise`): `disguiseAlign` in defense.js lines the safeties up in the
  other shell (`shellOf(play)`: deep safeties 0/1/2 → shows two-high over one-high/cover 0, one-high with a safety walked
  down over two-high) and they rotate at the snap; undisguised calls show their real shell. The CPU QB misreads rotating
  safeties (`d.disguised` → `fool` in qb.js `evaluateTarget`, by awareness, fading by 1.6 s): disguise ≈ -0.7% cmp, +0.25% INT.
  Global coverage depth / attitude (Dec 2026, the owner's reference; coverage menu D-pad, `COVERAGE_CALLS` `glyph`): ▲ over the top
  (`defAdj.depth` 'over': zones +1.2 deeper, deep help 4.5 over the deepest route, man cushion +0.8 with a 1.3 floor), ▼ underneath
  ('under': underneath zones -1.5, man floor 0.35), ▶ aggressive (`defAdj.aggr`: `reactionDelay` x0.78, underneath zones squat 1.5
  in front of the route, play-action / pump-fake bites x1.4-1.5), ◀ conservative (reaction x1.15, zones keep the route in front, deep
  help +1, bites x0.5-0.6). The CPU calls over on long yardage, under on short (`cpuCoverageCall`). D-pad ◀▶ doesn't cycle cameras
  while a menu is open. Measured (1,500 CPU plays each, yds/play / deep cmp% / short cmp% / ypc / play action): base 6.44 / 8.9 / 57.2
  / 4.67 / 8.6; over 6.37 / 6.6 / 61.1 / 4.94 / 7.9; under 6.77 / 10.0 / 55.5 / 3.95 / 10.6; aggressive 6.11 / 8.9 / 57.9 / 4.00 / 11.0
  (INT 2.6 vs 1.5%); conservative 6.51 / 7.7 / 59.2 / 4.64 / 7.4.
  Tell the defense what to expect (Dec 2026, the owner's reference; front menu D-pad, `FRONT_CALLS`, `defAdj.expect`, assignDefense):
  ▲ scramble (`spy`: a backer spies the QB), ▼ screen (backers take the backs man to man, ends contain), ◀ short passes (= under +
  aggressive), ▶ bring the house (every backer not spying blitzes). Measured (1,200 CPU plays, yds/play overall / vs screens / vs QB
  runs; base 6.50 / 5.63 / 3.94, 4.1% sacks): scramble 7.59 / 6.19 / 4.30, but a human scrambling straight up 3.43 -> 1.94 and wide
  5.33 -> 3.84; screen 6.57 / 3.99; short 6.89 / 4.94; house 7.29 / 9.71 / 3.43 with 7.4% sacks.
- Substitutions at the line (Dec 2026, the owner's list; D-pad ▼ at the line on offense or defense, `openAudible('subs')`): pick a man
  on the field (slot, name, energy bar), A, then one of up to five healthy players at his position not on the field (`subsFor`: depth
  order, then overall), A sends him in; `session.subs[team][slot] = rid` rides in `cfg.keep` (merged with the no-huddle lineup) and
  `rebuildPresnap` lines him up. For this snap only (`enterPlaycall` clears it). HUD `.su-*`.
- Coaching: the pause menu (games and practice) opens the depth chart editor for the human team. It edits
  `team.depth` in place (`placeInDepth` / `removeFromDepth` / `eligibleForSlot` in `data/depthChart.js`), so the
  next snap uses it; it shows each player's overall at that spot and his current energy. In-game edits are for that game
  only: `startGame` keeps `session.depthSnapshot` and `restoreDepth()` (leaveGame / toMenu) puts the saved charts back;
  nothing autosaves from the in-game editor. League → Depth Charts (and the franchise hub) edit the real, saved chart.
  Situational spots (Dec 16, the owner's list; `DEPTH_SLOTS` / `SPEC_SCORE` in depthChart.js): 3DRB (3rd down back), PWHB (power back),
  SLWR (slot WR), NB (nickel back), SUBLB (the backer left in sub packages), KOS (kickoff specialist), RLE / RRE / RDT (field-goal-block
  rushers), next to LS / KR / PR. Built best-at-the-job (SLWR / NB skip the two outside starters, so default lineups don't change);
  the editor's OVR there is that job's score. `PlaySim.specialist(fp, side, formation)` maps a formation spot to one: HB d0 → PWHB at
  2 or fewer to go (or the goal line), else 3DRB on 3rd / 4th down; WR d2 → SLWR; CB d2 → NB; MLB d0 in a 3-CB look → SUBLB; the
  kickoff K → KOS; fg_block B2 / B6 / DTs → RLE / RRE / RDT. `place()` picks those men first (so a WR1 put at SLWR plays the slot and
  WR2 takes his outside spot); a no-huddle keep wins. In league.csv's [DEPTH] (`DEPTH_ORDER`); old files / saves build them.
  tests/specialSlots.test.js.
- `boxscore.js`: full player stats by category (`STAT_TABS`: passing incl. passer rating, rushing, receiving,
  defense, kicking) from `match.stats.players`; `statRows(m, tab, team)`. Shown by `ui/statsScreen.js` from the
  final screen (Full Stats) and the pause menu (Game Stats, also in practice): LB/RB category, X team filter; a header card (`.st-card`) shows the focused player's photo on his team color and this tab's line.
- Play-call screen (`ui/playcall.js`; what each tab lists is `ui/playgroups.js`, no DOM; tests/playgroups.test.js): tabs on LB / RB (offense:
  Suggested, Formation, Concept, Play Type, Player, Personnel, Favorites, Recent, My Plays if there are any, Special Teams; defense:
  Suggested, Formation, Coverage, Type, Favorites, Recent, My Plays), a list on the left (▲▼, a long hold speeds up, LT + ▲▼ = next heading),
  three cards (◀▶ pages) picked with X / A / Y, everything clickable. It always opens on Suggested (4th down / kickoff / try: special teams); each
  tab remembers its row for the game. A row = { name, plays, head?, sub?, title? } with its number of plays and, once used, this team's
  share of calls and average yards (`session.callStats["0:offense"][play id]`, by team and side). Player = the first read / carrier by
  the depth chart: `lineup()` runs the sim's own `PlaySim.place` on a bare object, so 3rd-down backs, slot men and injuries are right (tired legs are not
  counted). Big rows show one play of each name before repeats (`mixed`). The header has the pointed-at card's formation (else the first card's) as
  dots with jersey numbers (`formationDots` in playart.js, gold = the key man) and KEY PLAYERS (best rating starred; on defense the blitzers, else the rush).
  Speed: the book is sorted once per side (`bookTabs`), the list's DOM is built once per tab and stays in the page, `measure()` reads the layout once per
  call / tab, and playart.js keeps 120 diagrams. It sits on whichever scorebug is up (`--bug`) and under the quick-start card. RT flips, View = timeout.
  Pressure view (defense, H2): hold RT on the defensive call screen (RT is free there; LT + RT stays the timeout) and every card redraws via `defenseArt(play, w, h, true, true)` (own cache key) with rushers / blitzers bold red, zone drops and man shells faded, plus a text line from `data/pressure.js` `pressureOf(play)` -> `{ rushers, blitzers, gaps, label }` ("5-MAN PRESSURE · LB BLITZ A GAP", "4-MAN RUSH · COVER 3"; tests/pressure.test.js); release = the normal diagram.
- Playbook (Dec 16 2026, the owner: "starting from scratch"): ~8,700 offense plays in 420 formations read from public play
  pictures, with the pictures' own play / formation names (ids `slug(formation)__slug(play)`, e.g. `gun_doubles__mesh`). The reader /
  converter and the pictures stay OUT of the repo (scratchpad only); only the generated offense.json / formations.json / routes.json
  (15k drawn routes as `{ pts, end, kind }`, used as `name_r` / `name_l`, merged into ROUTES by routes.js) are committed. Art colors:
  red line on a run = the carrier (RPO: red = the pass read), light blue = pre-snap motion (`play.motion.to` = where he stops), white
  = blocks. Converter rules: receivers carry only on jet / sweep / reverse / end-around names (run as `jet`), only power / counter /
  trap-type runs pull (tackles only on counters), reads mesh beside the QB, shotgun handoffs at [-4.8, ±0.5]. Measured (sim 2000):
  4.24 yds a carry, 13.6% for a loss, 60% cmp, 7.0% sacks. tools/playaudit.mjs (`--type run|pass`, `--csv`) runs every play;
  tests/sim.test.js samples ~1,500 of them.
  Data fixes (Dec 17, the owner: backwards routes / motions, jet sweeps, RPO buttons; scratchpad scripts, numbers from the run):
  drawn routes ended in the arrowhead's jitter and the game runs on along the last leg, so men ran backward: tails under 1.5 are cut
  (9,359 routes), a last leg coming back toward the line = settle; WR / TE paths that never leave the backfield (a crossing line
  read onto the wrong man) became stalk / block unless he is the screen / RPO target; motions are re-read from the pictures'
  light-blue pixels (which man, where he stops: ~1,800 plays); screen linemen release toward the target's route; toss / pitch runs
  aim outside (|lat| >= 7). Jet sweep / touch pass plays: `run.style 'jet'` (toss on touch passes), a short jet motion
  (`motion.depth` / `to` near the mesh); other jet-name plays send the jet man on `jetflat`.
  Motion art: light blue (`ART_COLORS.motion`) in both the RT play art (game/playArt.js) and the play-call diagrams (ui/playart.js);
  the man's route / run is drawn from where the motion ends (`PlaySim.motionTarget`). RPO: the receiver buttons show until the
  handoff (sim.iconMap / hud showIcons); a human pressing one at the mesh pulls and throws there (human.js qb_handoff -> forceKeep / rpoBtn).
  Second pass (Dec 17, "check ALL the plays"): light blue is also a plain route color in the pictures (most light-blue lines end
  in an arrowhead), so it is motion only on plays named for one (mtn / motion / orbit / zoom / fly / shift / jet / return / trade);
  585 motions on other plays were dropped and those lines became routes. Light-blue lines were re-traced on their own color and each
  route that missed its picture was re-picked from the man's drawn lines, keeping whichever lands more on the picture (bad routes
  1,315 -> ~300 of ~26,000). Boomerang / return / cheat men whose line only runs in along the line: a motion in + `jetflat` back out.
  Every play run (Dec 18, "check every play": a scratchpad runner snaps all ~8,700 plays 4x and flags overlaps, short motions, routes
  running backward / ending behind the line / lagging, runs with no handoff, passes never thrown): 16 formation spots under 1 yd apart
  pushed apart (a man beside a lineman or level with a teammate goes 1.3 outside, else stacks 1.5 behind); motions cross behind the QB /
  back through a bend (playbook.js `motionVia`, orbit plays go behind the back; `motion.path`, time cap `motion.cap` = length / speed +
  0.4, max 7 s; the session waits that long for jet motions), drawn the same way in both play arts; a motion ending on a teammate stops
  1.2 behind him; a back stacked behind a teammate releases around him (`makeRoute` adds a side step); `continue` legs never run
  backward; read option: the QB keeps only when the end crashes on the back (`readKeep` returns the end; CPU reads at 0.42 s), was
  keeping every time (read 0.5 -> 4.6 ypc). Flags 5,000+ -> ~230 (the rest match their pictures: screens / swings drawn behind the line).
  Per-play spots: a play may carry `align: { slot: [down, lat] }` (its picture puts a man away from his formation spot); playbook.js
  `playFormation(play)` swaps them in (cached, mirrored with the play) for the sim and the play-call art. Route ends (Dec 18): straight
  short routes, hitches / curls and routes whose drawn last leg came back toward the line are `settle` (~3,000; sideways-sloping outs keep
  `continue`); backs' dark-blue option routes = `optionN` (sit ~4 yds past the line, N from his depth; 288); 13 counters ran opposite their picture (aim flipped).
  Per-play spots, second pass (Dec 18): ~193 plays put a receiver / back where its picture's icon sits (wings, bunch, close, wide
  splits); men that had been read as blockers from the wrong spot got the drawn route from the new spot. Motion / push / move plays skipped.
  Third pass (Dec 18): picture lines no game route covered (a scratchpad coverage check) were given to the man whose icon they start at
  (skipping motion men, carriers, backs' dark-blue option lines and lines that run through his icon); every pick was checked on a sheet
  and ~30 fixed by hand (147 plays).
  Fourth pass (Dec 18): every man's route re-picked from his drawn lines both ways (route covers picture, picture covers route), ~314
  plays changed and every one checked on a sheet; ~47 picks on motion / screen / bunch plays put back, a few fixed by hand; 21 more
  routes whose last leg runs back toward the line set to settle.
  Fifth pass (Dec 18): 156 routes that ran a man's line then doubled back along a neighbor's line cut to the man's own legs;
  85 short backward tails cut off 'continue' routes; routed men missing from the read added; ~30 plays fixed by hand from sheets.
  Sixth pass (Dec 18): 68 plays fixed by hand from their pictures (sheets 58-67, 5 of the 21 stopped routes, a scan of men on
  block / stalk with a picture line at their spot, boomerang plays missing their motion in); backs' release-up hitch = `hitch17658`.
  Seventh pass (Dec 18): 53 plays fixed by hand from their pictures (motion sheets 0-12): men on block who run a drawn route, the
  primary read = the picture's red man, 'return' / slide motions put on the man whose light-blue line passes his icon (motion in, then
  `jetflat` / a drawn route back out; the converter had given some to the wrong man or a back), and arrowed light-blue lines on mtn
  plays that are routes, not motions.
  Eighth pass (Dec 18): ~30 plays fixed by hand from their pictures (motion / boot sheets 13-16): boot / boot-slide tight ends
  on block who run the picture's drag, dig or flat, X corners on boots, motions moved to the man the light-blue line starts at
  (orbit = across behind the back, then the drawn route), reads = the red man.
  Ninth pass (Dec 18): 91 plays fixed by hand from their pictures (sheets 17-29): unbalanced hulk / wildcat lines (the LT steps over
  to the TE's side, the TE to the left end), slide / flat TEs, reload / sft plays (the light-blue line = a back lined up wide who
  motions into the backfield beside the QB, then runs the drawn run / route / block: `align` + `motion.to` / `depth`), spacing /
  snag / Texas routes, WR / mid screens (the screen man = the red man, his drawn path across behind the line; white lines with a T
  at the top = stalk). tools/playaudit.mjs now runs a play's pre-snap motion before the snap like the session (it snapped without
  it, so reload runs read -4 yds).
  Tenth pass (Dec 18): the 25 plays left open checked one by one (end-arounds, FB / slip / WR screens, pa end-arounds, sft); 10 fixed.
  Eleventh pass (Dec 18): boomerang (13) and bounce (35) plays checked against their pictures: boomerang slots get the motion in
  + `jetflat` / drawn route out; bounce = the back shuffles to the other side of the QB (`motion` to ±1.5, depth -5), then runs (aim /
  mesh from the picture), blocks (PA) or runs the drawn route; reads = the red man. `PlaySim.motionEarly()`: the session / playaudit
  snap a play's motion early (within 1.3 yd of his spot) unless he carries the ball back the other way (bounce runs went -3 -> +4-7 ypc).
  Twelfth pass (Dec 19): ~40 plays fixed from their pictures (sheets 8-19, mostly cheat plays): a cheat man lines up across, motions
  behind the line (`motion` across, `depth` ~-1.4..-2) and runs his drawn route from where the motion stops; wide-nasty cheats align Z
  at [-1.4, -11.41]; fake swings on runs; arizona verts Y seam / U out; spurious 1-yd-deeper RB aligns on branch return removed.
  The 33 cheat plays not on those sheets checked too (24 fixed: Y / H cheat motions, bunch-TE U wide at [-1.4, -10.55], TE screen
  targets, reads = the red man).
  Thirteenth pass (Dec 19): 83 plays fixed from their pictures (sheets 88-99: china / chip / choice / clearout routes and reads = the
  red man); 55 gun pass plays whose RB ran the cut-off swing `screen94` ([-1.5, 3]) now run the drawn wide swing `stick18017`.
  Fourteenth pass (Dec 19): 28 plays fixed from their pictures (sheets 100-107: close / combo / comeback / corner plays; bunch
  corner-divide point men run the red post, reads = the red man). A drawn route's `kind` must be a built-in route name (playArt reads it).
  Fifteenth pass (Dec 19): 39 plays fixed from their pictures (sheets 108-114: corner stops / strike plays: X posts, full-width flats
  (~20 yds), backs' dark-blue hooks = `option10`, corners / posts that ended `settle` now `continue`, reads = the red man). New built-in
  route `pivot` (out a step, then back in). Distances: 30 px = 1 yd deep, 30.5 px = 1 yd wide on the 3x crops, measured from the man's
  own spot; routes off by 1+ yd deep or 1.5+ wide get fixed. Same-name pictures map to `<id>_b` in order.
  Sixteenth pass (Dec 22): sheets 115-121 (corners, counters): ~45 counter runs ran opposite their picture (aim / side flipped),
  wildcat counters get their jet motion, `run.pull` now works for TEs / backs too (play.js: counter-U plays pull the U), reads =
  the red man, a few drawn routes added. 17 more counters flagged by a trace scan (sheets 119-754) are left to check. Next: sheet 122.
  Defense (Dec 16 2026, same way; every play checked by eye again Dec 23): 1,438 plays in 88 formations read from the defense pictures (ids `slug(formation)__slug(play)`,
  e.g. `4_3_over__cover_3_sky`). Reader rules: squares = line, discs = backers, X = backs; blue line = deep zone (thirds / halves /
  quarters by how many blue lines), teal = flat, purple = curl-flat, olive / white = hook; red = rush / blitz; no line = man (L1 / R1
  for the corners, slots by side, safeties on the TE, backers on the RB); a DL line pointing at the offense = contain rush; 'spy' in
  the name = the middle backer spies. One-play pre-snap disguises are folded into the main formation of that name. A 7-man front with 2 backers = goal line 5-3 (the outer squares are OLBs). The CPU picks
  defenses by formation `family`, corners against the receivers on the field and the number of rushers (playcaller.js `pickDefense`).
  Measured (sim 2000): 61% cmp, 7.0% sacks, INT 2.2%, 4.47 yds a carry.
  Blitz alignment (`blitzAlign` in defense.js, the owner: from depth they never got home): nickel / dime / safety blitzers line up
  3.5 yds off the ball, outside the guards (DB-blitz sacks 6% -> 12.5%).
  Starred plays (`data/starred.js`, localStorage `g27.starred`, one list per browser across leagues; a franchise keeps its own
  list, `franchise.starred`, started as a copy and saved with it: main.js `setStarScope(() => league.franchise, …)`): LT + X / A / Y on the
  play-call screen stars / unstars that card (★ on the card), the Favorites tab lists them (offense and
  defense); signed in, `starSync` (ui/online.js) keeps them in the hidden cloud save `_starred` (merged on sign-in; Cloud Saves
  hides `_` slots). Browse All Plays (UPDATE 6.1, Edit League → Playbook, `browsePlays` in playbookEditor.js): every play's diagram by
  formation (LB / RB, a ★ Starred group first), Y offense / defense, A stars / unstars outside a game.
- Play art (one player): hold RT at the line → `game/playArt.js` `playArt(sim, team)` returns world-space shapes for the
  human's side (offense: routes via `sim.makeRoute` colored by receiver button, run path, block T's; defense: zones, man
  matchups via `matchMan`, rush/blitz/spy arrows) and `render/playArt.js` `PlayArtOverlay` paints them on the turf (one
  mesh, RGBA vertex colors, rebuilt ~8×/s so motion drags routes along). Not in 2-player, kicks or watched snaps.
- Play art look (Dec 2026, the owner's reference shots, second pass): render/playArt.js (one mesh, RGBA vertex colors): lines are flat
  solid bands with a thin dark edge and a soft shadow (routes 0.5 / runs 0.55 wide), knobs at bends, arrowheads; zones are four thin
  strokes around the ellipse that brighten and fade around the loop (each its own phase), a soft glow band, almost no fill; deep = blue,
  hook / curl = lime, flats = teal (`ART_COLORS.flat`); a zone defender gets a thin bar toward his zone's middle that brightens toward it
  (`fade: true`); rushers get short salmon lines with no head (blitzers red with a head). Zone names (`#zonelabels`) are big two-line
  condensed white letters. The RT camera (`art`) is only a little above the broadcast angle (17.5 back, 9.6 up, looking 5 ahead, 62 deg: all 22 players and a deep back in view; it was 24 / 34). Check:
  a scratchpad script that builds `playArt(sim, team)` at the line, swaps in a zone call and stubs `playArt.update` / `hud.zoneLabels`.
- Play art, third pass (Dec 23, the owner's pictures): the field and the play-call card share colors and lengths: routes gold, first read / ball
  carrier red (`ART_COLORS.route` / `.first`), a "keep running" route goes `ROUTE_TAIL` 12 yds past its last break (data/routes.js). Defense: DEEP
  ZONE blue, HOOK CURL lime, CURL FLAT purple, FLAT teal, solid bars, red rush arrows; only your own man is named there. `userArt(sim, man)`: the
  job of the defender you play (a line to his man, his zone, his rush) is drawn without RT, before the snap and until the ball is out (`live`:
  rebuilt every frame). Player tags = last name in white capitals under the feet, no box. tests/userDefender.test.js.
- The defender you play never moves by himself (Dec 23, human.js): no stick = he stops; LB held = the AI plays him. Kick returners still track the ball.
- Tempo: on the play-call screen LS click = no-huddle (`session.noHuddle()` reruns `lastOffPlay`, no accelerated-clock
  runoff); at the line B = spike (`session.spike()` swaps in `st_spike` and snaps). View (or the Share button,
  gamepad button 17) calls a timeout between plays; the pause menu has Call Timeout too.
  Clock per snap (session.js): a huddle burns 40 - the accelerated clock, never under `NO_HUDDLE_T` 12. A human no-huddle or spike has no extra
  runoff: the clock runs in real time while the men line up, and `noHuddleSet(last, sim)` says how long that takes (each man from where he ended
  up: distance / a jog from his speed and energy, + 0.9 s if he is on the ground; 4.5-11 s). `session.lineupT` is that time; presentation.js
  `lineup` runs them over it. CPU no-huddle 10-15 s, CPU spike 5-7. tests/tempo.test.js.
  How it shows (Dec 15, the owner: "accelerated clock doesn't look like it's working"): a human offense's play call runs in real
  time; reaching the line takes the rest of the budget at once less the line-up (`realtimePresnap`), so the play clock reads the setting
  (:20) when the team is set, then counts 1:1 to the snap (it used to run 4x / 2.5x and dump the leftover ~15-20 s at the snap).
  Calls while the play is dead (Dec 15, the owner; session `postQuick` / `applyQuick`): in state 'post' the human offense's Y queues a
  no-huddle, B a spike (st_spike, snapped as soon as the line is set: `quickSpike`), either human's View a timeout; applied when the play
  call opens, so the play-call screen (where Y picks a play) never opens for them; scorebug note via the `quick` event. tests/quickCalls.test.js.
- Injuries (`sim/injuries.js`): each successful tackle may hurt the carrier (`injuryChance`: power, big hits, age;
  rarely the tackler) when `cfg.injuryRate` > 0 (league "Injuries" slider, 0 = off, never in practice). `rollInjury`:
  ~40% out for the game, else 1–6 weeks, ~6% the season. The session collects `sim.injuries` into `session.injuries`
  and passes `unavailable` ids to later plays (`place()` skips them); `settings.unavailable` seeds players already hurt.
  Franchise: `recordGame(..., injuries)` sets `player.injury = { type, weeks }`, `heal()` runs each week/round,
  quick-sims skip injured players and roll their own injuries; hub → Injury Report.
- Local 2-player: `GameSession({ humanTeams: [0, 1] })` (Play Now → "2 players"; P1 = home with pad 1 + keyboard,
  P2 = away with a second pad claimed by pressing A, `InputManager({ keyboard: false, other })`). The session's
  `humanTeam` getter is the human the UI serves right now (the play caller, the penalty chooser, else the offense);
  `inputFor(input, team)` splits `{ perTeam: true, 0: frame, 1: frame }`. `PlaySim` keeps `controlled[team]` per
  human and runs human control in each team's context (`withHuman`); two rings show both controlled players.
  Difficulty boosts don't apply (no CPU side).
  Split-screen play calling (UPDATE 5.5, replaces the UPDATE 5.0 blur / look-away cover, the user's call): two `PlayCallScreen`s,
  `#playcall` (player 1 = `p1Team`, bottom) and `#playcall2` (player 2, top), each bound to its team (`show(session, onPick, team)`,
  `.pc-split`, smaller cards) and its own pad; both call at once (`session.needsCallFrom(team)` / `humanChooseFor(team, play)`),
  the snap waits for both. Pre-snap menus are not masked any more.
  UPDATE 5.8: the offense calls first (`session.waitingForOffense(team)` → the defense's half shows WAITING FOR THE OFFENSE), then the
  defense sees the offense's personnel only (`personnelOf(play)`: "11 PERSONNEL · 1 RB · 1 TE · 3 WR", `.pc-scout`) and has
  `DEF_CALL_T` 15 s (`session.defClock`; out of time = `cpuDefenseFor`, `defAuto` event → DEFENSE OUT OF TIME note). No-huddle
  in 2-player: the defense lines up in its last call (`session.lastDef`), `ndDef` keeps its half open at the line with only plays
  from the same formation (no substitutions) until the snap (`humanChooseFor` → `rebuildPresnap`); the offense's pad still snaps
  (main.js passes per-pad input, nulling only the team whose panel is open). Split halves run the full width, flatter diagrams
  (`ch = cw·0.36`), no hint bar. Still no tells in play: receiver icons show on every snap
  (`sim.iconMap(true)`), the protection menu opens on runs too, the hint is the same for runs / passes / fakes.
- Practice mode: `GameSession` with `settings.practice = { side, yardLine, down, toGo, after: 'reset'|'continue' }`
  — no clocks, no penalties, fresh legs every rep; `practiceReset()` puts the ball back after each play (or when
  the drive ends). Set up from the main menu (`Screens.practice`).
- Skills drills (`game/drills.js`, Practice → Skills Drills, `Screens.drills` / `drillResult`): Passing Targets, Rushing
  Gauntlet, Kicking Challenge (25→55 yds), Pass Rush (you're the edge), Lockdown Coverage (you're the corner). A practice
  session with `settings.drill = { id }`: the drill sets the spot (`drillSpot`), both play calls (`drillPlays`, no play-call
  screen), the human's player (`drillControl` → `drill.me`), watches the rep (`drillWatch`: pressure, broken tackles) and
  scores it (`drillScore`); after `reps` the match ends → `showDrillResult()` in main.js (medal, rep log, best scores in
  localStorage `g27.drills`). HUD `#drillbar`. Medal lines (`medals`) are set so the CPU doing the drill
  (`settings.drillAuto`, tests) lands around silver. Play calling (UPDATE 5.4): X on the drills screen toggles "you pick"
  (localStorage `g27.drillPick`) for the passing / rushing drills (`pickable`): `settings.drill.pick` → the session leaves
  `choice.off` empty and the play-call screen offers only that kind of play (`session.playFilter`); audibles / hot routes are
  off in every drill (`openAudible` returns). LB / RB on the drills screen pick your team, LT / RT the opponent (`prefs.drillHome` / `drillAway`).
- How to Play (UPDATE 6.1, `LESSONS` in drills.js, home → Quick Play → How to Play, `Screens.lessons` / `lessonResult`): four lessons
  (Run the Ball, Throw a Pass, Make a Tackle as the MLB, Kick a Field Goal) on the drill machinery (`drillDef(id)` = a drill or a
  lesson); each repeats up to 5 tries until its `goal(r, drill)` is met once (`drill.passed`), the drill bar becomes a tips card
  (`#drillbar.lesson`, keyboard keys in brackets), misses say why (`miss(r)`); passed lessons in localStorage `g27.tutorial`; Next
  Lesson chains them. The quick-start card stays off in lessons. tests/drills.test.js: the CPU passes nearly all of them.
- Scenarios (`game/scenarios.js`, Practice → Scenarios, `Screens.scenarios` / `scenarioResult`): `SCENARIOS` (two-minute drill,
  last gasp, goal-line stand, protect the lead, fourth and long, seventeen down, sudden pressure) with a goal (`win` | `td`
  | `stop`). `settings.scenario = { id }` → `applyScenario(match, sc)` sets quarter, clock, score, timeouts, possession and
  spot (human = home team 0, 15-minute quarters); `scenarioCheck` after each play ends td/stop goals early
  (`session.scenario.result`, `scenarioDone`), else `scenarioFinal(m)` judges the final. Beaten ones: localStorage
  `g27.scenarios`. CPU-vs-CPU success: two-minute ~40%, protect ~85%, comeback ~0%.
- Field-goal target zone (`fgZone(team, m, kickTeam)` in playcaller.js): per kicker `comfort` = 53 + (KPW-85)*0.4 +
  (KAC-80)*0.1 yds (snow -4, rain -1.5, ±1.2 per yd/s of tail/headwind), `max` = comfort + 4. 4th down: kick inside the
  comfort zone; the long-shot band only on 4th & 6+; end of a half: anything inside max (+2 at halftime). Isolated make
  rates (CPU noise 0.6 + (100-KAC)*0.1 deg): 33 yd ~93%, 45 ~83%, 52 ~76%, 57 ~63%.
- Third downs: the PlaySim knows the down (`cfg.down` from `Match.playConfig`); on 3rd / 4th down the CPU QB's target score
  (`evaluateTarget` in qb.js) adds +1.3 past the line to gain (+0.4 on early downs) and docks throws well short of it.
  A touchdown on 3rd down counts as a conversion in the team stats. Measured (8 games): 3rd-down conversion 39% (1-2 to go
  58%, 3-4 57%, 5-6 38%, 7-9 26%, 10+ 16%; was 29% overall with 7-9 at 13%); box score ~35%.
- Kick timing (Dec 2026, the owner: "field goals only take like 1 second"): the clock now only waits for the ball on kickoffs (free kicks);
  on field goals and punts it runs from the snap (session.js `kickInAir`), and a field goal tops up to 4.0-4.8 s from the snap in
  `finishPlay` (`sim.fgClock0`; the play ends at the posts, the NFL clock runs until the ball is dead). Measured: FG 0.5 -> 4.0-4.8 s, punts
  1.8 -> ~6-7.5 s with the return; tries still use no clock.
- Two-minute warning (UPDATE 5.6): works like a timeout: `Match.presnapRunoff` sets `warnedNow` and a 25 s play clock, and the
  session sends both teams back to the play call if they were already at the line (both runoff paths); after a play it is the
  next play call anyway (`afterPlay` also resets the play clock to 25).
- What gets called (Dec 23 2026; `node tools/callcheck.mjs [--n 20] [--full] [--games 6] [--grid 0]`, tests/playcalls.test.js): the tool samples CPU calls,
  the defense's answers and the suggestions over ~4,300 situations, flags what a coach would laugh at, and prints the mix over real
  games next to rough pro numbers. playcaller.js `badCall(m, play)` = the hard no's for CPU and suggestions alike (empty set on the own goal
  line, goal-line set in the field, play action on 3rd & 10+, draws / screens / runs with 25 s left and no timeouts, a bomb on 4th & 1, a 4th-down
  pass with fewer than two men at the sticks, `LOSERS` = plays that lose yards on 70%+ of tries in playaudit: empty that list once they are
  fixed). `chooseDefense(m, team, rng, blitz, offPlay)` reads only the offense's receiver count (`playTags(p).wr`) and matches corners to
  it; a blitz = 5+ rushers by `pressureOf`. The CPU never calls a QB sneak now (it loses a yard, sim bug: he dives into his own line).
  `suggestPlays(m, team, rng, { stats, offPlay, keep })` = three ideas in `SUGGEST_LABELS` order (offense: safe, gets the yards, change-up; defense:
  zone, man, pressure), no name or concept twice; `session.callStats` (`team` = whose call) brings back what worked and drops what lost.
- `ai/playcaller.js`: CPU play calls (situational run/pass, 4th down, FG range, 2-pt chart, kneel/spike,
  clock management, timeouts). `cpuTempo`: hurry-up inside two minutes when not ahead and in Q4 under 5:30 when down 9+,
  milking with a lead. Icing (`wantsIce`): a CPU defense with a timeout calls it right before a field goal that would tie
  or win inside 0:40 of Q4 / in OT (`session.snap()`, once per kick, `iced` event); the iced kick has a faster meter needle
  (human, `meter.fall` 1.12) or +15% aim noise (CPU, `cfg.iced`).
  Clock management (UPDATE 5.4): `shouldKneel` counts ~2 s a kneel plus a ~38 s runoff before each later snap (minus the
  defense's timeouts), so a 4th-down kneel only happens when it ends the game / half, and `cpuTempo` lets the play clock run
  to 39.5 s in victory formation; trailing in Q4 inside 0:40 (or driving at the end of the half, or no timeouts in the drill)
  the CPU never runs (deep shots in its own end); `cfg.clockOut` (session: trailing / tied in Q4 inside 2:30, or Q2 inside
  1:10 past its own 30) makes ball carriers work to the sideline and step out (carrier.js; ~17% of plays end out of bounds vs ~3%).
  UPDATE 6.0 (the user: "won so many games because of this"): carriers never step out short of the sticks on 3rd / 4th down
  (`cfg.firstDownX` / `sim.down`) or with open field ahead (no defender within 7 yds in front), and head out only once a tackler is
  inside 4.5 yds; `cfg.clockIn` (leading in Q4 inside 5:00) keeps carriers off the sideline. `cfg.sidelinePass` (no timeouts and
  the clock against the offense) makes the CPU QB favor throws near the sideline and avoid short middle completions (qb.js
  `evaluateTarget`); no-timeout hurry-ups never run and weight sideline plays x6 (`sidelineHard`); a stopped clock inside 0:20 with
  a comfortable tying / winning kick (0:12 before the half) kicks at once. `cpuTimeout` rewritten: never before the two-minute
  warning, never when ahead, offense tied deep in its own end plays for OT, before the half only past its own 40 (or 25 with
  30+ s). `node tools/clockbot.js [--reps 25]` sets up late-game situations headless (session.enterPlaycall after editing the
  Match) and counts the mistakes: out-of-bounds short of the sticks 17 -> 6 per ~1,700 plays, timeouts before 2:00 9 -> 0,
  runs with no timeouts 1 -> 0; trailing by 2 from its 30 with 1:40 and no timeouts scores ~40%. Penalty accept / decline was
  audited on 13 situations (all sound: e.g. 3rd & 4 no gain + holding -> decline for 4th & 4). `ai/difficulty.js`: Rookie / Pro / All-Pro / Legend — rating boosts per side
  plus CPU reaction, accuracy, tackling, fumbles, blitz rate and play-call smarts.
  Retuned Dec 2026 (the owner's Legend game: CPU QB 87% / 406 yds, 3-4 lost fumbles): the Legend bonuses stacked to 9.8 yds a
  play for the CPU (Pro 6.9) and 3.0 human fumbles per 100 touches (Pro 1.2). Now Legend = CPU +4 / human -2 ratings, react 0.78,
  accuracy 0.8: 7.9 yds a play, 1.7 fumbles per 100 (the rating gap already raises fumbles, so `humanFumble` is 0.85). Measure with
  `node tools/diffcheck.mjs 1600 pro,legend`.

### Play Now: Custom Game / This Week's Games (UPDATE 6.0, `ui/weekGames.js`)
Quick Play → Play Now opens a two-tile chooser (`playNowChooser`): Custom Game = the team select; This Week's Games
(`weekGamesScreen`) = the league schedule (`localBook.schedule` from the league book's [SCHEDULE], else `public/local/schedule.csv`
via `scheduleFromRows`; none = a how-to message). `currentWeek(weeks)`: the first week whose last game date isn't past today;
no dates = the last week viewed (localStorage `g27.weekGames`). Matchup cards (both logos in team color, OVR, date / time); LB / RB
change the week, Y back to this week; A = team select with home / away and the game day (`gameDayOf`: Thursday / Monday / Sunday
night, Saturday, opener, Thanksgiving, Christmas) filled in.

### Shared draft classes (Dec 2026, the user's request)
`franchise/draftPacks.js` (pure): `draftPack(players, name)` = `{ pack: 'draft', version: 1, name, players }` (who each prospect is
and his ratings; no ids, scouting or contracts), `badDraftPack`, `prospectsFrom` (fresh ids via generator.js `takePlayerId`, ratings
clamped 20-99, rookie deals), `useDraftPack(f, pack)` = the franchise's coming class (`f.draftClass`, `name`, scouting starts over,
topped up to `CLASS_SIZE` with generated late-round prospects), `packSummary`. `ui/draftClasses.js`: My Draft Classes in this
browser (localStorage `g27.draftClasses`, up to 15; `saveDraftClass`, `draftClassesScreen` with X delete and Import a CSV).
Where they show up: Online → Community Files (Menu → A Draft Class shares one, `[Draft class]` rows, A → Save to My Draft Classes;
needs `supabase/extras3.sql` once for uploads), Franchise menu → My Draft Classes, New Franchise → First draft class, and the
franchise Draft Class screen's Y (use a saved class / import a CSV / save this class). tests/draftPacks.test.js.

### League management (Phase 4)
Main menu → League (`ui/league.js` → `LeagueUI`):
- **Saves** (`data/league.js` + `data/storage.js`): `serializeLeague()` turns the league (teams, colors, logos incl.
  uploaded images as `logo.dataUrl`, rosters, depth charts, play-as team) into JSON; `deserializeLeague()` rebuilds
  and repairs it (missing depth slots rebuilt, unknown ids dropped, overall recomputed, `setNextPlayerId` past the
  highest id). Stored in IndexedDB (`gridiron27`/`saves`, localStorage fallback) under named slots; the active slot
  (`localStorage g27.activeSave`) loads at startup **instead of** the `public/local/` spreadsheets. Every editor
  calls `league.changed()` → autosave ~1 s later (the first edit creates "My League"). Saves & Files: save, save
  as, rename, load, delete (X), export/import a `.g27.json` file, start over with the default league.
- **Set the overall** (Dec 2026, the owner's request): the player card's Ratings tab starts with an Overall tile; ◀▶ or A (type a
  number) calls `setOverall(p, target)` (data/positions.js): every rating scaled by one factor (found by bisection) so the overall
  lands on the target and the player keeps his strengths and weaknesses (clamped at 99). tests/setOverall.test.js.
- Manage Players → A → Actions also has Set Overall (type it) and Shift Every <POS> on the <TEAM> (-10 .. +10 for every player at that
  position on his team, each through `setOverall`).
- **Set a team's overall** (Dec 2026): Teams & Logos → the team → Team overall (◀▶ or A types it): `setTeamOverall(team, target)`
  (data/positions.js) moves every player's overall by the same points through `setOverall`, the shift found by bisection on
  `teamRatings().ovr`; within one visit it scales from the ratings the team had when you started (teamEditor.js `ORIGIN`).
- **Rosters** (`ui/rosterEditor.js`, edits via `data/rosterOps.js`: `addPlayer`, `releasePlayer`, `tradePlayer`,
  `changePosition` keep depth charts valid): team roster by position (LB/RB team), player card with name,
  number, position, age, height, weight, college and all 20 ratings (◀▶, hold to repeat; A types a value), live
  overall, add (X), trade, release.
- **Teams & Logos** (`ui/teamEditor.js`): city, name, abbreviation, conference/division, colors, your team, logo
  builder (shape, letters, colors, or an uploaded image downscaled to 256 px) with a live logo + score-bug preview.
- **Depth Charts**: the depth editor for any team. Menu (☰) = Rebuild Best First (confirm, starts on Cancel): `buildDepthChart` from the whole roster minus hurt / IR /
  practice-squad players, pins dropped (every depth chart screen: League, franchise hub, in-game coaching, online leagues).
- **Spreadsheets** (`ui/spreadsheets.js`, redone Dec 2026, the user's call: "one league csv file that has everything"): the whole
  league is ONE file, `league.csv` (data/leagueBook.js, every sheet as a [SECTION] incl. FREE_AGENTS and SCHEDULE). Tiles Export
  league.csv / Import league.csv / Reload league folder (not on the web / offline builds) next to a "What's in league.csv" panel
  (`bookContents(teams)`: a count per section). No separate-sheet exports any more; importing an older single sheet still works.
  The file's free agents / schedule live in one store, `BOOK` in leagueBook.js (`setBook`, `bookJSON`; localLeague.js re-exports
  it as `localBook`), saved WITH the league (`serializeLeague({ book: bookJSON() })` in LeagueUI saves / file export, cloud saves and
  Community Files; `deserializeLeague` returns `book`, applied by `LeagueUI.useBook` / `adoptLeague` and at boot). Before this a
  league save loaded at startup skipped league.csv entirely, so This Week's Games, new franchises and exports had no schedule /
  free agents; saves from before it read just those two sections from league.csv (`loadBookExtras`). Importing a book makes it
  the truth (an empty section empties the store).
Text fields and confirmations use in-game dialogs (UPDATE 6.0, `ui/dialog.js`, couch-friendly, no browser popups): `ask(label,
value, { type: 'text'|'number', max })` = a text box plus an on-screen keyboard / number pad driven by the controller (A types,
X deletes, Y space, Menu done, B cancel; a physical keyboard just types into the focused box, Enter / Esc), `confirmBox(text,
{ yes, no, title, danger })` (always starts on No / Cancel: the user's rule; danger paints Yes red), `notice(text, { title, code })`. All return Promises, so handlers that
use them are `async`; main.js gives the input frame to `modalUpdate` before the screen's Nav / `extraButtons` while one is open.
Leaving the player card or the team editor after edits asks "Undo your changes to …?" (`ui/undoGuard.js`: `snapOnce` when the
editor opens, `guardedBack` on B; Keep Changes preselected, since the editors autosave; LB / RB to another team drops the snapshot).
Never call `window.prompt` / `confirm` / `alert`. Dev: `__g27.dialog`.

- **Playbook** (`ui/playbookEditor.js`, logic in `data/customPlays.js`): "My Plays" — a small spec (formation, per-slot
  routes or block, primary read, drop, play action, bootleg; or a run: carrier incl. QB keeper, side, hole, zone/gap)
  → `buildPlay()` (same shape as offense.json, `custom: true`, `rev` for the diagram cache). Stored per browser in
  localStorage `g27.playbook` (not in league saves), registered at boot (`registerCustomPlays` → `setCustomPlays`).
  The play-call screen shows them in the My Plays tab only; the CPU play caller and audible menus ignore them.
  `game/playtest.js` `testPlay()` runs a play headless (editor's Test / save check).

### Online (UPDATE 6.0, `src/online/`, `ui/online.js`; UI side only: the sim never sees it)
Supabase (`supabase/schema.sql` + `supabase/README.md` = the one-time project setup, done Dec 2026: project `clnugyyjwlbkccgesnsx`; `src/online/config.js` holds the project URL
and the public anon key, overridable by `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`; empty = online off, the Online screens say
so). `online/backend.js` is one interface with two implementations: Supabase (`@supabase/supabase-js`, imported lazily only when
keys exist; never in the offline file) and a localStorage mock (`?mockOnline` or localStorage `g27.mockOnline` = '1'; tests and
trying the screens). Accounts are username + password (optional, only online features need one): Supabase logins are email based,
so a username maps to `<name>@players.gridiron27.app` (the project has "Confirm email" off); a trigger makes the `profiles` row.
Home menu → Online (`MODES` in screens.js, rail icon `globe`; cards Community Files / Leaderboards / Friends / Cloud Saves / Account): Community Files (`OnlineUI.community`: columns File / Type / By / Date / Downloads / Likes / Size, ◀▶ + X sort them via sortable.js on the fetched list (newest first); type tabs on LB/RB (Dec 2026, the owner's call: `SORTS` = All / Rosters (= leagues) / Playbooks / Draft Classes / Team Looks / My Uploads, `listFiles({ kind })`). Draft classes upload as kind 'draft' with a `draft-` file name (`tag`); a database without extras3.sql refuses that kind, so they go up as kind 'league' and `listFiles` reads the draft- name back as a draft class, Y search, Menu shares the current league, or a league.csv picked from disk (`shareCsv`, Dec 2026: applied to a copy of the current league like Spreadsheets → Import, your own league / league info untouched) (only full leagues: `notFull` = 2+ teams, 40+ players and a depth chart each, checked on upload and download) = `serializeLeague` without the franchise, A = Download
& Play (→ `LeagueUI.adoptLeague`: a new save slot; downloaded text is `clean`ed of `<` `>` first: some screens build HTML from names)
/ Like / Report (5 hide a file) / Delete your own), Cloud Saves (`OnlineUI.cloud`: back up the current league, A downloads a save
into its slot and loads it = `LeagueUI.loadSlot`; while signed in every league save backs up by itself 20 s later:
`cloudAutoBackup` → `league.onSaved`), Account (`OnlineUI.account`). Saves upload with `cacheControl: '0'` (the storage CDN served the old copy after an overwrite). Checked live (Node, `NODE_USE_ENV_PROXY=1`): sign up / in / out, duplicate names, cloud save push / pull / overwrite / delete, share / search / download / like / report / delete, and the row-level security refusing direct anonymous writes. Bug reports + feedback (UPDATE 6.0, `supabase/extras.sql`): `online/bugReports.js` `installBugReports(gameContext)` (main.js) sends
uncaught errors / unhandled rejections from BUILT games only (`import.meta.env.PROD`; never dev or tests) to `error_reports` (each message
once per session, max 10, browser noise skipped) with `GAME_VERSION`, the build mode and a small snapshot (screen, session state, mode,
quarter, clock, down, yard line, score, play id); `feedbackFlow(context)` in ui/online.js (pause menu Send Feedback, home → Settings card)
= `choose` (Bug / Idea / Other, ui/dialog.js) + `ask` → `feedback`. Both tables are insert-only for players; read them in the Supabase
dashboard (Table Editor). Sharing more than leagues (UPDATE 6.1, `ui/sharePacks.js`): Menu on Community Files asks League / My
Playbook / A Team Look; a playbook pack = your custom plays, routes, defenses and starred plays (`applyPlaybookPack` adds the ids you
don't have and re-registers them), a team look = one team's colors, logo, uniforms and stadium (`applyTeamLook(t, p, { names: false })`
on your play-as team; names stay so abbreviations never clash); the list tags them [Playbook] / [Team look] and A offers Add to My
Playbook / Use on My Team. Team looks need `supabase/extras2.sql` (adds 'look' to the kind check). Leaderboards (UPDATE 6.0, `public.scores` + `submit_score` in extras.sql): `BOARDS` in ui/online.js = every drill + scenario;
the drill / scenario result screens post the score when signed in (`postScoreLine` → `.dr-online`: "your best N · #rank"; scenarios
only on a win, `scenarioPoints` = 1000 + 10·margin + seconds left) and get a Leaderboard button; `OnlineUI.leaderboards(i, back)`
(home → Online → Leaderboards, LB / RB = board, top 25 + your own rank row). Backend: `submitScore` / `topScores`. Friends (UPDATE 6.0, supabase/friends.sql, `OnlineUI.friends`): challenges for you, friend requests, friends (green ONLINE NOW from
Realtime presence, else "seen N min ago" from `profiles.last_seen`, a 60 s heartbeat), requests you sent; A = accept / decline /
challenge / remove (confirm), Menu = add by username. `startSocial` (ui/online.js, at boot) keeps one Realtime channel per signed-in
player (`watchSocial`: presence + postgres_changes on friendships / challenges) and pops up "X challenges you" in the menus.
Test accounts made Dec 2 2026: TestFriendA27 / TestFriendB27 (delete in the Supabase dashboard when done).
Online games (UPDATE 6.0, first playable version): `ui/onlineGame.js` `OnlineGameFlow` = Friends → Challenge → Team Select → an
invite (`challenges.settings`: both teams' data via `teamsToWire` (embedded photos stripped), the game settings, seed, host team)
→ the waiting room (`openRoom(challenge.room)`: Realtime broadcast; the joiner says ready, the host says start) → `startGame(p,
{ online: { me, other, teams } })` on both computers. `online/netplay.js`: `Lockstep` (one encoded frame per 60 Hz tick per team,
scheduled `DELAY` 8 ticks ahead, batched; a tick runs only when both teams' frames are in, else WAITING FOR YOUR OPPONENT) +
commands stamped on a tick (`call` = play id / flip, or the whole play for a custom one; `timeout`; `nohuddle`) + a state hash every
120 ticks (`stateHash`, mismatch = out of sync); `connect()` upgrades the room to a WebRTC data channel (STUN only) and falls back
to the relay. main.js `netGame()`: your play-call panel only (`playcall.show(..., { full: true })`, its picks / timeouts / no-huddles
go out as commands), the sim input of a team that still has to call is null by session state (never by the UI), no replays /
freeze frames / camera-driven stick changes online, Menu = leave (confirm), the other side leaving or 25 s of silence ends it.
The HUD hides the opponent's pre-snap menus (`hud.onlineTeam`). tests/netplay.test.js: two sessions through two Lockstep queues
with random delay stay identical for 6000 ticks. Checked live: two browsers, challenge pop-up, both games start, WebRTC opens.
UPDATE 6.1: Menu pauses the game for both (no input goes out; `netStatus` tells the other side paused / halftime / over, shown in
`#netwait`, repeated every 5 s so a long pause never looks like a lost connection; only 25 s of real silence ends the game); the
final screen's Restart is Rematch (`OnlineGameFlow.requestRematch` / `checkRematch`: both ask over the same room, then both start
the same teams with home / away swapped and a new seed; lockstep messages carry the round `r`, early ones wait in `link.early`);
head-to-head record per friend (localStorage `g27.h2h`, Friends screen; since Dec 2026 `noteHeadToHead` / `h2hSync` in ui/online.js
also keep it in the hidden cloud save `_h2h`, merged on sign-in by `mergeHeadToHead`: per friend the record with more games and the
union of the last 10 games; the friend's actions panel has Recent Games).
Reconnects (Dec 2026): the relay doesn't promise delivery and one lost frame message used to stall the game for good (then end
it after 25 s). Now every `f` message carries `ack` (the next tick still needed from the other side), each side keeps what it
sent in `Lockstep.sent` until acked, and a side stuck on a missing tick sends `need` (every 400 ms) → the other re-sends from
there in 60-tick chunks (`resend`). A long silence no longer ends the game: the HUD says CONNECTION TO X LOST · RECONNECTING
(Menu → Leave Game ends it) and play carries on when messages flow again ("Reconnected" ticker). tests/netplay.test.js plays
6000 ticks with 15% of messages lost plus a 3-second total dropout: stays in sync (without re-sends it stalls after 8 ticks).
Spectators (Dec 2026): while in an online game, `setPlaying({ room, vs })` (backend.js) rides on the social channel's
presence, so friends see IN A GAME · vs on the Friends screen and get Watch Their Game (`OnlineGameFlow.watch`). The watcher
joins the game room and sends `watch`; the host (`link.host`, the challenger) answers with the setup in 60 KB `specSetup` pieces
and the input log so far (`link.log`: Lockstep `take().raw` = [tick, a0, c0, a1, c1] per tick), then `streamToWatchers` (main.js)
sends what's new about twice a second, packed (`packLog`: a frame equal to the one before goes as 0). All over the room
broadcast, never the players' direct channel. main.js `startWatch` / `watchGame` run the same GameSession from the log (catch-up
at up to 4x when joining late, Menu / B leaves; no head-to-head or league result for watchers). tests/netplay.test.js: the
host log packed into messages replays into a third session identical tick for tick. Not yet: rejoining after a page reload.

### Online franchise with friends (UPDATE 7.0, docs/online-franchise.md)
Online → Leagues (`ui/onlineLeague.js` `OnlineLeagueUI`): one shared league in the cloud, each friend runs a team. The league is a
normal franchise with `userTeam = -1` and `f.online.humans` (`franchise/onlineLeague.js`, pure: `createOnlineLeague`, `weekStatus`,
`gameKey`, `advanceOnline` = posted results in / sim the rest (friend games only when the owner says) / advance / `autoOffseason`,
`applyMoves` = members' depth charts, `resultFrom`; tests/onlineLeague.test.js). The engine keeps human teams' charts in the weekly
CPU rebuild and copes with no user team (`weeklyOffers`, season history). Cloud: `supabase/leagues.sql` (the user runs it once):
`online_leagues` (version, status), `league_members` (invited / joined, team), `league_results`, `league_moves`, the `leagues` bucket
(`<id>/league.json`: members read, the owner writes; `uploadLeague` refuses a stale `expect` version), `league_role()`, and league
mates may challenge each other. Friend games: Play <name> → `OnlineGameFlow.challengeWith(user, setup)` with every sim setting
spelled out in `setup.p` plus `setup.opts` (unavailable, conditions, noTies, neutral, gameDay) and `setup.league` { id, key, name };
main.js passes `opts` to `startGame` and `postOnlineLeagueResult` posts `resultFrom(matchToResult(match), injuries)` at game over
(both sides post; the first counts). League files carry their own league info: `withInfo` keeps the player's own LEAGUE untouched.
Dev hooks: `__g27.onlineLeagues`, `__g27.online` (the backend module). Not yet: members' own front office, playing CPU games yourself.

Dec 24 additions: **Front Office** for every member (`office()` in ui/onlineLeague.js; a league move of kind 'office' = `{ stamp, year, list, keep }`): sign / release / extend moves are
checked by `officeMove` (franchise/onlineLeague.js, the normal rules) on a copy when made and again when the owner advances, worst record first; `weekStamp` keeps last week's list from running
again; `f.online.keep` = who to re-sign first. The CPU no longer trades or swaps men on friends' teams (`friendRuns`, manager.js); it still fills empty spots, free agency and the draft.
**supabase/security.sql** (the user runs it once): `post_league_result` compares both computers' scores (posted / confirmed / disputed), recovery codes reset a lost password (`newRecoveryCode`,
`resetPassword`); without it the game falls back to the old way. Community Files: Preview (`previewRows`) shows what's inside a file first.

### Franchise mode (Phase 5, `src/franchise/` + `ui/franchise.js`, `ui/offseason.js`)
The franchise state is plain JSON stored in the league save (`league.franchise`, `serializeLeague({ franchise })`),
so a franchise is a save slot: New Franchise copies the current league into a new slot (`franchise.baseSlot` = the league
it came from). A franchise is fictional: `toMenu()` → `LeagueUI.leaveFranchise()` saves it and reloads the base league
(`baseLeagueSlot()`: that slot, else the newest non-franchise save, else the default + spreadsheets), and startup never
loads a franchise save as the league, so trades/signings/career players never leak into Play Now, Practice or the editors; the Franchise menu lists
saves that hold one (`listSaves()` → `franchise` info). State: `{ userTeam, year, weeks, week, phase:
'regular'|'playoffs'|'offseason', schedule[week][{home, away, score}], stats{rid: season totals}, playoffs{seeds,
rounds}, history[], seed, offseason{step, …} }`.
- `season.js`: `makeSchedule` (6/10/17 weeks; one game a week each, division rivals twice in long seasons, home/
  away balanced), `standings`/`rank` (NFL tiebreak order: win %, head-to-head `row.vs`, division record for division
  rivals only, conference record, point differential), `seeds` (NFL: the 4 division winners are seeds 1–4 by record —
  1 gets the bye — and the 3 best other teams are wild cards 5–7, even with a better record than a division winner;
  Standings → Playoff Picture tab and the bracket screen show them), `nextPlayoffRound` (wild card → divisional → conference → championship),
  `addStats`/`leaders`.
- `quicksim.js`: `quickSim(home, away, seed)` — scores from `teamRatings()` off/def (+1.5 home field, ~22 pts/team),
  then team totals split into box-score lines for the depth chart's players (same fields as Match stats). CPU
  games and "Sim this game" use it; games the human plays record their real Match stats (`matchToResult`). The
  session gets `franchiseGame`; the final screen's button returns to the hub (`FranchiseUI.recordPlayed`).
- Hub (`FranchiseUI.hub`): the menu style (hub tiles, `ICONS` from screens.js, `--accent` = your team color): a next-game
  card with both logos and records (Play Game / Sim Game / Sim to Playoffs, or Finish the Week), then Season (standings tile
  with your division's top four, schedule, bracket, team stats, leaders), Team (my player, roster, depth chart, injuries,
  contracts, trade) and League (news, awards & records, transactions, main menu) columns; `hub(key)` refocuses a tile by
  label. The Franchise menu (`open()`) is tiles too: Continue (your logo), other saved franchises, New Franchise / Career.
- Single Season (Franchise menu → New Season): `createFranchise(..., { mode: 'season' })` (Season length 6 / 10 / 17, default 10: `f.games`;
  short seasons use `makeSchedule`, 17 the NFL formula; New Career's Season length too (`short: true`); franchises always play 17); after the
  championship `advance` sets `f.phase = 'done'` instead of the offseason and the hub shows `seasonOver()` (champion
  banner, your finish, awards; Play Another Season with the same settings, standings, bracket, leaders, awards).
- Tournament (Franchise menu → Tournament; `franchise/tournament.js` + `ui/tournament.js` `TournamentUI`): 4/8/16 teams
  (yours + the best by `teamRatings`), seeded by rating in standard bracket order (1 vs N, 1 and 2 in opposite halves),
  neutral sites (`settings.neutral`: no crowd noise, no home field in quick-sims), no ties (`settings.noTies`: Match keeps
  adding sudden-death periods — franchise playoff games use it too). Play / Sim Game / Finish the Round; state in
  localStorage `g27.tournament` (team indexes of the current league); the final screen's button returns to the bracket
  (`session.tournamentGame` → `recordPlayed`).
- Trade Finder (hub → Trade, `tradeFinder` in ui/franchiseMoney.js): LB/RB picks the position you want; the 60 best there on
  other teams, sortable, each with the cheapest package of yours that team would take (`cheapestPackage` / `tradeAssets` in
  trades.js: one to three players / picks, least overshoot that passes `evaluateDeal`); A loads it into the builder (Cancel
  returns to the finder), Y = pick a team the old way. Player Search (`playerSearch` in franchiseMore.js): a live name box
  (`.ps-search`, Menu jumps in; each word matches the start of a first / last name or team), empty = the league's best by
  overall. Position tabs everywhere are `POS_TABS` (sortable.js): All + each of the 17 positions (no DB / OL groups).
- In-season free agents (`franchise/freeAgents.js`, hub → Free Agents, `ui/freeAgents.js`): `f.freeAgents` from day one
  (`seedFreeAgents`: ~55 depth veterans, every position; generated free agents are aimed under the league's starters at their position, `posLevels` / `fitOverall`, practice squads take at most 1-2 per position (`PS_POS_CAP`) and `topUpPool` keeps 20+ at every position; old saves are tamed once, `tamePool` / `f.faTamed`), or the user's list — X on the screen imports a roster-format CSV
  (`freeAgentsFromRows` in csv.js, team column ignored), and `public/local/free_agents.csv` is loaded automatically when a
  franchise starts; either replaces the pool. `signInSeason`: one-year deal at `inSeasonAsk` (60% of market), must fit
  the cap; a full roster (53) picks someone to release first (he joins the pool, as does anyone released from the roster
  editor via `ctx.onRelease`). The pool joins the offseason free agents (`poolForOffseason`) and the unsigned come back
  next season (`poolAfterOffseason`).
- Fantasy draft (New Franchise / New Season → Rosters: Fantasy draft; `franchise/fantasy.js`, `ui/fantasyDraft.js`): after
  the franchise slot is created, `startFantasyDraft` empties every roster into `f.fantasy.pool` (saved with the franchise,
  so a reload resumes the draft) and sets a random snake order; the hub shows the draft until done. CPU picks by
  `draftValue` (overall + need toward `TARGET` 53-man shape − age; specialists late); the board's All tab is ranked the
  same way for you. A draft, X auto-pick, Y auto-draft the rest, LB/RB position filter. `finishFantasyDraft` builds depth
  charts and redoes the cap (`setupMoney`). Team ratings come out ~80-83 (vs 75-88 before).
- Hall of Fame (`franchise/legacy.js`, hub → Hall of Fame, `hallScreen` in ui/franchiseExtras.js): `archiveSeason(f, champ)`
  at the end of each season folds `f.stats`, that year's awards and championship rings into `f.careers[rid]`;
  `progressPlayers` → `retireCareers(f, retired)` inducts a retiring player with 5+ seasons and an MVP, 2+ major awards or
  a `careerScore` in the top 3% of established careers (`f.hof`, news, the offseason progression line; ~1 a year once
  careers build up). Tabs: Hall of Fame, Legends in the making (`topActive`), Franchise history (`f.history`).
- Hub Team Stats (`FranchiseUI.teamStatsScreen`): season totals in `f.stats` shown with the end-of-game `STAT_TABS`
  (+ GP), your team or the whole league (X).
- New franchises start every depth chart best first (`resetDepthCharts` at the end of `createFranchise`, the owner's request): the
  shared league file's charts are arranged around real-life injuries of the day; roster-file order pins (`p.pinned`) are dropped.
- `franchise.js`: `createFranchise`, `currentGames`, `userGame`, `simGame`, `simOthers`, `advance` (week → playoffs →
  rounds → offseason), `startNextSeason`.
- `contracts.js` (money): `p.salary` ($M/season) + `p.years`; `marketValue(p)` by overall, position (QB premium) and age;
  `setupMoney()` gives everyone a deal and sets `f.cap` from the league's median payroll (×1.12, so any league's
  ratings fit), squeezing over-cap teams; `payroll`/`fits`; rookie scale by pick; `tradeValue` (stars ≫ depth, youth,
  bad contracts subtract); `evaluateTrade(cpuTeam, gets, other, gives, cap)` (CPU wants ≥1.08× value, both under the
  cap); `cpuTrades` (CPU-CPU swaps before the deadline, 60% of the season). Hub: Contracts & Cap, Trade (pick a team,
  A toggles players, LB/RB switches roster, interest meter), Transactions (`f.transactions`, `logTransaction`).
  Offseason: re-signing at the asking price within the cap (`projectedPayroll`), free agents cost their asking price,
  cut-downs also get under the cap (`cutDown(team, 53, cap)`), short rosters refill with affordable FAs (`fillRoster`).
  Old saves get money on load (`upgradeFranchise`).
- Trade values (calibrated on real veteran trades in pick terms, a 1st = 10): `tradeValue` = 11·e^(0.15·(ovr−90)) × position
  (POS_PAY clamped 0.45..1.5, K / P / FB 0.12) × age (QBs count 4 years younger, K / P 6); a young ~89 WR ≈ a 1st + 3rd, an elite
  28-year-old ≈ a 1st + 2nd + more, a good starting edge ≈ a 2nd, specialists ≈ late picks. `evaluateDeal` discounts players
  the CPU takes in (best ×0.8, next ×0.5, ×0.35) so picks are the natural price and two good players never buy a star; the
  Trade Finder prefers pick-only packages. CPU-CPU player swaps are rare (`cpuTrades` ~1 in 10 weeks); most CPU deals are a
  contender buying a 28+ veteran for one or two picks (`cpuPickTrade`). Pick 32 ≈ 56% of pick 16.
- Contract talks (UPDATE 5.0, `franchise/negotiation.js`, offseason Re-sign step: A = `talksPanel`): each expiring player opens
  with a demand (`openingDemand`: market value, stars +6%, for `wantedYears`: 4-5 young, 3-4 prime, 2 at 30-32, 1 after);
  `makeOffer` judges money vs his ask, years away from what he wants, morale and whether the team wins (`teamMode`) →
  accept (`talks.done`, re-signed at those terms) / counter (he comes 30% of the way, years meet halfway) / walk after
  `PATIENCE` 3 (a lowball under 86% costs 2). Kept players without a deal sign at their current demand.
- In-season extensions (negotiation.js `canExtend` / `offerExtension` / `applyExtension`): hub → Contracts & Cap, A on a player in
  the last year of his deal opens the same talks (own store per season, `f.extTalks[year]`); an accepted deal is booked as
  `p.ext = { salary, years }` (YRS shows 1+N) and takes over in `progressPlayers` when his contract runs out, so he skips re-signing.
- Franchise style (Dec 2026, the owner's call): New Franchise / New Season start on a Basic / Advanced chooser (`FranchiseUI.styleChooser`,
  `.fs-*`; also a "Franchise style" row in the settings) → `f.style` (negotiation.js `FRANCHISE_STYLES` / `franchiseStyle`: saves without
  it are advanced). Basic = mostly games: no in-season extensions (`canExtend`), morale only drifts toward 70 (`updateMorale`), no
  extension / trade demands; re-signing uses the old `talksPanel`. Trades, trade offers, free agents and practice injuries stay
  (the owner: basic drops only the very complex stuff).
  Advanced = everything plus: personas (`personaOf(p)`, from the id: focus money / security / winning / loyalty + two trait words;
  they weight morale: winners swing with results, money / security players in the last year past 40% of the season lose morale and
  ask for an extension once (`p.wantsExt`, news), loyal ones settle faster) and the deal room (`ui/dealRoom.js`, `.dr-*`, re-signing
  and extensions): the offer = base / signing bonus / years (`t.room`, opening 80% of his ask), `roomMoves` shows 4-5 `MOVES`
  cards (raise base 5 / 10%, bonus, add / take off a year, trim, hold firm), `roomMove` → his answer (`roomValue`: the bonus counts
  x1.1-1.4 by persona, years off, team mode, morale; accept at 0.985 of his ask) with patience (25-85, each miss costs) and interest
  meters and persona lines. A bonus is spread over the deal (`capHit`; `p.bonusPer` from `resign` / `applyExtension`) and all that's
  left is dead money on a cut (`deadSplit`). tests/franchiseStyle.test.js.
- Contract extras (Dec 2026, the owner's list; advanced deal room, negotiation.js): move cards Add a No-Trade Clause (`o.ntc`, worth
  +0.02-0.05 to him by persona) and Add Incentives (`o.incent` = 15% of his ask a year, valued by his chance of earning it: ovr 72 -> 10%,
  87+ -> 60%); `t.done` carries them, `applyTerms` puts `p.noTrade` / `p.incentive` on him (re-signing, extensions; a plain deal or an
  expired one clears them). No-trade players are left out of the trade builder, Trade Finder, trade block and every CPU trade.
  Incentives pay when he makes the Pro Bowl or an All-Pro team (`selectHonors` adds them to `team.deadNext`, news for your team).
  Dealbreakers (`dealbreakerOf`, deterministic, ~35% of 82+ players, 12% of the rest; from the persona: money = a signing bonus 5%+,
  security = the years he asked for, winning / loyalty = a no-trade clause): unmet, he won't sign (`roomValue` caps v at 0.97,
  `broken`; his line says so once the money is close). Shown in the Mindset panel (`.dr-db`, green once met).
 tests/contractExtras.test.js.
- Trade AI (UPDATE 5.0): `teamMode(f, teams, ti)` = contend / middle / rebuild from the record (more weight as the season
  goes) and roster strength; `evaluateDeal` values incoming players by fit (need ×1.12, surplus ×0.82; rebuilders discount
  29+ year-olds ×0.7 and like youth, contenders like vets), picks ×1.15 for rebuilders / ×0.88 for contenders, guards a
  starting QB (×1.35 ask), never gives up its only K / P, and contenders hold their starters in season; CPU-CPU pick trades
  only go contender ← non-contender.
- Long franchises hold still (Dec 24; `node tools/seasons.mjs [--years 13] [--seed n]` prints ratings, ages, rosters and pay year by year): growth is trimmed by how far the league's best 22s
  crept from year one (`f.strength0` / `f.creep`), players over 85 grow less, CPU teams keep money back for empty roster spots (`spendCap`), honors lift an ask by 18% at most and a tag costs at most 1.35x his value.
- `extras.js`: news feed (`addNews`, `f.news`: notable results, your games, injuries to your players / stars, trades,
  awards, records, draft headlines, the champion), records (`f.records.game/season` for `RECORD_CATS`, announced only
  after the first season, `recordsSince`), awards at the end of the regular season (title-game MVP: `championshipMVP` from `recordGame`) (`giveAwards`: MVP, OPOY, DPOY,
  offensive/defensive rookie of the year from `p.rookieYear`; `f.awards[year]`), draft scouting (`setupScouting`: each
  prospect's shown overall is a range around a hidden error, potential '?', `SCOUT_POINTS` per draft reveal the truth
  with X; the CPU drafts on true value). Hub: News, Awards & Records (awards, season/game records, champions).
- Practice squad / dead money (UPDATE 5.0): only fringe players sign to a practice squad (`psEligible(team, p, levels)`:
  more than `PS_GAP` 7 under `posLevels` at the position = he wants a real deal); moving one up pays `promoteAsk` (the in-season
  ask) within the cap (`promoteFromPS(team, p, cap)`); releasing a player charges `deadMoney` (rest of this season's salary +
  25% of each later year) to `team.deadCap` (`team.deadNext` in the offseason, rolled over in `startNextSeason`), counted in `payroll`.
- Roster upkeep (bug sweep, Dec 2026): injured reserve doesn't count against the 53 anywhere (`activeCount`; `signInSeason`, CPU
  in-season signings and `ensureSpecialists` count non-IR players, `canActivate` needs a spot); CPU teams bring healed players back
  from IR (`cpuInjuredReserve`) and release their lowest-rated healthy depth each week while over 53 active (`advance`); the offseason
  heals everyone (`offseasonHeal` when the phase turns to offseason, before re-signing and cut-downs). Elevated practice-squad
  players keep `p.practiceSquad`, so `activeCount` (the Free Agents / hub roster counts too) skips them.
- Opening cut-down (`trimRosters`, at `createFranchise` and once for older saves via `upgradeFranchise` / `f.trimmed`): CPU teams
  over 53 send the least valuable (`cutDown`) to the practice squad (youngest first, `addToPS`), the rest to free agency; your team
  gets `f.needsCut` and the hub opens `cutDownScreen` until you're at 53 (UPDATE 6.0, depth-chart style, `.cd-*` on the `dx-` look:
  positions on the left with have / typical `ROSTER_COUNTS` and "N extra" / "short", the position's players best first under the
  focused player's header, a running N / 53 count; A = practice squad / release / keep, going under a position's minimum asks first
  (starts on Keep Him), Y = auto-cut, X = continue at 53; the offseason cut-down uses it too). CPU depth
  charts are rebuilt every week (`advance`).
- Delegate to the GM (Dec 2026, the owner's list; `franchise/gm.js`, our own design): the Gameday page shows a FRONT OFFICE DESK of up
  to four story cards for your team (`gmCards`: a hurt starter still first on the depth chart, a position two healthy players short with
  the best affordable free agent, a starter in the last year of his deal (advanced), a trade request). A on a card = Let the GM handle it
  (`gmHandle`: rebuild the depth chart best first / sign that free agent, releasing spare depth if the roster is full / extend at his ask
  if next season fits the cap / talk him round, +12 morale) · I'll do it (opens the depth chart, free agents, contracts or trade block) ·
  Not now (`gmLater`, hidden for the week). Front Office → GM Delegation (`f.gmAuto`) hands whole kinds to him every week (`gmWeekly` from
  `advance`). Not in a career (nobody manages a team there). `.gd-desk` / `.gd-card` tests/gm.test.js.
- Free agent frenzy (Dec 2026, the owner's list; offseason.js `FA_HOURS` 48, `faClock`, `faAsk`, `advanceFreeAgency`): offseason free
  agency runs on a clock you advance (Y 1 hour, X 6 hours). Each hour every CPU team with needs may sign the best player at one of its
  short positions (stars go first: half the 78+ players are gone by hour 6, nearly all by hour 24), and every price drops (to 70% of the
  ask by the last hour). The screen (`.fa-*`) shows the clock and the latest signings (`fa.feed`); Finish runs the rest of the clock,
  then `cpuFreeAgency` and the draft. tests/faFrenzy.test.js.
- `offseason.js`: steps summary → progression (`progressPlayers`: age +1, growth/decline by age and hidden `pot`,
  retirements, contract `years`--) → resign (`expiring`, `resign`, `finishResigning` → free-agent pool) →
  freeagency (`signFreeAgent`, `cpuFreeAgency` by `needs`) → draft (`makeDraft`: 224 picks, worst record first,
  rookie class; `makePick`, `simToUserPick`, `finishDraft`) → cutdown (`cutDown` to 53 keeping position minimums)
  → `startNextSeason`.

### Traits (`data/traits.js`)
Original star abilities derived from ratings at eligible positions (`traitsOf(p)`, no save data; ~9% of players): Sure Hands,
Route Technician, Bruiser, Pocket Poise, Cannon, Edge Bender, Brick Wall, Lockdown, Ballhawk, Enforcer, Big Leg. Sim players
carry `traits` (entities.js); hooks use `has(p, id)` in passing.js (accuracy, pPlay, pInt, contest), tackling.js, blocking.js
(shed contest, rush moves), kicking.js. When the trait's own bonus decided the roll the sim emits `trait` → HUD ticker
"★ Sure Hands: K. Long". Shown on the roster player card and My Player (with what the rest need: a career goal).

Ability goals (Dec 2026, the owner's list, our own design; traits.js `GOALS` / `goalProgress`, Settings → Ability goals, default On,
`settings.abilityGoals`, always on online): in a game every star's trait starts off and comes on once he meets its goal from his own
game line (Sure Hands 2 catches, Route Technician 3 targets, Bruiser 6 touches, Pocket Poise 5 completions, Cannon 75 yds, Edge Bender a
sack or a tackle, Brick Wall 12 snaps, Lockdown / Ballhawk a pass defended or 3 tackles, Enforcer 3 tackles, Big Leg 2 kicks). The
session keeps `stars` and `goalsMet`, passes `cfg.traitOn` (PlaySim.place filters `sp.traits`), `checkGoals` after each play emits
`abilityOn` (ticker "★ X is ON" for your team). Hold RT at the line: `#abil` (hud `abilityPanel`, `.ab-*`) lists your stars on the field
with progress bars. New player stat `pd` (passes defended: a defender's deflection on an incompletion, or a pick; passing.js `deflect` →
`sim.stats.pdBy`). Off in practice / drills. Measured (8 CPU games): 55-100% of stars meet their goal, about a third of the way in.

### Career mode (`franchise/career.js`, `ui/career.js`)
Hands off the team (Dec 2026, the owner's call: "I should have no control over the team"): `franchise/manager.js` `managed(f)` = the team
the human runs = -1 in a career (`f.userTeam` still = the player's club: his games, news, the hub). Every CPU-only step uses it (weekly
depth charts, IR, elevations, in-season signings / releases, waivers, re-signing, free agency, the draft, cut-downs, CPU trades; no trade
offers come in). The club may trade or cut him after his rookie season (`protectedCareer`); `followCareer` (after every `advance` and
in the career offseason) moves `f.userTeam` to his new club, or signs him right away with the club that needs his position most if he
was released (news either way). The hub drops Roster / Depth Chart / Practice Squad / Contracts / Free Agents / Trade / Trade Block /
Offers / Waivers / Draft Scouting (tabs My Team / Around the League); the offseason is Season summary → Progression → "Continue: the front
office handles the rest" (`careerOffseason` in ui/offseason.js); in games the pause menu's Coaching is off and the coach makes the
injury-return and penalty calls (`session.lock`).
A franchise with `f.career = { rid, xp, points, spent, games[] }` (Franchise menu → New Career: name, position from
`CAREER_POSITIONS`, number, team). `createCareerPlayer` adds a 21-year-old flagged `p.career`, slotted into his position's depth chart by overall
(`slotCareer`; training moves him up past anyone he now out-rates — he earns the start) (never retired; the CPU may trade or cut him after his rookie season; re-signs himself; only age fades him, growth comes from points). Every game he
plays or sims gives `gameXP(line)` (`awardCareerGame` from `recordGame`), `XP_PER_POINT` = 100; My Player (hub) spends
points on `careerKeys(pos)` at `upgradeCost(v)`. In games `settings.lockPlayer = rid`: `session.calls(team)` — the human
calls plays only as QB (offense) / MLB (defense) and only while he is the first healthy man there on the depth chart
(`lockStarts`; Dec 2026 fix: a backup QB used to get the play call for snaps he watched), and the CPU snaps otherwise; `lockOn(sim)` sets `sim.lockId` (no B
switch, no control change on catches/turnovers) or, when he isn't on the field (kicks: unless he's the kicker/returner),
runs the snap CPU vs CPU (`session.watching`). Sim-ahead (Dec 2026, the owner's call): main.js `careerAhead()` (CPU calling, he's not on the
field) runs the session headless (`session.fast`, ~60 ms of ticks a frame, no 3D draw) behind `hud.skipCard` (ON THE SIDELINE, `.sk-*`) until
a snap he's in or the final whistle (a whole 5-minute-quarter game in ~8 s in the slow test browser). Camera: Settings → Career camera (`prefs.careerCam`,
default behind your player = rig mode `follow` for non-QBs; a defender's stick is flipped to match via `settings.playerCam`
→ `sim.camDir` in `lockOn`), or Broadcast (kept between him and the ball).

### Trick plays and QB controls
- Run styles (`run.style`): `read` (zone read: at the mesh the QB reads the backside end, `readKeep()` in offense.js; the
  human holds LT to keep), `speed_option` (QB keeps toward the edge with the back in `pitch_trail`; `PlaySim.pitchOption()`
  on LB or automatically when a defender closes / he reaches the edge), `jet` (play `motion: { slot, across, depth, speed }`:
  the session's snap starts the motion and snaps when he reaches the QB, `jetWait`), `draw`, `pitch`. QB carriers
  (`qb_keep`): a sneak only straight ahead from under center; otherwise a designed run after a short ride.
- The CPU only calls QB-run / option plays with a mobile QB (speed ≥ 76, `qbRun` in playcaller.js).
- Fakes (`special.json`, `fake: 'punt'|'fg'`, formations `punt_fake` / `fg_fake`): scrimmage plays the defense reads as a
  kick (`defenseForSpecial`); unassigned special-teams defenders rush up front / zone behind (`fakeKickAssign`). Hidden
  from the normal lists (`isScrimmagePlay`), offered in the 4th-down Special Teams tab; the CPU fakes ~3% on 4th & short.
  No tells (Dec 16, the owner): `sim.kickLook` (= isKick, or a fake before the snap) drives everything a kick shows at the line:
  a human runs the kick meter with the K / P controlled and the FG / punt aim (ring, arc, panel, camera, kick stances via `FAKE_LOOK` →
  `p.lookSlot`: the fake FG's holder kneels); the snap drops the meter and hands him the QB. `fakeLook` is on in every game, receiver
  icons stay hidden. tests/fakeKick.test.js.
- Pass rush (user DL/edge engaged with a blocker): `RUSH_MOVES` in blocking.js — A / RS↑ bull rush (strength; drives
  the blocker back, may shed), X swim, Y spin, RS↓ rip (pass rush / agility); odds from the rating contest, get-off
  bonus, double teams hurt; fail = lost ground and a longer cooldown. Holding the stick gives a little leverage.
  `npm run bot` userEdgeMoves vs userEdgeStick measures it (~16% vs ~7% sacks).
  Rush stamina (Dec 2026): every move (and the CPU's counterInside) costs energy (`rushSpend`: 0.006 for PRS 95+ up to 0.02 at
  PRS 50, added to the play's fatigue cost via `p.rushSpent`); below 0.75 energy moves land less often (`rushTired`, -0.1 at 0.5,
  -0.3 at 0). tests/rushStamina.test.js.
- Catch types (ball in the air to the user's receiver, `b.catchType`): Y aggressive (traffic ×0.55, no run after), X run after
  catch (traffic ×1.35, full speed after), B possession (+6% clean, feet in at the sideline). Defense: Y = go for the pick
  (`b.pickT`: big INT bonus, fewer swats). `npm run bot` smartTapAggressive / RAC / Possession.
- Defensive hot routes (Y at the line, on the controlled defender; `DEF_HOT` / `defHotRoute` in audibles.js): A blitz, X QB
  spy, Y hook zone (side by alignment), B deep middle, RB flat zone; the session rebuilds the play and keeps him controlled.
- Hard count (`session.hardCount()`, LT at the line, once per play, not vs a human defense): ~5% a CPU lineman jumps = a dead-ball
  offsides (`presnapFlag`: 5 yards, back to the play call; less vs high-awareness lines), otherwise nothing. It never snaps the ball
  (the owner, Dec 2026: only A starts the play; the old free play and your own lineman's flinch are gone).
- Taunting (UPDATE 5.4, human.js `taunt`): a human ball carrier 3+ yds past the line holding LT high-steps with the ball held
  out (players.js: ball arm out, other arm pointing back; `carryPoint` puts the ball in that hand), at 84% speed; the ball can
  come out: per second 5% in the clear + 2.2·(closeness)² with the nearest free defender inside 6 yds (~60%/s at 3 yds).
- Catch timing (Dec 15, the owner; Settings → Catch timing, `prefs.catchTiming`, default Off, never online): `cfg.catchTiming` makes the
  catch button's timing the skill (passing.js: pressed in the last 0.2 s before the ball arrives +0.10, 0.2-0.45 s +0.04, earlier -0.06;
  `catchTiming` event). Off: the old +0.04 for a press in the last 0.5 s.
  UB8 (the owner's reference clip): hud.js `#catchmeter` over the human's receiver from `CM_SPAN` 0.45 s before the ball arrives: yellow
  (0.45-0.2 = good) | green (< 0.2 = perfect) | red (a `CM_LATE` 0.07 s tail), a white needle sweeping to the arrival; a press fills the
  bar with its zone, it fades 0.6 s after the ball comes down; the air icon hides meanwhile. Film: scratchpad cmfilm.mjs (CPU game, sets
  `cfg.catchTiming` / `humanTeam` mid-flight and fakes the press).
- Move prompts (Dec 15, UB13, the owner's reference; Settings → Move prompts, `prefs.movePrompts`, default On): hud.js `movePrompt` puts
  `#moveprompt` over the human's ball carrier (not a QB behind the line, not while being tackled): the move that fits, picked every 0.7 s
  from the nearest free defender (HURDLE Y over a diver, STIFF ARM A inside 1.7 yd, SPIN B from the side, TRUCK RS ↑ for a big back or
  JUKE RS ←→ head-on, SPRINT RT with nobody inside 7 yd), and a small sprint bar under it (CH9 `sim._spr`: empties over 4 s, red when
  tired). UI only. Film: scratchpad mpfilm.mjs (CPU game, hands the carrier to a "human" mid-run).
- Goal-line dive (Dec 15, UB14, the owner: "X to dive"): inside 4 yds of the goal line any X (tap or hold) dives (human.js; a QB behind the
  line still slides) with `reachT` set, so the ball leads and stays stretched out as he lands (play.js reach + the plane check while
  falling); players.js shows the ball in his hand during it; the move prompt reads X DIVE there. tests/goalDive.test.js.
- Pocket feel (Y8, main.js `pocketRumble`): a human QB holding the ball behind the line gets a light pad pulse that grows as the nearest
  free rusher closes inside 2.5 yd.
- Passing: hold LB (high) / LT (low) while throwing (`b.place`: harder for defenders to play, -5% catch, no YAC);
  LS click = pump fake (coverage defenders may freeze ~0.4 s, less with awareness).

### Menus (look and navigation)
UPDATE 3.1 design (the user's slides; the "UPDATE 3.1" blocks at the end of style.css override the older Monochrome theme):
Oswald (`@fontsource/oswald`, `--fo`) for display type (wordmark, titles, tabs, buttons), Saira Condensed for body text; dark
navy gradients, filled panels with no outlines, the focused item white; team colors come back on team-specific screens
(`el()` sets CSS custom properties with `setProperty`, so `style: { '--tc': … }` works).
- Load-in (`Screens.title(padName, LEAGUE.logo)`): black, `brandMark()` = GRIDIRON [league logo] 27, PRESS ANY BUTTON (any key / pad button).
- Home (`Screens.mainMenu`, the user's reference in black / white): a thin icon rail (wordmark on top, Quick Play / Franchise /
  Edit League icons, Settings at the bottom), the focused mode's crumbs, big title and one line, its sub-modes as big cards
  (Play Now / Practice / Skills Drills / Scenarios; Create / Load; Rosters / Teams & League / Playbook / Saves; Settings /
  Controls) on the darkened stadium, black hint bar. Items can pin a direction with `el.navTo = { left: el }` (nav.js).
- Play call: a see-through band (field + huddle visible), `TEAM / SELECT A PLAY` rail, pill help bar; the situation is in the scorebug.
- Scorebug: GRIDIRON [league logo] 27; scores take over the middle (`hud.bugTake`: TOUCHDOWN / FIELD GOAL in the team's color, 5 s).
- Hold RT: names under your skill players + slanted down & distance / play-clock badge (`Hud.artOverlay`, `hud.artOn`).
- Replays: `Hud.wipe(c1, c2)` chevron-stripe bumper with the GRIDIRON card in and out of every replay.
- Franchise: New Franchise / Season start with `teamPickScreen` (ui/teamPick.js: logo grid + team card with OVR/OFF/DEF, five best
  players, `leagueRanks`, franchise info, roster tiers) then the settings. Hub = tabs (LB/RB: Gameday, Weekly Hub, Manage Roster,
  Front Office, League; `this._tab`, `boxMenu(label)` maps the old boxes to tabs) + News Center ticker; Gameday (`gamedayPanel`):
  week strip, both teams big with OVR/OFF/DEF, kickoff time / venue / weather, Play / Sim / Preview / Advance / Sim to Playoffs.
  Standings = team-colored division columns with seeds; League Leaders opens on an overview (six categories, top three with photos).
  Draft: clock panel (with the next four teams), the focused prospect's header with a scouting report (the position's top four
  `OVERALL_WEIGHTS` ratings as letter grades, `letterOf` in ui/offseason.js; unscouted = shifted by the scouting error and marked ?),
  the board (# / GRADE / NEED fit from `needs()`), the wall of picks so far, a pick strip (THE PICKS), your roster needs.
- UPDATE 3.2 (the user's reference screenshots, black / white): Edit League and Rosters are tile hubs (`rx-tile`: title top-left,
  big line icon bottom-right; `rosterHub` in rosterEditor.js: Manage Players, Create Player, Order Depth Chart, Trade Players,
  Spreadsheets). Manage Players (`rosterScreen`, ti -1 = all teams) is one sortable table (LT team, RT position: a tap steps to the next, holding opens
  that list (`.rx-poslist`, `.lt` under the team chip); LB/RB still step teams; ◀▶ column,
  X sort; rating columns = SPD STR AGI ACC AWR + the position's `OVERALL_WEIGHTS` keys) under the focused player's header
  (`playerHero`: team-colored photo panel, first name thin / last name bold, bio, traits); A = Actions panel (Edit / Trade /
  Release). Player card (`playerCard`) = header + LB/RB tabs Player Info / Ratings (attribute tiles with bars) / Appearance.
  Free Agents (Dec 2026, the owner's ask: the hub's 6th tile) = the same table over the league's pool (`BOOK.freeAgents`: league.csv
  [FREE_AGENTS], plus anyone released in the editor outside a franchise: main.js `onRosters` `onRelease`); LB/RB picks the team to sign to,
  A = `faActions` (Sign to the <team> / Sign to Another Team… / Set Overall / Remove from Free Agents); signing = `addPlayer` (fresh id on a
  clash), saved with the league like the rest of the book.
  Depth chart (`depthChartScreen`, Dec 16 redo from the owner's reference): the focused player's `playerHero` (with DT: STARTER / 2ND
  STRING...) over one table SLOT | PLAYER | POS | OVR | AGE | that slot's rating columns (| ENERGY in games): the slot's order numbered,
  then eligible players not on it as "--" rows. A picks up / puts down (or adds a "--" man), X removes, Y reorders the slot best first,
  LT/RT = slot (a tap steps, holding opens the slot list like Manage Players), LB/RB = team (`opts.teams`: League only, never the franchise), Menu = whole-chart panel (Rebuild Best First, Play the
  Backups, Worst First, Starters Back In). Old `.dx-*` CSS stays for the cut-down screen.
  Class prefixes rx- / rt- / rh- / pcd- / dx- (pc2- belongs to the play-call screen).
- UPDATE 3.3: settings-style screens (`setup-screen` / `gs-screen`: Practice, Settings, New Franchise...) get a right-hand
  description panel (`Screens.frame` → `nav.onFocus`, text from `OPTION_HELP` by row label or `el.dataset.desc`); list menus
  (`menu-screen`: Saves, My Plays, Spreadsheets) render as tile grids with spatial nav (nav.js detects `.menu-screen .menu-list`);
  every `stats-screen` table and non-hub `hub-screen` page shares the monochrome table look. Shared helpers in rosterEditor.js:
  `playerTable` (header card + table + hint bar), `actionsPanel`, `numberPicker` (new signings pick a jersey number unless
  `prefs.autoNumbers`). Practice squad (`practiceSquadScreen`) and cut-downs (`cutDownScreen` in franchiseMore.js) use them.
- Quick Play Team Select, pause, post-game etc. keep their layouts with the new type / panels. Team Select (UPDATE 5.7): holding ▲▼
  keeps scrolling teams (`dirOf` repeat: 380 ms, then every 110 ms); the same team may take both sides: main.js `mirrorTeam` gives
  the away side a copy with its own player ids (+1e6) and depth chart, and `fixClash` puts it in the other uniform.
Tiles use `Nav.set(items, { spatial: true })`: the stick moves to the nearest item in that direction by on-screen
rectangles (any layout). Original line-art icons (`ICONS` in screens.js). The design is our own; don't copy other games'
menus or trade dress.

### New player model in the game (Dec 3 2026, the default)
`tools/blender/build_player.py` builds the model (art/model, Blender via pip `bpy`); `tools/blender/export_game_body.py -- art/model
[--tris 20000]` writes it in the game's body format as `src/assets/human_b.json` (bind pose with limbs straight down, the 60 bones
folded into the 13, a region per vertex from the piece it came from, `part` left out so the shader uses the region as is, jersey /
pants-stripe / face coordinates in `body`, the lineman build in `bulk`, flat printed-number / name patches in `decals` (dropped onto the shirt along z: the shader's angle-based print bent the back number and name); then `node tools/lod-human-b.mjs` = the sideline LOD, 30%: frame cost ~2.88M triangles, same as the old body). players.js `loadHuman` loads it (the old buildhuman.mjs body, human.json, was removed Dec 14 2026 to save ~1 MB) and then hides the rigid cleats (its own are in the mesh), turns off
the undershirt layer / shell tuck (`m.userData.layer`) and the old body's hip / thigh take-in (`BODY_UNIFORMS.takeIn` = 0: it made
the new legs sticks).
Patches on the new body (Dec 2026): the export also writes the patch decals, kinds 3..7 (left / right chest `PATCH_Y` / `PATCH_X`, left /
right sleeve `sleeve_patch`: a grid dropped along x onto the outside of the short sleeve at `SLEEVE_Y`, collar under the V at `G27_VTIP`),
uv straight into the 6-cell patch atlas. Check: `PATCHES=1 node tools/shots/pose-live.mjs B stand:0:QB:chest stand:0:QB:sleeveL
stand:0:QB:sleeveR` (PATCHES=1 gives every team a left-chest / sleeve logo; close views chest / back2 / sleeveL / sleeveR). Helmet = the game's own (same CC0 helmet). Arm-motion check: `node tools/shots/arm-motion.mjs [secs]`
(`players.onPose` hook).

### Thicker arms (Dec 2026)
body.js `buildPos` (new body only): forearms ~20% and upper arms ~7% thicker around the arm's own axis (bind x = +-0.205, z = 0.033),
weighted by how much of the vertex's skin is on the arm bones. Check: `node tools/shots/pose-live.mjs A stand:0:X:arms` (view `arms`).

### Coordinator cut (Dec 2026, the owner's reference, our own design)
presentation.js `makeBench` puts a coordinator (`coach: true, coord: true`) beside each head coach (same polo, his own play sheet).
main.js: on every 5th play call (alternating the offense's OC and the defense's DC from `team.coaches`; never in hurried halves,
sped-up, practice or watched games) `renderer.coachShot(team, 2.8)` (`boardKind` 'coach': a tight field-side shot of him) and
`hud.coordCard(team, name, role)` (`#coordlt`, `.cr-*`: team-color band with logo and team name, the name on white, OFFENSIVE /
DEFENSIVE COORDINATOR on a dark strip; above the scorebug, over the play-call band when that's open). Both end when the play call does.
`PlayerRenderer` MAX is 114 (coordinators + 5 `staff: true` figures a team in polos, drawn like officials: cap, no pads).
During the cut the coordinator walks slowly reading his sheet (pose `readsheet`, both hands on it at the chest); head coaches cover
their mouth with it (`playsheet`: the sheet sits in the right hand, oriented by the head). Coaches come first in the bench list so
they get the full body (`nMain`), not the faceted LOD. Unpadded figures on the new body get narrower shoulders and painted hair
(body.js, `flg.z < 0.01`). Coach photos: coaches.csv `face` (or `photo`) column per row (file in public/local/faces/, link or data
URL) → `team.coaches.hc/oc/dc.face` → the head coach's / coordinator's 3D face (`coachShot(team, secs, 'oc'|'dc')` swaps the
coordinator's photo; `presentation.benchRev` + `faceRev` repaint the bench in renderer.drawSim).

### Necks and collars (redone Dec 24, the owner: "necks don't seem to exist")
The head sits higher and further back than in the bind pose (`NECK_UP` / `NECK_BACK`, players only). The neck is its own smooth instanced column (`P.neck`, from the
shoulders up into the helmet, wherever the head turns) and `P.traps` (`trapsGeometry`) fills the collar, which was hollow: grass showed through the shirt. body.js
discards the mesh's own neck and the undershirt's tight collar on padded players, and the head under the helmet is painted near black, so the vents show padding.
Jersey under the arm: `python3 tools/blender/smooth_armpit.py` (after export_game_body.py, before lod-human-b.mjs) slims and smooths it in real poses
(pit_poses.json, throws included); it used to look torn. It also spreads the sleeve's hold on the arm over the shoulder (cloth edges stretched past 2.5x at a full throw: 1,077 -> 75) and
moves the printed numbers and patches with the cloth. Then `tuck_flap.py` (before the LOD): the sleeve's loose lower rim follows the arm, not the chest (it was a spike of cloth from armpit to arm). `P.upper` = a plain arm inside each sleeve, which was hollow. The body mesh is drawn from both sides. Check: pose-live views neckS / neckB / neckF / neckH / neckL / pit / pit2.

### Grass / mud stains (Dec 2026)
body.js (fragment): patchy smears on the knees, thigh fronts, hip sides, jersey belly and sleeve backs (bind-pose masks x two-octave value
noise), `COL_LOOK.y` = how dirty (players.js: `dirt` from main.js by game time and weather x position: linemen / backs most, QB / K / P
least), `.z` = mud (rain / snow, `players.mud`) else grass. The old flat tint toward MUD is lighter now. Check:
`DIRT=1 [MUD=1] node tools/shots/pose-live.mjs D stand:0:LT:legs` (views legs / legsB).

### Suites and press box (Dec 2026, plan-f item 1)
stadium.js: a ring of glass suites on both long sides between the top row and the rim, and a press box (36 yds, glass over a home-color
band, `pressBandMat`) standing on the far (+z) rim at midfield. One canvas of window bays (mullions, ceiling light strip, a few people
per box) on `suiteMat` (basic): toned down by day, warm lit at night (`applyDim`).

### Stadium shadow (Dec 15, UB10, the owner's sunny reference clips)
stadium.js field shader (`uShade`, set by renderer.setConditions: clear day 0.8, dusk 1, overcast 0.15, night / dome 0): the far (+z)
stands shade the field past z ~9 (an edge with the aisles' notches) and the two inner light towers throw long streaks across it. It is
strong on purpose (`min(0.82, uShade)`): tone mapping squashed the old 18% band to nothing. Players in it darken too (body.js `uFieldShade`, same band on the world position `vAOP`; renderer passes `stadium.shade` each frame). Helmets stay lit.

### Busier sideline (Dec 15, UB12, the owner's reference clips)
presentation.js `makeBench`: 30 reserves a team (was 10): the 20 extra stand in a loose crowd along the front of the team area (x -24..24,
3-6 yds off the sideline, clear of the head coach); `PlayerRenderer` MAX 74 -> 114. They step back from a play coming at them (EH9), and a
runner who goes out of bounds into them knocks the men within 1.4 yd back (`bumpT` 0.9 s, `stagger` pose, pushed along his path, then they
drift back). Film: scratchpad side2.mjs (`renderer.benchShot(team, secs)`, bump forced by hand).

Dec 24: seated men with an even id study a tablet, standing reserves take a drink every half minute (pose `drink`); both props are the coaches' `sheet` part.

### Snow field tracks (Dec 2026, the owner's snow reference)
stadium.js: the snow layer's opacity follows `setSnowDepth(k)` (main.js: 0.35 → 1 over a snow game) and its `alphaMap` is a field-sized wear
canvas (`WEAR_PX` 8 per yd): renderer `wearSnow(sim)` stamps alternating footprints every 0.6 yd along each player's path plus a faint
wide path (`stadium.wearSnow(x, z, r, k)`), a patch where a body lands; cleared on `setConditions`. Grass shows through the trails.
The snow tile is soft drifts + grain (no dots).

### Snow on the players (Dec 2026)
body.js `uSnowCov` (`BODY_UNIFORMS.snow`, `players.setSnow`; main.js: 0.25 → 0.8 over a snow game): cloth facing up (shoulder pad tops,
a man lying down) fills in with soft white flakes (two-octave value noise in world space). Check: `SNOW=0.8 node tools/shots/pose-live.mjs W stand:0:MLB:neckH`.

### Elbow pads (Dec 2026, research plan step 2)
Players.js picks who wears one (`COL_GEAR` texel: color + on; linemen ~70%, backers / TEs / backs ~40%, WR / DBs ~25%, never QB / K / P;
usually the arm sleeve's color; `p.look.elbow` = 'none' or a color word overrides). body.js: a padded band at the bind-pose elbow
(`uElbowY` = hipH + shY - upper from the skeleton) on the arm (old body: part 1; new body: bare-arm / arm-sleeve regions at that
height), a little bulk out along the normal, ribs and darker bound edges. The jersey mesh holes and the fabric normal map were already in.

### Ball in the hands, catches, limp-limb fixes (animation pass 1)
- Animation clock: main.js `animTime` advances at the game's speed (slow motion, career 4x, a slow / paused replay) and is what `drawSim` gets, so crossfades, springs and the gait stay in step with the sim.
- `PlayerRenderer` keeps both hands (`hands[i][0|1]`), the cradle point of each arm (`cradle`, along the forearm, tucked to the chest) and the forearm rotation (`foreQ`). `carryPoint(sim, i, alpha, pos, quat)`: runners carry the ball in the ball arm's cradle (also while tackled / down), lying along the forearm; passers hold it in both hands at the chest, the throwing hand in the throw; catchers in both hands. renderer.js blends the ball's offset in the carrier's own frame (`_held`), so a catch tucks from the hands to the cradle and a handoff passes between players without lagging a runner.
- Catches: `reachForBall` is two-bone IK (hands to either side of the ball, bent elbows when it is inside arm's length); over the last 0.3 s of a pass the rendered ball eases into the hands of the nearest player reaching for it near the target (`_ballOff`, fades after a drop / tip).
- Gang tackles (render-only): a free defender within 1.7 yd of a runner who is going down joins the pile (`PlayerRenderer.gang[i]`: drawn as a `tackle` proxy, wrap side spread by index, stacked `lift` 0.12 on top of `pileLift`).
- Tackle styles (render-only, `PlayerRenderer.tackleStyle`, picked when the tackle starts and kept through the fall): `drag` (from behind: grabs the pads, sits back, falls on him), `shoulder` (fast head-on: shoulder leads, one arm wraps), `low` (at the legs, ~30% of the rest and half the gang tacklers), `form`. Interceptions: `pick` leaps with both arms locked overhead and a knee driven up, scaled by how high the ball was (`PICKH` from the ball's last air height): a low ball is scooped in front.
- Kicks: `kick` pose (players.js, right foot = legs[1]): the sim launches the ball at animT 0, so the pose starts at contact and whips into the follow-through (punts higher), opposite arm flung out; `kick` is held 0.7 s in anim.js and cuts the gait legs off fast (`pose.noGait` fades g.w at 25/s). `kickWindup` (render only) carries the last strides before launch: kickoff by distance to the tee, field goal to the holder, punter holds the ball out then draws the leg back.
- Falls: a tackled runner's legs buckle first (knees, a jolt at the hips), then he pitches onto knees and hip with the free arm reaching down and giving as he lands (no stiff plank); form tacklers drive with bent legs; diving tacklers / runners close their arms and bend their knees as they land; the limp springs' arm jolt is about half what it was (no ragdoll fling over the head).
- Sacks: a passer who goes down with the ball (qb_pass, not thrown; falling / down / getup) clutches it in both hands at the chest (`carryArm = 2`, off the springs). Contested balls: in the last 0.55 s every active player within 2.2 yd of the target reaches too (`reachForBall(..., mode)`: the intended receiver's teammates with both hands, defenders with the arm on the ball's side). The held ball follows the hands exactly unless its target jumps (> 0.12 yd), which is blended.
- Tackles (UPDATE 5.9, render only, the user's "a player just falls on another"): `PlayerRenderer.impactFor` reads each hit from
  motion (relative speed over the last tick, side of the hit, the tackler's `tackleStyle`), so replays get it too, into `IMP`. A defender
  closing inside 2.6 yd breaks down first (`brace`: hips down, arms open, eyes up). `HS(t)` holds the first 55 ms (impact freeze).
  Form tackles are two beats (drive with churning legs `stepL`/`churn`, then roll onto the pile; the tackler lands at animT 0.55);
  the runner's torso and head snap with the blow, a hard hit lifts him (`air`), side hits twist him, a low tackle trips him into a
  forward dive with the legs trailing; landing on the turf gives a second spring jolt (`limp`: falling / tackle → down). Hard
  tackles (power > 0.7) thump the camera (`rig.shake`). Test rig: a scratchpad script that pins two players' anims inside
  `renderer.drawSim` with `session.tick` stubbed out (speed 0 freezes the pose blends).
- Stiff-arm aim (Dec 2026, render only, `stiffArmAim` in players.js): the punching (free) arm finds the nearest opponent in front within
  1.9 yd and two-bone-IKs the hand onto his near shoulder pad (bent when he's inside arm's length). Check:
  `OPP=1.25,0.35,idle node tools/shots/pose-live.mjs T stiffarm:0.3:HB:over` (OPP = an opponent placed dx, dz from him).
- Hand fights (Dec 2026, render only): in an engaged block the defender throws a beat every ~1.2-1.7 s (`handBeat(d, time, sim)`:
  chop = an arm up and down hard across the blocker's arm, swipe = both hands slap his hands aside, longarm = one arm locked into
  his chest), deterministic from the animation clock; the blocker's arm on that side gets knocked down / he is stood up, then
  re-fits. Skipped while a real rush move (`moveVis`) shows.
- Jump balls (Dec 2026): a pass with a man from each side within 1.5 yd of where it comes down (`jump` in drawPlayer) sends both up
  (`reachForBall(..., contested)`): the receiver and the defender jump, highest as the ball arrives (`b.T - b.t`), scaled by how
  high it comes in (none for a ball at the chest). Replays show it too (the frames keep the flight). Checked by freezing a live pass and
  placing the ball and a defender by hand: high CPU jump balls are rare.
- Loose balls and skids (Dec 2026, render only, plan-f): `looseChase` (players.js) bends a man running at a fumble inside ~3.5 yds deep at
  the waist, eyes down, arms reaching low to scoop it; a diving tackler who lands at speed skids on along his line up to ~0.9 yd
  (`skid[i]`, eased back as he gets up). Gang tackles only take the sim's own players (between-play proxies used to stay drawn on the pile).
- `limp()`: tacklers keep their arms wrapped (no arm kick), the ball arm keeps its cradle, joint limits (elbows / knees bend one way, <= 2.6 rad), overshoot clamp 0.9.
- Tools: `tools/shots/anim-metrics.mjs [secs]` (ball-to-hand distances in a live CPU game; don't edit files while it runs: Vite reloads the page) and `tools/shots/filmstrip.mjs <event> [frames] [pre] [step]` (slow-motion replay frames around a catch / interception / tackle / sack). Measured: carry ball-to-hand median 0.32 -> 0.17 yd (the ball center sits along the forearm, ~0.15 from the hand by design).

### Uniform and end zone design (league book / uniforms.csv / stadiums.csv)
`src/data/design.js` is the one vocabulary (pure data): `FONTS` (20 bundled OFL fonts, ids like `bebas_neue`; `render/fonts.js` imports the matching @fontsource CSS, `ensureFonts()` loads them), patch shapes / `parsePatch` / `resolvePatches`, `ENDZONE_STYLES`, and `guideLines()`, the text written into the `[README]` section at the top of every exported league book (allowed values, formats, examples, and instructions for an AI model that is asked to design uniforms or end zones). Lines starting with `#` are comments in any CSV / book section.
- **[UNIFORMS]** extra columns: `number_font`, `name_font`, `patch_font`, `captain_patch`, `left_chest`, `right_chest`, `left_sleeve`, `right_sleeve`, `collar` (left / right are the WEARER's; `collar` = right under the V-neck, default the league logo on every team). A patch cell is an IMAGE LINK (web URL or a file in public/local/logos/, loaded by `attachLogos` into a hidden `_img`), `team_logo`, `league_logo`, `shape:text:bg:fg:border`, or `none`. Saved on `team.uniforms[kind]` as `numberFont / nameFont / patchFont / captainPatch / patches{slot}`.
- **Captains**: roster column `captain` (Y), `src/data/captains.js` (`assignCaptains`: QB, best defender, best other offensive player when a team names none; `captain` on sim entities). Only captains show the badge (the uniform's `captain_patch`; default a rounded patch with a C in the uniform colors), on the wearer's right chest in place of that patch.
- **Rendering**: `tools/buildhuman.mjs` builds patch decals (kinds 3..7) next to the number decals (front number lowered under the shield); `PlayerRenderer` paints a per-team patch atlas (6 cells: 5 slots + captain) and two number atlases (one font per team, `COL_NUMCOL.w` = 0 official / 1-2 team / +2 captain); the field's end zones read `team.stadium` (`endzone` style, `endzone_color(2)`, `endzone_text_color`, `endzone_outline_color`, `endzone_font`, `endzone_text_left/right`, `endzone_logo_left/right`, `yard_font`).

### Torso / pants pass (UPDATE 4.0)
V-taper: tools/buildhuman.mjs athletic base takes the jersey's sides in and flattens belly / lower back from the chest to the
belt (`tap`); the jersey cloth is thinner below the chest; body.js `buildPos` takes hips / seat in from the lower ribs down
(`lower` 1.34 -> 1.12, x 0.45, back 0.45, front 0.16) and the shell is snug at the hem (looseness there made a skirt).
Chest plate fair (buildhuman): each 2 cm slab's padded front is pulled onto one convex curve (no pec lumps in the middle).
Padded pants: the glute cleft is filled to the cheeks' depth (`seatBack`) and the seat is Taubin-smoothed; pants get a
softer down-facing occlusion (0.74). Thigh pad = a ~9 in plate on the front of the thigh, knee pad = a rounded cap (buildhuman clothing block), with soft creases at their edges in the pants fold shading (body.js `edge`). Measure with the close-up rig in the scratchpad (front / 3-4 / side / back).
Speckle fixes: the body under the shell is tucked 1.3 cm inside it (`uShell = -1` on the plain body and its shadow pass,
jersey / sleeve vertices); the fold shading reads the jersey angle per pixel from the bind normal (no interpolation across
the wrap under the left arm); the fold normal's derivatives are clamped (gFold jumps between arm and torso triangles, and
its 2x2-block derivative was black / white speckle); triangles across the fabric uv wrap (back centre) skip the knit map;
buildhuman smooths the shoulder cap / upper arm junction of the final padded shape (the cap folded over the deltoid).
Lighting normals come from the dressed shape (base + pads x 1.3, `buildHumanGeometry`), not the bare body: its pecs / abs
used to show through a smooth jersey; arms hang at `out` 0.24 (clear of the pads); the belly comes in over a long ramp
(`tf`, 1.5 -> 1.1 yd). Jersey / sleeve fold shading is now only the tuck wrinkles near the belt (gated by bind height): the
procedural drape / underarm / sleeve folds and the baked `jersey_fold.png` term jumped between arm and torso triangles and
left streaks on the shoulders (the pants' pad creases and hip / knee bunching stay).

### Freezes (UPDATE 5.5)
Face fitting (MediaPipe on the main thread) runs from a queue in ui/faces.js, one photo at a time and only while
`setFitGate` (main.js) allows it: never during a live snap or a replay; its localStorage cache is written in one batch
3 s later. UPDATE 5.8 (lag / crashes with a league full of photos): the Face Landmarker runs in a worker
(`render/faceFitWorker.js`: evaluates the wasm glue itself since module workers can't `importScripts`; falls back to the main
thread if the worker fails), only a <= 512 px copy of a photo waits for the fitter (full 1000+ px photos were ~4 MB each in the
queue), the photo cache is capped (`CACHE_MAX` 360, least recently used dropped) and the fit store keeps 4000 photos (was 400:
leagues refit every session). Measured with no photos: GPU geometries / textures and the JS heap stay flat over 5 games. `GameRenderer.adapt()` never steps the pixel ratio back up to one that was already too slow (`tooSlow`) and waits
20 s between raises: it used to bounce every 1.5 s, and each change reallocates the HDR / bloom targets.

### Photo faces fitted to the head (MediaPipe)
A player photo used to be a square crop painted on the face (eyes lined up by luck). Now, when the 3D renderer asks for a photo
(`faceImage(p, onLoad, { fit: true })` in ui/faces.js; menus never trigger it), the full photo is shrunk to <= 512 px and
`render/faceFit.js` runs Google MediaPipe's Face Landmarker (`@mediapipe/tasks-vision`, Apache-2.0; model
`src/assets/face_landmarker.task`, wasm from node_modules via `?url`; loaded lazily, CPU) to get 17 key points (`KEYS`: forehead,
brows, eye corners, face edges, nose tip, mouth corners, jaw, chin), cached per photo (hashed source, memory + localStorage
`g27.faceFit`). `render/faceWarp.js` `warpFace` draws the photo piece by piece (`TRIS`, a fixed triangulation; per-triangle affine
maps) so each point lands on our head's face layout (the painted face's spots: eyes 0.31 / 0.69 across at 0.585 up, nose 0.375,
mouth 0.215, chin 0), over a whole-photo eyes + chin fit for the border. The result (`canvas.warped`) replaces the crop and the
renderer draws it straight into the face atlas (players.js `paintFace`, 128 px cells in a 1024 canvas). No face found = the crop
stays. The offline single file skips it (`import.meta.env.MODE === 'offline'`: the ~13 MB model + wasm aren't inlined).

### Eye black (Dec 2026)
`COL_LOOK` (players.js): about a third of the players (45% at WR / HB / TE / DBs, 25% elsewhere, never K / P; `p.look.eyeBlack`
overrides) get a matte smear under each eye, drawn in the body shader on the photo face or the painted one (both put the eyes at
0.31 / 0.69, 0.585). Sweat was already in: `setSweat` (main.js, by game time and rain) makes skin glossier.

### Glove details (Dec 2026)
`COL_GLOVE` (players.js): skill players' gloves get a palm patch ~80% of the time (the team color that contrasts with the glove,
else gray), about half the linemen get two white tape wraps per finger. body.js (region 7, below the bind wrist `uRegY.z`): the palm
side is the one facing the body's middle in the bind pose (bind normal x against `vBindX`), fingers start ~0.12 yd below the wrist.
Check: `node tools/shots/pose-live.mjs G stand:0:LT:hands stand:0:X:hands` (pose-live views `face` / `hands`).

### Faces and officials' caps
The face frame for photos / the painted face is measured on the mesh (buildhuman `FACE`: chin at v = 0, the nose tip at
~0.37, ~0.25 yd tall); it used to sit 0.1 yd too high, which put the painted eyes on the forehead. Officials and coaches
wear a real ball cap (`parts.capC` crown + `parts.capB` curved brim, fit in `CAP` on the skull frame `hg`; the referee's
is white with a black brim); body.js tucks the top of an unpadded body's skull in a little (`fl.z == 0`) so it never pokes
through. Visors are glossy polycarbonate (opacity 0.4, `VISOR_COLORS` clear = cool grey).

### Layered jersey (shell over the body)
The jersey is its own layer: `parts.shell` draws the torso / upper-arm triangles again (`human.json` `shellIndex`, `buildHumanShellGeometry`) with `uShell` pushing every vertex out along its normal by the cloth thickness (`buildPos` in body.js: ~1 cm, looser toward the hem and at the sleeve ends), double-sided (the inside is darker) and cut per pixel to the real jersey / sleeve zones; the plain body (`under: true`) paints those zones as a dark undershirt layer, so the arm shows inside the sleeve and the hem and cuffs have depth. The printed numbers / patches (`decalMaterial(env, 1.25)`) ride on the shell's surface. Sideline LOD bodies skip the shell.

### Proportions (measured against the reference jersey / pants)
Slim build, sole to head: shoulder width ~0.64 yd, chest depth ~0.30 and hip / thigh width ~0.40 on the CC BY reference; ours were 0.72 / 0.45 / 0.48, so cap width (0.055), plate depth (0.035) in tools/buildhuman.mjs and the hip take-in (0.3) in render/body.js `buildPos` were tightened.

### Frame rate (Dec 2026, the owner's 40-45 fps)
- Dec 24: 4.12M -> 3.39M triangles a frame at the line: the crowd is 14 slices of the bowl culled one by one (`crowdParts`; a fan's own number is `aId`, not gl_InstanceID), sideline
  men's chin straps draw only near a sideline (`players.benchNear`) and their helmets cast no shadow.
- Shadows: the field players cast their shadow from the light body (players.js `shadowBody`: its own geometry over the LOD body's
  buffers, an empty draw range except inside the shadow pass via `onBeforeShadow`; three.js tests layers against the MAIN camera in the
  shadow pass, so a layer trick doesn't work). The full body and the jersey shell no longer cast. 3.24M -> 2.73M triangles a frame.
- Depth of field is off (`setQuality`): ~21 texture reads a pixel over the stands.
- Quality ladder (`GameRenderer.adapt` / `shedStep`): while the median frame is over 18.5 ms, one step per check, never back up in a
  session: 4096 -> 2048 shadow map, the pixel-ratio steps, bloom off, MSAA 4 -> 2.
  Dec 14 2026 (the owner at ~30 fps): then MSAA off, then no post chain (`noPost`: the 'low' direct render), then pixel ratio 0.875 / 0.75.
  Sideline figures (refs past the 7 officials) standing still are re-posed every 3rd frame (players.js `_refAt`), arms skip the floor fix
  when the shoulders are higher than the arm is long: pose JS ~4.2 -> ~3 ms a frame in the container (Dec 11 build: 2.5).
  `node tools/shots/profile.mjs [url]` = a JS profile (self + inclusive) of a live CPU game with the GPU draw stubbed out.

### Sideline LOD
`human.json` carries `lodIndex` (~4.2k tris, same vertices, `tools/buildhuman.mjs`). Instances after the 22 players + 7 officials (the bench and coaches) are drawn by `parts.bodyLod`, a second body mesh whose material reads the bone texture from row `rowOff` (shader uniform `uRowOff`); printed numbers are skipped for them. Measured: 2.6M triangles per frame in a live play (was 3.4M).

### Punt camera (Dec 16, the owner: the punter wasn't in the shot)
main.js `puntLook`: at the line (real or fake punt) and until a real punt is away, the `kickcam` shot sits 12 yds behind the PUNTER
(`kc.px`, 7 up) instead of behind the ball; a fake goes back to the broadcast view at the snap.

### Carry and pass camera (Dec 2026, the owner's reference clips gameplay1-8)
main.js `carrySim`: once a scrimmage carrier who isn't the passer is 0.5+ yd past the line, the broadcast camera's phase is `carry`
(camera.js): it eases (~0.8 s, `_carryK`) from the live framing down to 7.8 back / 3.7 up / 48 deg behind him, nearly straight
downfield (`rig.yaw` capped at `YAW_MAX` 0.12 rad: Dec 15, the owner: the camera zooms but never swings; it used to swing 0.62);
after the whistle (`settle`) it holds on the pile and pushes in. Passes: `focus.air` { k = flight progress, ang = QB to target angle } turns
the broadcast shot a touch toward the target (YAW_MAX 0.12 rad) and brings it down / in over the last half of the flight. UB9 (Dec 15): a short ball
to the sideline (`focus.air.side`: target |z| > 17, not deep) starts coming down at 25% of the flight, ends lower and closer (back -5.4,
height -3.1) and slides across to line up behind the receiver (camera z 85% -> 98% of the ball's); still no swing past YAW_MAX. The breakaway chase still
takes over in the open field. Film: a scratchpad script screenshotting a speed-1 CPU game.

### Physics falls (Dec 22 2026, render only: `render/ragdoll.js`)
The owner pointed at another browser football game (Three.js + Rapier, falls are physics ragdolls). Ours now does the same idea,
our own build: `@dimforge/rapier3d-compat` (Apache-2.0, a lazy ~1.7 MB gzip chunk loaded after start; until it's in, falls use the
springs below). A player whose anim enters `LIMP_ANIMS` becomes 13 rigid bodies (one per bone: boxes, capsules, a ball head;
hinges with limits at elbows / knees / ankles, ball joints elsewhere; parts never hit each other, only the turf), spawned on his
animated pose with its velocity plus a push away from the hitter (`IMP`: 0.8-4 yd/s by power; a `low` tackle pushes the legs).
`Ragdolls.drive` steers every body toward the animated pose's orientation and the hips toward its spot (velocity drive): loose
at the hit (runner gain 2.5 -> 13.5 over 0.2-1.2 s, tacklers stiffer), so the hit, gravity and the turf take over and he settles
into the authored down pose; on getup it blends back over `OUT_T` 0.35 s. `PlayerRenderer.ragPass` (end of drawPlayer) reads the
animated bones back out of the bone rows, writes the doll's, and moves the parts riding on them (helmet group, cleats, towel, hands /
cradle / foreQ for the ball) by the doll-minus-animation delta. Max 10 dolls; a replay seek or a gap in frames restarts from the pose.
The sim, replays' data and every gameplay number are unchanged. Film: a scratchpad script watching a speed-1 CPU game for
`renderer.players.rag.count > 0` (12 tackles, up to 6 dolls at once, no errors).
Ideas from that devlog still not done: which foot is planted decides if a back drives through, the ball spotted where a knee / elbow
first touches (forward progress covers most of it).
Contact physics in the sim (Dec 22, our own rules after reading that game's devlog; tackling.js / tackleStyle.js): every wrap has a
`grip` 0..1 (sure tackler squared up = both arms; from the side / behind or arriving fast = one arm). A runner may juke (as well as spin)
inside a wrap; a juke pulls loose a weak grip ((1 - grip)·0.45 - 0.05 + agility edge), CPU runners try a cut when the grip is weak
(`brokenTackle` with `slip`). A free teammate within 1.4 yd behind a wrapped runner pushes the pile (`wrapPush`: +0.9 yd/s, +0.25 s, his
pose `shove`). Set base: a hit stick thrown running straight (velocity along facing) +0.04, a lunge across -0.06; a square big hit from a
set base drives the runner back 1.4-3.4 yd/s (forward progress keeps the spot) and can be a `lift` (12% of set, square, hard, unhelped
hits; ragdoll gets an upward push). Sim 2000: ~400 wraps, ~100 pushes, ~75 lifts (was 27), ypc / broken tackles within noise.
tests/tacklemix.test.js checks pushes and lifts happen.
Fumbles (Dec 22): a man reaching a loose ball with no opponent up within 2.2 yd scoops it and runs (play.js `updateLooseBall`, +0.2 to
the pickup roll); in a crowd he falls on it (down right there). Before, a free man smothered it ~60% of the time (`scoopT` was never set).
80 fumbles: 35 smothered / 45 returned, 13.3 yd a return (was 44 / 47, 10.5).
Hitter celebration (Dec 22, presentation.js): after a big hit that ends the play (no TD / turnover) the hitter gets the post-whistle
moment (`HIT_STYLES`: flex / helmet / sack dance; `this.hitBy` from the bigHit event).
Ball after a catch in replays (Dec 22, renderer.js `_held`): the hands-to-cradle blend restarts when replay time jumps back (a seek), so a
rewound catch no longer shows the ball a yard off his side. Live: ball to hand ~0.18 yd running, 0.2-0.36 at the catch.
Speed check (Dec 22, no change needed): 6,000 plays, 1,299 tackles of 92+ SPD carriers; only 4 were an 8+ SPD slower man catching him
from 3+ yd behind, all after a trip / spin / stumble slowed the carrier.

### Limp limbs (render-only ragdoll stand-in)
`PlayerRenderer.limp()` (players.js) runs damped springs on head, arms and legs while `anim` is falling / tackle / tackle_dive / down (`LIMP_ANIMS`): a kick on impact scaled by speed, ~30% overshoot, settling on the ground, faded in / out so other animations are untouched. Rapier was approved for a full ragdoll but is not needed for this; the sim never sees any of it.

### Baked folds
`tools/bakefolds.mjs` unrolls the CC BY reference shirt around the torso into `src/assets/jersey_fold.png` (x = our jersey angle, y = height waist..collar, 128 = flat); it was dropped from the game (Dec 14 2026: weight 0 since it seamed against the arm triangles; the png is gone).

### Fabric
`render/body.js` `fabricNormal()` loads `src/assets/fabric_normal.jpg` (ambientCG Fabric030, CC0) as the body's tiling normal map (repeat 0.6 of the geometry uv, normalScale 0.6); a flat normal stands in until it loads.

### Hands
`tools/buildhuman.mjs` locks the gloves-region vertices (fingers, thumbs) so the simplifier cannot melt them (`simplifyWithAttributes` with a vertex lock, `useExperimentalFeatures`): ~1.9k hand triangles per player (hands first cut to `HAND_RATIO` 0.6, then locked) on top of the half-cut body (~14k tris per player; the whole frame measured ~3.3M triangles incl. the shadow pass with 16.6k bodies, so keep an eye on it). `curlFingers` bends each phalanx about its joint in the base pose (relaxed curl, `CURL` radians); finger bones are not added (one rigid hand).

### Cleats
Left / right fix (tools/buildhuman.mjs `classify`): MakeHuman's ".L" limbs sit at +x, where OUR R bones are; they used to be folded by name, so
every visible limb was driven by the opposite side's bones (the skinned mesh still looked right, but the rigid cleats and the carried ball,
which ride on the real bones, sat on the other leg / arm). Now folded by position. The shoe region is weighted 100% to its foot bone, and the
ankle is clamped to a real range (players.js: foot vs shin -0.9..0.5 rad). Measured (CPU-skinned sock-bottom vertices to their own cleat):
median 0.96 -> 0.09 yd.
`src/assets/cleat.json` (tools/buildcleat.mjs, from the CC BY Sketchfab model) is a rigid shoe in foot-bone space (toe +z, sole at y = -0.079, `parts.shoe` right / `parts.shoeL` mirrored geometry); it covers the slightly smaller MakeHuman foot, colored by the team cleat color.

### Fonts
Jersey numbers and name plates (number atlas + name canvas in `render/players.js`, and the SVG jersey cards in `ui/screens.js`: featured player, uniform preview) use Oswald 700 / 600 (narrower block digits that fit the jersey, still very readable); everything else below is Saira Condensed.
Saira Condensed everywhere (the user's pick): menus, HUD, scorebug and canvas text (field numbers, end zones, jerseys,
logos, video boards, play diagrams). Bundled with `@fontsource/saira-condensed` (imported at the top of main.js; OFL,
offline); main.js waits for `document.fonts.load` before the renderer paints its canvases. CSS roles `--fd` / `--fc` /
`--fb` at the top of style.css. The post-play stat card sits top-left (clear of the scorebug).

### League identity (`data/leagueInfo.js`)
`LEAGUE = { name, championship, logo }` plus the two conference names (written into `CONFERENCES` in place, so every
screen picks them up; the last `PLAYOFF_ROUND_NAMES` entry follows `championship`). Saved in the league file (`info`,
applied by `deserializeLeague` → `setLeagueInfo`). Edited in League → Teams & Logos → "League & Conferences" card
(`leagueEditor` in teamEditor.js, shares `rowKit` with the team editor; logo builder or uploaded image; conference logo uploads `LEAGUE.confLogos[i] = { dataUrl }`, saved in `info`, shown in the end zones instead of the initials badge). The field
(`makeFieldCanvas(home, away, { championship })`) paints the league logo at both 25-yard lines and, in the
championship game (`renderer.setTeams(..., { championship })` from startGame), at midfield.

### Broadcast touches (UPDATE 5.0)
The line to gain turns red on 4th down, the line of scrimmage stays blue (lines.js); the slanted down & distance / play clock tag sits on the turf beside the
ball before every scrimmage snap (hud `artOverlay(..., names)`: RT still adds the names; never on kicks or fakes); scores get the
scoring bottom-third (`hud.tdGraphic`, see Scorebug); catch type / going for the pick confirm with a top-right pill
(`hud.pill`); lining up a field goal shows an "ABR 42 YARD FG" chip (`#kickchip`) under a FIELD GOAL panel (kicker, wind mph with an arrow as the kicker sees it: up = toward the posts); defensive play art labels each zone
(`playArt` zone `label` → `hud.zoneLabels`); the franchise gameday lights the better OVR/OFF/DEF badge green with the team's
letters huge behind its logo; your draft picks get a grade (`d.lastGrade` in offseason.js `makePick`, `.dr-grade`).
Broadcast packages (main.js `broadcastPackage`, `hud.pkg`): franchise time slots (Thursday / Sunday / Monday night, holidays, opener,
international), other night / prime games and the championship get their own scorebug layout (hud.js `primeBug`, from the user's
reference pictures, sized in vw for a 1280-wide screen so they match the references' share of the screen: `box` ~590x59 = framed
team panels + framed center, `slim` = full-width 41 px bar with a neon slot mark, team bands, slanted hatched score panels and a
possession wedge, `shield` ~500x60 = team-color logo ends, scores either side of a metal shield, situation strip, passer tab at the
left; type is only Oswald (big numbers / letters) and Saira Condensed; our own marks TNG / SNG / MNG (`pk.mark`); CSS `.bx-*` /
`.sl-*` / `.sh-*`, accent `--pk`). The franchise league ticker (`#scoreticker`) is always the bottom 28 px; `.with-ticker` lifts
the scorebug and the play-by-play strip above it and a shield badge over the intro lower third (`.in-shield`).
Footwork accents (render only, players.js `footwork` / `footworkPost`, slice 6): DB hip flip and break-on-ball drive out of a
backpedal, plant on hard cuts, crossover out of a shuffle; `renderer.players.fwCount` counts them. Render twist turns the
opposite way to sim angles (headYaw follows sim angles). Pause →
Play History (`match.playLog`, `Screens.playHistory`): every play newest first, scores / turnovers / flags marked.

### Scorebug
Stat strips (UPDATE 5.6 / 5.7, the user's Scorebugs slides and notes): hud.js `bugStrips(m, state, post)` shows the post-play
stat lines (what the old top-left card showed; `statCard()` now just stores `hud.postLines` for ~6.5 s) as thin team-color
strips on top of every scorebug layout, every line at once: each team's lines stack upward over its own end of the bug
(`.bug-anchor` / `.bug-stack` / `.bug-pass`, `.right` for the home end), so the two sides mirror each other. Nothing between
plays otherwise (a passer line only after a pass), never during a live play; Settings → stat card off hides them.
Short notes (`hud.note(text, team)`, main.js `bugNote(e)`): adjustments at the line (AUDIBLE, OFFENSE FLIPPED, HOT ROUTE,
SLIDE LEFT, SHOWING BLITZ, MOTION, HARD COUNT, NO HUDDLE, ICING THE KICKER; 2-player: only OFFENSE / DEFENSE ADJUSTS) take the
down & distance cell for ~2.6 s in the team's color (prime layouts too, `.pk-note`).
Scoring bottom-third (Dec 2026, the user's reference IMG_3762.jpg, our own design; `hud.tdGraphic(team, player, word)` / `#tdgfx`,
CSS `.tg-*`): every touchdown (either team), PICK SIX and SAFETY (the tackler; no player = the team name and logo): the scorer's photo
or drawn portrait over angled team-color panels on the left, a dark name tag with running chevrons, a huge chrome grooved word with a
dark outline and a light sweep along its bottom; slides in, holds ~3.2 s, wipes out (4.25 s). `placeTd()` measures the scorebug's top
(any layout, with or without the league ticker) into `--bug`; stat strips, the milestone bar and scorebug notes hide while it's up
(`hud.tdUp`). Check: `node tools/shots/td-graphic.mjs <dir>` (every layout x ticker at 1280x720 / 1920x1080, fails on overlap),
`tools/shots/td-film.mjs` (slow frames of the in / out).
Overlaps (UPDATE 6.0): the FG chip / panel (`#kickchip`) rides above every scorebug layout and the league ticker, and the stat strips
hide while it's up; checked by forcing every overlay on and measuring box overlaps for standard / night / sun / mon / thu / title,
with and without the ticker, at 1280x720 and 1920x1080 (all clear). Milestone watch (`milestone(m)` / `#milestone` in hud.js): at the line on every fourth play (6 s, no kicks / practice) a bar over the
scorebug shows a player closing in on 300 passing / 100 rushing or receiving yards, 3 TDs or 2 sacks, with a progress fill.
`Hud.renderBug()`: a full-width bar along the bottom (layout from the user's design): GRIDIRON 27 | away logo panel |
`(rec) AWY [timeout bars] • score × score • HOM (rec)` (dot = possession) | home logo panel | quarter, clock and a boxed
play clock | down & distance, which turns into a yellow FLAG while a foul is on the field. Records come from
`session.records` (franchise games, else 0-0).

### Controls screen (UPDATE 5.4)
`Screens.controls({ onBack }, tab)`: every control by situation (LB/RB tabs: offense at the line, passing, ball in the air,
ball carrier, defense at the line, defense live, kicking & returns, game & menus), one row per control with the pad input and
the keyboard key(s) read from the live key map (`keysFor`), so Button Mapping changes show up; CSS `.ct-*`. The hexagon
under the controlled player follows where the body is drawn (`PlayerRenderer.drawnAt`, a tackler wrapped onto the pile is
drawn off his sim spot). Its look (the user's reference): a thin solid teal hexagon inside a broken bright-green one with a dark
edge, points to the sides (canvas texture, `hexTex` in the PlayerRenderer constructor; player 2 orange).

### Settings
Easier to read (Dec 24): Text size, High contrast (`ui/readable.js` rewrites the style sheet's own rules: small type x1.2, faded text solid) and Camera shake (`rig.shakeK`).
Settings (prefs in localStorage `g27.settings`, `DEFAULT_PREFS` in `ui/screens.js`): Camera distance (`camZoom` 0.8-1.3, multiplies the package zoom), camera (standard / wide /
tight / high — `CameraRig.zoom` and the `sky` mode), name tags, post-play stat card, auto replay of big plays
(touchdowns, interceptions, big hits, onside recoveries; not in practice).

Gameplay sliders (Settings → Gameplay sliders, `prefs.sliders`, `SLIDER_KEYS`/`defaultSliders()` in `ui/screens.js`):
`{ user: {...}, cpu: {...}, penalties, fatigue }`, 0–100 with 50 = default. The session hands each `PlaySim` per-team
sets (`slidersFor(team)`: user set for human teams); `sim.sl(team, key)` maps a slider to -1..1. Effects: QB accuracy
(throw scatter), pass/run blocking and pass rush/run defense (block shed rate), WR catching, interceptions, pass
coverage (reaction delay), tackling, fumbles, FG/punt/kickoff power and accuracy; penalties scale the foul rate,
fatigue scales energy costs.

### Weather and time of day (`game/weather.js`, `render/weather.js`)
Conditions `{ type: 'clear'|'rain'|'snow', wind: {x, z} yd/s (world frame), time: 'day'|'dusk'|'night' }` from
`makeConditions(rng, weather, time, late)` (Play Now: Weather / Time of day / Game day options; Game day (UPDATE 5.3, `GAME_DAYS` in
screens.js: Sunday, Sunday / Monday / Thursday Night, Saturday, Season Opener, Thanksgiving, Christmas, International) sets the
broadcast package via `opts.gameDay.slot`, the holiday effects and, with Time of day on Random, that day's usual kickoff time; franchise: `gameConditions(f, g)`,
snow only late in the season). The session passes them to each `PlaySim` (`cfg.weather`): `WEATHER_MODS` take points off
ratings in `R()` (rain: catching, carrying, accuracy; snow: footing, kick power), wind accelerates kicked balls in
flight (`WIND_PUSH`, landing prediction included) and adds drift + scatter to deep passes. `GameRenderer.setConditions()`
sets lights, fog, sky gradient (stadium `sky` uniforms), light-tower lamps, the snow layer on the field and
`Precipitation` (rain streaks / snow points, one draw call each, animated in the vertex shader around the camera).
The kick hint shows the wind (arrow from the camera's view). `npm run games -- --weather rain` measures the effect.

### Website (GitHub Pages)
`npm run build:web` (vite mode `web`: relative base, no `public/` copied, `dist-web/`) builds the public site;
`.github/workflows/pages.yml` runs it on every push to main and deploys to `https://<owner>.github.io/gridiron27/` (one-time:
repo Settings → Pages → Source "GitHub Actions"). Built from the repo only, so git-ignored personal files never ship; the
local-league reads (`localLeague.js`, franchise free agents / schedule CSVs) are skipped in that mode (`NO_LOCAL`). First
game in a browser: a small quick-start card (`Hud.quickstart`, localStorage `g27.seenHelp`) for the first three snaps.

`npm run build:itch` (tools/itch.mjs) = the same web build zipped for itch.io (index.html at the root, checks itch's 1000-file /
500 MB limits) → `release/gridiron27-itch.zip`; upload as Kind of project: HTML, "played in the browser".

### Offline single file
`npm run build:offline` (vite mode `offline`, `vite-plugin-singlefile`, then `tools/offline.mjs` renames it) inlines all JS,
CSS, fonts and assets into `dist-offline/Gridiron27.html` (git-ignored, ~6.3 MB: it had grown to 11.9 MB; vite.config.js
`halfEnvMaps` swaps in half-size stadium light maps (`src/assets/env/*_512.hdr`, made by `python3 tools/halfhdr.py src/assets/env/*_1k.hdr`)
and drops @fontsource's .woff fallbacks, so each font is inlined once as woff2). It never copies `public/` and skips the
`public/local/` spreadsheet fetches on `file:` (`localLeague.js`): a file opened from disk is its own browser origin, so
bring a league over with League → Saves & Files → export / import `.g27.json`.

### Presentation (Phase 6, render-only: `render/presentation.js`, `render/players.js`)
- Players: capsule limbs, lathe torso, PBR materials with a `RoomEnvironment` env map (players only), facemask, shoulder
  caps, numbers on chest/back/shoulders. Poses crossfade (`blend()`: 0.12 s for fast anims, 0.22 s otherwise); falls keep
  their direction (`FALL`). Catch / pick / huddle / clap poses and officials' signals (`sig_*`).
- `Presentation.frame(session, sim, dt)` returns `{ display, refs, ballAt }` proxies the renderer draws instead of the sim:
  between plays the teams get up, jog to huddles (`HUDDLE_DELAY`), break with a clap and run to the formation during
  the session's line-up window (`LINEUP_T` 2.0 s in session.js: a human can't snap before it ends). Dec 3: a TV huddle
  (`huddleSpot`: the QB / the defense's signal caller out front, poses `callplay` / `callsignal`, two curved rows: `huddle` hands on
  knees in front, `huddle_stand` behind) and a real break (`lineup`: the clap, then each man leaves a beat apart and runs out at a
  pace that fits his distance, turns into the formation and sets). Dec 15 (the owner): everyone comes back first: a man not yet in the huddle when the play is
  called runs in (7.5 yd/s) and the team claps once the last one is there (capped at LINEUP_T - 1.72 s; `spots` keep the huddle spot `hx/hz`). Films: `tools/shots/huddle.mjs`, `tools/shots/huddle-break.mjs`.
  Feet: `groundFeet` (players.js) keeps every upright pose's soles on the turf (`tools/shots/feet.mjs` measures it).
  Nobody under the turf (Dec 11 2026, the owner saw it): after the bones are written `floorLift(i)` lifts the whole player when a torso
  joint (less `FLOOR_R`, the body's thickness there) or a sole point is under the ground, moving the bone rows, the rigid parts
  (`RIGID_PARTS`) and the hand / cradle points; before that `fixLimb` nudges an arm's pitch / elbow / out or a leg's hip / knee
  (`armLow` / `legLow`, FK on scratch matrices) until it rests on the turf, so a knee through the ground bends out of it instead of
  floating the body. Measured in a live CPU game: knees used to go 0.36 yd under (face-down `down`), feet 0.19 (falls), bench sitters
  0.11; now lifts are only the torso's own (heads in tackles, a forearm under a prone man, <= ~0.2).
  Piles (A10): `stackLift(sim, p, i, dt)` raises a lying / falling / tackling man (`STACK_ANIMS`) whose hips / chest / head overlap the
  torso of someone lower in the pile (the ball carrier is the bottom, then draw order; joints kept per frame in `_jt`) until he rests
  on top (`STACK_R` radii, up to 0.45 yd, eased in at 4 yd/s and out at 1.2), passed to `floorLift` as its lift. Measured (scratch
  clip.mjs: torso joints of two players closer than 70% of their radii, with either down): 20 of ~140 pile-up frames -> 4 (the first
  instant of a hit while the lift eases in). Seven officials (`CREW`)
  follow the ball, signal touchdowns / incompletions / first downs / flags, and the referee faces the camera to announce
  an enforced penalty (`SIGNAL` per foul type). The sim never sees any of this.
- Help-ups (presentation.js `helpers` / `helpUp`, pose `helpup`): at the start of a huddle about half the downed players get the nearest
  standing teammate within 4 yds; he walks over, reaches down and pulls, the player gets up on the pull (he stays down until then,
  at most HUDDLE_DELAY + 2.2 s). CPU-only games barely show it (their huddles are short).
- Between-play cut-scenes (Dec 2026, the user's list): downed players get up in their own time (`d.upAt`, the ball carrier
  first, the rest up to ~2.5 s); the official nearest the ball runs in, the carrier waits (`handing`) and hands it over, the
  official cradles it (`r.refBall` → players.js pose, renderer `ballAt.ref` puts the ball in his cradle), jogs it to the next
  spot and bends over to set it down (`spotting`, `spotStep`: fetch → carry → set → done; a new spot 12+ yds away = `relay`:
  the official nearest it brings a ball in). Not on touchdowns. CPU-only games barely show it (0.7 s between plays). The chain
  crew (`Presentation.bench` entries with `crew`: back / front / box, orange bibs) walk beside the poles and the down box;
  lines.js moves the gear at a walking pace and the back pole now marks where the series started (10 behind the line to gain).
  Touchdowns: the four teammates nearest the scorer mob him (`cel.mob`: tight around his back and sides, jumping).
  Film it: `node tools/shots/between-plays.mjs <dir> [plays]` (a human side, so the play-call screen gives the huddle time).
- Measurements (Dec 2026, plan-d item 4): a spot within `MEASURE_YDS` 0.18 yd of the line to gain on a play that kept the ball (no
  TD, turnover, accepted flag or kick; never fast / practice) makes the session emit `measure` { x, spot, z, made, dir } and hold 'post'
  `MEASURE_T` 5.4 s (~2 a game). presentation.js `measure`: at `M_CUT` 0.8 s the camera cuts (renderer.render `measureView`: low from the far
  side, straight down the line to gain, tilting up for the signal), the ball is on its spot, the chains come in from the home sideline
  (`measureGear` → lines.js `measure`: back stake at the series start, chain tight on the turf to the front stake beside the ball, the
  pole men walk out with them: `chainAt.z`), the referee bends over the stake, then signals first down or short (`sig_short`: hands inches
  apart); the scorebug note says MEASUREMENT. The cut back hides the chains' jump home. tests/measure.test.js.
- After-play reactions (presentation.js `reacts` / `react`, poses `frustrated` / `hi5` / `walk_hips`): the target of an incompletion
  grabs his helmet (1.3 s); on a stop (a yard or less) the two standing defenders nearest the tackle meet for a high five; about a
  third of the players walk back to a close huddle with hands on hips (never in a hurry-up: `this.hurry`, no-huddle or under 2:00).
- Gameplay 8 reference (UPDATE 5.2): big plays (a 20+ yd gain, a sack, an interception; not TDs, kicks or flagged plays) get a
  spotlight: `Presentation.spotlight(idx)` holds the camera close in front of the player for 2.6 s of the huddle walk (through the
  `celebration()` shot) and `hud.spotlight(line)` shows a lower third (photo on the team color, TEAM · POS #, name, the play's line,
  team logo end) in place of the stat card (UPDATE 6.0: that photo lower third is no longer shown, the user's call: only the camera
  close-up stays; the line shows in the scorebug strips). Timeouts cut to the video board (`renderer.boardShot(side)`, 2.4 s, the board flashing
  TIMEOUT). Under half a yard to go reads "& Inches" (`downText`, scorebugs). After a TD / FG drive (`drive` message carries
  `{ drive }`) a SCORING DRIVE card (`#drivecard`: logo panel, team-color title, plays / yards / time) shows at the next kickoff call
  (`hud.pendingDrive`). The Game Play 9 cutscene list is in UPDATE_PLAN.md.
- Game Play 9 cutscenes (UPDATE 5.3, our own designs): (the old `tdTitle` / `tdBand` touchdown overlays were replaced by `hud.tdGraphic` in Dec 2026); halftime in a human game opens `Screens.halftimeBoard`
  (both teams in their colors with the score, each side's passing / rushing / receiving leader with photos, yards / first downs /
  3rd down / turnovers; A → the halftime report); the pregame intro's coach shot and crane shot show `hud.introCard('coach' | 'qb')`
  (head coach: name, Nth season from `coachInfo`, franchise record; starting QB: photo, bio, OVR / ARM / ACC / SPD) in place of the
  matchup lower third; the run-out shot opens with `hud.logoCard(team)` (`#logocard`, a 1.9 s team-color wipe with the logo and
  name). Head coaches hold a laminated play sheet (the towel part on coaches, players.js) and between plays put it up over their
  mouth (pose `playsheet`, presentation.js `sidelines`).
- Drops (UPDATE 5.3): a dropped pass sets the receiver's anim to `drop` (passing.js, held 0.75 s in anim.js): arms jolt up and
  apart, a lunge after the ball, then the hands come down (players.js pose; in `GAIT_ANIMS`).
  A failed catch roll is shown by its cause (same odds): in traffic (contest > 0.12) the nearest defender within 1.3 yd knocks it
  away (`deflection`, swat pose, BROKEN UP); a stretched / diving / placed / late ball goes off the fingertips (`fingertips`,
  OFF THE FINGERTIPS); only a clean miss is a `drop` (~14% of attempts instead of ~22%).
  Reading the play without text (the user's goal is to drop the arcade callouts later): `PlayerRenderer.gesture(id, kind, sim)`
  (render only, arms over the live pose, cleared on a new play, not in replays): the defender who broke a pass up waves it off
  (`nope`), a receiver who dropped it puts his hands to his helmet (`hands`); a recovered fumble gets the nearest official pointing
  the recovering team's way (`signal(..., faceAng)`). The mid-screen result text (CAUGHT / BROKEN UP / DROPPED / INTERCEPTED / FUMBLE) is gone for good (Dec 15, the owner); only
  TURNOVER ON DOWNS still shows.
  Change of possession (the user's reference): an interception or a fumble the defense recovers, in a game with a human (not
  kicks, sped-up or watched snaps), freezes the game `TURN_FREEZE` 1.8 s (main.js `turnFreeze`: no sim ticks, `animTime` stops)
  while the camera swings behind the new ball carrier (`sim.turnCam` → camDir = -sim.dir; `sim.camDir` too, so the stick
  matches), then play resumes from that frame. Dec 15 (the owner): the freeze starts 0.4 s of game time after the pick / recovery
  (`turnFreeze.wait`: the ball is in his hands by then) and the camera stays with the new offense after the whistle.
- `passCallout` (main.js): CAUGHT / INTERCEPTED / DROPPED / BROKEN UP… callout plus a pulse ring on the player.
- Pause menu: hub-style tiles under a situation banner (`Screens.pause({ game })`, `pauseInfo` in main.js); it covers the whole screen (solid black) and hides the scorebug / ticker / milestone bar (UPDATE 5.2: it used to stop 58 px short and the field showed through around the prime-time bugs).
- Touchdowns: the scorer does one of `CEL_STYLES` (spike, point, flex, leap) facing the field, teammates gather in an arc
  behind him and `CameraRig.update(..., { shot })` cuts to a close-up (`Presentation.celebration()`); the session holds
  `post` 5.2 s after a TD (not fast/practice) so it plays before the PAT call.
  Touchdown sequence (Dec 2026, the user's clips): the video board and ribbon boards flash TOUCHDOWN (6 s, `flashBoard`), the scorer
  close-up, then 3.0 s after the score main.js `tdCut` → `renderer.crowdShot(side, 2.1)`: a low camera in the end zone tilted up at
  the fans going wild (excitement 1) in the end-zone stands with the video board above them, drifting across (`boardKind` 'crowd' in
  the timeout cut-away's `boardT` path); then the PAT play call. Not in sped-up (> 1.5x), fast or practice games; cancelled when the
  session leaves `post`. Film it: `node tools/shots/td-sequence.mjs <dir>`.
  Dec 15 (the owner: "janky"): the scorer jogs ~2.5 yds clear of the pile (slowing from his run, `cel.out`) before his own
  celebration (`cel.outT`), the four-man mob joins 1 s after that, the rest wait in an arc 3.4-4.8 yds back (only those within 15 yds),
  defenders within 10 yds clear straight out sideways (UB15: a jog inside 4 yds, then a walk), the shot closes to 0.5 once he's clear, `CEL_T` 3.8, and the crowd
  cut-away waits until the celebration is over (session TD hold 6.4 s).
  Dec 15 batch 4 (the owner: "several different dances, spikes, not the same every time"): `CEL_STYLES` = SPIKES (spike, slam, spinball
  = the ball spun on its point, toss = straight up) + DANCES (shuffle, robot, rock, shimmy, roof, dance) + kneel / point / flex / leap / bow /
  heel / salute / spin / chest; `celPick` skips the last 6 used (`celRecent`), so a game rarely repeats one. The ball really leaves his hand:
  spikes at their beat (`CEL_REL`), dances flick it aside first (`celFlick`); `releaseBall` / `stepBall` (render-only: gravity, bounces,
  a spun ball stands on its point until it slows and tips) → `ballAt.free`, and the official walks over and picks it up once it settles.
  A scorer under a pile gets up faster and jogs less; `celEnd(c)` stretches the shot to 2.4 s past his start. Film: scratchpad celfilm.mjs
  (STYLE / SEED / FR env).
  Picking a celebration (UPDATE 5.4) resets its clock to give ~2.5 s of close-up, the shot keeps following the scorer (he is
  often still running through the end zone when it starts) and the camera eases in faster (rate 4 for close shots).
- Pregame intro (`render/intro.js` `introShot(t)`, app state `intro` in main.js, `Hud.intro()` lower-third): sweep, midfield
  dolly, crane to the kickoff; A/B/X/Menu skips; Settings → Pregame intro; never in practice or sped-up games.
- Play-by-play: `Match.applyResult` → `afterResult()` sets `match.lastPlayText` ("3rd & 4 at CHI 35: … · FIRST DOWN", rich
  `describePlay(..., true)`) and, when a drive ends (snapshot `before.drive`, since a punt/turnover already starts the next
  one), pushes `match.drives[]` `{ team, plays, yards, secs, result, start }` and says a `drive` message. The on-screen strip
  (`hud.pbp()`) is no longer shown (the user's call); Pause → Play History lists the plays. Halftime in a human game: app state `halftime` (`showHalftime()` in main.js →
  `Screens.gameOver(session, { halftime: true })`, an opaque full screen; only Start 2nd Half resumes, B does nothing);
  CPU-only games get the quick `halfCard()` overlay.
- Chain crew (`render/lines.js` `makeChains`): poles at the line and the line to gain, chain, down marker (`lines.set(los,
  first, down)`), on the home sideline between the officials and the bench. Sidelines: `Presentation.bench` (10 reserves +
  a coach per team, colored by `PlayerRenderer.extra`; Dec 2026: two in five reserves sit on the benches (`sit` pose in players.js, hips on the
  0.48-yd seat, forearms on the thighs; makeBench snaps them onto the nearest of sideline.js's three benches, they stand and cheer on
  their team's touchdown)). Replay angles: `REPLAY_ANGLES` in main.js (LB/RB).
- Video boards: `stadium.setBoardGame(h, a, { score, q, clock, down, flash })` from `boardFrame()` in main.js (repaints on
  change; flashes TOUCHDOWN / FIELD GOAL / INTERCEPTION in team color). Seats tint toward the home color. Names on jersey
  backs: `PlayerRenderer.nameCanvas` atlas (one row per instance). Loose balls bounce erratically (play.js `updateBall`).
- Breath vapor (Dec 2026, render/breath.js `Breath`): in snow games each player's breath puffs out of the facemask (head bone, bind
  point in front of the mouth) every ~1.7-2.8 s, quicker when running hard; soft wisp sprites (one Points pool) drift with the wind.
- Ball (render/ball.js `makeBall`): a pointed lathe shape (long axis x, laces up +y), pebbled leather canvas, four seams, white laces.
- Pylon replay angle (`REPLAY_ANGLES` 'Pylon', main.js `pylonSpot` → renderer `renderPylon`): a low camera at the field face of the
  front pylon of the goal line the play ended nearest, turning and zooming to follow the ball; plays ending at the goal line open on it.
- QB cadence (players.js stance_qb, `CADENCE` from renderer: `session.presnapT`, `session.cpuSnapIn()`): right after the line sets he
  points out the middle linebacker; in the gun the last 0.6 s before a CPU snap he kicks his heel and claps for the ball.
- Turf spray (Dec 2026, render/spray.js `TurfSpray`): hard cuts at speed (direction turned > ~30 deg above 4.5 yd/s) and bodies hitting
  the ground (anim into `down`) kick up bits of the surface: grass clippings, black rubber pellets on artificial turf (`sim.surface`), snow
  puffs, rain splashes; one Points pool, ballistic bits that land and fade; read from motion, so replays get it too.
- Kickoff tee (render/ball.js `makeTee`): the ball stands on an orange tee (tilted back a touch) while `b.state === 'tee'`; the tee
  stays on the turf where it was until the next play (`renderer._teeAt`, keyed to the sim).
- Penalty flag (Dec 2026): the official nearest the fouling player (`flag` event `player`) throws it: presentation.js `flagThrow` →
  renderer `showFlag` / `updateFlag`: out of his raised hand, a tumbling lob to about a yard from the player, then flat on the turf
  (a knotted yellow cloth, `this.flag` group). No official placed = it just lands there.
- Penalties: `Hud.flag()` is a referee announcement card (foul name, who, enforcement) at the top center.

### Audio (`src/audio/audio.js`, render-side like the HUD)
Everything is synthesized with Web Audio (no sound files, works offline): a crowd bed (brown + band-passed noise, a slow
wobble, a brighter "roar" band that opens with excitement) driven every frame by main.js `crowdLevel` (= `excite` in a
game, up for the intro run-out, low in replays, none in menus / practice / sped-up or watched games); `crowdSwell` /
`crowdGroan` react to big plays from the home crowd's side (team 0 cheers, the visitors' plays draw a groan; neutral
sites only swell); effects: `whistle` (pea-whistle trill; two blasts on pre-snap flags), `hit` (pad crack + thump by power),
`kick`, `catchSound`, `swat` (a breakup: sharp smack), `ballBounce` (drops, tips, fumbles: the ball on the turf), `whoosh` (throws), `setCall` (the QB's "Set!" once the line-up is done, once per scrimmage play: main.js `setCalled`), `hut` (the snap), `horn` (home touchdowns), `uiTick` (nav.js focus moves, select,
back, tabs), `setChant` (the home crowd's "DE-FENSE, clap clap" on the visitors' big downs at the line, from `crowdNoise`). main.js `soundFor(e)` maps session / sim events to sounds. The context starts on the first key / click / tap
(`unlockAudio`; pad buttons try too). Settings: Master / Crowd / Effects volume (`prefs.volume`, `crowdVolume`, `sfxVolume`,
applied by `savePrefs` → `setVolumes`). Dev: `__g27.sfx.audioDebug()`.

### Instant replay (`src/replay/replay.js`)
`ReplayRecorder` stores one compact `Float32Array` frame per sim tick (player x/z/facing/anim/state/velocity/
move, ball) from the snap to the end of the play; the session keeps the last one (`session.lastReplay`, not
recorded in `fast` mode). `ReplayPlayer.seek(t)` fills a ghost sim (`.ghost`) that `GameRenderer.drawSim()`
draws as usual; `renderReplay()` is an orbit camera around `player.focus()`. Opened with RS click between plays
or from the pause menu (app state `replay`). Since Dec 2026 each frame also keeps the ball's flight (target x / z, intended
receiver, `T`, `t`, resolved, kind), so catches, reaches and jump balls look the same in a replay as live.

Players carry a `task` (`route`, `pass_block`, `run_block`, `stalk`, `escort`, `carrier`, `qb_pass`,
`rush`, `man`, `zone`, `pursue`, `ball`, …) that the AI modules interpret. Ratings drive everything via
`sim.R(player, key)` (which also applies difficulty boosts).

### Update 1.0 (see UPDATE_PLAN.md for the log)
- Decisions (`game/winprob.js`): expected points by down/distance/spot (NFL play-by-play table, conversion rates, ~41-yd
  net punts) and a drive-level Monte Carlo win probability (seeded from the state) for late in Q4 / OT. Used by
  `fourthDecision` (playcaller.js; coach `aggr` shifts the margin) and penalty accept/decline (`stateVal` in penalties.js).
- Clock: between plays the runoff ticks visibly (`session.runoffBudget()`, `realtimePresnap` fast-forwards); the CPU offense
  waits 5-7.5 s at the line vs a human defense (`cpuSnapAt`). A human returner (kickoffs / punts) gets the camera and the stick
  turned upfield from the line (main.js `humanReturn` sets `sim.camDir = -sim.dir`). In 2-player games (one shared camera) it turns around once the kickoff / punt
  is away (`session.twoPlayer && sim.kick.launched`), camera and stick both; the kick-in-the-air shot follows the receiving team's man. Kneel-downs use the `kneel` pose (`p.kneeling`). Timeouts send both teams back to the play call; both triggers
  held = timeout (never twice by one team in the same dead ball: `match.toBreak`, cleared by `applyResult`). Trailing late, `fourthDecision`
  goes for it (or kicks a tying FG) when a punt would let the leader kneel it out; `hurryUp` starts once the clock is short of
  ~2:20 a needed score. Onside kicks: hands teams on both sides (WR/TE/HB), aimed at a sideline (`launchKick`), ~8% recovered.
  3-4 teams (Dec 2026, the owner's report: roster files list a 3-4 team's edge rushers as OLB): `defScheme(team)` (depthChart.js) =
  `team.scheme` / coaches.csv DC column `scheme` (3-4 / 4-3), else 3-4 when both starting OLBs are rushers (`isEdgeOLB`: pass rush
  12+ over coverage); in a front with two ends and two tackles `frontLists` (used by `PlaySim.place` for the defense) plays those edges
  at end, the 3-4 ends at tackle and the coverage / inside backers at linebacker; 3-4 looks use the chart as it is. tests/scheme34.test.js.
  Empty depth slots fall back by archetype (`fallbackOrder` in depthChart.js: a back → WR/TE, never a QB; no QB returners).
  A human returner gets a landing marker (`players.landMark`) and the camera on him while the kick is up. Receivers run a scramble
  drill after their route while the QB extends the play (`scrambleDrill` in offense.js). Depth chart X = backups (A B C → B C A,
  again → C B A) per position, Y = starters back (`BENCH` in depthEditor.js). No-huddle keeps the same eleven (`lastLineup` → `cfg.keep`), not right after the two-minute warning.
- Trick plays (`sim/tricks.js`, formation family "Trick Plays"): Hail Mary, flea flicker, hook and ladder, throwback, swap
  special, reverse; laterals (LB as a carrier, CPU last-gasp `cfg.lastGasp`); defenses don't fall for the same trick twice
  (`session.tricksRun` → `cfg.trickSeen`). Fakes are read (`fakeKickAssign`: contain, jammers on gunners, spy).
- UPDATE 5.1 exploits: a QB who keeps the ball in the backfield gets the defense collapsing on him (`plaster`: after 5.5 s or
  11 yds deep blocks give way (coverage stays home since Dec 24, see the top); free rushers chasing a moving QB take pursuit
  angles), bot `qbEvade` longest 34 s → ~7 s; blockers pick up a free rusher when their man isn't coming (`coming()` in
  offense.js `passBlock`; idle double-team helpers peel off in blocking.js), the CPU QB throws hot when an unblocked rusher
  is closing (`incoming` in qb.js) and with a clean pocket late checks down / scrambles instead of throwing it away. Bots:
  `qbRetreat`, `qbEvade`, `userWide*`, `userSplit*` (rusher walked out wide pre-snap: MLB sacks 18% → ~15%).
- QB exploits: coverage holds until the QB crosses the line; `plaster()` sends extra rushers after 4 s; the CPU spies a
  human who scrambles (`defAdj.spy`); pressure / fading / getting hit ruin throws. FG block: the human is the edge rusher
  (B8, free outside the wing), X dives across the kick; long kicks get blocked more. Juke = plant + lateral cut
  (`jukeDefenders` can make the man in front stumble). Hit stick: more whiffs, more fumbles. Tush Push play with a timing
  bar (`sim.push`; UPDATE 5.2, the user's reference video: for a human the red-yellow-green-yellow-red bar floats over the line BEFORE
  the snap, the needle sweeps (`sim.pushPre`, session.js) and the A press that snaps the ball is the timing, `pushAtSnap()`). Catch: A secure / X run after / Y aggressive.
- Minor injury (Dec 23): the human is asked right away (INJURY REPORT card: A Keep at a raised risk, X Substitute the shown backup, who gives the spot
  back after 6 plays; `inj.ask`, `inj.backup`).
- In-game injuries are "questionable to return" or "out"; the human decides on a return (session state `injury`, risk from
  `franchise/health.js`), the diagnosis shows after the game (post-game Injuries panel).
- Menus: no outlines anywhere; Team Select is driven by `screens.custom` with both controllers (each pad moves its own
  icon; side menu: Ready, Star Players, playbook style, coin toss, uniform — with `uniformPreview`: both starting QBs drawn in the chosen sets, clashing sets (`uniformsClash` in uniforms.js) skipped while spinning and fixed at kickoff by `fixClash`); `alphaOrder` sorts every team list by team name; pause and
  post-game screens with `statRing`; sortable tables (`ui/sortable.js`: ◀▶ column, X sort).
- Franchise: `nflSchedule.js` (17 games / 18 weeks, NFL formula, byes, kickoff times, prime time, Thanksgiving / Christmas,
  international games, short weeks), `health.js` (specific injuries, Out/Doubtful/Questionable/IR, practice injuries),
  `practiceSquad.js` (16, elevations, waivers), `development.js` (growth every two weeks, morale, trade requests),
  `trades.js` (picks, trade block, offers, compensatory picks), `draftClass.js` (class all season, scouting, CSV import),
  `honors.js` (All-Pro, Pro Bowl, franchise tag); CPU teams sign free agents in-season; +800 created FAs (aimed under the league's starters at each position: `posLevels` / `fitOverall`), 300 UDFAs a year.
  Hub = four boxes (Season, Team, Front Office, League) → `boxMenu`; more screens in `ui/franchiseMore.js`; around-the-league
  ticker in franchise games (`session.ticker`).
- Spreadsheets (`data/extraCSV.js`, also read from public/local/): retired_numbers.csv, coaches.csv (tendencies feed the CPU),
  uniforms.csv (`data/uniforms.js`, home/away/alt), stadiums.csv (`LEAGUE.sites`: championship venue by year, international
  venues), schedule.csv (franchise, before week 1). roster.csv gains salary / years / exp. Jersey numbers follow
  `NUMBER_RULES` (positions.js) and retired numbers.
- Presentation: end zones (team name / city + conference and league logos; championship: each team's), glossy logos
  (`logoCanvas` gloss pass), intro with run-out / coach / crowd shots (`render/intro.js`, `Presentation.runout`), fixed TD
  camera, wide kick camera (phases `kick` / `return`), RT play art pulls the camera back (`art` mode), celebrations
  (first down, sack, pick; after your TD an RS celebration picker: a list bottom-left with a time bar, `hud.celWheel(on, left, picked)`), light show on touchdowns, dusk games darken, holiday leaves / flurries.

### Update 1.1 (UPDATE_PLAN.md)
- No fullback on the roster: `fbFallback(team, unavailable)` in depthChart.js (3rd/4th TE, then backup HBs), used by
  `buildDepthChart` and `PlaySim.place()`. 13 personnel (`singleback_tight`, `gun_heavy`) and 22 (`iform_heavy`) formations.
- Timeouts: `Match.callTimeout` says a `timeout` message `{ team, left }` → team-colored HUD banner, referee `sig_timeout`,
  video board flash, the used scorebug bar blinks (`hud.toBlink`). main.js handles session events raised between ticks
  before the next tick (they used to be wiped by `tick()`'s `events.length = 0`).
- Post-game: a final-score banner (team-color halves, dark slanted score box, the loser's number dimmed: `.pg-banner`); menu Finish / Highlights / Player Stats / Restart; the side panel (Quarters, Team, Scoring, Injuries) switches
  with LB/RB; the scorebug hides behind it (`body:has(.pg-screen)`).
- Pause → Coaching = `coachingScreen` (depthEditor.js): Depth Chart (hurt players marked OUT / QUES via `gameStatus`) and
  Injury Center. Sim injury entries keep the player's `name`; the injury is `type`.
- Practice squad: A on a player → elevate / undo (`unelevate`), sign to the 53, release (`releaseFromPS`, straight to FA).
- Every team keeps a healthy K and P: `ensureSpecialists` (freeAgents.js; at creation, after a fantasy draft, each week)
  and `specialistsFromPool` after offseason cut-downs.
- Dynamic kickoff: a human's coverage man / setup blocker can't move until the ball lands (human.js); the kicker stays
  behind midfield (kicking.js `kicker`).
- Pre-snap: a human defender walks around with LS (`PlaySim.presnapMove`, kept ≥ 0.95 yd off the ball, his spot becomes his
  alignment, `userMoved` skips `alignMan`); CPU blitzers creep up on a long count vs a human offense (`sim.creep`).
- Franchise game day (`settings.gameDay = { short: [team], prime }`): short-week teams start at 0.92 energy and tire ×1.15;
  prime time ×1.25 crowd noise.
- Scrambles: the underneath zone defender in front of a QB who takes off comes up at once; engaged rushers next to him shed.
  Mindless bot scrambles ~4.7 yds.
- Generated names never match a real player's (`blockedName` in names.js: FNV-1a hashes, the generator steps the surname).

### Update 1.2 (UPDATE_PLAN.md)
- Playbook: trick plays Wildcat / Two-QB / Fake Spike (`trick.type` 'wildcat' | 'twoqb' | 'fakespike', tricks.js); RPOs (run play
  `rpo: { target, also }`: offense.js `rpoRead` reads the conflict defender at the mesh, human LT pulls → `rpoPull` turns the
  play into a quick pass, `rpoPull` event); designed screens (`screen: { target, release, releaseAt, throwAt }`: released
  linemen → `screen_wall` → escort `wall`, the QB waits for `throwAt`, on-time screens are hard to contest; Dec 2026, the user's "the OL doesn't do the right thing": released linemen
  used to be grabbed straight back by the rusher they let go (the blocking pass re-engaged them every tick), so no wall formed: now
  `screenWallMayBlock` (blocking.js) lets a screen_wall lineman engage only defenders downfield until the catch, the rusher let go gets
  `noEngageT` 0.5 s, and the CPU QB throws the screen on time (rushers going by don't count as coverage) or throws it away; mid_screen /
  te_screen routes settle outside the tackles' rush lanes. Measured over 300 snaps each: linemen out front at the catch 3-20% -> 48-94%,
  screen sacks 0-48 -> 0, HB screen 4.8 -> 6.8 yds/play); option routes
  (`option` / `option_deep` in routes.js, `optionBreak` reads leverage at the top of the stem, the QB waits for the break);
  audible packages (Playbook → Audibles, localStorage `g27.audibles`, `setAudiblePackages` in audibles.js).
- QB: pocket movement (stick without RT in the pocket = `pocketStep`, small accuracy cost; CPU steps up from edge pressure);
  pre-snap read (RT play art on offense → `coverageRead(sim)` in game/reads.js, HUD `#readout`). RT art needs a fresh press
  at the line (`artReleased` in main.js).
- Defense: coverage menu RT bracket (`bracketStar`, task `bracket`), LS press-bail (`cover: 'bail'`, `task.bail`); front menu RT
  simulated pressure (`show: 'sim'`, `simPressure`); turnover returns form a convoy (offense.js escort).
- Special teams: pre-snap kick aim + punt type (`presnapKickAim`, `sim.kickStyle` normal / coffin / pooch); return calls at the
  line (`sim.returnSide` kickoffs, `sim.returnScheme` punts block / return / safe; free rushers `task.free`); punt operation
  ~1.9 s; blocked punts / FGs are live loose balls (scoop and score, `blockedDead`); kickoff out of bounds = the receiver's
  choice (session pendingPenalty `kickoff_oob`: ball at the 40 or a re-kick 5 yds back).
- Physics: pile surge (tackling.js, `pileSurge`), ball arm (`ballArm`, RS click switches; hits on the ball side fumble more),
  batted balls (passing.js `batAtLine`), slips on wet cuts (`PlaySim.footing`, `slick`), turf vs grass (`cfg.surface`), sideline
  toe-taps, diving catches, open-field momentum knock-downs (movement.js), tired pose `tired`, muddy uniforms (`players.dirt`).
- Presentation: Win % (`match.wpLog`, post-game panel); camera packages (`CAMERAS` in screens.js, rig modes all22 / skycam /
  endzone / cable; D-pad ◀▶ cycles in a game).
- Modes / customization: local co-op (Team Select: both pads on one side → `cfg.side = 'coop'`, `PlaySim.coopId` / `withCoop`,
  input `{ ...frame, coop: p2frame }`); uniform details (`UNIFORM_EXTRAS`); stadium creator (`team.stadium` turf / endzone /
  midLogo / seats / roof: dome = no weather); Route Drawer + Defensive Plays + share codes (data/customDesign.js); player
  appearance (`p.look` visor / towel / sleeves, `p.skin`); mod packs (data/mods.js, Playbook → Mod Packs).

### Update 2.0: Realism (UPDATE_PLAN.md, render-only unless noted)
- Bodies (`render/body.js`): every player / official / sideline figure is ONE smooth skinned mesh (`buildBodyGeometry`: torso over
  shoulder pads, neck, arms with gloves, legs with socks; rings of superellipses, `split` rings give clean uniform seams),
  drawn with a single InstancedMesh. GPU skinning from `PlayerRenderer.boneTex` (float texture, one row per instance:
  13 bones × 4 texels, then `COL_PARAMS` build (width, limb, chest depth, pad width), `COL_COLORS` 8 uniform regions
  (`REGION`: jersey, sleeve, pants, stripe, socks, skin, forearm, gloves), `COL_NUMBER` / `COL_NUMCOL`, `COL_FLAGS` officials'
  stripes). The bind pose is drawPlayer's pose with every angle 0 (`BIND`, `bindOrigin`: translations only), so a bone =
  frame × T(-origin). Numbers / names are printed in the fragment shader from the number atlas / name canvas (jersey UV =
  angle around the torso, height); the pants stripe is drawn by angle around the leg. `bodyDepthMaterial` skins the shadows.
  Rigid gear stays instanced: clearcoat helmet shell with jaw flaps and face opening (`helmetGeometry`), facemask cage
  (`facemaskGeometry`), crown stripe ribbon, cleats, visor, towel, decals, face.
- Gait (`render/gait.js` `Gait.apply`): planted feet. Each leg's phase advances with distance covered (`stepLen`, `dutyOf`
  by speed): stance = foot locked in world space, swing = arc to the predicted landing; two-bone IK → `legs[s].hip/knee/out`,
  `flat` keeps the shoe level. Only for `GAIT_ANIMS`, blended in/out (`g.w`). Also lean from acceleration / turn rate and
  `pose.headYaw` toward the ball. Arm IK for catches (`reachForBall` in players.js, `REACH_ANIMS`). Head pitch: negative = up.
  QB throw: load / stride / whip / follow-through, timed to the sim's release at 0.2 s (whip 0.1-0.24 s: the arm is high and forward when the ball leaves).
- Field: MeshStandardMaterial with a grass normal map (`normalFromHeight` from the blade tile), patchy macro color, natural
  turf palette; PCF soft shadows.
- Post (`GameRenderer.setupPost` / `draw(cam)`): HDR MSAA target (with a `DepthTexture`) → UnrealBloom (threshold 1.6) → depth of field
  (`this.dof`, high only: blur by view distance from the camera's look-at `rig.look`, but never on the field box (|x| < 63, |z| < 31,
  y < 4 from the depth buffer → world: the user found blurred end zones weird), 10-tap golden-angle disc, sharp samples weighted
  down so in-focus players don't smear; focus racks at 0.25/frame) → OutputPass → grade (saturation, contrast, a filmic split tone,
  soft S-curve, vignette, film grain `uGrain`). Tone mapping is Khronos PBR Neutral (UPDATE 5.9; ACES clipped white jerseys flat,
  AgX washed the grass pastel), `EXPOSURE_K` scales the per-time exposures. Settings → Graphics: high (bloom) / medium / low (no post: what headless checks use).
- Image-based light per time of day (UPDATE 6.1, research plan step 1): renderer.js `useEnvFor(time)` from `setConditions`: day = Poly
  Haven "Orlando Stadium" HDRI (stands in the helmet reflections), dusk = "Stadium 01" (sunset), night = our own lit stadium captured
  from midfield into a cube map (`captureNightEnv`: PMREM `fromScene` with the players / rings / weather hidden); cached in `envs`,
  the day stadium (also the menus; Z3 dropped the old outdoor HDRI, 1.5 MB) until the right one loads. Screen-space AO (GTAOPass) was tried on paper and left out: it
  re-renders the scene (~2.6M tris) and its normal pass doesn't run our GPU skinning. Instead (Dec 2026) players darken each other up close:
  `PlayerRenderer.occluders(n)` puts each full-body figure's two nearest neighbours (within 2.4 yd) in `COL_OCC` (4 spheres: chest r 0.3,
  hips r 0.27, world space from the posed bone matrices) and the body shader multiplies its `ao` by analytic sphere occlusion (the side
  facing them gets less light; at most ~45% darker per sphere). Cost: 4 texel reads per body pixel, a 29x29 distance loop per frame.
- Bad-pixel scrub (Dec 2026, the user's black flashes, seen in their screen recording: single frames where the whole 3D picture
  went black, or all but a straight-edged strip): a NaN / infinite pixel from any shader is spread by the bloom's blur mips over
  the screen. `renderer.scrub` (a ShaderPass right after the RenderPass) zeroes such pixels with a bit test (`floatBitsToUint`,
  not `isnan()`: fast-math GPU compilers can fold it away) and caps highlights at 256
  shows one planted NaN patch with and without it. At the source: `PlayerRenderer.guardBones` keeps a player's last good bones
  when a pose comes out non-finite (`nanFixes` counts them; dev builds warn with the anim once), `occluders` skips non-finite
  neighbours (the contact shading used to carry one player's bad pose into his neighbours' pixels), and the elbow-pad / glove /
  eye-black shader math has no normalize(0) / pow(0) any more.
- Shadows (Dec 2026): `setQuality('high')` uses a 4096 shadow map (2048 below; the PCF radius is in texels, so edges are twice as
  crisp), and close cameras (< 10 yd from the ball, e.g. replays / celebrations) shrink the shadow box from +-26 to +-12 yd.
- Lighting for depth (UPDATE 5.x): the key light comes from the side of the camera (`renderer.lightRig = { ang: 1.25, el: 0.72 }`,
  was 0.6 / ~57 deg: front light looked flat / 2D), so shadows run across the turf and bodies get a lit and a shaded side; fill
  (hemi) is lower and the rim stronger in `TIME_LOOKS`; the turf has floodlight pools from the eight tower banks (`uPool`, stadium
  `setPool`, `pool` per time: day 0.15, dusk 0.6, night 1) and a stronger mowing sheen; night fog is a lighter haze over the bowl.
- Breakaway camera (Dec 2026, HANDOFF step 4): a scrimmage ball carrier 12+ yds past the line with nobody within 6 yds in front
  (main.js `breakaway`, side kept in `breakSide`) turns the broadcast camera (only that mode) into a low chase shot straight behind him
  (camera.js phase 'breakaway': straight behind him, 8.5 back, 3.4 up, 50 deg; Dec 15: no more side-on shot) until the play is over; `sim.camDir` stays, so the stick
  doesn't change. Film: `node tools/shots/breakaway-cam.mjs <dir>`.
  Speed check (`node tools/breakaway.mjs`, measured before changing anything; nothing changed): top speed 3.5 + SPD x 0.0718
  (SPD 56 7.5, 90 10.0, 99 10.6 yd/s), the carrier runs at 95% of it with the ball (play.js) and ~92% in the open. Open-field
  chases (carrier 12+ past the line, a pursuer behind him within 8): a chaser 5+ SPD faster closes ~1 yd/s, equal speed about
  holds, a runner 20+ faster pulls away ~1.5 yd/s.
- Camera: broadcast presnap 10.5 back / 4.6 up (was 15 / 7.2), live 12 / 5.6. Dev: `window.__g27.renderer.rig.debug = { p, l }`.
- Stands (stadium.js `standMat` shader): seat treads in the seat color, darker risers so rows read, concrete stair aisles every `AISLE` 12
  yds (`AISLE_W` 1.5, painted step edges) and dark tunnel mouths in the lower `TUNNEL_ROWS`; `gap()` keeps fans out of both.
- Two decks (stadium.js `rowY` / `rowOff`): rows above `RIBBON_ROW` sit `DECK_LIFT` 3.3 higher and `DECK_SET` 3 further back; a fascia
  closes the gap (the LED ribbon rides on it) and the ribbon row is a concourse walkway.
- Sideline life (`render/sideline.js` `buildSideline`, render only): 32 standing staff per team behind the reserves (team-color shirts),
  photographers past the 30s and on the end lines, benches against the wall, team-color coolers; three instanced figure parts.
- Water tables (Dec 2026, sideline.js): a folding table beside each team's coolers with 24 cups and a jug in the team color.
- Winter crowd (Dec 2026): `stadium.setCold` (snow) also puts about half the fans in dark coats (`COATS`, `fillCrowdColors` refills
  with the same seed) and most of them in beanies (crowd shader `uWinter`: the cap share goes 25% → 78%).
- Sideline heaters (Dec 2026, sideline.js): in snow games (`stadium.setCold` from setConditions) drum heaters stand at both ends of
  each bench and between them, an HDR orange intake ring, steam rising off the top (one Points pool, `sideline.update` from stadium.update).
- Rally towels (Dec 2026): each fan carries a towel quad (two-sided, `aHead` 2) at the right hand, collapsed unless he's a home fan
  (`aHome`, an instanced attribute set in `fillCrowdColors`: home-color shirts and a third of the neutral ones) and two in three of them
  join in; `stadium.setTowels(k)` (eased, fans join one by one) from main.js: the visitors' big downs (`crowdNoise` > 0.3) and ~9 s
  after a home score (`towelT`), never at neutral sites / practice / fast. They twirl round the hand with the arm held up, in the
  home primary (the secondary or white if that's too dark), with a little emissive so they read in the shaded stands.
- Camera flashes (Dec 2026): at night (dusk ~half) a fan's head flares HDR white for one 1/12 s slot now and then (crowd shader, `uFlash` =
  chance per fan per slot from `stadium.setFlashes(k)` in setConditions x the crowd's excitement: ~4 a second over the bowl, ~70 when it erupts).
- Crowd: people-shaped fans (open cylinder torso, icosahedron head, two arms raised by excitement in the vertex shader), ~10%
  empty seats; LED ribbon boards at `RIBBON_ROW` (`paintRibbon`, scroll; flash with the video board on scores).

### Update 3.0: Realism II (UPDATE_PLAN.md)
- Player body = the CC0 MakeHuman mesh (`tools/buildhuman.mjs` → `src/assets/human.json`, ~5.6k verts / 11k tris; credits in
  `src/assets/CREDITS.md`): athletic male shape, `aBulkD` delta to a heavy shape (lineman build = `COL_FLAGS.y`, capped 0.6),
  `aPadD` = shoulder pads + clothing thickness (`COL_FLAGS.z`, 0 for officials / coaches), up to 4 bone weights (`aIdx` /
  `aWt`, MakeHuman's 163 bones folded into our 13), regions incl. `shoe` (the MH foot is the cleat; rigid cleats / face sphere
  hidden), face-photo coordinates on the real face (`aBody.y` > 5, `COL_FLAGS.w`). `PlayerRenderer.loadHuman()` (awaited at
  boot) → `applySkeleton()` replaces `BIND` (hipH 1.076, thigh 0.518, shin 0.469, shX 0.206, upper 0.28, fore 0.278 …), which
  players.js posing (`B`), `bindOrigin` and the gait's IK (`LEG` getters) all read; joints don't scale with build when it's
  active (w = 1). Gear sits on `hg` = head × T(0, helmY, helmZ). The procedural body (`buildBodyGeometry`) is the fallback.
  Rebuild after changing the tool: `node tools/buildhuman.mjs` (needs a clone of makehumancommunity/makehuman's data dir).
  Seam-free coordinates: the jersey angle is stored with its wrap under the left arm (front = PI/2; the shader takes PI/2
  off), each leg's with its wrap on the inside (0 = outside = the stripe), and the shader skips triangles that straddle a
  seam (`dFdx`). The chest bends at `BIND.spineY` (lower spine, 0.17 yd above the hips), not the hip joints; pad-displaced
  vertices ride on the chest bone; lineman build capped at 0.35; mocap arm roll is not applied (candy-wrapper skinning).
  Printed numbers / name plate are their own skinned patches (`human.json` `decals`, built by projecting a grid onto the padded
  shirt; `buildDecalGeometry` / `decalMaterial`, mesh `parts.printed`): front number, back number, name; twill outline in the
  trim color (the pants-stripe color when it contrasts). The body shader's old in-surface numbers only run without them
  (`uDecals`). Uniform edges are per-pixel from the bind-pose height inside each body part (`aPart`: torso / arm / leg /
  head; `uRegY` waist, sleeve end, wrist, sock top + `uShoeY`, `uCollarY`), sock stripes in the trim color; pants have
  thigh / knee pad bumps; shoulder pads are squarer (0.085 out).
  Number patches are dropped onto the padded shirt's triangles along z (barycentric: exact surface position, pad / bulk
  deltas and skin weights), wound outward and drawn FrontSide (DoubleSide showed the front number through the body).
  Helmet: modern shell (ridge, front bumper, jaw guards, dark vents via vertex color), thicker facemask with nose bars in the
  team's secondary color when it contrasts with the shell, chin cup + straps (`parts.chin`). Jersey: V-neck with trim and
  undershirt, sleeve stripes (arm part only). Gloves by position (QB/K/P bare, linemen dark, others white or dark on white
  uniforms) with a white wristband.
  Main menu: the old dark orbit, over the featured player's home field (`screens.featured` → main.js `menuFieldTeam` →
  `renderer.setTeams(team, team)`); the card is the SVG jersey + face photo. Team Select: `starCards(t)` (QB + playmakers, no K/P, one per
  position; face photo or number, trait). Offense / defense camera: `CameraRig.wideView` (human on offense or defense, kicks too; a human returner gets the camera turned to face the coverage) pulls the
  broadcast view back so the backfield is in frame: 23 back / 10.2 up on a 46 deg lens presnap, 20 / 9.4 / 48 deg live (UPDATE 5.x, the
  user's console reference: a longer lens than the old 20 / 9.5 at 54 deg, aimed 8 yds downfield, stands in the top third, about the
  same width at the line; the rig eases `camera.fov`, scripted shots reset it with `rig.setFov()`). Atlases (logos, names, faces) only re-upload
  when their content changes (texture uploads were hitching every play); crowd fans ~30 tris; helmet shell 44×24.
- Realism pass (render-only): the helmet assembly (shell, mask, chin, decals, visor) is scaled `HELM_K` 0.9 and sits a touch
  lower / forward; shoulder pads at 1.3 (`COL_FLAGS.z`); the body shader darkens down-facing surfaces and lower legs (cheap
  occlusion) and keeps whites just under pure white; day / dusk / night ambient (hemi) lowered, key light up; shadow camera ±26 yd.
  Helmet (`src/assets/helmet.json`, built by `tools/blender/export_helmet.py` from the CC0 BlendSwap helmet in art/blendswap/): real shell with
  vents and ear opening, facemask cage, strap + padding + snaps (vertex-colored chin part), a side logo patch
  projected onto the shell by ray casts (the left logo is the mirror); no crown stripe on player helmets; geometry is in yards in helmet space, so the gear matrices are
  just `hg2` (no 0.33 scale). `HELM_K` 1.0.
  Body overhaul (tools/buildhuman.mjs): shoulder pads are a cantilever cap (broad, flat top, short drop) plus front / back plates that
  push outward from the torso axis (never by the sign of z: that tears the surface at the sides); the torso under the jersey is
  reshaped per height slab to a clean rounded box (no pec relief) and smoothed; an always-on athletic base adds deltoids / biceps /
  forearms, quads, calves, a V-taper and sloped traps; the old "boxy jersey" outline fill is OFF (it made a shelf under the pads).
  Decimation target 0.5. Body shader: cloth fold height field (`gFold`: drape, hem tuck, underarm lines, hip / knee bunching) darkens
  creases and bumps the normal; skin gets no cloth weave and a warm rim; a painted face (eyes, brows, nose, mouth, stubble / beard
  by instance) when there is no photo. The key light follows the camera (renderer.js: above and to one side behind it).
  Body build (tools/buildhuman.mjs `mass` → human.json `bulk`; `COL_FLAGS.y` = the player's `bulk` 0 slim receiver .. 1 ~320 lb lineman,
  from weight): our own radial mass profiles (neck, chest, a gut that sticks out front, thick upper arms, thighs) replace
  MakeHuman's max-weight shape; one continuous profile down the trunk so nothing steps at the jersey hem. Body shape (body.js
  `buildPos`): hips / seat / thighs taken in toward each leg's center (seat most); the pants stripe comes from the bind-pose normal (`vBindN`, clean edges). Turf: stronger mowing bands, a deeper
  olive green on the grass only (warm, sunlit, like a TV broadcast).
  Field goals / PATs (main.js `camPhase = 'fg'`, camera.js): low behind the holder with the uprights ahead from the line-up through
  the kick; a block / fumble (`fgBroke`) and fakes keep the broadcast view. The holder kneels (`holdingKick` → pose `hold`,
  `pose.noGait` keeps the planted-feet IK off). Pass set (`passset`) is its own pose: sat down in a wide base, chest up, hands at
  the chest (run blocks keep the forward lean); backpedal / shuffle are low (hips sunk, chest over the toes, eyes up).
- UPDATE 3.4 (menus, style.css block at the end): post-game / halftime side panel and tabs, trade builder (table scrolls above the
  Propose / Cancel buttons), playoff bracket + picture, tournament bracket, Weekly Hub story cards: neutral panels, no borders or
  team-color stripes, upright Oswald.
  Tackles: `PlayerRenderer.wrap[i]` keeps a tackler on the runner he hit through the fall and on the ground (over his legs, `pileLift`),
  easing back when he gets up; `down` lies on a shoulder with a knee drawn up (ball arm tucked). Catches (`reachForBall`): both hands to
  the ball, a jump for high balls and a bend for low ones, a lean on wide ones; `catch` = give, then tuck.
- Run cycles (`tools/anim/loco.mjs` → `src/assets/clips.json`; our own hand-keyed curves since Dec 22, the motion capture is gone):
  walk → sprint plus backpedal / shuffle, 32 samples a cycle, phase 0 = left foot down = render/gait.js `g.ph`, `LAYOUT` = rootY, lean,
  twist, head, both arms' pitch/out/elbow/twist, both legs' hip/knee/out. In game (`gait.js` `setClips` / `sampleLoco`): forward
  running (`MOCAP_ANIMS`, > 1 yd/s) blends the two cycles around his speed, above 5.8 yd/s the top one's swing is scaled up; the
  carrying arm keeps its cradle (`pose.carryArm`); the planted-feet IK still owns the legs. Cycles with a `dir` (backpedal / shuffle)
  layer only their motion (sample minus the cycle mean) on the low poses.

### Batch 13 (Dec 12 2026)
- Punt coverage (the owner's video: "instantly like 6 guys on you"): only the gunners leave before the kick; the shield blocks until
  the punt is away and releases a beat apart (kicking.js `releaseAt` = seconds after `kick.launchT`). The CPU returner fair-catches
  when a cover man will be within ~8 yds at the catch. `node tools/puntcover.mjs [--n 300]`: cover men within 10 yds at the catch
  6.2 -> 0.8, returns 4.4 -> 9.6 yds, 20+ yd returns 12%, fair catches 22%.
- Shared leagues carry their pictures (the owner's itch download had names but no logos / photos): `ui/embedImages.js`
  `embedLeagueImages(data)` turns every logo, alternate / league / conference logo, uniform patch image and player photo that is a
  file in public/local/ or a web link into a data URL before a Community upload (WebP, JPEG faces in Safari; `SIZES`: regulars 320 px, the rest 256, both smaller until the file fits, regulars last; a full league lands
  around 256-320, was 72-96. A file over 9.6 MB is stored gzipped, `packFile` / `unpackFile` in online/backend.js: game copies from before Dec 23 can't open those). Files shared before this still point at the sharer's computer: share them again. `viaRelay` skips the
  /remote relay in the web / offline builds (it only exists in dev).
- Celebrations (D7-D9): seven more TD celebrations (`cel_flexsky` / `cel_spin` / `cel_ballup` / `cel_bow` / `cel_heel` / `cel_salute` /
  `cel_chest`, presentation.js `pickStyle`), sack / pick celebrations, idle defensive linemen between plays, line-up strolls.
  Throws (D2 / D3, players.js `throwVariety` / `throwStyle`): throws on the run, fading away and sidearm, plus the release follow-through.
- Cloth and dirt (F3 / F11): players.js `flex(i)` reads elbow / knee / hip bends from the posed bones into `COL_FLEX` and the body
  shader creases the cloth there; `updateStains` counts each player's falls this game (`downs`) and grows his stains (COL_LOOK.w
  spreads them to elbows, back, shoulders, hips; saturates at ~7 falls).
- Coin toss (E9, main.js app state `toss`, after the intro or alone): the referee and a captain of each team at midfield (low
  camera `tossShot` in intro.js, `TOSS_T` 5.8 s), the coin flicked up and caught (`renderer.setCoin`), the match's own toss result as
  a caption; A / B / X / Menu skips. Human games only.
- Injuries (E10): two trainers per team on the sideline (bench entries `trainer: true`); after a play with an injury the session
  holds 'post' `INJURY_T` 6.5 s, the camera stays on him (`spotlight`) and the trainers come from the nearest sideline, kneel, lift
  him and walk him off with an arm over each (presentation.js `startInjury` / `injTick`, poses `tend` / `assist` / `hobble`).
- Overtime coin toss (R12): the 'Overtime!' message in a human game replays the toss scene (`tossInfo.title` OVERTIME · COIN TOSS,
  the receiving team from the message). Spikes (R10): `incomplete(sim, 'spike')` slams the ball down so it bounces high.
  Red zone camera (N7, camera.js): inside the 20 (as the camera faces) the broadcast shot is up to 12% closer and 16% lower.
- Stadium (O2 / O3 / O6 / O7 / O16, stadium.js): night / dusk rain or snow gets a drifting mist layer over the field (`setAtmos`);
  the eight light banks get a soft glow + streak when the camera faces them at night (one additive Points draw, kept under the
  bloom threshold); pylons have a lit cap, goalpost bases a pad in the home color; a banner strip on the inside of the walls (home
  city / name, GRIDIRON 27, logo: no sponsors); day games get slow cloud shadows in the field shader (weaker in rain / snow, none
  at night). Safety (R11): the two nearest officials give `sig_safety` (palms together over the head). +6-10 draw calls.
  Shots: `node tools/shots/o-world.mjs`.
- Special teams poses (M1-M4, M10; players.js): kickoff run-up with a long last stride (`kickWindup`), punter's two steps with the
  ball dropped onto the foot, holder spins the laces and sets the ball point down (`carryPoint` branches), long snapper bent over
  looking back between his legs (`snapperPose`), kicker fist pump on a 45+ yd make / hands on helmet on a miss (gesture `fist`,
  main.js). Check: `node tools/shots/st-pose.mjs PREFIX snapper:0.1 holder:0.6 punter:1.1 kickoff:0.8 fair:0 fist:0.3`.
- Defense poses (L4 / L6 / L7 / L9 / L11 / L12; players.js `defenseOverlays`): rushers' hands up at the release (a batted ball
  leaps), press corners jam with both hands then run hip to hip, backpedalers plant and drive the moment the ball is thrown,
  a fuller swat, teammates point the new direction after a pick / recovery (gesture `point`), a second defender punches at the
  ball of a runner held in a wrap. Check: `node tools/shots/l-defense.mjs PREFIX dlhands:side press:front strip:side point:top`.
- Offense poses (K2 / K3 / K5 / K6 / K8 / K12 / K13; players.js `pumpPose`, `pitchPose`, `offensePost`): a clear pump fake
  (`sim._pumpT`), a scrambling QB carries the ball in one hand and points his free arm at the open man, the back opens a pocket at
  the mesh, an underhand two-hand pitch, receivers wave when the QB scrambles, runners cover the ball in traffic, a visible ball
  switch to the outside arm. Check: `node tools/shots/k-anim.mjs pump:0.45:front scramble:0 handoff:1.0 pitch:0.3 switch:330`.
- E1: after a sack or a short tackle the broadcast camera comes down onto the pile too (main.js sets `carrySim` after the whistle).

## File layout

```
index.html, vite.config.js, package.json
src/main.js            boot, app states (title/menu/game/paused/over), fixed-step session loop, render, HUD
src/core/              constants (field dims), rng (seeded), math helpers, event emitter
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

## Performance notes (target: 60 fps on an M3 MacBook Air, Chrome + Safari)
- Players: one skinned body InstancedMesh + ~8 gear InstancedMeshes; posing uses a preallocated matrix pool (no per-frame GC).
- Crowd is one instanced mesh (~15k boxes) animated in the vertex shader; stands/walls/posts are merged.
- One shadow-casting directional light (2048 map) that follows the ball.
- Frame cap (UPDATE 5.9, main.js `frame` / `nextRun`): games run at 60 fps and menus / pause / post-game at 30 on any refresh rate
  (a 120 Hz MacBook ran everything twice: a hot, slow laptop); pixel ratio max 1.5 (`maxPixelRatio`, was 2); depth of field 10 taps.
- `GameRenderer.adapt()` lowers the pixel ratio if average frame time > 18.5 ms and raises it back when idle.
- Measured (Dec 12 2026, quality high, 1280x720, swiftshader; per frame incl. the composer passes and shadow pass, median of ~40 live / 12 replay frames, `renderer.info` with `autoReset = false` reset around each `draw`):

  | scene | draw calls live | triangles live | draw calls replay | triangles replay |
  |---|---|---|---|---|
  | day, clear | 96 | 2.93M | 96 | 1.74M |
  | night, rain | 101 | 2.93M | 101 | 1.74M |
  | night, snow | 105 | 2.93M | 105 | 1.74M |

  Live is dominated by the 22 players + sideline bodies (replays have no bench / officials drawn). ~0.4 ms JS per frame (sim + pose). Frame ms can't be measured under software GL (~0.6 fps).
- Memory over 5 full 1-minute-quarter CPU games in one page (`startGame` each time, after `gc()`): JS heap 54.5 -> 58.5 MB (+3 MB, mostly game 1), geometries 67 -> 68, textures 47 flat, one canvas: flat.

## Data formats

### Ratings
0–99. Keys (CSV short code): speed SPD, acceleration ACC, agility AGI, strength STR, awareness AWR,
catching CTH, carrying CAR, breakTackle BTK, throwPower THP, throwAccuracy THA, runBlock RBK, passBlock PBK,
passRush PRS, blockShed BSH, tackling TAK, hitPower POW, coverage COV, routeRunning RTE, kickPower KPW,
kickAccuracy KAC. Overall is derived per position (`data/positions.js: overall()`): the weighted average of that
position's key ratings, plus an optional per-player offset `ovrAdj` set from an `OVR` column in roster.csv. Overall
is for display and depth-chart ordering only: gameplay reads the individual ratings.

### Formations (`src/data/playbooks/formations.json`)
```json
"gun_trips_te": { "name": "Gun Trips TE", "family": "Shotgun",
  "players": [ { "s": "QB", "p": "QB", "d": 0, "at": [-5, 0] }, ... 11 total ] }
```
`s` = slot id used by plays (QB, RB, FB, LT, LG, C, RG, RT, X, Z, Y, H…; defense LE, LDT, RDT, RE, LOLB,
MLB, ROLB, LCB, RCB, NB, FS, SS), `p` = depth-chart slot, `d` = depth index, `at` = [downfield, lateral]
from the ball. Defense `align: "L1" | "R1" | "slot"` lines a DB up over a receiver.

### Offensive plays (`offense.json`)
```json
{ "id": "gun_trips_slants", "name": "Slants", "formation": "gun_trips_te", "type": "pass",
  "concept": "Slants", "dropback": 3,
  "routes": { "X": "slant", "Z": "slant", "H": "slant", "Y": "flat", "RB": "block" },
  "read": ["H", "Z", "X", "Y"] }
```
Routes come from `src/data/routes.js` (`go, fade, seam, slant, quick_out, out, deep_out, in, dig, drag,
shallow, cross, curl, hitch, stick, comeback, post, skinny_post, corner, flat, arrow, swing, wheel, angle,
sit, whip, zig, out_up, screen, rb_screen`); suffix `_l`/`_r` forces a side. Non-routes: `block`, `stalk`.
Pass plays may add `"pa": true` (play action: the QB fakes to the back, which then blocks; linebackers and
safeties bite) and `"boot": 1 | -1` (QB rolls out to that side). Run plays add `"run": { "carrier": "RB", "aim": [1, 1.5], "mesh": [-4.2, 0.6], "scheme": "zone"|"gap",
"side": 1|-1, "pull": ["RG"] }`. `mirrorOffPlay()` flips any play.

### Special teams (`special.json`)
Same shape as the other playbooks, with `formations.offense/defense` and `offense`/`defense` play lists.
Offense: `st_kickoff`, `st_squib`, `st_onside`, `st_punt`, `st_fg` (also the PAT), `st_kneel`, `st_spike`;
defense: `st_kick_return`, `st_punt_return`, `st_fg_block`. Plays carry `"type": "kickoff" | "punt" | "fg" |
"kneel" | "spike"`; the session picks the matching defense automatically.

### Defensive plays (`defense.json`)
```json
{ "id": "43_cover3", "name": "Cover 3", "formation": "43_base", "coverage": "zone",
  "assign": { "LE": "rush", "MLB": "zone:hook_middle", "LCB": "zone:deep_third_l", ... } }
```
Assignments: `rush`, `blitz`, `spy`, `zone:<id>` (ids in `src/ai/zones.js`), `man:L1|L2|L3|R1|R2|R3|RB|TE`
(L1 = outermost receiver on the offense's left). Man rules are hints: `matchMan()` resolves them against
the actual alignment and defenders shift pre-snap to their man.

### Roster CSV
One row per player, UTF-8, comma separated, header row required, quoted fields allowed:
```
team,first,last,pos,number,age,height,weight,college,SPD,ACC,AGI,STR,AWR,CTH,CAR,BTK,THP,THA,RBK,PBK,PRS,BSH,TAK,POW,COV,RTE,KPW,KAC
BOS,Marcus,Hale,QB,12,27,75,221,Granite U,72,75,70,58,80,40,60,50,90,85,30,30,30,30,30,30,30,30,30,30
```
`team` = team abbreviation; `pos` ∈ QB HB FB WR TE T G C DE DT OLB MLB CB FS SS K P (aliases accepted: RB→HB,
LB→OLB, ILB→MLB, NB→CB, S→FS, OT→T, OG→G, EDGE→DE, NT→DT, and the depth slot names LT/RT→T,
LG/RG→G, LE/RE→DE, LOLB/ROLB→OLB); height in inches, weight in lbs. Only `team`,
`first`, `last`, `pos` are required. An optional `OVR` column sets the displayed overall (exports include it). An optional `face` column (also `photo` / `headshot`) gives a face photo: a file name in `public/local/faces/` (git-ignored), a web link, or a data URL (`ui/faces.js` `faceSrc` / `faceImg`; the roster editor can upload one, stored as a 160 px JPEG in the save; exports write only names / links). Shown next to the name on the main-menu featured player, the post-play stat card, the roster player card, the pause / post-game QB panels and Star Players. In 3D the photo also gives the player his skin tone (`skinToneFromImage`: YCbCr skin pixels in the middle of the picture → `p.skinColor`, saved, unless the tone was picked by hand: `p.skinManual`; CSV `skin` column = 1-6 or #hex) and is painted on the face inside the helmet (`PlayerRenderer.faceMaterial` / `paintFace`: an 8×8 atlas, faded to the skin tone at the edges). Sim entities carry it as `photo` (`face` is the sim's facing target!) and `skinColor`; web links go through the game's own server (`/remote?u=` image relay, `tools/remote-images.cjs`: the dev server and the Mac app fetch + disk-cache the image, so hosts without CORS work; `viaRelay()` in storage.js, used by `loadImage`, localLeague and `faceSrc`; not in the offline file), and Players without a photo get a drawn portrait in the menus (`portraitSrc` in ui/faces.js: a deterministic SVG from the id / name and skin tone: head shape, hair style / color, facial hair; `faceImg(p, cls, { portrait: false })` opts out; the 3D face still paints only real photos), and `npm run fetch-faces` (tools/fetch-faces.mjs) downloads every linked photo into `public/local/faces/` and rewrites the links to file names (backups `*.bak`; failed downloads stay links). Blank/missing ratings use the position template; blank `number` keeps
or auto-assigns a number. A file may list just a few players: each one replaces the best generated player
at that position and is **pinned** to the top of the depth chart in file order (e.g. list CBs as
CB1, CB2, nickel, CB4). Implemented in `src/data/csv.js` (`parseCSV`, `importRosterRows`, `exportRosterCSV`).

### Local league spreadsheets (git-ignored, personal use)
`npm run export-league [-- folder]` writes ONE file, `public/local/league.csv` (or the folder given), keeping everything already there: older separate sheets (teams, roster, depth, coaches, uniforms,
stadiums, retired_numbers, free_agents, schedule) are folded in and moved into `backup-*/` with copies of every old file;
League → Spreadsheets → Export league.csv does the same from inside the game (as a download). Without a league save, the game loads whichever exist at startup,
in the order teams → roster → depth (`src/data/localLeague.js`). **`public/local/` is git-ignored: personal
content (e.g. real player names, logo images) must stay there and never be committed — this repo is public;
see the IP rule at the top.**
- `teams.csv`: `id,city,name,abbr,primary,secondary,accent,conference,division,logo_shape,logo_text,logo_image,helmet_logo,field_logo,play_as`.
  Rows are matched by `id` (0–31). Colors are hex.
  Alternate logos (UPDATE 6.1, `data/altLogos.js`): `helmet_logo` (the helmets' side logo) and `field_logo` (also `midfield_logo`:
  the logo at the 50) are optional images (a link or a file in logos/), saved as `team.helmetLogo` / `team.fieldLogo` = `{ image }`
  or `{ dataUrl }` (team editor upload / remove rows, a small preview under the scorebug chip); blank = the team logo; the
  scorebug and menus always use the team logo. `logoFor(t, which)` picks what to draw (players.js helmet atlas, fieldTexture.js
  midfield); `attachLogos` / localLeague load their `_img` (never saved); team-look share packs carry them. The helmet atlas key
  (`setColors`) now includes the logos, so a changed logo repaints the helmets even when the lineup is the same.
  Old sheets get the columns by themselves: `npm run dev` runs `predev` = `tools/upgrade-sheets.mjs [folder]` (pure logic in
  `data/sheetUpgrade.js`), which appends any missing team columns to the header row of public/local/league.csv [TEAMS] and
  teams.csv (rows untouched, the old file kept as `*.before-upgrade.csv`, quiet when nothing is missing). `npm run export-league`
  now keeps the book's FREE_AGENTS, SCHEDULE and stadium sites (it used to write them empty). `conference` = Liberty|Frontier, `division` = East|North|
  South|West. `logo_shape` = circle|shield|diamond|hex|star|triangle. `logo_image` = optional file name in
  `public/local/logos/` (PNG/JPG/SVG) that replaces the generated logo. `play_as = Y` picks your team.
  If you change an `abbr`, change the `team` column in roster.csv/depth.csv to match.
- `roster.csv`: format above. A team with 40+ rows is a **full roster** (replaces the generated one);
  fewer rows = partial (pinned starters).
- `depth.csv`: `team,slot,players[,names]` — `players` = jersey numbers in order, space separated;
  `names` is informational only. Slots: QB HB FB WR TE LT LG C RG RT LE RE DT LOLB MLB ROLB CB FS SS K P KR PR.
  Formations use WR1–3, TE1–2, CB1–3 (CB3 = nickel), DT1–2, etc. Unlisted slots are filled automatically.
- `league.csv` (one file for everything, `data/leagueBook.js`): sections LEAGUE (`key,value` rows: name, championship, logo_image,
  conference1_logo / conference2_logo or `<conference> logo`; images are links or files in logos/, kept as `LEAGUE.logo.image` /
  `confLogos[i].image`, loaded by `attachLogos` / localLeague), TEAMS, ROSTER, DEPTH, COACHES, UNIFORMS, STADIUMS,
  RETIRED_NUMBERS, FREE_AGENTS, SCHEDULE, each starting with a `[NAME]` marker row followed by that sheet's own header and
  rows (padding commas and blank rows are fine). Loaded instead of the separate files when present; FREE_AGENTS / SCHEDULE
  are used when a franchise starts (`localBook`). League → Spreadsheets exports / imports it; `npm run export-league` writes it.
  Imports also take other leagues' sheets: any two conference names (become `CONFERENCES`), web URLs in `logo_image`
  (loaded with CORS, else the generated logo), extra uniform kinds `throwback` / `color_rush`, salaries in dollars or $M,
  24-hour kickoff times (`20:20` → `8:20 PM`), duplicate numbers across offense / defense. Exports write salaries in dollars
  and team stadiums with kind `home`.
Home team priority: `?home=<index|abbr>` > `play_as` > the single team in a partial roster file > default.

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

### Player of the Game (plan H5)
`src/game/potg.js` (`playerOfGame(match)`, pure, deterministic; `potgScore`, `potgLine`) picks the best individual line from `match.stats.players`
(pass yds/25 + TD*4 - INT*2 + rush yds/10 + TD*6 + rec yds/10 + TD*6 + tackles + sacks*4 + defensive INT*5 + FF*3 + FG*2; winners x1.15) and
returns `{ rid, team, name, pos, line, score }`. `Screens.gameOver` (src/ui/screens.js) shows it as a `.pg-potg` card (face via `faceImg`, team
color bar, "PLAYER OF THE GAME") under the score banner on every final screen (not at halftime). Test: tests/potg.test.js.

### Tackle system (plan A0, Dec 2026)
`sim/tackleStyle.js` is the one place a tackle's look is decided: `tackleSituation(sim, d, c, o)` (angle front / side / behind, closing
and runner speed, sideline / goal distance, helpers), `pickTackleStyle` (dive, shoulder for big hits / hit sticks / a true head-on
collision at 10+ yd/s, wrap (A1's roll, odds unchanged), drag from behind, else low 30% / form), `setTackleStyle` puts it on both
players (`tstyle`) and opens a `sim.tackleLog` entry; `noteContact` marks first contact (`contactX`), `closeTackleLog` (play.js, when he
is down or scores) fills yards after contact. players.js `tackleStyle` / `impactFor` read `tstyle` (`STYLES[k].render`), the old guess is
only a fallback; replays carry it (replay.js PF 12). New variations (trip, hip drag, push-out...) = a row in `STYLES` + a branch in
`pickTackleStyle`. `node tools/tacklemix.mjs --games 16` (share, mean / median yards after first contact, `post` = yards from this tackle
starting to the spot): shoulder 27%, wrap 26%, form 13%, drag 13%, trip 8% (post 1.7), dive 8% (post 0.6), low 5%; ~1.0 yd after contact.
Trip (A2): a successful dive from behind / the side on a runner going 3.5+ yd/s with no other defender near (60%) clips his feet:
`startTrip` (tackling.js) leaves the diver lying behind him and gives the runner `c.trip` (0.18-0.32 s stumbling on along his line at
0.35 of his speed, slowing: play.js integrate), then `completeTackle(..., { trip: true })` drops him forward (the tackler isn't moved
onto him); a defender inside 1.15 yd finishes it first (`updateTrip`). anim `trip` (players.js: pitching forward a little more each
stride, the clipped leg kicked up behind, the free arm flung out ahead). Stagger (A6): a broken arm tackle with no move of his own from
the side / behind (60%) sets anim `stagger` (`c.stag` = side, held 0.6 s): he lurches away from the hit, hips down, the free hand
reaching for the turf, then runs on; visual only (the broken tackle's speed cap was already there).
Reach (A8): play.js `tackleCarrier`: a ball carrier going down forward (`fallDir.fwd` > 0.3) with the goal line inside 2.2 yds or the
line to gain inside 1.8 (offense only) stretches the ball out 75% of the time (`c.reachOut`): `carrierBallPos` adds 0.45 yd ahead
(the spot and the goal-line plane use it), players.js lifts the ball arm out past his helmet and `carryPoint` puts the ball in that
hand. ~3 a game. Check: `PROPS='{"reachOut":true}' CARRIER=1 node tools/shots/pose-live.mjs R falling:0.4:HB:side`. Not in replays.

More tackle pieces (Dec 11 2026, plan A3 / A5 / A7 / A9 / A11 / A12 / A14; counts per CPU game from `node tools/tacklemix.mjs`, which
now also prints the events below):
- Hip drag (A3, style `hipdrag`, render `drag`): a side tackle on a runner going 2.5+ yd/s away from the sideline (60% of those) swings
  him round by the hips: `c.swing` turns his facing ~1.6-2.1 rad toward the tackler over the fall (play.js `updateTackledCarrier`) and
  `fallDir` = { fwd 0.35, side toward the tackler }; the spot follows (fallDir is in his frame). ~4% of tackles (`hipDrag` event).
- Gang push (A5): the second man who finishes a wrap shoves the pair his way (1.2-3.2 yd/s on top of their momentum, ~0.5-1 yd;
  `gangPush`, ~20 a game).
- Fall forward (A7): a soft head-on / angled tackle (not a big hit, trip or shoulder) on a runner going 3+ yd/s: he falls forward
  through it (fallDir fwd 0.9, +1.2-2 yd/s downfield) with odds 0.45 + 0.012·(his strength / break tackle / bulk edge), 12-75%
  (`fallForward`, ~5 a game).
- Push out (A9): the sideline shove that already pushed runners out now shows: the pursuer's `shove` pose (both hands punching,
  players.js; anim.js holds it 0.45 s) and the runner's `stagger` away from him, once a play (`c.shoved`, `pushOut`, ~3 a game).
- Whiff dive (A11): a CPU defender who misses at 4+ yd/s closing speed lays out past the runner 35% of the time (the
  `tackle_dive` move toward where the runner was, `tackleCd` 2 so it can't tackle; `whiff`, ~7 a game).
- Big-hit beat (A12, main.js `hitSlow` / `slowK`): a `bigHit` in a game with a human (not fast, watched, sped up > 1.5x, kicks or
  online) drops the game speed to 0.3x and eases back over 0.6 s of real time (sim ticks and the animation clock together, so
  nothing slides). ~3 a team a game.
- Goal-line pile (A14, `pileOn`): inside 2.5 of the goal line or 2 of the line to gain within 3 yds of the line of scrimmage, more
  defenders land on the pile (2.8 yd, 85%) and the runner's own men behind / beside him pile in too (`scrum` event).
- Incompletions (B1): a pass that hits the turf (or a throwaway) skips on at half its speed and kicks up (vy >= 1.4) before the
  loose-ball bounces take over (passing.js `incomplete`).

### Field and sky (Dec 11 2026, plan F1 / F9 / F10)
- Turf wear (F1): stadium.js keeps a field-sized canvas (`TW_PX` 4 per yd; R = trampled, G = divots, strokes add up) that the field shader
  reads: trampled grass loses its mowing sheen and goes a dull brown-olive, divots are dark brown chunks (grass only; artificial turf scuffs
  grey at ~0.35 strength, rain / snow make it dark and wet: `setTurfSurface`). renderer.js `wearTurf(sim)` (every 3rd draw, not in snow:
  snow has its own tracks) stamps each player's path every 0.9 yd (x1.6 near the ball, x2 near the goal posts), a divot on hard cuts and
  where a body lands. Cleared on `setConditions`. Uploads ~2.5x a second.
- Clouds (F9): the sky dome shader draws a 4-octave value-noise layer (`uCover` 0.25 clear / 0.85 rain / 1 snow / 0.1 clear night, dusk lit
  orange-pink, drifting with the wind; set in `setConditions`).
- Rain on the lens (F10): `renderer.lens` ShaderPass after OutputPass: up to 14 drops bead, refract, slide down and respawn (dark rim, a
  small glint); `setLensRain(k)` (1 in rain games), off on 'low' quality; `renderer.lensCamera = false` mutes it.
### Broadcast bits (Dec 11 2026, plan E2 / E4 / E5 / E7 / E8 / D14 / D15)
- First down (E7 / E8): main.js `result` → `renderer.lines.pulse()` (a pale band widening at the line's old spot over 0.8 s, lines.js
  `pulseMesh`) and `hud.note('FIRST DOWN', team)`.
- Kick camera (E4 / E5, camera.js phase `kickcam`, broadcast mode, CPU returner): high behind the kicking team rising with the ball, then
  eased down behind the returner looking upfield. E2: on a score from carry / breakaway / kickcam the camera follows the scorer 0.8 s more
  (`focus.td`) and eases into the celebration.
- Penalty walk-off (D14, presentation.js `penWalk`, spotting phase `old`): an accepted foul of 5+ yds: an official walks to the old spot,
  picks up the ball and walks it off at 2.6 yd/s. Sideline reactions (D15, `bigPlay` / `sideReact`): touchdowns, big hits, sacks, picks and
  20+ yd gains: the team's head coach claps / cheers, coordinator fists up, reserves cheer; the other side's coach is frustrated (1.5-3 s).
### Defense follows a flip (Dec 15 2026, from the owner's clips)
When the offense flips its play at the line (RB / the pre-snap menu), the session mirrors the defense too (`session.flipDefense()` ->
playbook.js `mirrorDefPlay`: alignment mirrored, `_l` / `_r` zones and man L# / R# swapped, `__flip` id; twice = the original), so the
coverage and blitz sides follow the strength; the scorebug note reads FLIPPED · COVERAGE FOLLOWS. defense.js ends' contain side reads
`sim.defPlay.flipped` (LE is on the right then). `BOTHFLIP=1` / `OFFFLIP=1` / `DEFFLIP=1 npm run sim` compare. tests/defFlip.test.js.

### Pose cue module (Dec 15 2026)
The situational pose overlays (cuesD2, eventCues, qbCues2, lineCues / lineCues2, accents, kickCues, offensePost, offenseCues, backCues,
passCues, polishCues, defCues3, kickCues3 and their helpers) live in `render/poseCues.js` (players.js imports them; they import
`ONFIELD` / `GAIT_PH` / `BRACE_NO` / `bump` / `pointArm` / `sideOf` / `CUTBACKS` back). players.js went 5,448 -> 4,340 lines. New cues go there
or in another module like it, not in players.js.

### Line and QB poses (Dec 11 2026, plan D1 / D5 / D6 / G7, players.js)
`kickSlide` (pass-blocking linemen, first 0.62 s: outside foot back and out, punch at ~0.4 s; tackles full, guards 0.6, center 0.3),
`getOff` (first 0.35 s after the snap: low pads, long first step, arms ripping), QB drop rhythm in `qbCarriage` (hip / shoulder swing, a
gather at the set), `tired`: odd ids stand with hands on hips. Pass rush (G16, blocking.js): pass-block shed rate x1.45, x1.7 after 1.5 s.

### Batch 12 (Dec 12 2026)
- Play art (render/playArt.js `strip`): routes are constant-width ribbons with miter joints (capped 2.2x), a thin dark edge and a crest; a
  disc in the receiver's button color at each route start (`badge`); man coverage = a thin line with a dot on the receiver; blitzes are
  thicker red with a bigger head (`bigHead`). Zone labels sit toward the deep side of the ring (`lx` / `lz`). A re-line-up (hot routes,
  audibles) keeps the art up (main.js `artReleased`).
- Crowd (stadium.js crowd shader): fans stand one by one past ~0.5 excitement, some jump past ~0.78, arms vary per fan; `crowdWave(x, z)`
  sends a ripple out from a scoring end (main.js on every score). Sideline props (sideline.js, 4 draw calls, ~2.4k tris): tripod TV
  cameras + operators, a camera cart, equipment trunks, a medical tent and a kicking net per team.
- Poses (players.js): juke = two beats (plant wide and lean, then snap the other way), spin = deep crouch with the free arm out,
  `stiffArmed` = the defender a stiff arm lands on snaps his head back and flails. `toetap` (passing.js sets it on a toe-tap catch,
  held 0.7 s): ball high, leaning out, feet dragging. A diving receiver (`p.diving`) lays out flat with both arms out.
- Cuts (main.js `breakCut` / `finalCut`, `cutsOk()`: a human game, not fast / watched / practice / online / sped up): the two-minute warning and
  the end of Q1 / Q3 cut to `renderer.craneShot` (a crane over the end stands sweeping in toward midfield, 2.5 s; the D&D tag hides while
  `boardT` runs); game over shows `renderFinal` (a high slow orbit of the bowl, light show, crowd by the result) for 3 s before the final screen.

### Backs in pass protection (Dec 2026, the owner: "running backs don't do anything while blocking")
offense.js `backProtect` (HB / FB with a pass_block task and nobody to block, not max protect): each back rolls a plan once (`t.plan`):
stay in all play (`STAY_IN` 60%: slides up to a yard to mirror the nearest unblocked defender in front, eyes on him, picks up anyone who
comes through the normal free-rusher pickup), chip (25% of the rest: shoves the nearest rusher a lineman is blocking, `chip` event, then
releases) or check-release into the flat at ~1.3 s (`makeRoute` 'flat', `task.checkdown`: qb.js scores him down until 2.6 s, the last
read). Measured: idle time 33% -> 14%. Sacks fell (2.5 -> ~1.6 a team per game, sim 8.7% -> ~5.4%): most of the old extra sacks were the
QB holding the ball with no outlet until `plaster` collapsed the pocket. Retuning the rush for working backs is plan item G16.
Fullback depth (same day): `place()` uses the FB depth chart whenever anyone healthy is on it; `fbFallback` only fills an empty chart
(it used to ignore the owner's chart whenever the roster had no listed FB). Depth lists drop ids no longer on the roster.

### Creep read (Dec 12 2026, the owner's exploit)
A human who walks a non-lineman up to the line before the snap (LS, `p.userMoved`, within 2.5 yds of the line and 9 of the QB) used to
get free sacks (nickel / safety on the edge: 13% sacks, 9-13% his own). offense.js `readCreep(sim)` at the snap (pass plays, no screens):
`sim.creepRead` = his id, the line slides toward him (`sim.creepSlide`, used by `assignProtection` when no slide was called), and with
chance 0.35 + QB AWR x 0.005 the nearest back / TE becomes a `pass_block` on him (`task.creep`, kept by assignProtection); qb.js goes hot
the moment he comes free. `node tools/creepbot.mjs [--plays 150]`: his own sacks 1-3%, team sacks back near the 7% baseline. CPU games
never set `userMoved`, so sim / games numbers are unchanged. tests/creep.test.js.

### Uniform details II (Dec 12 2026, plan J3 / J7 / J10 / J12 / J14; body.js + players.js)
Socks get fine knit ribs and ankle creases; about 40% of sleeve wearers get a compression sleeve on the forearm with a printed
pattern (`COL_STYLE`: rings / one stripe in a contrasting team color; `p.look.sleevePattern` 'rings' | 'stripe' | 'none'); eye black is
a smear or two short stripes (`COL_LOOK.x` 1 / 2; `p.look.eyeBlack` true | 'stripes'); rain games darken and gloss the cloth
(`players.setWet(k)`, main.js 0.55 -> 1 over the game); each slide / dive adds a grass streak down the outside of one thigh and hip
(`COL_STYLE2`, `players.slides`). `TEX_W` is 77. Check: `WET=1 SLIDES=3 node tools/shots/pose-live.mjs J stand:0:QB:thighL stand:0:QB:armC`.

### Batch 18 (Dec 12 2026): weather on the field, crowd, cameras
- Puddles (O14, stadium.js): in rain a noise mask (`PD_PX` 4 per yd, `PUD_LO` / `PUD_HI`, more between the hashes and by the sidelines)
  makes dark, flat, glossy patches with a faint sky reflection (`setPuddles(k, sky)` from `setConditions`); `puddleAt(x, z)` feeds
  footstep splashes in spray.js (`splash` kind, runners over 3.2 yd/s, capped). Snow (O15): yard lines, hashes and borders are brushed
  to ~9% snow in the snow mask (`brushLines` in `clearWear`). Blowouts (O9): Q4, margin 21+, under 8:00 → `stadium.setBlowout(k)`
  thins up to 80% of the upper deck (crowd attr `aUp`, `uThin`). Signs (O8): 303 fans hold original signs from one atlas repainted in
  `setTeams` (home colors / city), raised with excitement (+1 draw call, ~1.2k tris).
- Cameras: N8 `goalline` phase (snap inside the 3, CPU carrier within 4 yds of the goal: low in the end zone looking out; skipped
  when the human carries, it would flip his stick); N11 long field goals (45+) cut behind the posts for the last 35% of the flight;
  N12 kick returns use the `breakaway` side-on shot once the returner is 10+ yds upfield and clear (`retStart`, `focus.dir`); N15 the
  chain crew jog to a far new spot (lines.js gear speed 3 -> 7.5 yd/s by distance). All behind `cutsOk()`, not in 2-player.

### Batch 20 (Dec 12 2026): offense poses, penalty visuals, cuts, stadium variety
- Offense (players.js, render only): play-action ride and pull (K1), receiver jab before a break (K7), stalk-block crouch (K9), cut-back
  plant (K10), fullback lead shoulder (K16), pulling guard square along the line (K17), double team hip to hip (K18); renderer.js snaps:
  under center the ball rises and turns into the hands, shotgun snaps spiral (K14). Check: `node tools/shots/k-anim.mjs fake route stalk ...`.
- Penalties made visible (main.js `flagGestures` → players.js `gesture(id, kind, sim, target)` / `holdGesture`): DPI `grab` + receiver
  `jolt`, holding `wrap`, roughing `shove`, offsides `lunge`; delay of game = folded-arms signal + DELAY OF GAME on the board; 2-point
  results `cheer` / `dismay` (session `result` event carries `isTry`). Kneels: the defense gets task `stand` (play.js, the only sim
  change). Hail Mary: everyone within 5.5 yds of the spot leaps; sneak linemen churn; the fake-FG holder kneels, then stands at the snap.
- Cuts (all behind `cutsOk()` and not 2-player): replays end with 1.4 s at 0.45x and a push-in; replay presets End zone high / Skycam
  follow; 3rd down in a big moment (Q4 within 8, red zone) cuts 1.4 s to the QB's face / the MLB (`renderer.faceShot`); rain / snow
  first kickoff and night half starts get an aerial (`renderer.aerialShot`); the home-TD crowd shot is tighter. `renderer.benchShot`
  after turnovers exists but is off (`BENCH_CUT` in main.js) until the sideline staff are real bodies.
- Stadium (stadium.js): night skyline band (one cylinder, `skylineMat`, hidden in domes); `team.stadium.bowl` oval / horseshoe (open -x
  end, `uOpen`) / steep, default from the team id; dome ceiling with light rings (`roof: 'dome'`); the video board shows a mini field
  with the last play's arrow (`match.lastPlayPath`); ribbon chevrons on scores and a team-color 3rd-down message; artificial turf rows +
  pellets; end-zone patterns at 80-90% alpha (fieldTexture.js).
- Batch 21: players.js `accents()` (run beside `rushMoveOverlay`, before the feet IK): linebacker scrape / fill, disguised safeties creeping
  and bailing, chasers coasting after the whistle, fair-catch wave, gunners vs jammers, coverage break-down near the returner, blocked-kick
  jump (`kick.blockedBy` / `blockedAt`, fields only), onside scrum; `rushMoveOverlay` gives swim / rip / spin / bull their own shapes and a
  beaten blocker skids back on a bull rush.
- Menus (batch 22): play-call cards lift / glow on hover (P1); screens fade / slide in on open (`prefers-reduced-motion` off) (P2);
  index.html `#boot` loading card (field SVG, progress, rotating tips; main.js removes it) (P3); post-game leader rows get photos (P5);
  the pause menu shows a blurred 320x180 snapshot of the game (`--snap` on `.pz-screen`, taken ~300 ms after pausing) (P6).
  Small windows: the quick-start card is hidden during the intro and shrinks under the hint bar below 900 px (Q7).

### Uniform details III (Dec 12 2026, batch 23; body.js + players.js, render only)
Printed numbers get a stitched twill edge; shiny pants (metallic / satin colors) get a sheen; cleats a second accent color, white tape on
some linemen; some skill players wear a towel on the front of the hip that sways with the run; QBs / centers in cold games wear a hand-warmer
pouch; the shoulder-pad edge lifts with a raised arm; hard falls untuck the jersey hem a little (`COL_STYLE3`, `TEX_W` 78, `players.tuckAll()`
at halftime / new game); a warm skin rim at arm / neck edges; snow sticks to the back of a player who lay in it. Poses: QB head-first dive
near the line, a rare hurdle over a low diver, the TE / back chip punch (`p.chipT` from offense.js).

### Game rules pass (Dec 12 2026, batch 24, plan G8 / G9 / G13 / G14)
Illegal block in the back (`ibb`, fouls.js `rollReturnFoul` from blocking.js while a `kr_block` blocker is beaten behind the coverage
man, `applyReturnFoul` puts it on the result: 10 back from the spot, a return TD wiped out, declined if the play ended farther back;
`r.ibb` → session stats + message). Holding flags carry `run`. CPU audibles (`session.cpuAudible()` right before a CPU snap): vs a shown
blitz / sim / crowd look the QB checks to a quick pass or max protect (0.1 + 0.007·(AWR-55)). Two-point tries ~60% quick passes. Match
`penaltyRunoff`: an offensive foul with the clock running in the last minute of a half, defense ahead = 10-second runoff unless the offense
burns a timeout. `shouldKneel` never inside the own 4. tests/g8g14.test.js.

### Batch 27 (Dec 13 2026)
- Sideline staff (sideline.js): wider torsos with arms and hands, a neck and skin-tone head, hair or a team-color cap with a brim, shoes;
  one more instanced draw, ~240 tris a figure. `BENCH_CUT` (main.js) is on again. A review booth (`MONITOR`: pedestal, screen, hood) on
  the visitors' sideline: while `session.state === 'review'` the referee walks over and bends under the hood (presentation.js).
- Horseshoe bowls (stadium.js `openEnd`): a plaza, lamp posts and a far skyline plane past the open -x end (ground plane 900 x 700).
- Officials (presentation.js): after a TD the nearest free official jogs to the scorer and takes the ball (`ballAt.ref`, N13); an
  accepted flag first gathers the referee and three officials in a ring at the spot for `HUDDLE_T` 3 s (N14). A coach's challenge
  throws a red flag (renderer `challengeFlag`, `flagRed`, coach pose `sig_flag`); the scorebug note says ⚑ CHALLENGE / UNDER REVIEW.
- Modes: practice "Opponent's play: You pick it too" (`practice.pickOpp`, session `oppPhase`), Gameday GAME PLAN VS card
  (`franchise/tendencies.js` `opponentTendencies`), career game log letter grades (`gradeLetter`), drill Open-Field Tackling (MLB vs runs,
  medals 300 / 600 / 900), scenarios Goal-Line Stand: Inches / Fourth and Goal. Onside recovery ~10% (`recoverTry` 0.26; `node tools/onside.mjs --n 600`).
- Animation QA: `NODRAW=1 node tools/shots/anim-qa.mjs [secs] [url]` (default port 5193): frame time / draw calls / triangles, foot slide
  per 1000 planted foot-frames (fail > 100; ~50, worst: run in replays), torso clipping (fail > 3 per 1000; ~0.6, block + block), ball to
  hand p95 live / replay (fail > 0.45 yd; ~0.4). players.js keeps ankle joints in `_ft` for it.

### Broadcast graphics II (Dec 13 2026, batch 28)
Intro: `hud.lineupCard` shows each team's starting eleven on offense and defense with photos (home 3.2-6.2 s, visitors 6.4-9.4 s;
main.js `lineupOf` from the depth chart, no repeats) after the weather card (`introCard('weather')`, first shot). `hud.stripNote(team, name,
line, secs)` = a strip over that team's end of the scorebug (post-play strip look), only when `gfxOk()` (not fast / watched / practice /
sped up): drive summary after each drive (X2), 3rd-down record at the line (X3, RED ZONE · inside the 20), a player's game line on his
second big play (X4), timeouts left at the two-minute warning (X10). Halftime in a human game plays up to 3 first-half highlights from
`session.highlights` before the halftime board (B skips). Every other human-game timeout cuts to the calling team's head coach (`coachShot`).

### Locomotion touches (Dec 12 2026, batch 30, players.js, render only)
`footwork` kinds `start` (first steps from under 1.2 yd/s: pads over the feet, arms drive), `stop` (braking > 11 yd/s² from 4.5+: hips sink,
arms out), `burst` (a `plant` that ends at speed chains into 0.32 s of harder arm drive); `locoPost` after the gait: tired (< 0.5 energy)
players jog heavy, linemen roll hip to hip walking to the line, receivers jogging back look to the sideline, a carrier on a sideline run
glances back at the nearest pursuer. anim-qa unchanged (foot slide ~45-50 / 1000; the worst slides are still runs in replays).

### Light and crowd pass (Dec 13 2026, batch 29)
renderer.js: a soft contact blob under each drawn body (`this.blobs`, one instanced draw, from `players.drawnAt`, lighter at night /
snow); slow eye adaptation (exposure +-5% by how much stand vs turf is in view, ~1.5 s); the grade pass adds a dusk sun glare toward -x,
a tiny chromatic fringe in replays (not on low), a 9-tap whip blur when the camera turns > 1.6 rad/s (high only); `setPackage(id)` from
main.js tints prime / holiday packages; the ball's shadow shrinks and darkens as it comes down. stadium.js: puddles at night reflect the
light banks as streaks; end zones keep more of the light pool; crowd heads turn toward the ball (`setBall`, `uBall`); a visiting-fans block
in the +x/+z low corner (away colors, no towels); blowout fans walk up the steps before they vanish; rim flags and goalpost streamers
flap with the wind (`setWind`, one cloth ShaderMaterial + one pole mesh).

### Pyro and gear extras (Dec 12 2026, T4-T6 / U / W13)
render/pyro.js `Pyro` (one Points pool, glow adds light, smoke is see-through grey; updated from `renderer.draw` only while live): `flames(side)`
on the end-zone wall after a home touchdown, `fireworks(colors, secs)` over the bowl after a home win (not in domes); both only after dark,
not neutral / fast / practice / sped up (main.js `pyroOk`). Check: `node tools/shots/pyro.mjs <dir>`. Gear (body.js `COL_STYLE4`, TEX_W 79):
sagging socks, knee braces, rib protectors, wrist tape patterns; linemen's back towel (the towel part); `p.look.socks /
kneeBrace / ribs / backTowel / tape` override. Face-mask fouls: the fouler's `mask` hold gesture, the target's `jolt` (main.js `flagGestures`).
Final cut (E11 / X6): main.js `finalCut` draws in the menu branch (the game branch now skips `app === 'over' && finalCut`; before that the
orbit never showed): ~3 s orbit, then `POTG_CUT` 2.4 s pushing in on the player of the game (`playerOfGame`) if he was on the field, HUD hidden.
Stadium (Dec 12): drum line (+x low stands, `drumTick`), sideline LED boards (`ledTex` = a clone of the ribbon canvas), rain sheets under the
light banks at night (`setAtmos({ rain })`, faded when seen edge-on). Contact poses in players.js `accents`: pancake (run-block `eg.bal` 5+),
backside cut block, stiff-armed defender falling back, a wider spin.

### Batch 31 (Dec 12 2026, plan AA-AJ)
- Replays: auto replays freeze 0.7 s at the catch (`ReplayPlayer.catchTime`, AF1), draw a yellow telestrator line along the ball's trip on
  15+ yd plays (`ballPath`, X13), and a play that opened on the pylon runs a second time from the Reverse angle (AF2, `r.second`).
- Camera: a long count at the line eases the presnap shot up to 8% closer (`focus.count` = `presnapT - LINEUP_T`, AF6).
- Stadium: team tunnels in each end wall (`tunnels`, the run-out starts at x = +-69.5; the open end of a horseshoe has none, AG1); a plain
  airship circling day games (`airship`, hidden at night / in domes, AG3); plowed snowbanks against the walls in snow games (`snowbanks`,
  `setCold`, AG9); heater steam drifts downwind (`sideline.setWind`, AG5).
- Rookie difficulty: CPU -5 / human +3, CPU tackle -0.04 (AI1; human 9.5 yds/play vs Pro 6.6). `npm run sim` prints sacks after 4 s (~15-19%).
- Poses: QB eyes through the read order, ball high stepping up, flat throwaways, defenders drive on the throw, QB cheers his TD pass, a clap
  after a drop (AD / AB8); shoulder into contact, wrap churn, ball reached forward, head snap, wet skids, ankle grab, out-of-bounds high
  step, look back near the end zone (AC); line fire-out, double-team squeeze, deeper rip, arm-over shed, screen stalk drive (W).

### Batch 32 (Dec 13 2026)
- Sim: holding on long runs (AI9, blocking.js: a blocker still engaged near a runner 8+ past the line, ~0.4 a game).
  `node tools/fourthlog.mjs` prints trailing-in-Q4 rows (late and behind the CPU goes for it ~73%).
- Line play (players.js `lineCues` / `accents`): two-point edges, re-set after motion, pullers look for a man, combo climb, rushers'
  hands up at the throw, two-gap nose, blitzer timing (AE). presentation.js `BIG`: downed linemen always get a hand up, linemen walk
  back slower with hands on hips.
- Gear / faces (body.js `COL_STYLE5` / `COL_STYLE6`, `TEX_W` 81): hem flap, waist bunch, bicep bands (`p.look.bicep`), torn sleeves
  after 9+ falls, blinks, face variety, coach glasses / sideburns, cleat laces, captain-patch stitching. gait.js `g.lead`: the head
  leads a cut. spray.js `sweat` on big hits.
- Ball (renderer.js): one-frame squash at a kick, a fumble leaves from the hand, the official turns the ball in his hands; players.js:
  the carrier switches arms only away from defenders (`armShut`), `goalleap` dive at the goal line, pile bounce in `stackLift`.
- sideline.js: a ball boy holding a ball at each end of each team area (`BOYS`).
- Catches: back-shoulder reach (AD5), toe drag in the end-zone corners (AD9). End of half in a human game: both teams jog to their
  tunnels for 3.4 s before the halftime board (main.js `halfWalk`, presentation.js `tunnelWalk`; the sim waits). Sideline dancers
  (sideline.js `DANCERS` 7 a team, pom-poms, `dance(dt, excitement)` from `stadium.update`).

### Batch 33 (Dec 13 2026)
- Stadium: wet goalpost pads (`paintPad`, darker with puddles), orange 20 / 10 / G wall markers (one atlas draw), phone lights in calm
  night crowds (crowd shader `uPhone`), wet seat treads (`uSeatWet`), lamps flicker on in a night intro (`renderer.lampsOn(t)`).
- Camera: replay angle Defense (behind the defense); camera shake only on big hits (0.5) and tackles past power 0.85 (cap 0.25);
  deep passes pin the shot less (`focus.air.deep`).
- Sim: a missed pass-rush move may be followed by a different one after 0.7 s (blocking.js `d.rushFail`, once, +0.08); the CPU QB
  pump-fakes once on out-and-up / zig routes (qb.js, `pumpFake` exported from human.js); tired offensive lines false-start more
  (penalties.js `legs`); punts landing inside the 15 fair-catch with cover men within 12 yds (kicking.js).
- Poses (players.js, render only): `backCues` (backs), `dbCues` (DBs / backers), `kickCues` (special teams), `lineCues2` (stance rock,
  kick slide, club, beaten blocker lunge, goal-line stance...). Uniforms IV (body.js): number shading over the pads, folded sock cuffs
  (`p.look.cuff`), sleeves ride up, rain cling, snow streaks on the pants, glove stains on linemen; halftime halves the dirt.
- Batch 34: end-wall clocks (stadium.js, repainted in `setBoardGame`), concourse glow over the upper fascia at night, an afternoon
  stand-shadow band on the +z side of the field (`setAtmos` `shade`), instanced pylons that lean when a body brushes them
  (`stadium.setBodies`), chain-crew bibs brighter at night (`players.setNight`); cameras: the D&D tag slides in after a change of
  possession (`ad-slide`), every other CPU kick from beside the posts (`focus.endzone`), a push-in on the huddle on 3rd & 7+
  (`renderer.huddleShot`), the scorers walking off after a TD (`renderer.walkShot`).

### Batch 35 (Dec 13 2026)
- Poses (players.js, render only): `passCues` (QB pre-snap eyes / hands, play-action hand, slides, low scoops, eyes upfield, TE brace,
  first-down point), `defCues3` (backer points, end twitch, sack swat, pick scan, tired linemen), `kickCues3` (FG wall, holder's hand,
  snapper set, uses `kick.launchT`).
- Broadcast: `m.twoPt` (session presnap on a try that isn't a kick) → the D&D says 2-PT TRY / PAT; the D&D tag goes red inside the 20
  (`ad-red`) and its play clock flashes at 5 (`ad-late`); a turnover shows a TURNOVER MARGIN strip; the second-half kickoff gets the
  `logoCard` sweep.
- Uniforms V (body.js): sleeve stripes ride up and stretch on a raised arm (COL_FLEX arm raise), knee-pad outline by knee bend, back
  collar frays after many falls (COL_STYLE5.w, same owners as torn sleeves), sweat collar, dirt on shoulder-pad tops (COL_LOOK.w),
  mud on cleats in rain, half the plain wristbands in the trim color, glove grip shine at night (`BODY_UNIFORMS.night` from
  `players.setNight`), back number shaded by the pads at dusk.

### Tackles III and ball physics (Dec 13 2026)
- tackleStyle.js: `spindown` (side hit at speed, half a turn via `c.swing`), `collar` (slow catch-up from behind, falls back), `sandwich`
  (`sit.opposite`: a second man inside 1.6 yd from the other side; render: folds at the waist), `lift` (`sit.size` = tackler strength +
  bulk edge > 18, head-on: driven back a yard, render: off his feet). tacklemix: lift ~3%, the rest ~1% each.
- Kick bounces (kicking.js, the owner: "squib ... bounces and goes 20 yards to the right"): the first hard landing sets `b.line`; each hop
  is a belly skid (low, ±0.06 rad) or a point hop (higher, slower, ±0.22 rad), always within 0.3 rad of `b.line`; soft touches after
  that roll with friction (6 yd/s², wet 9) instead of re-bouncing every tick; wind only while the ball is up; a batted ball gets a new
  line. Onside kicks keep the old wild hops. `node tools/kickbounce.mjs [--squib 1]`; tests/kickbounce.test.js. Fumble hops turn ±0.7 rad.
- Ball look on kicks (renderer.js): punts spiral along the flight, kickoffs / FGs turn end over end, on the turf it tumbles with its
  speed (faster after a point hop, `b.hop`) and settles on its side.
- Batch 36 (Dec 13 2026): catches (passing.js): a hit arriving within 0.3 s of the catch can jar it loose (`jarred`), ~7% of contested
  catches bobble (`bobble`, a second grab at 0.8), a ball behind a moving receiver -0.04; catch base 0.50 -> 0.51 to keep ~61-63% cmp (back to 0.50 Dec 13: 64% cmp / 26.8 pts had crept in; now 61% / 25.1).
  Kicks: muffed punts (`muff`, `k.muffed`: live loose kick either side recovers), fair catch interference (`fc_interference`, a
  KICK_FOUL). Tackling: CPU spin out of a wrap (one roll per wrap, `w.tries`), dead leg (carrier.js, `deadLeg`), low-agility stumble
  downs, CPU carriers tuck in traffic (`protect`), overrun cap, rally on a wrap, the wrap finisher's strip roll (`stripPf`, `strip`).
  Human switch (B on defense) aims at the pass target / the runner 0.4 s ahead. Poses (players.js `polishCues`): weight shifts,
  breathing by fatigue, heads track the ball between plays, receivers look in to the QB, tired linemen's hands slip, turn-in-place
  steps; `slap` (one knee, slaps the turf after a stop for no gain), `chestbump`, limp after shoulder / dive tackles; walk-back pace per man.
- Stadium IV (Dec 13 2026, stadium.js): kick nets (`setNet`, from renderer drawSim while a field goal is up: 12 x 10 yds behind each
  upright pair from crossbar height, rising over ~1.5 s), card stunt (`setCards`: home towels as two color bands while a kickoff waits),
  rim snow cap (`setCold`), rim banners (+1 draw), goalpost pad scuffs, tunnel haze during the intro run-out (pyro smoke), dusk lamps flicker on.

### Line play, returns, QB touches (Dec 13 2026, plan CE / CF / CG / CH / CI)
- Sim: CPU line stunts (defense.js `stunts`: end and tackle twist on ~15% of dropbacks, 30% on 3rd & 6+; the looper can't be blocked
  for 0.55 s); playside zone linemen reach on outside zone (only playside: the backside reach pushed games to 29 pts) and pullers kick
  out the first man outside the hole (offense.js); a lopsided lost rep puts the blocker down 0.9 s (blocking.js `shed`, `blockerDown`).
- Returns / tackles: a CPU kicker dives at a returner inside 2.5 yd, CPU interior rushers jump at field goals, the first onside hop is a
  pop-up or a hard skid, sideline tackles carry both men out; human dives: 0.8-1.4 yd in front = +0.10 (`timedTackle`), from 2.2+ yd
  -0.12, reach 1.5 + 0.05 x speed; ~4 s of unbroken sprint costs 6% top speed until 1.5 s off it (`sim._spr`).
- Render: players.js `qbCues2` (step-up hitch, goal-line jump pass, look-off in the windup, tuck before a sack, linemen shove after the
  whistle), push-pull on the bull rush; presentation.js: the flagged team's head coach is frustrated, reserves throw their arms up
  while a 25+ yd pass is in the air.
- Tackles / pursuit (plan CA-CC): trucks throw the tackler back (`truck`), hurdles over a front diver (`hurdle`, `c.hurdleT`), stiff-arm
  `stiffWin` / `stiffLose` (`c.stiffLost`), a safety-wrestle escape (`safetyWrestle`), cutback lanes vs overrunning pursuit (carrier.js:
  kept small, +0.2), shed-and-tackle (no reaction delay 0.4 s after a shed), edge contain on runs (defense.js). tacklemix counts them.
- Catches (plan CD): one-handed grabs (CTH 85+, `r.oneHandArm`, the ball in that hand), body catches (CTH < 65, `r.bodyCatch`), a
  knee-up tuck with a defender close (players.js `catchStyle`), a late defender swipes the hands (`swipe`, passing.js). CH8: a thin
  energy bar by the controlled player's ring under 85% energy (`players.energyBar`).
- Ball in spread hands: `carryPoint` keeps it 0.15 yd from the higher hand when the hands are 0.5+ apart (pick poses read 0.6 off);
  anim-qa prints `far from hand by anim`. A blocker thrown to goes back to his own task (offense.js `catchBall`: the bot crashed on a
  route task with no points).

### Pancakes and event poses (Dec 13 2026, plan DE1 / DA / DI)
blocking.js: a run block the blocker is winning big (`e.bal < -20`, 0.6 s in, the runner already past the defender) puts the defender
down 0.8 s at 0.1/s (`pancake` event, `sim.stats.pancakes` -> player stat `pan`, box-score Blocking tab); ~8 a game, no change to
points (gating on the runner being past matters: without it games went to 29 pts). players.js `eventCues` (after `qbCues2`) shows the sim's
trucks, hurdles (`c.hurdleT`), stiff-arm wins / losses (`c.stiffLost`), blocker knock-downs, safety wrestles (`c.ezTried`), timed dives,
stunts (`task.stunt`) and kicker dives, plus a roll after a hard fall, a three-point stance weight shift and backpedalers' eyes on the QB.

### Ball physics II (Dec 13 2026, plan DC / DG3 / DG6 / DG7)
kicking.js: a punt whose first bounce is a point hop checks up and kicks back toward the kicker 30% of the time (`b.line` flips,
`puntCheck`); field goals that reach the plane within 0.18 yd of an upright or 0.15 of the crossbar clang 60% (`fgDoink`: back out, or
over the bar 35% of crossbar hits; ~0.2 a game); `fgCoast` (from play.js in the dead state) keeps a decided field goal flying into the net
9 yd behind the posts or down to the turf. A returner already moving upfield at the catch starts quicker (`inStride`). play.js
`updateLooseBall`: a rolling fumble that a man fails to grab caroms off his legs once per man (`ballKicked`). Render: the punt spiral
wobbles in a crosswind, the ball shadow stays on while it rolls. `node tools/kickbounce.mjs` reports fumbles (`loose`) too.

### Tackling IV (Dec 13 2026, plan DB / DH)
A held runner's fall can carry him forward (`o.secondEffort`). movement.js: big bodies (bulk) turn wider above 5 yd/s. human.js: the hit stick has a timing window like the dive
(0.6-1.2 yd = `move.timed`). The energy bar also shows sprint wind. tests/tacklemix.test.js keeps the style mix in range.

### Kick and catch poses (Dec 13 2026, plan DD / DF / DG, render only)
players.js `cuesD2` (after `eventCues`): receivers look back over the shoulder for a deep ball, shield a fresh catch from the nearest
defender, a punchy squib swing, gunners swipe at the vise, everyone near an onside pop-up goes up for it. `locoPost`: runners lean into
top speed, glance back at a pursuer on any open-field run, hold the ball up crossing the goal line when clear, reach for the pylon at the
corner. kicking.js: a touchback returner takes a knee. qb.js: a very fast QB under heavy pressure runs over a marginal throw, half the
time away from the nearest rusher.

### Bootlegs (Dec 13 2026)
Boot passes were sacked 21% of the time (the QB stopped dead at the end of the roll-out and couldn't read until it was over). Now the
boot QB keeps drifting toward the sideline (offense.js `qbPass` set phase), the boot-side end / OLB crashes on the run fake for
0.35-1.25 s by awareness (defense.js `rush`), and a pressured boot QB reads on the move after 1.1 s (qb.js). Scratch check: count
`result.sack` over 600 boot plays (~10%). Reverses / boots: an aware backside edge man stays home for 1.6 s (defense.js `pursue`, DB8).

### Bodies apart, contact, penalty sequence, throws on the run (Dec 13 2026, plan EK)
- presentation.js `separate(display, helpers)` pushes drawn figures 0.6 yd apart between plays (0.75 from a man lying down, who
  never moves; help-up pairs skipped); movement.js `keepOffBodies` (play.js dead state) keeps upright men off downed bodies; the
  double-team helper stands 0.86 yd beside the blocker (blocking.js); a wrap's glued offset shrinks to 0.55 yd (tackling.js).
- Penalty choice (human): the `flag` event with `pending` cuts to the referee (`renderer.refShot`, `session.penaltyHold` 3.4 s:
  A / X wait), he signals then points at the fouling team's end (`sig_side`); then two cards (hud.js, CSS in vw off the owner's
  1920x1080 picture): `#penaltybox` Accept / Decline with the down & spot after each, on the choosing team's end (home right),
  and `#penaltyfoul` PENALTY (logo, photo, POS #, name, foul, yards, "Waiting") on the other.
- Throwing on the run (human.js `sim._stickLatch`): after a human throw the left stick he was holding is ignored for the receiver
  until it goes neutral, turns 60+ deg away, or the pass is caught / over. `npm run bot` smartTapOnRun.
- Play-call look (EK8) was reverted Dec 14 2026 at the owner's call ("the old one looks better"): the earlier play-call screen is back.
- Arm pops (EH3): players.js rate-limits every arm angle to `ARM_RATE` 20 rad/s from the last drawn frame (`_armPrev`; fresh on a new
  sim / frame gap; `ARM_FAST` anims exempt). anim-qa Q5 counts pops (a hand 0.3+ yd against the drawn body in 1/60 s of animation
  time, the QA runs at 2x): ~3.5 per 1000, mostly run > block.

### Batch Dec 13 late (plan EB-EH)
Sim: zone defenders pass off a crosser a closer teammate already holds (defense.js `zone`, last-tick claims `sim._zc`, ED3); a back with one
man to beat past 5 yds tries a move 42% and leans on the juke (carrier.js, EC9); the CPU QB throws back-shoulder on a go / fade past 12 yds
with the corner on top (qb.js `backShoulder`, AWR 72+, ~0.4 a game, `sim.backShoulder`, ED5); safeties break up to 40% sooner on a CPU QB
under 72 AWR (passing.js, ED4); stalk blocks hold while the run comes their way (blocking.js, EC8); the run-blocking slider scales pancakes
(EC7); HB / FB meeting a backer at 7+ yd/s = `leadHit` (a pad crack in main.js, EC3); `b.pancakeT` for the render (EF5). Render: punts kicked
soft / mishit / pooch turn end over end (`b.eoe`), kickoffs tumble by power (`b.pow`); poses: collar tackle (EB7), form-tackle head to the
side (EB3), back's pass-pro set (EF7), pancake follow-through (EF5), trip windmill (EB1), bottom-of-pile arm (EB9); reserves back off when
a play comes out of bounds at them (EH9). tests/kickbounce.test.js skips onside kicks (they hop wild on purpose).

### Plan 10 (Dec 13 2026)
Sim: the spy mirrors where the QB was 0-0.35 s ago by AWR (defense.js `spy`); a carrier who runs over a man lying in the hole can stumble
(play.js `bodyTrip`, once per body, by agility); stunt timing tightens with the pair's AWR (`task.stunt.k`); zone runs get combo blocks
(blocking.js `runCombos`: a free guard / center doubles a down lineman, then climbs to a backer within 3.5 yds or after 0.35 s; combo
help weighs 0.3); a CPU edge 18+ faster than the tackle's agility may counter inside once a rep (`counterInside`, ~4 a game); prevent
(or a 4+ lead in the two-minute drill) = over the top + conservative + off (`cpuCoverageCall`); a punt touched by a receiving up-man is
live (`kickTouched`); a human rush move in the first 0.2 s of contact is weaker; high catches jar loose more. Render: sideline
tight-rope lean (locoPost), ARM_RATE 14 + trunk lean / twist rate limit and engaged pairs square up at 15 rad/s (anim-qa pops 1.7 per
1000), kicks turn slower late in flight. Session: measurements use the play's own frame (`r.spotX`, `sim.dir`) and skip incompletions.
`DEFONLY=<regex> npm run sim` limits the defenses (e.g. blitzes).

### Plan 11 sim notes (Dec 14 2026)
`npm run sim` also prints cmp by throw depth, ypc by run scheme, yds/play by coverage family (zone / man, +blitz = 5+ rushers from
`pressureOf`) and separation at the throw / at the catch by coverage (zone ~6.7 / 4.3 yd, man ~4.4 / 2.2: zone's open throws are mostly
checkdowns; several coverage tweaks were tried and moved nothing, see the plan log). `node tools/rowcheck.mjs [--games 24]`: back-shoulder
throws (contest x0.4 on them, ~45% caught), forced fumbles by ball arm vs the hit, zone runs with / without a combo, sack rate by the
line's PBK. `node tools/puntcover.mjs --wind 6` (+ tail / - head). Small sim pieces: mesh fumbles (a free man within 2.2 yd of the back at
the exchange, 25%), the kicker / punter meets a returner within 12 yd, a CPU QB protecting a late lead (`clockIn`) always slides from
4.2 yd, cutback reads need AWR 72+, a back leaves a stuffed called hole early by AWR, CPU press turns off after two lost jams
(`session.pressBeat`), 3rd / 4th & 7+ rushers accelerate x1.12, a human hit stick from behind is a strip try, B-switch skips beaten men,
a held stick bursts a human rusher off a shed (4.5 yd/s), high balls favor the taller man (traffic x(1 +- 0.12 per inch)), deflections
glance away from the hitter, bad FG snaps sail high and the holder reaches up.
