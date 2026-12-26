# Notes: Mixed visual batches (poses, stadium, cameras, gear), Dec 12-13

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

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

### Batch 18 (Dec 12 2026): weather on the field, crowd, cameras
- Puddles (O14, stadium.js): in rain a noise mask (`PD_PX` 4 per yd, `PUD_LO` / `PUD_HI`, more between the hashes and by the sidelines)
  darkens the whole turf a little and adds a thin sheen with soft wetter spots (Dec 26: hard blobs looked painted on) (`setPuddles(k, sky)` from `setConditions`); `puddleAt(x, z)` feeds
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
