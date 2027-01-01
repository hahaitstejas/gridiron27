# Notes: Notes by update: 1.0, 1.1, 1.2, 2.0, 3.0

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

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
  Dec 24: an edge OLB rushes from any spot (`assignDefense`: it only looked at the LOLB / ROLB spots, and the 3-4 pictures put him at LE / RE): he
  rushes on 95% of passes over all defenses, was 79% (in 3_4_under 11% on one side).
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
  icon; side menu: Ready, Star Players, playbook style, coin toss, uniform — with `uniformPreview`: both starting QBs drawn in the chosen sets, clashing sets only warned about, Dec 26, see menus.md); `alphaOrder` sorts every team list by team name; pause and
  post-game screens with `statRing`; sortable tables (`ui/sortable.js`: ◀▶ column, X sort).
- Franchise: `nflSchedule.js` (17 games / 18 weeks, NFL formula, byes, kickoff times, prime time, Thanksgiving / Christmas,
  international games, short weeks), `health.js` (specific injuries, Out/Doubtful/Questionable/IR, practice injuries),
  `practiceSquad.js` (16, elevations, waivers), `development.js` (growth every two weeks, morale, trade requests),
  `trades.js` (picks, trade block, offers, compensatory picks), `draftClass.js` (class all season, scouting, CSV import),
  `honors.js` (All-Pro, All-Star, franchise tag); CPU teams sign free agents in-season; +800 created FAs (aimed under the league's starters at each position: `posLevels` / `fitOverall`), 300 UDFAs a year.
  Hub = four boxes (Season, Team, Front Office, League) → `boxMenu`; more screens in `ui/franchiseMore.js`; around-the-league
  ticker in franchise games (`session.ticker`).
- Spreadsheets (`data/extraCSV.js`, also read from public/local/): retired_numbers.csv, coaches.csv (tendencies feed the CPU),
  uniforms.csv (`data/uniforms.js`, home/away/alt), stadiums.csv (`LEAGUE.sites`: championship venue by year, international
  venues), schedule.csv (franchise, before week 1). roster.csv gains salary / years / exp. Jersey numbers follow
  `NUMBER_RULES` (positions.js) and retired numbers.
- Presentation: end zones (team name / city + conference and league logos; championship: each team's), glossy logos
  (`logoCanvas` gloss pass), intro with run-out / coach / crowd shots (`render/intro.js`, `Presentation.runout`), fixed TD
  camera, wide kick camera (phases `kick` / `return`), RT play art pulls the camera back (`art` mode), celebrations
  (first down, sack, pick; after your TD an RS celebration picker: a list bottom-left with a time bar, `hud.celWheel(on, left, picked)`), light show on touchdowns, dusk games darken.

### Update 1.1 (UPDATE_PLAN.md)
- No fullback on the roster: `fbFallback(team, unavailable)` in depthChart.js (3rd/4th TE, then backup HBs), used by
  `buildDepthChart` and `PlaySim.place()`. 13 personnel (`singleback_tight`, `gun_heavy`) and 22 (`iform_heavy`) formations.
- Timeouts: `Match.callTimeout` says a `timeout` message `{ team, left }` → team-colored HUD banner, referee `sig_timeout`,
  video board flash, the used scorebug mark blinks red with a white ring on every scorebug (`hud.toBlink`). main.js handles session events raised between ticks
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
- Post (`GameRenderer.setupPost` / `draw(cam)`): the scrub pass draws the scene into `renderer.msaa` (HDR, 4x) and copies it, scrubbed,
  into the composer, whose own buffers have no MSAA (Dec 25 2026: smoothing the flat passes again cost about a third of the frame on the
  owner's MacBook) → UnrealBloom (threshold 1.6) → OutputPass → lens (rain) → grade (saturation, contrast, a filmic split tone,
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
  the screen. `renderer.scrub` (the first pass, which also draws the scene) zeroes such pixels with a bit test (`floatBitsToUint`,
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
  Dec 24: only the runner got winded after 4 s (`carryT`, play.js), so he ran at 89% against chasers at 100% and a runner 10 faster was
  reeled in. Now the men chasing him tire the same way (6% after 4 s of the run). `tests/breakaway.test.js`: 10 faster gains the whole way.
  The ball still costs 5%: 3% was tried and added ~4 points a team per game.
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
- Fans (Jan 1 2027): seated (lap and shins, 4 tris, aHead 3), arms joined at the shoulder with hands forward, hair and skin hands
  from the fragment shader. They move in blocks about 3.5 yd wide (`gh`): stand, clap and lean together. The sign shader does
  not follow the block, only the fan's rise on excitement.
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
  Helmet (`src/assets/helmet.json`, built by `tools/blender/export_helmet.py` from the CC0 BlendSwap helmet, download not kept in the repo): real shell with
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
