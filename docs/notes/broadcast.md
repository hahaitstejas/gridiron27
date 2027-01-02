# Notes: Cameras, scorebug, graphics, sound, replay, between-play scenes

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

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

### Fonts
Jersey numbers and name plates (number atlas + name canvas in `render/players.js`, and the SVG jersey cards in `ui/screens.js`: featured player, uniform preview) use Oswald 700 / 600 (narrower block digits that fit the jersey, still very readable); everything else below is Saira Condensed.
Saira Condensed everywhere (the user's pick): menus, HUD, scorebug and canvas text (field numbers, end zones, jerseys,
logos, video boards, play diagrams). Bundled with `@fontsource/saira-condensed` (imported at the top of main.js; OFL,
offline); main.js waits for `document.fonts.load` before the renderer paints its canvases. CSS roles `--fd` / `--fc` /
`--fb` at the top of style.css. The post-play stat card sits top-left (clear of the scorebug).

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
  close-up stays; the line shows in the scorebug strips). Dec 26: it pushes in while he celebrates, and every first down / stop with
  a celebration gets one (1.6 s on a first down, so the play menu is not held up); A skips it. Timeouts cut to the video board (`renderer.boardShot(side)`, 2.4 s, the board flashing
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
- Penalties: `Hud.flag()` is a referee announcement card (foul name, who, enforcement) at the top center. Only for a foul on a human team (CPU-only games show all), never while the accept or decline menu is up (Dec 28).

### Audio (`src/audio/audio.js`, render-side like the HUD)
Recordings (CC0, `assets/sfx`) for crowd loop, cheers, groan, whistle, pad hits (+ `crack` on real collisions), kick, catch (+ `pop`) and the snap call; the rest is Web Audio synth, which also stands in while a file isn't loaded. The crowd bed is one recorded roar, low-passed and quiet when nothing happens, louder and brighter with excitement,
driven every frame by main.js `crowdLevel` (= `excite` in a
game, up for the intro run-out, low in replays, none in menus / practice / sped-up or watched games); `crowdSwell` /
`crowdGroan` react to big plays from the home crowd's side (team 0 cheers, the visitors' plays draw a groan; neutral
sites only swell); effects: `whistle` (recorded pea whistle; two blasts on pre-snap flags), `hit` (thud + pad clack by power),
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

### Player of the Game (plan H5)
`src/game/potg.js` (`playerOfGame(match)`, pure, deterministic; `potgScore`, `potgLine`) picks the best individual line from `match.stats.players`
(pass yds/25 + TD*4 - INT*2 + rush yds/10 + TD*6 + rec yds/10 + TD*6 + tackles + sacks*4 + defensive INT*5 + FF*3 + FG*2; winners x1.15) and
returns `{ rid, team, name, pos, line, score }`. `Screens.gameOver` (src/ui/screens.js) shows it as a `.pg-potg` card (face via `faceImg`, team
color bar, "PLAYER OF THE GAME") under the score banner on every final screen (not at halftime). Test: tests/potg.test.js.

### Broadcast bits (Dec 11 2026, plan E2 / E4 / E5 / E7 / E8 / D14 / D15)
- First down (E7 / E8): main.js `result` → `renderer.lines.pulse()` (a pale band widening at the line's old spot over 0.8 s, lines.js
  `pulseMesh`) and `hud.note('FIRST DOWN', team)`.
- Kick camera (E4 / E5, camera.js phase `kickcam`, broadcast mode, CPU returner): high behind the kicking team rising with the ball, then
  eased down behind the returner looking upfield. E2: on a score from carry / breakaway / kickcam the camera follows the scorer 0.8 s more
  (`focus.td`) and eases into the celebration.
- Penalty walk-off (D14, presentation.js `penWalk`, spotting phase `old`): an accepted foul of 5+ yds: an official walks to the old spot,
  picks up the ball and walks it off at 2.6 yd/s. Sideline reactions (D15, `bigPlay` / `sideReact`): touchdowns, big hits, sacks, picks and
  20+ yd gains: the team's head coach claps / cheers, coordinator fists up, reserves cheer; the other side's coach is frustrated (1.5-3 s).

### Broadcast graphics II (Dec 13 2026, batch 28)
Intro: `hud.lineupCard` shows each team's starting eleven on offense and defense with photos (home 3.2-6.2 s, visitors 6.4-9.4 s;
main.js `lineupOf` from the depth chart, no repeats) after the weather card (`introCard('weather')`, first shot). `hud.stripNote(team, name,
line, secs)` = a strip over that team's end of the scorebug (post-play strip look), only when `gfxOk()` (not fast / watched / practice /
sped up): drive summary after each drive (X2), 3rd-down record at the line (X3, RED ZONE · inside the 20), a player's game line on his
second big play (X4), timeouts left at the two-minute warning (X10). Halftime in a human game plays up to 3 first-half highlights from
`session.highlights` before the halftime board (B skips). Every other human-game timeout cuts to the calling team's head coach (`coachShot`).

## Music (Dec 24)
`audio/music.js`: rap (`assets/music/rap*.mp3`, HoliznaCC0) in the menus and title only, a new song each time; band clips (`band*.mp3`) in a game: home TD (instead of the synth horn), home FG / takeaway / sack, visitors' third down, sometimes between plays, the intro. It stops dead at the snap and a cue raised during a live ball waits for the whistle. Settings: Menu music, Band music (0 pauses, so the player's own music can play). First-time setup asks about menu music only (`Screens.musicChoice`). Owner turned down the two rap songs with words.

## Simulation / Arcade, breaks and the scorer (Dec 25, the owner: "more life... it just teleports")
- `session.settings.style`: Quick Play picks it (`prefs.gameStyle`), franchise has its own (`franchiseStyle`), online is always `arcade` (quarters 5 min). Default `sim`. Arcade = no cut scenes, close-ups or intro (main.js `cutsOk`).
- Timeout / two-minute warning: players walk into the huddle even from the line (`presentation.water`), every third drinks, trainers bring bottles (`sc_give`), and `renderer.waterShot` follows the coach shot (timeouts only, not when rushed).
- After a score (once the try is over) the scorer is mobbed at his bench (`SCENES.dap`, main.js `dap`); longer for a late go-ahead score.
- Other changes of possession rotate water / talk / board scenes. `crunch(m)` with the clock running: no scenes.
- Chain measurement: `m.measuring` / `result.close` hide the lines, the down, FIRST DOWN and reactions until the referee's signal (`CALL_T`). None inside two minutes (already so).
- No popping in (Dec 25): Simulation walks men off a kick into the huddle and out to punts / field goals (`session.walkKick`, not under 2:00); a timeout or foul at the line walks them back from where they were (`presentation.lineSim`); a change of ends cuts. Kickoffs still cut. Substitutes still swap in place in the huddle. To recheck: step `GameSession` + `Presentation.frame` at 60 Hz in Node (vite `ssrLoadModule`) and log men who move > 0.8 yd in a frame with `presentation.cut` off.
- Dec 26, cutscene library (owner: no cutscene twice in a game, max 5 a season): sideline scenes are rows in `render/sceneLibrary.js` (25, plus 8 other shots = 33), cast from the bench by `Presentation.castScene`. `sceneLedger` picks the least seen one that fits (`momentScene` gives the mood) and has not been on this game, or shows nothing. Franchise keeps counts in `franchise.scenes` (reset each season) and shows about 8 a game, spread over the game (`ledger.at`). More per game needs more rows: each adds about a quarter of a cut per game. A row only counts if a player would see something different, not the same men from another angle.

### Share a clip (Dec 26)
`ui/clip.js`: Make Clip (button on the replay, or View) restarts the replay and records the game canvas into a 720x1280 MediaRecorder video (mp4, else webm), then Share (phones) or Save. `clip.frame()` must run in the same task as the draw. Picture only, no sound. Not in highlight reels.

## Dec 26: tester run fixes
- No mid-screen banner on any score; the scorebug's bar says it (PAT and 2-point included). The TD lower third stays.
- Receiving a dynamic kickoff, the line-up camera aims 22 yards downfield of the tee (main.js), or only the kicker shows.
- Name tags hide from the whistle: the men drawn walk away from the sim's spots.
- Celebration close-up looks from whichever side has fewer men in the sight line.
- The TD lower third leaves with the scorer's shot (a short celebration ended under it, over the other team).
- Between plays officials walk round a huddle (2.6 yd), not through it. On a QB sneak the camera rises 3.5 yd (`focus.over`) to see into the pile.

## Replay bar (Dec 27, the owner's picture)
`hud.replayView` draws one bar, label over button; `updateReplay` (main.js): LT / RT rewind / forward, A play, left stick pans, right stick rotates, X / Y zoom,
d-pad camera presets, LB / RB depth of field (a blur in renderer.js's first pass, off on Low, so those two leave the bar there), RS click hides, B exits.
Slow-mo and restart are gone. Phone: rewind, play, forward, camera, exit.
- Jan 1: a loose ball in a live play gets a gold ring on the turf, drawn over the bodies (renderer.js `looseRing`), and is drawn 1.7x: from the play camera on a phone it vanished in the crowd.
- Jan 1: phones stand the camera 10% closer before the throw only (rig.near, set in applyCamera); ball in the air, kicks, returns and computers unchanged. At 0.85 receivers left the frame 1.4% of live ticks, at 0.9 0.4% (844x390; wide camera 0%).

- Jan 2, ball in the air: drawn up to 2x far from the camera (true size again as it arrives). Phone button throws show the flight dots only ahead of the ball and small: the full string of big dots hid the ball and covered the catch (renderer.js, lines.js AimMark `flown`).
