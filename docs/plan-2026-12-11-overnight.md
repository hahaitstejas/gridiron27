# Overnight plan, Dec 11 2026

Priorities (the owner): tackling, then catching / being able to tell what happened on a play, then play art like the reference
shots; then animations, graphics, gameplay bugs and features, every mode. ~100 items: the list is the plan, not a promise.

## How the work runs (the owner's review, Dec 11)
- Work in bounded batches: one cohesive group of changes, then a checkpoint (a few lines in the Log at the end of this file: what
  changed, what was measured, what is next).
- Quality gates before a push: `npx vitest run`; gameplay changes `npm run sim -- --plays 2000`, `npm run bot` and
  `npm run games -- --games 20`; visual changes `node tools/smoke.mjs` plus a look at film / screenshots. Read the diff
  (`git diff --stat`, then the diff) before each commit. Commit locally; push to main only when the gates pass. Never force-push,
  never overwrite unrelated work, never commit a half-done piece.
- An item is done only when its acceptance criteria hold. Shared criteria for every animation / interaction item:
  - it is visible at normal game speed (1x), not only in slow motion;
  - no clipping between bodies, and no foot sliding beyond what the plain run cycle has;
  - the ball is where the sim says it is (render ball vs `sim.ball`, within the carry offset);
  - the sim's final spot matches what is shown (the pile / the runner's body ends at the spot);
  - it works from any direction and either side of the field (both `dir`, left and right hits);
  - replays show the same thing (render-only effects read motion, or the replay frame carries the state).
- Statistics: 20 games for a quick regression; 100-200 seeded games (`npm run games -- --games 150`) for a real balance read;
  more when changing offense / defense balance. Compare like with like (same quarter length, difficulty, weather); NFL averages
  are a guide, not a target, for short quarters or custom settings.

## Readability goal (formal, applies to sections A and B)
Every play must be understandable from the picture alone, with result text off (the default):
| Outcome | What the player sees |
|---------|---------------------|
| Completion | ball secured, then tucked against the body |
| Incompletion | ball keeps flying and hits the ground; official waves it off |
| Interception | defender secures it and turns upfield with it tucked |
| Pass breakup | defender's hand visibly meets the ball; the ball changes direction |
| Drop | ball comes loose from the receiver's hands and falls |
| Fumble | ball visibly separates from the carrier and bounces |
| First down | official points the way; the chains / marker move |
| Touchdown | ball crosses the goal line; official signals |
B0 is the check: film each outcome at 1x (filmstrip + a 1x clip) and judge it against this table before section B items are ticked.

## A0. Tackle system first (before A2-A14)
Before more tackle animations, one system in tackling.js / anim.js / players.js that every variation plugs into:
1. Situation: approach angle (front / side / behind), closing speed, height (high / low), sideline / goal line, extra defenders.
2. Outcome picker: one place that turns the situation + ratings into a style (form, wrap, trip, hip drag, collar, push out, whiff),
   deterministic through `sim.rng`.
3. Contact sync: one contact frame (tackler glued to the runner at a point on his body) shared by all styles.
4. Ball handling: the carry arm and ball follow the same rule in every style (covered, reached forward, or knocked loose).
5. Fall and recovery: one fall controller (direction, forward lean, landing order, stagger-and-recover) the styles feed.
6. A counter (A13) that logs every tackle's style and its yards after contact, so the mix can be checked.
Wrap-up (A1) gets moved onto it. A2-A14 are then variations, each with the shared acceptance criteria above.

## A. Tackling (top priority)
| # | Item | State |
|---|------|-------|
| A1 | Wrap-up tackles (runner drives on with the tackler hanging on) | done |
| A2 | Ankle / shoestring trip: a diving tackler from behind clips the feet, runner stumbles 1-2 steps and falls forward | done |
| A3 | Hip drag: from the side, the tackler swings the runner around by the hips (runner rotates as he falls) | done (filmed) |
| A4 | High wrap / shoulder-pad yank on a runner in the open from behind (horse-collar look, no foul unless the rule fires) | done (batch 26: drag-from-behind snap back, render only) |
| A5 | Gang tackle push: a second defender into a wrap adds a shove (the pile moves 0.5-1 yd) | in, film pending |
| A6 | Stumble recovery: a glancing hit or a trip that does not finish makes the runner stagger and touch the turf with a hand, then carry on | done |
| A7 | Runner falls forward for extra yards when tackled going downhill (lean, reach the ball out) | in, film pending |
| A8 | Ball reach over the goal line / first-down line while falling | done |
| A9 | Push out of bounds at the sideline: a shove, the runner stumbles out | done (filmed) |
| A10 | Tackler / runner landing order: the tackler lands on top, not through him (no clipping into the body on the ground) | done |
| A11 | Missed tackle animation: a defender who whiffs dives and lands past him | in, film pending |
| A12 | Big hit readability: a short slow-down of the animation clock on the hardest hits (render-side only) | in, check at 1x pending |
| A13 | Tackle variety stats: measure the share of each tackle style in CPU games, keep a mix | done (tools/tacklemix.mjs) |
| A14 | Goal-line pile: short-yardage plays end in a pile with bodies pushing | in, film pending |

## B. Catching and reading the play
| # | Item | State |
|---|------|-------|
| B1 | Incomplete passes: the ball keeps flying and bounces on the turf, so you see it fall | in, film pending |
| B2 | Catch secured beat: the ball snaps into the hands, then a visible tuck to the chest before he turns | already in (checked Dec 13) |
| B3 | Sideline toe-tap pose (feet dragging in) on catches within a yard of the sideline | done (toetap pose from the sim toeTap) |
| B4 | Diving catch for low / far balls (lay out, land on the belly with the ball) | done (layout pose; the sim already dives) |
| B5 | Over-the-shoulder catch on deep balls from behind | already in (checked Dec 13) |
| B6 | Pass breakup: the defender's hand hits the ball and the ball changes direction visibly | already in (checked Dec 13) |
| B7 | Drop: ball pops up off the hands and tumbles to the ground | already in (checked Dec 13) |
| B8 | Interception: defender high-points / undercuts, then runs with it tucked | already in (checked Dec 13) |
| B9 | Contested catch: both players' hands on the ball, wrestle on the way down | done (batch 26: grab + jolt gestures / point upfield) |
| B10 | Receiver reaction on a catch for a first down (points upfield) | done (batch 26: grab + jolt gestures / point upfield) |
| B11 | QB reaction to a pick (hands on helmet) / to a TD (arms up) | done (see Log / CLAUDE.md) |
| B12 | Official signals: incomplete wave timed with the ball landing; first-down point; TD arms | already in (checked Dec 13) |
| B13 | Out-of-bounds catch: the official's incomplete signal and the receiver's frustration | already in (checked Dec 13) |
| B14 | Camera holds a beat on the end of a play before the huddle walk | already in (checked Dec 13) |
| B15 | Ball spin / spiral visible in flight; wobble on a pressured throw | done (see Log / CLAUDE.md) |
| B16 | Fumble readability: the ball pops out visibly, players dive on it, a pile, the official points | already in (checked Dec 13) |

## C. Play art like the references
| # | Item | State |
|---|------|-------|
| C1 | Block chevrons | done |
| C2 | Zone strokes: comet-like partial arcs (bright head, fading tail), not full loops | done (see Log / CLAUDE.md) |
| C3 | Zone label placement: inside the ring, toward the back | done |
| C4 | Route bands: sharper corners (miter joints), consistent thickness, a crisp dark edge | done (miter bands) |
| C5 | Route colors by receiver button with the button icon at the route start (X / Y / A / B / RB circles) | done (button discs) |
| C6 | Man coverage: thin line to the receiver with a small marker | done |
| C7 | Blitz lines: thicker red with a head into the gap | done |
| C8 | Play art fade in / out with a short grow from the player | done (see Log / CLAUDE.md) |
| C9 | Defensive hot route menu shows the new art | done (art stays up after a re-line-up) |

## D. Animation
| # | Item | State |
|---|------|-------|
| D1 | QB dropback footwork: 3/5/7-step drops with a hitch | in (drop rhythm + set gather; true crossover steps not built) |
| D2 | QB throw variety: on the run, fading, side-arm under pressure | done (see Log / CLAUDE.md) |
| D3 | Receiver release off the line: a hand swipe vs press | done (see Log / CLAUDE.md) |
| D4 | RB handoff mesh: arms open, ball placed, both arms close | already in (checked Dec 13) |
| D5 | OL pass set: kick slide steps, punch | in (seen at the snap) |
| D6 | DL get-off: first step burst from the stance | in |
| D7 | Celebrations: more variety after sacks / picks / TDs | done (see Log / CLAUDE.md) |
| D8 | Idle at the line: defenders shifting, pointing, calling out | done (see Log / CLAUDE.md) |
| D9 | Huddle break and walk-up variety | done (see Log / CLAUDE.md) |
| D10 | Players getting up: roll over, push up, one knee, then stand | already in (checked Dec 13) |
| D11 | Juke / spin readability: a stronger plant and turn | done (shots) |
| D12 | Stiff arm landing on the defender (contact pose for him too) | done (shots) |
| D13 | Kicker / punter approach steps | already in (checked Dec 13) |
| D14 | Referee positioning and walk-off of penalty yardage | in, film pending |
| D15 | Coaches on the sideline reacting to big plays | done (forced shot) |

## E. Camera / presentation
| # | Item | State |
|---|------|-------|
| E1 | Carry / pass camera (done), more matching to gameplay1-8: push-in on tackles, swing on sacks | done (see Log / CLAUDE.md) |
| E2 | TD camera follow through the end zone, then the celebration | in, TD film pending |
| E3 | Replay angle presets that mirror broadcast (end zone high, sideline low) | done (next100 N2: End zone high / Skycam follow) |
| E4 | Kickoff camera: high behind the kicker, then drop behind the returner | in (kickcam), check pending |
| E5 | Punt camera similar | in (kickcam) |
| E6 | Two-minute warning cut and quarter break cut | done (crane cut) |
| E7 | First-down marker line pulse when a play gains the first down | in, film pending |
| E8 | Down-and-distance tag: show "FIRST DOWN" style chip for 1 s after a first down | in (FIRST DOWN scorebug note) |
| E9 | Coin toss cut-scene before kickoff | done (see Log / CLAUDE.md) |
| E10 | Injury cut-scene: trainers come out, player helped off | done (see Log / CLAUDE.md) |
| E11 | Halftime / end of game stadium shot | in (final orbit) |

## F. Graphics
| # | Item | State |
|---|------|-------|
| F1 | Turf wear / divots where plays happen (darker trampled grass) | done (late-game shot) |
| F2 | Ball shadow / contact shadows under feet | done (already in players.js) |
| F3 | Jersey cloth wrinkles moving with the pose | done (see Log / CLAUDE.md) |
| F4 | Helmet reflections / visor tint variety | |
| F5 | Stadium lighting: night light pools on the field | done (stadium setPool floodlight pools) |
| F6 | Crowd: more motion on big plays (standing / arms) | done |
| F7 | Sideline: more props (benches, heaters, tables, cameras) | done (cameras, cart, trunks, tent, kicking net) |
| F8 | Field paint: logo at midfield crisper (mip bias), yard numbers | done (30 px/yd, mipmaps, anisotropy) |
| F9 | Sky / weather: clouds in day games | in (sky dome clouds; mostly hidden by the bowl) |
| F10 | Rain on the camera (drops), snow buildup on the field edges | lens drops done (shot); edge snow not built |
| F11 | Sweat / dirt progression visible on uniforms | done (see Log / CLAUDE.md) |
| F12 | Player shadows softer at long range (shadow cascade tuning) | already so: wide views use the +-26 yd shadow box (softer texels), close shots the crisp 12 yd box (renderer.js) |

## G. Gameplay
| # | Item | State |
|---|------|-------|
| G1 | Edge rushers at OLB (done) | done |
| G2 | Field goal clock (done) | done |
| G3 | Run blocking: second-level blocks on linebackers | skipped: tried, no gain |
| G4 | Pursuit angles: defenders don't run straight at the runner | already in (checked Dec 13) |
| G5 | Zone defenders break on the throw | already in (checked Dec 13) |
| G6 | QB scramble AI: throw on the run, slide | already in (checked Dec 13) |
| G7 | Fatigue visible: tired players hands on hips (exists?) and slower | done (tired pose, hands on hips) |
| G8 | Penalty variety: holding on runs, illegal block in the back on returns | done (batch 24) |
| G9 | Audible AI for the CPU offense vs blitz looks | done (batch 24) |
| G10 | Kick return blocking lanes | already in (checked Dec 13) |
| G11 | Punt coverage: gunners, fair catch decisions | done (batch 13 punt coverage) |
| G12 | Onside kick realism | done (batch 27: recovery 6-8% -> ~10%, tools/onside.mjs) |
| G13 | Two-point play calls by situation | done (batch 24) |
| G14 | Clock: spike / kneel edge cases, run-off after penalties in the last minute | done (batch 24) |
| G15 | Stat sanity check across 20 games (yards, comp %, sacks, INTs, penalties vs NFL averages) | done (batch 24) |

| G16 | Retune the pass rush now that backs protect / release (sacks ~1.6 a team-game vs NFL ~2.4) without idle backs | done: 2.0 sacks a team (30 games 26.1 pts) |

## H. Modes and UI
| # | Item | State |
|---|------|-------|
| H1 | Two-player kickoff camera (done) | done |
| H2 | Hold-to-show stunts / blitz on play-call cards | done |
| H3 | Practice mode: pick any play for both sides | done (batch 27) |
| H4 | Franchise: weekly game plan / opponent tendencies card | done (batch 27) |
| H5 | Franchise: player of the game after each game | done |
| H6 | Career: per-game grade for your player | done: letter grade in the career game log (batch 27) |
| H7 | Post-game: highlights reel of the top 3 plays | done (post-game View Highlights) |
| H8 | Settings: camera height / zoom slider | done: Settings → Camera distance 80-130% (prefs.camZoom x the package zoom) |
| H9 | Pause menu: instant replay of the last play directly | done (pause → Instant Replay) |
| H10 | Online: rematch / reconnect checks | |
| H11 | Drills: tackling drill | done (batch 27) |
| H12 | Scenario: new "goal line stand" variants | done (batch 27) |

## I. Bugs / robustness
| # | Item | State |
|---|------|-------|
| I1 | Fuzz runs clean after each gameplay change | done Dec 12 (all modes clean, after batch 12) |
| I2 | Check foot sliding on new poses (drive / wrap) | measured: tools/shots/anim-qa.mjs (foot slide) |
| I3 | Check the ball never sits outside a carrier's hands in replays | measured: anim-qa.mjs Q4 (replay p95 0.375 yd) |
| I4 | Long-session memory: 3 games in a row, heap flat | done (next100 Q5: heap flat over 3 games) |
| I5 | Console errors across every menu (smoke extension) | |
| I6 | Full-game regression after big gameplay changes: several games across teams, difficulties, weather and modes (CPU games, human fuzz, 2-player, career) | done (see Log / CLAUDE.md) |
| I7 | Animation regression: no foot sliding, clipping, wrong ball spot or broken transitions after new animations (a scripted check on film / metrics) | done: tools/shots/anim-qa.mjs |
| I8 | Performance regression: frame time, draw calls / triangles and memory over a long game (`?auto` at speed, read the FPS overlay / heap) | done (see Log / CLAUDE.md) |

## Log
- Batch 1 (before the review): A1 wrap-ups, C1 art look, G1 FG clock, G2 edge OLB, H1 2P return camera.
- Batch 2: merged the two subagent branches. H5 Player of the Game card (fixed: the winner bonus read a `match.winner` that does not exist; now from the score; card made compact so the leader rows fit at 1280x720). H2 hold RT on defense = pressure view (checked by drawing the cards from the modules). Gates: vitest 226/226, smoke clean. Next: A0 tackle system.
- Batch 3: A0 tackle system (tackleStyle.js: situation, one style picker, style on both players and in replays, tackle log with yards after contact; A13 counter tools/tacklemix.mjs). Gates: vitest 226/226; sim 2000 (seeds 3 / 9 within noise of before: 4.57 / 4.43 ypc vs 4.60 / 4.58), bot unchanged, games 20 clean (28.8 pts, 415 yds), smoke clean. Open: fall controller / stagger (A0 step 5) comes with A2 / A6.
- Batch 4 (the owner's notes after the restart): hard count never snaps (jump = dead-ball offsides, no flinch); FB depth chart honoured when the roster has no FB (test fails on the old code); backs in protection scan / chip / release (idle 33% -> 14%; sacks lower, G16 added). Gates: vitest 227/227 (booth test limit 30 s: a known timeout under load), sim / bot / games 20 clean, smoke clean.
- Batch 5 (rest of the owner's notes): RT art camera 17.5 back / 9.6 up / look 5 / 62 deg: 22 of 22 in frame above the scorebug on offense and defense (seeds 5, 11, 23). Players under the turf: measured in a live CPU game (scratch sink.mjs, joints less body thickness and sole points): knees 0.36 yd under (face-down pose), feet 0.19 (falls), bench sitters 0.11. Fix: floorLift (torso lifts the body) + fixLimb (limbs bend out of the turf); the face-down knee goes out to the side. Now only torso lifts remain (heads in tackles, a forearm under a prone man). Gates: vitest 227/227, smoke clean, looked at down / smother / sit shots.
- Batch 6: A2 trip (tackleStyle 'trip', tackling.js startTrip / updateTrip, play.js stumble drive, pose) and A6 stagger (broken arm tackles, pose). tacklemix gains a median and `post` (yards from the tackle starting): trip 1.7 vs dive 0.6, ~8% of tackles, all yac 0.9 -> 1.0. Gates: sim 2000 seeds default / 9 = 4.42 / 4.75 ypc (before 4.41 / 5.00: noise), no violations; games 20: 23.5 pts, 371 yds, sacks 1.7, no violations; bot unchanged; vitest 227/227 (measure test now tries seeds until close spots turn up: it broke on the moved random stream); smoke clean; looked at the trip / stagger poses.
- Batch 7: A10 piles: stackLift (render) stacks downed bodies on the carrier / each other instead of through them; overlap frames 20 -> 4 of ~140 in a live CPU game (scratch clip.mjs). Gates: vitest 227/227, smoke clean.
- Batch 8: A8 reach (sim spot + pose + ball in the hand), ~3 a game. pose-live takes PROPS / CARRIER. Gates: sim 2000 4.69 ypc, no violations; games 20: 26.5 pts / 392 yds, 3rd down 39%, no violations; vitest 227/227; smoke clean; looked at the reach pose.
- Batch 9 (the owner's two asks + B0 started): Community Files can share a league.csv picked from disk (`shareCsv`: applied to a copy of the current league; your own league and league info stay as they were; checked with the mock backend: the file's change uploads, the own league is untouched). Rosters hub 6th tile = Free Agents (the Manage Players table over `BOOK.freeAgents`, LB/RB = the team to sign to, A = sign / sign elsewhere / set overall / remove; releases in the editor land there; checked in the browser). B0 films so far: incomplete (ball bounces at his feet), deflection (ball pops away between receiver and defender) and catch (hands meet the ball, tuck, defender beside him) read clearly; drop is unclear (the sheet caught a punt-like cluster: re-film closer); interception and fumble still to film (their first run broke when a src edit reloaded the page). Gates: vitest 227/227, smoke clean both commits.
  Next: re-film interception / fumble / drop (b0b.sh in the scratchpad, no src edits while it runs), fix what doesn't read, then A3 / A4 / A5 / A7 / A9 / A11 / A12 / A14, G16, I6-I8.
- Batch 10 (new session): B0 finished: drop (ball falls out of his hands), fumble (ball pops out of the arm in a crowd) and interception (defender
  catches it at the chest beside the receiver, runs with it) read; with incomplete / deflection / catch from batch 9 every outcome reads.
  filmstrip.mjs fixed: it gave up after one game, missed events that ended between two polls at high speed and then filmed the NEXT play,
  and opened goal-line plays on the pylon angle; now it plays new games, slows to 1x on the event, remembers the replay from before the
  play and forces the broadcast orbit. New tackle pieces (tackling.js / tackleStyle.js, CLAUDE.md "More tackle pieces"): A3 hip drag
  (4% of tackles), A5 gang push, A7 fall forward, A9 shove + stagger out of bounds, A11 whiff dive, A12 big-hit slow motion (main.js
  hitSlow), A14 goal-line / short-yardage pile; B1 livelier incompletions. tacklemix prints event counts a game (bigHit 7, pushOut 3,
  gangPush 20, whiff 7, fallForward ~5, hipDrag 5, scrum 0.6). Gates: vitest 227/227; sim 2000 seeds 3 / 9 = 4.93 / 4.46 ypc (main 4.75 /
  5.01), no violations; games 20: 25.6 pts / 391 yds, no violations; games 40 seed 4: 27.4 pts / 42% 3rd down vs main 28.6 / 43%; bot
  within ~0.4 yd of main; smoke clean. Filmed hip drag and push-out (both read). Next: film A5 / A7 / A11 / A14 / B1, check A12 at 1x,
  then B2-B16.
- Batch 11: helpers back (sub-agents on again): F1 turf wear (trampled grass + divots on a field canvas, every 3rd frame from the players' paths),
  F9 clouds in the sky dome, F10 rain drops on the lens (bead, rim, glint, slide), E7/E8 first-down line pulse + FIRST DOWN note, D14 penalty
  walk-off, D15 sideline reactions, D1/D5/D6/G7 line and QB poses, E2/E4/E5 kick / TD camera, G16 pass-block shed x1.45 (rising after 1.5 s).
  Gates: vitest 227/227, sim 2000 seed 3 clean, games 30 x 15 min: 26.1 pts / 389 yds / 2.0 sacks / 41% 3rd down, no violations; smoke.
- Batch 12: play art C3-C7 / C9 (miter route bands, button discs, man lines with a dot, blitz arrows, labels toward the back of the
  zone), crowd stands / jumps / waves on big plays (F6), sideline props (F7), juke / spin / stiff-arm reaction (D11 / D12), toe-tap and
  layout catches (B3 / B4), crane cut at the two-minute warning / quarter breaks and an end-of-game orbit (E6 / E11; crane moved over the
  end stands, the D&D tag hides during cuts). Gates: vitest 227/227, sim 2000 seed 9 67% / 6.6% sacks / 5.09 ypc, no violations; smoke.

- Dec 12, batch 13: punt coverage fix (owner video: shield held to the kick, 6.2 -> 0.8 men within 10 yds at the catch), Community leagues carry their logos / photos (itch), D2/D3 throws, D7-D9 celebrations, E1 pile camera. Gates: vitest 227, sim 2000 clean, games 10 clean (27.6 pts), smoke clean.
- Dec 12, batch 14: F3 cloth creases + F11 dirt by falls, E9 coin toss, E10 injury trainers (camera follows, nearest sideline). Gates: vitest, games 6 clean, smoke clean; filmed toss / injury / dirt.
- Dec 12, batch 15: O2 mist, O3 glare, O6 pylons / post pads, O7 wall banners, O16 cloud shadows, R10 spike bounce, R11 safety signal, R12 OT toss, N7 red-zone camera. Gates: smoke clean, sim test file passes.
- Dec 12, batch 16: K2/K3/K5/K6/K8/K12/K13 offense poses, L4/L6/L7/L9/L11/L12 defense poses, M1-M4/M10 special-teams poses. Gates: vitest 227, smoke clean.
- Dec 12, batch 17: R17 creep-blitz exploit fixed (readCreep); J3 socks, J7 sleeve patterns, J10 eye black stripes, J12 wet uniforms, J14 slide streaks. Gates: vitest (load timeouts only), sim 2000 clean, bots, smoke clean.
- Dec 12, batch 18: O8 signs, O9 blowout thinning, O14 puddles + splashes (toned down), O15 snow lines; N8 goal-line cam, N11 behind-the-posts FG, N12 side-on returns, N15 chain jog. Punt fix filmed (coverage 10+ yds off at the catch). Gates: vitest 228, smoke clean.
- Batch 19 (Dec 12): P7 perfect kick press glows gold (+ PERFECT on the label), P8 possession mark pops when the ball changes hands; Q8 offline file builds (8.8 MB), Q9 itch zip 13.9 MB / 136 files, Q10 fuzz clean (6 games). vitest 228.
- Batch 20 (Dec 12): K1/K7/K9/K10/K14/K16/K17/K18 offense poses, R1-R5/R8/R9/R13/R15/R16 penalty + special-play visuals, N1-N4/N6/N9/N10 cuts (N5 built, off), O1/O4/O5/O10-O13 stadium. Skyline shrunk after review. sim 66% / 7.2% sacks / 2.6% INT, no violations; smoke clean; vitest 228.
- Batch 21 (Dec 12): L2/L3/L5/L8/L10 defense poses, M5-M9 special-teams poses (players.js accents()), Q5 heap flat over 3 games. L1 skipped (no sim stunts). sim 65% / 7.1% sacks, smoke clean, vitest 228.
- Batch 22 (Dec 12): P1/P2/P3/P5/P6 menu polish, Q6 low quality checked, Q7 small-window quick-start fix. Smoke clean, vitest 228, offline file builds.
- Batch 23 (Dec 12): next100 J uniform details + K4/K11/K15 poses (see next100 log).
- Batch 24 (Dec 12): G8 illegal block in the back on returns (~0.2/game) + run holding, G9 CPU audibles vs shown blitz / crowd (~2.8/game), G13 2-pt calls ~60% pass, G14 10-second runoff + no kneel inside own 4, G15 stat check. G3 skipped. Games: 30 pts / 417 yds a team (high; was 27-28: needs a scoring pass), sim 66% / 7.2% sacks, vitest 237.
- Batch 25 (Dec 12): scoring pass: catch base 0.545 -> 0.50 (games 30.3 -> 27.0 pts, 69% -> 63% cmp; sim 61%, 6.0% sacks, 2.6% INT). vitest 237, bot tap ~59%.
- Batch 26 (Dec 13): B9 contested-catch grab / jolt, B10 point upfield after a first-down catch, A4 drag-from-behind snap back, X7 pregame weather card, X9 challenge note on the scorebug, X12 kicker's kicks today on the FG panel; B2/B5-B8/B12-B14/B16/D4/D10/D13/R14 found already in. Smoke waits for boot (was flaky under load). Smoke clean.
- Batch 27 (Dec 13): sideline staff with heads / caps / hands (bench cut back on), horseshoe open end (plaza, lamps, far skyline), N13 TD ball to the official, N14 officials' huddle on flags, R6 red challenge flag, R7 referee at the review hood; H3 practice: pick both sides, H4 game plan card, H6 career grades, H11 tackling drill, H12 two goal-line scenarios; G12 onside ~10%; tools/shots/anim-qa.mjs (Q1-Q4: slide 50/1000, clip 0.6/1000, ball p95 0.4 yd). vitest 240, sim 61% / 6.0% sacks, games 26.8 pts, smoke clean.
- Dec 15 (list 23, docs/plan-2027-01-02-next100v.md) batch 1: pick pill fix, whiff dive past the runner, no pile on a slid QB, Y / B / View right after the whistle, accelerated clock shows at the line, pocket rumble, menu crawl. Gates: vitest 264, sim / bot in range, smoke + crawl clean.
- Dec 15 batch 2: huddle (everyone back first), turnover freeze after the catch + camera stays with the new offense, touchdown celebrations staged (scorer clear, defenders off, cut after). Gates: vitest 264, smoke, films.
- Dec 15 batch 3: UB8 catch-timing bar over the receiver (Settings → Catch timing). Gates: vitest 264, smoke clean; filmed (sim untouched).
- Dec 15 batch 4: touchdown celebrations: 23 styles (4 spikes, 6 dances…), no repeats of the last 6, the ball is spiked / flicked / spun and bounces for real, the official picks it up. Gates: vitest 264, smoke clean, films (spike, spinball, shuffle); sim untouched.
- Dec 15 batch 5: UB10 stadium shadow on the field (and players in it) on clear day / dusk games. Gates: smoke clean, screenshots; sim untouched.
- Dec 15 batch 6: UB12 busier sideline (30 reserves a team, MAX 114) and a stagger when an out-of-bounds runner hits them. vitest 264/264, smoke clean.
- Dec 15 batch 7: UB13 move prompts over the runner + sprint bar, Settings → Move prompts (default On). vitest 264/264, smoke clean.
- Dec 15 batch 8: UB14 X inside the 4 dives for the goal line (ball stretched). vitest 265/265, sim 2000 no violations, bot ran, smoke clean.
- Dec 15 batch 9: UB9 sideline catch camera (sooner, lower, behind the receiver; yaw cap kept). vitest 265/265, smoke clean.
- Dec 15 batch 10: UB15 (partly) defenders near a TD scorer jog straight out sideways instead of walking upfield through the close-up. vitest 265/265, smoke clean, 1 TD filmed.
- Dec 16 batch 11 (owner request): situational depth spots 3DRB / PWHB / SLWR / NB / SUBLB / KOS / RLE / RRE / RDT, used by PlaySim.place, in the depth editor and league.csv [DEPTH]; new signings go ahead of off-position fill-ins. vitest 267/267 (2 seed-luck tests re-pointed), sim 2000 no violations, bot ran, smoke run.
- Dec 16 batch 12: player card Jersey # — A opens the open-numbers grid (legal for the position, not taken, not retired) instead of a typed box. vitest 267/267, smoke clean.
- Dec 16 batch 13 (owner reference): depth chart redone as one table under the player header (SLOT | PLAYER | ratings), LB/RB slot, LT/RT team in League, Menu = whole-chart panel. vitest 267/267, smoke clean, menu crawl clean, edit / reorder / team switch checked by script.
- Dec 16 batch 14 (owner): depth chart controls like Manage Players: LB/RB team, LT/RT position (hold = the list). Checked by script (tap, team, hold-pick), screenshot.
- Dec 16 batch 15 (owner): fake punts / FGs look exactly like the kick at the line (kick meter, aim, camera, stances, no receiver icons; `sim.kickLook`); Manage Players: LT team, RT position (tap = next, hold = the list). vitest 269/269 + tests/fakeKick.test.js, sim 2000 clean, bot normal, smoke clean, real vs fake screens compared side by side.
- Dec 16 batch 16 (owner picture): kick meter redrawn to match it (fat band, sweep, outline, notch with triangles + glow, start line, needle pointer + power number, green A); meter 2 s up / 2 s down. tests/netplay.test.js: the scripted player now calls once per play-call visit (a dead-ball flag reopens the call without a new play; the new timing hit it). vitest 269/269, sim 2000 clean, bot normal, smoke clean, kickoff / FG / accuracy-phase screenshots.
- Dec 16 batch 17: FG block fix (the owner's clip): a hard wall inside the wings before the kick (any defense), holder / kicker can't be pushed, CPU linemen block ~1-2%, and the human-kicker block rate (16% since the 2 s meter) is back to ~2%. Gates: vitest 269, sim 2000 clean, bot normal, smoke clean, fgblock 800. Human feel left to the owner.
- Dec 16 batch 18: FG camera like the owner's reference clip (one high telephoto shot behind the holder, tilts up and zooms after the ball, no end-zone / behind-the-posts cuts); tighter FG line (1.0-yd splits, wings [-1.9, ±4.5]). Gates: vitest 269/269, sim 2000 clean, bot normal, smoke clean, fgblock CPU 1-1.5%, human kick ~2%, edge dive 3-4%.
- Dec 16 batch 19: punt coverage gives the returner a beat (break down 8 yds short, safe-call blockers turn and block); cover men race to the goal line and down bouncing punts; CPU punter aims for the 14. Gates: vitest 269/269, sim 2000 clean, games 8 normal, bot normal. Not filmed (sim only).
- Dec 16 batch 20: meter red cap = overkick (kickoff OOB -> the 40, punt shank, FG shank wide); onside -> hands team confirmed with a test. vitest 276/276, sim 2000 clean, bot normal.
- Dec 16 batch 21: FG net: stays up through the kick, catches the ball 1.5 yds behind the posts and drops it, bulges at the hit, finer mesh (it used to drop as the kick was decided and let the ball fly 9 yds through). vitest 276/276, sim 2000 clean, smoke clean, filmed.
- Dec 16 batch 22: FG camera refit to the owner's full-screen clip (posts in view from the start, follows the ball down to the posts); kick meter 0.6 s up / 0.6 s down; a fixed 100 line under the red cap. vitest 276/276, smoke clean, sim 2000 clean, bot ran; filmed a made 45-yd FG.
- Batch 23 (Dec 16): kick meter's fixed 100 line moved ~9% of the bar below the tip like the reference (bar runs on to METER.top 1.116 at full power, red cap from 1.084 = overkick); overkick test follows METER.red. vitest 276/276, smoke clean, sim 2000 clean, bot normal.
- Batch 24 (Dec 16): FG aim like the owner's picture: blue->teal line (no green/red), three yellow rings at the posts (full / 90% / 80% power) that tilt with the flight; left stick up/down = kick height (fgAngle 33 +/- 7 deg). vitest 277/277, smoke clean, sim 2000 clean, bot normal.
- Batch 25 (Dec 16): punt camera sits behind the punter at the line and until the punt is away (real + fake). vitest 277, smoke clean.
- Dec 16: offense playbook rebuilt from the play pictures (8,702 plays, 420 formations, the pictures' names; 4 pro team names -> cities). Light blue = motion, run converter fixes (receiver carriers, zone pulls, gun mesh): 4.24 ypc, 60% cmp, no invariant errors; nickel / safety blitzers 3.5 yds off the ball. vitest 277/277, bot ok, smoke ok. To-do list in docs/todo.md.
- Dec 16: defense playbook rebuilt from the defense pictures (1,521 plays, 87 formations, the pictures' names; 10 pictures unreadable). CPU defense picks by formation family + play.blitz; DC counts as a DB in man matching. sim 2000: 61% cmp, 7.0% sacks, 4.47 ypc, no invariant errors. vitest 277/277, bot ok, smoke ok.
- Dec 17: playbook leftovers: 3 Pistol Bunch TE plays written from their pictures (WR SCREEN, PA WR SCREEN, JET TOUCH PASS; 8,705 plays), goal line 5-3 read (1,528 defense plays / 88 formations), Suggested shows one of each play name, tools/genplays.mjs dropped. 9 pictures left are the site's blank placeholder. vitest 277, sim 2000 clean (INT 2.9-3.8% across seeds, 2.5% before on seed 9: in the seed spread), bot, smoke clean.
- Dec 17: plays checked against the pictures (the owner: backwards routes / motions, jet sweeps, RPO buttons, motion art): route arrow-tail jitter cut (9,359 routes; men ran backward along it), backfield-only WR / TE lines -> stalk / block (732), motions re-read from the light-blue pixels (~1,800 plays), screen releases to the target's side, tosses aim outside, jet sweeps = real jet carries, RPO buttons up until the handoff (press one to pull and throw), motion drawn light blue in RT art and play-call cards, motions snap by 2.6 s. vitest 279/279, sim 2000 clean (59% cmp, 4.0 ypc, 8.9% sacks), bot normal, smoke clean.
- Dec 17: all offense plays scored against their pictures: light blue = motion only on motion-named plays (585 dropped), light-blue lines re-traced, missed routes re-picked from the picture (bad routes 1,315 -> 299 of 26,103), 80 boomerang / return plays = motion in + flat out. Gates: vitest 279/279, sim 2000 no violations (pass 59%, sacks 7.4%), bot normal, smoke clean.
- Dec 18: every offense play run 4x headless and flagged: formation overlaps fixed (16 spots), motions bend behind the QB / back (art too), stacked backs release around, continue legs never backward, read option reads the end (0.5 -> 4.6 ypc). Flags 5,000+ -> ~230 (checked: match the pictures). vitest 279/279, sim 2000 no violations (58% cmp, 7.4% sacks, 4.41 ypc), bot normal, smoke clean.
- Dec 18: per-play spots (`align`, playbook.js `playFormation`), ~3,000 route ends settle like their pictures (hitches / curls / hooks stop at the arrow), backs' dark-blue option routes found in the pictures sit ~4 yds past the line (288), 13 counters flipped to run the picture's way. vitest 279/279, sim 2000 no violations (61% cmp, 4.73 ypc, 7.6% sacks), bot normal, smoke clean.
- Dec 18: per-play spots, second pass: ~193 plays moved receivers / backs onto their picture spots and gave the old blockers their drawn routes (sheets checked by eye; 8 bad moves on push / move / close plays reverted). vitest 280, sim 2000 4.69 ypc / 60% cmp / no violations, bot, smoke clean.
- Dec 18: gun bunch TE back moved to its picture spot (formation, per-play aligns dropped); 4 fake-screen plays run the drawn fake screen. Gates: vitest 280/280, sim 4.42 ypc / 61% cmp / 8.3% sacks, bot, smoke clean.
- Dec 18: playbook pass 3: 147 plays where a man had no line or ran another man's line now run their own drawn line (a scratchpad re-pick from the picture lines no route covered, each reviewed on its sheet; ~25 bad picks reverted, ~30 fixed by hand: whips, stick-n-nods, sprint outs, curls, slide / wheel backs; red primaries first in the read). Gates: vitest 280/280, sim 2000 (4.30 ypc, 62% cmp, sack 9.1%, INT 3.1%, no invariant violations), bot, smoke clean.
- Dec 18: playbook fourth pass: ~314 plays re-picked from their pictures, each checked on a sheet, 47 bad picks reverted, 21 backward-running routes stop. vitest 280/280, sim 2000 (4.06 ypc, 60% cmp, 8.5% sacks), bot, smoke clean.
- Dec 18: playbook fifth pass: 156 doubled-back routes cut, 85 backward tails cut, 46 reads filled in, ~30 hand fixes (pivots, out-n-ups, whips, RPO flat). vitest 280/280, sim 2000 (61% cmp, 9.0% sacks, no invariant violations), bot, smoke clean.
- Dec 18: playbook sixth pass: 68 plays fixed by hand from their pictures (sheets 0-67, the stopped-route list, block-man scan part 1, boomerang motions). vitest 280/280, sim 2000 (60% cmp, 9.0% sacks, no invariant violations), bot, smoke clean.
- Dec 18: playbook seventh pass: 53 plays fixed by hand from their pictures (motion sheets 0-12: routes for blockers, red = first read, return motions on the right man). vitest 280/280, sim 2000 (62% cmp, 8.0% sacks, INT same as before, no invariant violations), bot, smoke clean.
- Dec 18: eighth pass, ~30 plays fixed by hand (motion / boot sheets 13-16): boot TEs' drags / digs, X corners, motions on the right man, reads. Gates: vitest 280, sim 2000 (60% cmp, 8.2% sacks, 4.76 ypc, no violations), bot, smoke clean.
- Dec 18: ninth pass, 91 plays fixed by hand (sheets 17-29: hulk / wildcat lines, reload / sft motions, spacing / Texas, WR screens); playaudit runs pre-snap motion. Gates: vitest 280, sim 2000 (63% cmp, 9.2% sacks, 4.43 ypc, no violations), bot, smoke clean.
- Dec 18: tenth pass: the 25-play open list checked one by one against its pictures; 10 fixed (end-around / pa end-around jet motions, FB screens target the red FB, slip screen Y corner, mtn salem U motion left + flat, sft mesh rail back lined up wide, bunch WR screen inside). Gates: vitest 280, sim 2000 clean, bot, smoke, playaudit on the 10.
- Dec 18 (eleventh pass): 48 boomerang / bounce plays fixed from their pictures (motions, runs, routes, reads); bounce runs no longer snap mid-shuffle (`motionEarly`). Gates: vitest 280, sim 2000 no violations, bot normal, smoke clean, playaudit on the 58 plays.
- Dec 19 (twelfth pass): ~40 plays fixed from their pictures (r68 sheets 8-19, cheat plays: motion across then the drawn route; arizona verts -0.5 -> 8.7 ypp). Open: gun_y_trips_wk / gun_box_y_split draws lose yards (DEs reach the left-side mesh, a sim issue, was so before). Gates: vitest 280, sim 2000 no violations, bot normal, smoke clean, playaudit on the changed plays.
- Dec 19: the 33 remaining cheat plays checked against their pictures, 24 fixed (motions, routes, reads, TE / WR screen targets). Gates: vitest 280, sim 2000 no violations (60% cmp, 7.8% sacks, 4.0 ypc), bot normal, smoke clean, playaudit on the changed plays.
- Dec 19 (thirteenth pass): 83 plays changed from their pictures (full2 sheets 88-99: china / chip / choice / clearout plays: routes, reads = the red man); the cut-off RB swing screen94 ([-1.5, 3]) on 55 gun pass plays became the drawn wide swing (stick18017). Gates: vitest 280, sim 2000 no violations, bot normal, smoke clean, playaudit on the 83 plays.
- Dec 19 (fourteenth pass): 28 plays changed from their pictures (full2 sheets 100-107: close / combo / comeback / corner plays: missing posts / corners, routes on the wrong man, short flats, reads = the red man). Gates: vitest 280, sim 2000 no violations, bot normal, smoke clean, playaudit on the 28 plays.
- Dec 19 (fifteenth pass): 39 plays changed from their pictures (full2 sheets 108-114: corner stops / strike: X posts, short flats made full width, back hooks = option10, corners ending settle -> continue, reads = the red man); new built-in route `pivot`. Gates: vitest 280, sim 2000 no violations (60% cmp, 8.0% sacks), bot normal, smoke clean, playaudit on the 39 plays. Next: sheet 115.
- Dec 22: physics falls (render/ragdoll.js, Rapier): tackled players become driven ragdolls (momentum + hit push, settle into the down pose, blend out on getup). vitest 280, film 12 tackles / 0 errors, smoke, build OK. Next: sheet 115.
- Dec 22: contact physics in the sim: wrap grip (one-arm grips slip on a juke), teammates push wrapped runners, set-base hit sticks (knockback, lifts). vitest 280, sim 2000 no violations, bot, smoke OK.
- Dec 22: play review sheets 115-121 (counter sides, wildcat motions, TE pulls); paused on the owner's call to finish physics / animation first. vitest 280, sim 2000 clean (4.13 ypc), bot ok.
- Dec 22: physics / animation batch: fumble scoop-and-run for a free man, hitter celebration after big hits; speed realism checked (no slow man runs down a fast one unless he tripped / spun); gait foot-plant checked (98% of moving frames step, planted ankle ~0.1 yd/s). Gates: vitest 280, sim 2000 clean, bot ok, smoke ok.
- Dec 22: ball-in-hands check (live carry 0.18 yd, catches 0.2-0.36); fix: the held-ball blend restarts after a replay seek back. Gates: vitest 280, smoke ok.

- Dec 22: Roblox 0.1 (roblox/): Rojo place file, 17 Lune rule checks, icon / thumbnail, publish steps. Not run in Studio yet. Two-week plan: docs/plan-2026-12-23-contact.md.
- Dec 22: Rate Gridiron 27 button on the final screen; devlog ideas (episodes 13-17) added to the two-week plan.
- Dec 22: contact rebuild Day 1, part 1: tools/contactlab.mjs (fixed hits) and docs/baseline/contact-old.md. vitest 280 pass. No game code changed.
- Dec 22: contact Day 1, part 2: tools/shots/contact-film.mjs + tools/contact-scenes.js (players.js boneFrames split out of ragPass). Baseline: overlap ~0.13 median / 0.33 worst, neck up to 22 deg past 60, get-up pop 0.16-0.28. Still open for Day 1: the fixed player photo set.
- Dec 22: contact Day 2, body shape: wider pads that stay on the chest, fuller waist and thighs, thicker arms, smoother knees, calves (human_b.json rebuilt; the unchanged builder first reproduced the old file byte for byte). Smoke + vitest pass.
- Dec 22: 8 new bones (collarbones, mid back, neck, wrists, toes); falls keep 13 solid parts. Smoke, vitest 280, contact film (overlap unchanged) pass.
- Dec 22: our own run / backpedal / shuffle cycles (tools/anim/loco.mjs); motion capture and its credits removed. Smoke + vitest 280 pass.
- Dec 22: Roblox version removed at the owner's request (it is in git history before this commit).
- Dec 22: owner's bug: tackled players flung into the air. Reproduced (human runs: worst 3.9-4.3 yd up), speed limits on falls (now ~1.2). Also fixed: belt buckle stretched between the feet (floating blades), ball arm tucks on the way down. New tools/shots/fall-check.mjs. 282 tests, smoke clean. Open: ~1 in 4 falls still tips upside down on the way down; the lying-down pose holds the ball arm ~0.6 yd out (both: solid-pile work).
- Dec 22: GitHub cleanup (owner): 493 -> ~320 files, 144 -> 52 MB; old plans, renders, unused art and tools, commentary and score-banner code gone; README updated.
- Dec 22: brighter players, stands and shade in every weather (the lit turf unchanged); saves load the newer copy; tests run before a release.
- Dec 22: solid falls: bodies collide and stack, joint limits, real weights, hands hold on; the tackler no longer jumps behind the runner after a wrap. Lab (12 hits): median overlap 0.12-0.24 -> 0.04-0.11 yd, worst neck 60-117 deg past its limit -> mostly under 35 (one 109 spike); live falls upside down 1 in 4 -> 4 of 87.
- Dec 22: uniform: real belt with loops, straight pants stripe, sleeve bands, two-color socks, bigger numbers, armpit cloth no longer tears, calmer wrinkles and stains. README screenshots.
- Dec 22: the hit decides the result (new `src/sim/contact.js`): weight, speed, angle, footing and grip instead of one dice roll; every tackler has his own grip; tacklers square up, commit and can be beaten by a cut at 1-2 yd (36-38%), rarely from 5 (4%). 4.4 yds a carry, 31 broken tackles, 7.1% sacks. Juke at 3.5 yd is 18% (goal 15). New `tools/openfield.mjs`, tests/contact.test.js. 289 tests, 4,000 plays, 16 games, fuzz and bot clean.
- Dec 22: officials no longer flip between running and backpedaling (a leg shot out straight); feet stay low going backward and sideways.
- Dec 22: blocks carry momentum, close up and turn instead of snapping together; getting off one is a visible move; a run defender reacts late to a runner going by. Sacks 7.1%, 4.7 a carry, 62% completions, kick blocks unchanged. Not done: linemen trading men on stunts, a close-up film of the line.
- Dec 22: online games refuse to start when the two versions differ (checked with two tabs, same and different).
- Dec 22: men get up from the way they really lie (heading, face up or down), over a second between plays, side by side out of a pile; falls start from where a man was last seen; a man rising in a live play can't run until he's up. Get-up pop 0.30 -> 0.13 yd, joints 83 -> 6 degrees past the limit. Enforcer now shows when his extra power put the man down. Worst overlap still 0.25-0.29 (goal 0.15). Runs average about 4.8 a carry over 3 seeds, the top of the goal.
- Dec 22: the whistle comes when a knee or elbow is really down (47 filmed falls: touch at 0.38 s, whistle was 0.48 and up to 0.65; now 0.33-0.48), and hit sound, pad buzz and camera shake follow how hard the pads met (`contact` event, force 0-1.2; a typical hit 0.38). Not done: out of bounds by the planted foot (still the middle of his body); it only shows once the drawn feet and the game's feet are the same feet.
- Dec 22: calling timeout with View at the exact moment the CPU changed its play could crash the game (found by the button-masher test); fixed. A man lying down has his soft shadow under his body instead of where he stood (he looked like he was floating).
- Dec 23: tackled men lie still (the owner saw spasms): 14 real plays, sudden limb jerks after 0.8 s 497 -> 20, moving frames 2 s after the hit 43% -> 10%. Feet: drawn = sim feet, sideline by planted shoe, held men step (head-on slide 72% -> 6%). Tacklers wait out an early juke (3 yd: 56% -> 24% get by). Playbook overhaul added to the plan as Block D.
- Dec 23: time in the pocket is fair on every level (ends came free against wide / mug fronts because the line took the nearest man): 4-man rush there before 2 s 27-39% -> 1-6%. CPU QB more patient. Catches decided by bodies and eyes on the ball (drops 20% -> 6% of catchable). Animation: right-handed throws with a wind-up, full kicks, arms and ball carry on runs, hurdle, catches. Lying men no longer jump 2 yd when a play ends. Sim 4,000 x2: 4.43 ypc, 60.5% cmp, 7.1% sacks, 2.4% INT. Tests 302.
- Dec 23: old dice tackle, one-grip wrap and glued-block code and the `RULES` switch deleted (-290 lines, 1,500 plays identical before / after); unused voice-clip build step deleted.
- Dec 23: keyboard + mouse or controller, picked on the way in; point-and-click throws. Left / right mix-ups fixed in ~25 poses (ball arm, handoffs, eyes, stumbles). Dives shorter (wet 6.2 -> 4.9 yd). A tackler stays square when a runner cuts early (juke at 3.5 yd 24 -> 13%).
- Dec 23 (evening, the owner's list): play art gold / red and as long as the card, name tags without boxes, defense art with colored zones; a line to the man you cover; your defender only moves with the stick; movable landing spot for punts and kickoffs; a leftover field-goal arc over the next kickoff removed; Keep / Substitute injury card; no-huddle takes the real time to line up. CPU play calling and suggestions (no silly calls). QB sneak drives (was a loss on 75%, now a first down on 4 of 5). 4,993 plays corrected against their pictures (9 of 12 groups). Men on the ground are solid.
- Dec 23 (new chat): a dive tackles only on contact (1.2 yd, was up to 2.1), rush a bit stronger (sacks 6.8%); shared leagues keep sharp photos (WebP + gzip, 256-320 px, was 72-96).
- Dec 24: celebrations redone: 33 of our own (14 solo, 9 with teammates, 6 after sacks, 4 after picks), real spikes, the ball leaves the hand; A skips. The painted field no longer drops out for a frame.
- Dec 24: routes break sharply (drift past a square cut 1.8 -> 0.2 yd) and deep defenders stay on top of the deepest route (beaten 17% -> 1%).
- Dec 24: coverage stays home when the QB runs straight back (his deep throw had 3.5 yd of room, now 1.8); bot qbBackBomb.
- To look at: a human's throw to the open man completes ~47% in the bot (target 60%), same before today's changes; full games average ~30 pts a team (target 22-26).
- Dec 24: tacklers touch their man (falls with daylight 55% -> ~6%), real necks and whole jerseys, receivers reach early, knocked balls visibly change course, no words on screen for bats / toe taps. (The contact lab's head-on scenes lead the runner less now, so its old numbers don't compare.)
- Dec 24: games 30.0 -> 26.9 points on the same seeds: runs can be stuffed, fewer 4th-down tries, longer punts; the bot's throws to the open man 47% -> 58%.
- Dec 24: men build up speed (10 yd in 1.6 s, was 1.37), bad throws cost you (a heave at the covered man was worth 9.3 yds a try, now 6.5 and picked 13%), deep completions 45% -> 33%, punt gunners run downfield instead of back at their punter; 21 games ~25 points, 335 yds, picks 2.3%.
- Dec 24: the CPU QB looks 10-20 yards downfield before checking down (10% -> 17% of throws, pro ~21%).
- Dec 24 (08:45 UTC): the owner's 21-point play test: floating neck pieces, kick arc on the other team's kickoff, scramble drill, drops and picks off hands, field goal height / meter / tab, 2-player tells, draw, stretch, nets and posts, referee signals and foul box, replay wipe, defense clock, walked-up blitzer, halftime reel, flats; plus the switch stick and no button row at the line.
- Added by the owner from the question list (to do): league results checked by the server; league members run their own front office; 10-20 simulated franchise seasons looking for drift; preview shared files before importing; password recovery; larger text, high contrast, less camera shake. The Mac app can go (he uses `npm run dev`).
- Dec 24 (08:50): text size / high contrast / camera shake settings; Mac app shell removed; `node tools/seasons.mjs` (new) simulated 13-15 franchise seasons and showed drift: rosters fell to 40, asks reached $96M, best-22 rating +3.2 and only 6% of players over 30. Now rosters stay 53, top pay ~$45-50M of a $360M cap, best 22 within +1.7, 90+ players 20-60 (39 at the start), 21% over 30.
- Dec 24 (09:20): the owner's question list is built: league scores compared by the server and password recovery codes (`supabase/security.sql`, he runs it once; tested on a local Postgres), members' Front Office, Preview for shared files, seasons check, situation check of CPU calls (tools/callcheck.mjs), readable text settings. Not yet: members drafting for themselves.
- Dec 24 (10:15): close-up pass on film: stretched legs / lost shoes in falls (2,107 bad frames of 9,440 -> 3), white jerseys no longer glow, sleeves and badge whole at a full throw, towels on the belt, foul box beside the referee, posts really fade. Still open: the bare arm shows in front of the sleeve at the top of a throw.
- Dec 24 (10:50): the playbook check is finished (by eye: sheets 0-121, 314-343, 389-454, all draws and stretch runs; the rest by scripts against the pictures; all 8,694 plays run headless without a crash). Designed QB runs gain a yard more, hitches are thrown on time, benches got tablets and drinks.
- Dec 24, 12:30 UTC: camera cuts instead of flying over the players, the official stays out of the scorer's close-up; men keep their own spots between plays (no more swapping or popping: moves over 0.75 yd in a drawn frame ~900 -> ~80 in 8,000 frames, the rest under a cut or small); tacklers ease onto the pile; turf bits fly where the body lands. First daily video made.
- Dec 24, 14:00 UTC: ran every play 16 times and fixed the groups that were far off (speed option, weak-side wide zone, receiver screens, QB runs, curls: numbers in CLAUDE.md). 30 full games: 26.4 points, 367 yds, 3rd down 41%, no rule breaks.
- Dec 24 (sleeves): the spike of cloth between armpit and arm is gone (tools/blender/tuck_flap.py), sleeves are no longer hollow under a raised arm; swing plays marked as screens, man coverage plays screens, curls thrown early only with room; live-film `--play` films one play over and over (a bubble screen and a speed option looked right).
- Dec 24 (later): all-hitch plays no longer hold the ball (sacks 29% -> 6%), legs of fallen men stay inside what a hip allows (no more splits).
- Dec 24 (last): the down tag no longer runs off the left edge; the umpire stands wider, out of the line camera.
- Dec 24 (field goals, reported again): older copies gave a lifted kick up to 6 yds more range (59 -> 65, 70 with the wind); the fix from this morning holds (lift now costs up to 4 yds, measured with real kicks) and tests/fgLoft.test.js guards it.
- Dec 24, 17:10 UTC: early curl / hitch throws need room for the flight time (curl plays 2.5 -> 4.2 yds, picks 4% -> 2%); 28 games: 27.2 points, 357 yds, 3rd down 42%.
- Dec 24, 17:35 UTC: the field goal meter's speed goes by distance (the owner's idea): slow on short kicks, fast on long ones.
- Dec 24, 18:00 UTC: field goal meter tops out at the old 45-yard speed, at 60 yards; Skills Drills let you pick both teams.
- Dec 24, 18:20 UTC: receiver buttons match the play's letters (680 plays had the Y man on B or A: pressing Y threw to somebody else).
- Dec 24, 18:30 UTC: throws on the move go to the man, huddle before the play screen, replay bodies when scrubbed, depth chart top spot.
- Dec 24, 19:00 UTC: CLAUDE.md cut from ~48,000 words to ~1,100 (rules, commands, map); all its details moved word for word to docs/notes/ (15 topic files). No game code changed.
- Dec 24, 19:20 UTC: curls, hitches and hooks turn back to the QB again (~3,100 uses; the Dec 17 jitter cut had dropped that leg): card, field art and the receiver. Gates, throwcheck (cut at 110 s, both sides alike), 6 games fine.
- Dec 24, 19:15 UTC: the camera never jump cuts: every new view (close-ups, change of possession, returns, cut-aways, replays and their angles, the intro) is a flight (`CameraRig.glide`); `tools/shots/camera-cuts.mjs` watches every frame of a human game. All gates pass.
- Dec 24, 18:55 UTC: after a throw the left stick no longer moves the receiver until the catch, or A / X with the ball in the air (tests/stickLock.test.js).
- Dec 24, 20:00 UTC: a hit on the passer is a sack (hit sticks and dives went through him), tapping Y in position picks it off, 3-4 edge rushers rush from any spot (tests/sack, catch, scheme34).
- Dec 24, 20:00 UTC: 17 new celebrations (sacks, first downs, picks), zoomed close-ups, six sideline scenes (bench talk, tablet, coach, water, board, hype).
- Dec 24, 19:45 UTC: kicks: punt / kickoff camera turns to the returner at the kick (it waited for the catch), field goal camera follows the ball, punt gunners stay in front of a returner under the ball (tools/gunners.mjs), kickoff rules: end-zone kicks are live, short catches dead, recoveries dead, spots counted from the kick (tests/kickRules.test.js).
- Dec 24, 19:25 UTC: fast runners pull away: men chasing a runner tire after 4 s like he does (points per team 26.5 -> 27.2 over 96 games).
- Dec 24, 19:50 UTC: repo size: tests/reposize.test.js (file and total limits, no orphan tools), owner rule added, four unused screenshot scripts removed.
- Dec 24, 19:50 UTC: ball spot fixes (yards add up, hash after a quarter, forward progress only when held, penalty spots, no wrong spot calls), routes stay in bounds, motion men get set, 15 suggested plays, no huddle / spike fixes, shorter huddle wait.
- Dec 24, 20:35 UTC: a human's pass-rush moves land more often (44% of tries, was 25%; base odds 0.4, a miss waits 1.2 s) (tests/rushStamina).
- Dec 24, 21:30 UTC: itch build made from main; gates pass; zip served from a sub-folder: CPU game to the final screen, 60 scripted plays with keyboard and mouse, no errors. Itch text in the project files.
- Dec 24, 22:37 UTC: throws show a short sleeve on the raised arm instead of bare arm from the chest; tackle falls / holds / overlap measured (docs/notes/tackling.md), overlap still 0.30 worst. Gates pass.
- Dec 24, 23:40 UTC: Curl Combo reads its quick routes first (3.5 to 5.2 yards a play in the audit); Smash, Counter and catches in traffic measured fine, unchanged.
- Dec 24, 22:41 UTC: the used timeout flashes red with a white ring on all four scorebugs (was yellow, lost among the gold dots on the Sunday-night one).
- Dec 24: school Chromebooks: Low graphics is now light (no shadow pass, lighter bodies, half crowd) and the default on ChromeOS; 3.4M -> 1.9M triangles in the cloud. Not tried on a real Chromebook.
- Dec 25: life between plays: a beaten defender stays in the touchdown shot; sideline catches get a longer lens. Coach / bench talk was already in; no extra motion blur.
- Dec 25, 00:04 UTC: men sink less into each other in piles (doll limb colliders fatter; worst 0.30 -> 0.27 yd, goal 0.15 not met). Gates: one career trait test failed under load, passed alone.
- Dec 25, 01:00 UTC: your kick returned by the CPU keeps the camera behind your coverage (stick forward was backward); onside kicks have their own steady shot; a blocked FG run back turns camera and stick. Vitest and smoke pass; sim unchanged.
- Dec 25, 00:37 UTC: online leagues stop at the draft and friends make their own picks (docs/online-franchise.md); no database change. Also fixed: the league page's live redraw threw on every update. Tried with two tabs on the mock server, not on Supabase.
- Dec 25, cutscenes: straight cuts to steady shots, a scene only when it fits the moment, fixed a Low-graphics crash on sideline scenes.
- Dec 25: the game's own website (`npm run build:site`, note in docs/notes/basics.md). Vitest and smoke pass.
- Dec 25: privacy page, Delete Account, 13+ line, no face pictures in shared files, public file sharing turned off, database part 6 (waiting for the owner). Vitest, build, smoke, account screens (mock) checked.
- Dec 25: website on one screen; safety pass (CSP on hosted builds, other players' text cleaned everywhere it arrives, headers, vite 8.4.6). Vitest and smoke pass.
- Dec 24: website design review (apple-design skill): game frame behind the name and trailer, line for phone visitors, still one laptop screen. Page screenshots, build and game load checked.
- Dec 24: website now white with black words, new fonts (Archivo; DM Serif Display italic on the features), closer game frame; yellow gone. Screenshots, build and game load checked.
- Dec 24: website: edge-to-edge game frame fading out under the name (no panel round it, his ask), glass trailer frame, soft gradient (his ask), after a look at other game sites. Screenshots, contrast, build and game load checked.
- Dec 24: website redone from the owner's picks: one screen, night stadium from the goal line, name, Play button, nothing else. Ten screen sizes, build and game load checked.
- Dec 24: removed the two art source zips (they carried real logos), credit fixed to blakeallen25, the end-of-season all-conference game is the All-Star Game (old saves load). Vitest 403 pass.
- Dec 25: guided tour of the home menu for first-time players (skippable, replay from Settings). Screenshots, gates.
- Dec 24: every built-in play and formation renamed from its own data; old ids resolve by hash (saves, packs, share codes, online). Gates run.
- Dec 25: music. Rap in the menus, band hits in games, Menu music and Band music settings, first-time mute choice. Fuzz, bots, browser smoke pass; vitest 404 alone, one slow career test timed out under load and passes alone. TD and takeaway band cues not heard in a live game.
- Dec 24: built-in New York and Minneapolis teams are now the Spires and Snowcaps (the old names are real teams); abbreviations kept, saved leagues keep their stored names.
- Dec 25 (bug hunt): a pad press switches to Controller, pause menu switch row, pause on unplug, B keeps Settings changes. Vitest, fuzz, bots, smoke pass. Real pad and Mac not tried.
- Dec 25: checked site updates against live players (no reload, version check already there); netplay.js now counts toward the version id.
- Dec 25: 60 fps on the MacBook. MSAA on the scene only (26 -> 39 fps at full High, 1710x1073), the quality ladder sheds sharpness last, depth of field removed. No slowdown from the day's changes was found.
- Dec 25: live online game test passed (full game, 40 s drop); league test paused, see docs/todo.md.
- Dec 25 (bug hunt 2): CPU late-game calls (owner list), no smear on camera cuts, Scenarios and New Career layout, no chains late. Gates and 16 games pass.
- Dec 25 (bug hunt 3): one keyboard layout, CPU stays in bounds when yards are there, tighter CPU timeouts. Gates pass (one test fixed: second fumble on a play), 16 games. Not tried on a real keyboard or Mac.
- Dec 25: no starting RB on special teams, kickoff pile-ups step apart, CPU cap fix, holiday look on the scorebug only.
- Dec 25: no kneel near midfield with time and timeouts; menu crawl opens the cards again.
- Dec 25: repo cleanup: dead CSS (old menus and score bugs), unused functions and imports, core/events.js; weekly cleanup scheduled Tue 6 PM Chicago. gates.sh passed.
- Dec 25: franchise pass: player ids stay unique after a reload, no doubled stat leaders, no CPU specialist swaps or kicker first overall, free agency button visible, signings tagged right.
- Dec 25: online game and online league tested start to end with throwaway accounts (deleted); fixed: version / reload mid-game messages, deleted-league message, online team select label.
- Dec 25: shared ids in older online leagues now renumber the same on every computer; league file downloads carry the version (no stale CDN copy).
- Dec 25: owner asked: kickers/punters rate lower, salary cap rises each year, ratings no longer creep up.
- Dec 25: owner asked: white "Still in testing" box on the Friends (online game) and Leagues buttons; remove once two real homes have played both.
- Dec 25: cap grows 7-14% a year with asking prices; auto cut weighs depth, age, last season, deal and money saved; your auto-cut players go to practice squad or free agency.
- Dec 25: smaller post buffers, no depth resolve: about 2 ms a frame on the MacBook, pictures unchanged. vitest 427 and smoke pass.
- Dec 25: CPU draft, re-signing, roster cuts and free agency judge more than rating / age / head count.
- Dec 25: CPU defense learns from the game (shredded calls, run gashing).
- Dec 25: men outside the picture are not drawn and the bloom works at half size (MacBook, full look). vitest 432 and smoke pass.
- Dec 25: Dynamic difficulty level, adjusts between drives and suggests a level after the first game.
- Dec 25: flags need a real hit (roughing, late hit), no face mask on trips / dives / shoulder hits, no holding on returners after a takeaway. Gates pass (two parts rerun alone), 16 games.
- Dec 25: refs on one sideline, chain crew and the bench crowd no longer stand inside each other; blockers lean less so helmets don't merge (0.3 yd: 40% of block frames to 2%).
- Dec 25: Quick Match added (30 s search, built-in teams, server relay only). Two-tab mock game stayed in sync; SQL run on a local Postgres, not yet on the real server.
- Dec 25: downed men no longer snap (up to 3 yd) at a pause or freeze frame; walkers to the line bump round each other harder (overlap frames halved). Screen-edge culling checked: nothing missing.
- Dec 25: menus fit phones and 650 px screens (Game Settings no longer under the hint bar), title and Back work by tap, testing tags off the icons. vitest + smoke.
- Dec 25: career backup plays every third drive and can win the job with three B games.
- Dec 25, evening: full gates pass on main; itch zip built and played from the zip (CPU game to the end, keyboard + mouse stretch); removed the old contact baseline doc; README controls table matches the one keyboard layout. Phone menu scaling does not work inside a frame (itch), only on a direct page.
- Dec 25: fouls can be seen: false start flinch and offsides jumper before the whistle, shoves on illegal contact / push-off; formation, motion and free-play offsides now actually throw the flag. vitest, fuzz, bots, games, sim, smoke.
- Dec 25: K switches from controller to keyboard + mouse. Checked in the browser.
- Dec 25: touch controls for phones / tablets (stick, buttons, tap to throw, swipe = right stick), 3 min quarters for new players, phones start on Low. Fake-phone browser run; vitest + smoke. Not tried on a real phone.
- Dec 25: Quick Match tested on the real server with two throwaway accounts (deleted): no-one-found, a match, one full game into overtime with flags, in sync.
- Dec 25 (night): Simulation / Arcade game style, timeout water break, scorer mobbed on the sideline, more bench shots, chain check hides the answer; quick match 5 min. vitest, browser film of the timeout and sideline scene; gates on main.
- Dec 25: Quick Match on the real server: internet cuts recover, rematch after a cut fixed. Website phone note now says best on a computer, phone play still in testing.
- Dec 25: tab icon (site and game) is 27 in the logo's lettering (Graduate) on its navy.
- Dec 25: Santa hat sits on top of each team logo (hud.js passes the logo's top as --lt; circle to triangle checked at two sizes).
- Dec 26: phone controls are stick, SPRINT and pause only (owner's ask): tap to throw like the mouse, tap to snap, tap a man to switch / the runner to tackle. Fake-phone browser run. Not tried on a real phone.
- Dec 25 (late): men walk back after kicks and out to punts / field goals, and from the line after a timeout; scorebug catches up after a chain check. Whole game stepped headless for jumps, TD scene and chain check seen in the browser.
- Dec 26: phone move buttons, touch lessons, home screen icon, left handed, turn-the-phone cover, menus fit with browser bars, lighter load. Simulated phone (10 Mbps, 4x slower CPU): title 12.6 s to 9.0 s, 4.75 MB to 3.11 MB, 3.58M to 2.94M triangles. Real phone frame rate and heat not tried.
- Dec 26: phone load round 2: title paints before the first 3D frame (about 7.7 s to 6.7 s on the slow fake phone). The rest is script, stadium and player-model building, about 2 s each, shared with the computer version.
- Dec 26: phone home screen app stuck on tap to play (owner, real iPhone): the title now starts on the finger lifting, not only on a click; no music on phones. Not reproducible on a real iPhone here.
- Dec 26: phone menus after the owner's real-phone test: Back button on every screen, hint bars are buttons, Team Select by tap, bigger play-call tabs/rows, thumbs' controls hide for penalty / injury / review boxes. Walked by taps in a fake phone, not every franchise sub-page.
- Dec 25: big hits knock the runner off his feet and back 1-2 yds (sim/tackling.js, players.js); rotation test now counts both teams' backups.
- Dec 26: phone throwing (owner: tapping was awful): hold, drag to aim with the arc and landing spot, let go; LOB / BULLET button; gold rings under receivers. Sim unchanged. Fake-phone run; not tried on a real phone.
- Dec 25: running form (heel kick, lean, arm pump) so a run no longer looks like a glide (gait.js).
- Dec 26: turnovers and mistakes (blocks flip on returns, careful scoops, missed hit stick stumbles, late middle throws jumped); CPU sneaks on 3rd / 4th and 1.
- Dec 26: phone, from the owner's screenshot: full screen edge to edge (viewport-fit was dropped by the phone script), brighter 3D, lighter play-call dimming, no controller letters on the play menu.
- Dec 26: no cutscene twice in a game, at most 5 times a season: 33 distinct (render/sceneLibrary.js), about 8 a franchise game; look-alikes cut.
- Dec 26: first visit (no controls saved, tour never offered): title, then Play / Main menu. Play = random teams, 2-minute quarters, your ball 1st and 10 at your 25 (`settings.openAt`), nothing saved to Play Now; music question and tour come on the way back.
- Dec 26: Team Select by mouse with key words; 4th down puts the coach's kick on Space, shows odds, hides hopeless field goals; Play Now quarters default 5 (saved choices kept); CPU / Suggested two-minute drill starts later in short quarters (`hurryFrom`: 0:75 at 5 min). CPU games at 5 min: 59% passes (was 64%), 8.8 pts a team (was 10.8).
- Dec 26: beginners: How to Play has 0. The Rules (three pictures), H → Football words, and an Easy play menu (`prefs.simplePlays`, on for first visits, off in Settings → Easy play menu): three plain cards (`easyPlays`), LB / RB still reach everything.
- Dec 26: rest of the test-player notes: no boxes over menus, AIM KICK only for your own kick, no QB READ in lessons, brighter sunset, Game Settings fits a laptop, win streak + Next Game after quick games, Color blind mode, no camera blur with reduced motion, two football stops in the tour. Not done: team logos (owner's art call), longer play names on narrow windows are still cut.
- Dec 26: phones throw with numbered receiver buttons (drag aim is now a setting, off). Button throws are truer and an open man is harder to break up: on the same long throws to open men 68-73% caught (click-aimed 25-37%), covered men 41-47%. Catch-type chips are finger sized.
- Dec 26: pressure kicks: needle a bit faster on loud road kicks and must-makes (never past 0.79 s up), tiny screen tremble, Settings → Pressure moments off switch.
- Dec 26: Sneak Right now has the timed push (snap in the green).
- Dec 26: rivals (same division) are louder; in a really loud road spot the screen trembles and a hot route can be missed.
- Dec 26: coach mode (call plays, your team runs them; sideline view with a switch; also a franchise choice).
- Dec 26: daily challenge (Quick Play → Daily or ?daily): everyone gets the same late situation by date; best score, tries and a share line.
- Dec 26: play by link (Online → Play by Link, ?join=code); needs supabase/linkgames.sql run once.
- Dec 26: jersey numbers use the uniform's own outline color (number_outline), with a wider rim so it reads from the game camera.
- Dec 26: Make Clip on replays (upright video with the name, share or save; no sound).
- Dec 26: the next play waits until both sides are in the huddle (was under 1 of 11 in CPU games).
- Dec 26: any uniform can be picked; close jerseys only get a warning, the computer changes only its own.
- Dec 26: after the whistle men get up sooner (pile gone by ~2.5 s), walkers keep off the whole length of a man on the turf, injury news sits by the scorebug.
- Dec 26, snow: yard lines and numbers show through, footprints no longer make dark dots, snow on jerseys much fainter.
- Dec 26, sunset: field and players brighter (more fill and key light, lighter stand shadow, less edge darkening).
- Dec 26: franchise fixes: new franchise no longer inherits old prices; cap grows 4-6%; K/P/LS lower on boards; old stars cost more in trades; empty-position warning; fuller Season Complete; 720p hub and draft fit; less injury news; Play by Link greyed out.
- Dec 26 03:30 CT: catches look alive (bent elbows and knees while the ball comes, quicker tuck); owner now allows legal outside motion and assets.
- Dec 26 04:40 CT: blockers lower with feet driving, men stand in different ways between plays, cuts and stops sink the hips.
- Dec 26, freezes: all shaders are now built as a game starts (renderer.warmShaders), not the first time a thing shows in a cutscene. Speed on a Mac not measured.
- Dec 26: officials are built slimmer (smaller arms), so they read less like players.
- Dec 26 04:55 CT: recorded CC0 hit / catch / kick / crowd sounds, clips have sound, a quick game resumes after a closed tab.
- Dec 26 03:47 CT: the resume save is now written at each play call and removed at game over.
- Dec 26 04:13 CT: lift, hip drag, collar and gang tackles have their own tackler move.
- Dec 26 04:30 CT: crowd fans have shoulders and broad / slight builds (+10 triangles a fan); chain crew checked, orange bibs show, left as is.
- Dec 26 04:35 CT: every team logo has its own emblem (render/logo.js ICONS).
- Dec 26 04:45 CT: the touchdown card shows the scorer as a 3D cut-out (renderer.headshot) when there is no real photo.
- Dec 26 05:05 CT: franchise has owner goals and job security. Tried three changes to raise CPU sacks (rusher shed rate, throwaway threshold, pocket push); none moved them, all reverted.
- Dec 26 05:05 CT: no motion blur while the camera flies back between plays (it smeared the whole screen).
- Dec 26 06:00 CT: phone testers, part 1. Early snap taps are kept and the first snaps say how. No double-tap wait on phone throws. TACKLE and RUSH buttons. No controller words on touch screens.
- Dec 26 05:35 CT: sideline players have their numbers again; no snowbank behind the benches (they sat thigh-deep in it).
- Dec 26 06:00 CT: men on the ground take a lying pose (on elbows, a knee up...) once landed, not the flat mat the physics left.
- Dec 26 07:40 CT: phone testers, part 2 (menus). Tab names tap, side icons are named, Gameday fits, uniform panel scrolls, franchise team pick confirms, rows are bigger, settings help updates, Tournament BACK goes to Seasons & More, no dead This Week's Games tile.
- Dec 26 06:40 CT: README shows a short clip of a catch instead of the day still.
- Dec 26 07:00 CT: Fast Forward in the pause menu (next play, next drive, big moment, two-minute, quarter, half, end) and Play Moments in franchise.
- Dec 26 06:55 CT: a phone picture that stops (lost WebGL context: frozen canvas under live buttons) now reloads and resumes the quick game from its last play call.
- Dec 26 07:05 CT: under 0.75 yd to go reads "Inches" everywhere down and distance shows (Match.toGoText).
- Dec 26 07:50 CT: franchise: testers' seven fixes (depth slot by rating, rookie money held, over-cap cut-down, scouting cursor, Trade Finder reasons, season summary), firing at 0% job security with an off switch, last long snapper kept, and no-kicker / punter / snapper rosters kick badly instead of getting made-up players.
- Dec 26 08:30 CT: huddle. When a person called the offense the next play never waited (null < 20), practice never did, and a screen tap cancelled it. All 22 are in before the line-up now (counted on touch, game and practice).
- Dec 26 09:00 CT: phone. NO HUDDLE / SPIKE / TIMEOUT from the whistle; stick and buttons hidden during celebrations and cut scenes.
- Dec 26 09:05 CT: phone testers, leftovers. FG card off the stick, SCORING DRIVE card hidden over play calls, the snap hint names your team, no tour over a game in progress, landing page line about phones updated.
- Dec 26 09:15 CT: phones skip the shader warm-up (67 shader programs down to 43; textures and geometry about the same as before Dec 26).
- Dec 26 09:20 CT: the field was empty at the first play call of Daily, Practice and scenarios (no play yet, so nobody drawn). Players now line up there.
- Dec 26, round 2 (test players): short quarters (5 min or less) never skip the clock between plays (CPU games at 3 min: 4.2 drives, 9.2 pts a team; at 5: 6.7, 15.3); Play uses 3 minutes. Easy play menu: one line with the goal and why the last play failed, fixed card places, suggested card marked, two tabs. Daily: goal shown in play, day streak and every day's best kept, done today on the card. Quitting a losing quick game ends the win streak.
- 2026-12-26: QB sneak is a dive into a pile: push timing sets the gain (about 1-3 yards timed, stuffed if missed), nobody runs out the back.
- Dec 26, round two: testers' leftovers (kits, QB face, clip video, flags, Settings headings) and a short play menu in games (12 a row; Inside Runs 1,740 to 12).
- Dec 26 10:15 CT: play menu could wait for ever in a game started after quitting another mid-huddle (reproduced on the old build). Fixed, plus a Try again box when a start fails.
- Dec 26 10:40 CT: phones get a SNAP / KICK button, AUDIBLE, and tap-a-receiver hot routes; a field tap no longer snaps.
- Dec 26 11:00 CT: fewer phone controls: no HURDLE / TRUCK / catch buttons, the receiver picks the catch.
- 2026-12-26: rain: no water drops on the camera; puddle blobs replaced by darker wet turf with a thin sheen.
- Dec 26 11:30 CT: phone pause menu is two columns of big buttons, only what works right now.
- 2026-12-26: celebration close-up: every first down / stop with a celly gets one, it waits until he is up and pushes in; 1.6 s on a first down.
- Dec 26 11:45 CT: phone easy play cards readable; Flip / Pressure buttons cut.
- Dec 26 12:00 CT: phone stick and SPRINT leave the screen at the whistle.
- 2026-12-26: depth chart reorder fixed: hover no longer drags a held player, held highlight stays in the order, B cancels, mouse can drag and click the hints, list keeps its scroll.
- 2026-12-26: missed tackle: the beaten man grabs, slides off and drops to a knee.
- 2026-12-26: sacks: the pocket collapses faster (1.6 -> 2.0 sacks a team a game).
- 2026-12-26: a roster change is kept when you reload or leave the app right after it.
- 2026-12-26: phone kickoff: no second "start kick meter" button; the hint says the stick aims.
- 2026-12-26: phone tester run: TD note after a score, no controller chips or situations on a phone, team picker and drill screens tidied, easy card words and SNAP hint no longer cover things.
- 2026-12-26: phone round 2: no SPRINT on a replay, no second set of tab buttons, setup lists open at the top with Start in view.
- Dec 26 12:52 CT: Play by Link switched on: two browsers played 12 snaps in sync against the real server.
- 2026-12-26: a franchise game comes back from its last play call after the page is lost, the same way a quick game does.
- 2026-12-26: desktop tester run (18 finds): nobody starts twice on a side, no score banner (the scorebug says it), receiving camera aims at the walls, PAT on the easy menu, night hint bar, bench necks, bowling pins scatter, celebration close-up picks the clear side.
- 2026-12-26: tester leftovers: TD card leaves with the scorer shot, officials walk round huddles, camera looks over a sneak pile.
- 2026-12-26: phone: KICK tapped while a camera cut was up no longer leaves the game stuck without a button; penalty and injury choices look like buttons.
- Dec 26, phone, first-game round: a phone lines up its own kickoff (play menu only when losing late, for onside), no zone labels or second kick hint on touch, halftime board fits a short screen and has no dead Back button. A whole game played through on an emulated phone; no real iPhone.
- Dec 26, phone defense: one button (HIT / PICK / RUSH), auto player switch, SWITCH button. Headless, 1500 plays: the person's man made the play on ~45% with taps (13% before, stick and TACKLE), idle stays level with CPU v CPU (sacks 13.5 vs 13.9%, 3.83 vs 3.78 yds/play), tapping fast sacks 22%, well-timed PICK intercepts 9%. CPU games untouched. No real iPhone.
- 2026-12-26: kick returns are filmed from behind the returner on both sides and the stick turns with it; jersey numbers ride above the cloth.
- 2026-12-26: tester round 2 batch 1: pause-then-fast-forward freeze, leaving the offseason asks first, generated players get numbers, sacks count as tackles, rulings moved to the scorebug, Owner tile asks first, free agency keeps its row.
- Dec 27, buttons: hints follow the device in use (keys, touch, Xbox, PlayStation; unknown pad = Xbox). Keyboard throws by number 1-5 or a click on the number, mouse aiming gone, no catch types on keyboard (phone drag-to-aim still uses the point code). 30 real key-press throws: 17 complete, 4 picked. Not tried with a real PlayStation pad.
- 2026-12-27: tester round 2 batch 2: season mode trimmed, trade can't pass 53, scout range holds the truth, confirms before wiping a bracket, button text, overprinted and cut-off screen text.
- Dec 27, instant replay: the owner's button set and a two-row bar; new depth of field and camera slide. Checked in headless Chromium with keys; no real pad, no real iPhone.
- 2026-12-27: punt and kickoff returns keep the ball in the picture.
- 2026-12-27: Keep 60 FPS needs two slow checks in a row before it turns a look down.
- 2026-12-27: phone picture showing only sky (canvas left too big after the page re-laid out): size now follows the game box (ResizeObserver). Down marker stays on the offense's left, clear of SNAP.
- 2026-12-27: no emoji look: arrows, triangles and hearts in on-screen text are forced to plain text style (U+FE0E).
- 2026-12-27: line blocks no longer look frozen.
- 2026-12-27: the center's hand is on the ball and he swings it back at the snap.
- 2026-12-27: one-tap draft, free agent sign and Sim to Playoffs now ask first; scenarios and drills no longer save their 15 min quarters; phone defense play menu has "Skip to my offense" (CPU plays on to your next drive).
- 2026-12-27: phone defense: your man stays yours at the snap, an early PICK tap swats, the button lights when a tap counts, the scorebug says when the play was yours. Leaving the app pauses the game.
- 2026-12-27: first visit goes straight into run and pass lessons, then one drive, then "Fun?" and a one-tap franchise; Daily Challenge on the post game screen; lessons in clear weather; Resume holds a live play one second.
- 2026-12-27: phone text no longer runs off the edges; main menu card names fit; no Two Players heading or "timeout (0)" button on a phone; plainer empty free agents line.
- 2026-12-27: no more players hanging in the air after the whistle; a menu left open on defense no longer freezes the CPU.
- Dec 27: website play counts (play_visits, website build only) and three defensive bets on the phone's AUDIBLE.

- Dec 27: new-player finds: no delay of game on the first drive, the first card line names your team, kick tip on phones, skip says what they scored, safety note, the fun question survives a reload.

- Dec 27: phone screens no longer name controller buttons (saves, audibles, draft classes, friends; bumper chips are arrows).

- Dec 27: phone defense bets are always three, Tight is never an all-out blitz (cover-0 ids were missed), the CPU waits while you read them, and the scorebug says your guess.
- 2026-12-27: ball carriers lean into the run, pump the free arm and bank harder on sharp cuts.
- 2026-12-27: jersey numbers no longer warp when a player bends into his stance.

- Dec 27: Settings, Count my visits on/off (works inside the home screen app).

- Dec 27: phone career: plain full-width background, one line per skill (the credits screen's .cr- rules had leaked in), nothing wider than the screen, the page no longer pans or pinch-zooms, no empty help bar.
- 2026-12-27: the roster on your device now follows your account to your other devices.

- Dec 27: Career is labelled early testing (New Career tile and screen, README).
- 2026-12-27: the pause menu fits small computer windows.

- Dec 27: phone is said to be in very early testing on the website and the title screen.
- 2026-12-27: a tackled runner gets up to his hands and knees instead of lying frozen.
- 2026-12-27: grass texture shows through end zones and the two field lines.
- 2026-12-27: Keep 60 FPS drops several steps at once on a slow machine and can go to 0.625 pixels.
- 2026-12-27: tester round 3 fixes: lesson Exit/Skip take mouse clicks, Back to the Hub and Game Settings fit short windows, Resume tile wraps, Quick Start names the play art key, no "0 REC" strip.

- Dec 27: phone Quick Play tab opened Online (the remembered row was read on the first tab); fixed. `tools/menuwalk.mjs` taps every menu in Chromium and WebKit; run it before pushing phone screens.
- 2026-12-27: a held runner drags his tackler longer before going down.
- 2026-12-27: blocked 87 more real first+last pairs from generated rosters (tester found real names in the default league).

- Dec 27: on phones only Quick Play and Practice are open (sign-in, settings, feedback too); the rest says to use a computer. Open again per mode after its phone redo. "Count my visits" off keeps all open.

- Dec 27: every tab (career hub, play call) was dead on iPhone: Safari sends no click from a plain div to the window. Empty listener on body in nav.js. Text fields are big enough that Safari does not zoom in; the skill points screen has a Continue button. menuwalk walks a career into a game.
- 2026-12-27 (phone): routes are drawn at the line without holding anything; short "what to do" lines for the first plays; the top hint chips sit over the crowd.

- Dec 27: phone home, Game Settings and Practice screens: no Saves/Controls bar (it covered the Settings tab), open modes listed first, two columns of thumb-sized rows, Practice no longer offers Drills/Scenarios when closed.

- Dec 27: phone pause has Depth Chart (Quick Play and Practice); tap the position chip for any position, tap a player then the spot.

- Dec 27: phone final score is score, four stats, Play Again / Home / Stats (full screen behind Stats); home has a big Play Now; game settings show three rows and More; quarters default to 2 min on phones unless he picked one.

- Dec 27: tester round on phone menus: help panel hidden (it ate taps), BACK above message boxes, phone keyboard for typing, full width Settings, Stats from the final screen has BACK, Star Players shows.
- Dec 27, ~2 AM: New Career on a phone is two across with the long explanation hidden; skill-points Continue is wider. Menu walk green (Chromium, WebKit).
- Dec 27 phone: every keyboard call has a phone button (Pre-play panel, throw away, pitch, tappable celebrations).
- Dec 27, ~3:30 AM: second phone tester round: Daily can't be started from Post Game while closed, a double tap no longer skips both lessons or answers the box it just opened, three open cards share one row when a game is kept. Vitest 513, menu walk green.
- Dec 27, ~4:15 AM: stat tables on phones use bigger text and rows (were near 7px on screen).
- Dec 27, ~4:30 AM: phone career stops before each snap with your job and route, you run it with the stick, CATCH when the ball is yours. Computer career unchanged.
- Dec 27, ~4:30 AM: third tester round: the sideways cover sits over BACK, side tab names are bigger. Timeout, practice and ticker finds went to the other thread.
- Dec 27, ~4:40 AM: career backup now goes in on his side's second drive (then every third). With 2 minute quarters a backup could sit out the whole game and watch it fast-forward.
- Dec 27, ~4:55 AM: a career running back holding the stick at the snap walked past the handoff; the stick now waits until the ball is in his arms. The result line says 'You ran for' again.
- Dec 27, ~5:05 AM: a saved career is labelled Career, not Franchise. Played full phone career games (WR, HB, QB, linebacker), week 2, leaving and continuing.
- Dec 27, ~5:20 AM: in career, a stick still held after the throw ran your receiver away from the ball; once it is in the air he goes to it himself.
- Dec 27, ~5:45 AM: the first lesson on a phone says tap SNAP and use the stick; the phone Controls page names PRE-PLAY and the newer buttons.
- Dec 27, ~6:00 AM: checked small, big and Android phone sizes; NEXT on team select is now thumb size.
- Dec 27, ~5:40 AM: New Franchise and New Season on a phone use the two across layout; sound comes back after a call or locked screen on iPhone.
- Dec 27, ~5:50 AM: phone career finds: numbered routes no longer read as Block, Resume keeps the sim to your next snap, no one-tap timeout or coach panel for a player who calls no plays, phone pick boxes have Cancel, sideline card says you are the backup, defenders get a result line.
- Dec 27, ~6:10 AM: phone: a replay turned upright pauses, the passing lesson shows its own card, no A B X Y behind the pause screen, no Chromebook wording.
- Dec 27, ~6:40 AM: franchise: hub tabs work again after a box closes, releasing a player asks first, the top seed's bye says bye week; phone depth chart asks before REMOVE and shows who is being moved; no controller labels in talks or tabbed lists.
- Dec 27, ~7:15 AM: phone: quick calls and receiver buttons sit above the scorebug, bigger audible panel text, 4th down says 1 yard.
- Dec 27, ~7:25 AM: phone menu words bigger (rail, headings, Quick Play tiles).
- Dec 27, ~7:40 AM: live site walked website to final score on an emulated iPhone, clean; phone pick boxes with two answers no longer add Cancel.
- Dec 27: phone has a PUMP FAKE button while passing (a double tap can't pump there: touch throws on lift).
- Dec 27: overtime no longer ends when the other team receives the kickoff after a first-possession score; CPU never punts when trailing in overtime.
- Dec 27, ~7:50 AM: phone: lesson card steps aside during the play, the throw hint sits above the number buttons, more room for the defense cards' words.
- Dec 27, ~8:12 AM: phone team select: the side menu stops above the bottom bar, Star Players closes on a second tap.
- Dec 27, ~8:20 AM (work branch only, not live): phone career: final screen shows the skill points line, New Career says how it works, the job line no longer stays on the main menu.
- Dec 27, ~8:30 AM (work branch only, not live): phone franchise: Play Game asks to resume a half played game, game preview before week 1 says there is nothing to scout, sign to the 53 says why it cannot.
- Dec 27, ~8:55 AM (work branch only, not live): phone contract talks scroll so INTEREST shows, spending a skill point asks first, simming a half played franchise game asks first.
- Dec 27, ~9:35 AM (work branch): phone: franchise content starts under BACK; a career receiver gets the camera behind him before the snap, clear of the stick.
- Dec 27, ~9:45 AM (work branch): phone: bigger words on franchise and career screens.
- Dec 27: overtime now ends when the second team's try leaves the score uneven (checkOT ran while the try was still pending).
- Dec 27: overtime: a leading touchdown ends it with no try; a playoff first drive that eats the period carries on.
- Dec 27, 10 AM: phone franchise and career fixes merged to main (all checks passed); both modes still closed to strangers. Work window over.
- Dec 27: career backup plays every other drive, from the second on (was every third); same B average wins the job.
- Dec 27: career play grade (more targets when you grade well) and CALL FOR BALL (Y) for WR / RB / TE.
- Dec 27: CPU plays it out before the half with time and timeouts (no kneel down 15 at its own 35), and kicks on 4th and long when the field goal makes it a one-score game.
- Dec 27: phone bug sweep (testers, menus to franchise): post-game tabs, SPIKE opening a replay, injury card text, tour crash in a game, lesson 3 passing by itself, roster chips, row taps, double taps.
- Dec 27: Safari-engine pass on defense, practice, career, franchise: halftime board no longer skipped past in career, route names, draft list, lesson 3.
- Dec 27: clock timings: a spike costs about 11 s from the whistle plus 1 s, a no-huddle at least 12 s, in quarters over 5 min; short quarters unchanged.
- Dec 28: franchise Gameday tab has a quarter length button (the owner's ask).
- Dec 27: franchise and career saves follow the account to other devices; both sides changed = asks and keeps a spare copy (the owner's ask).
- Dec 28: career opened to all phone players; New Career start button moved under the list on phones (it sat on the last row). Checked in WebKit at 667x325 and 932x380 up to the first snap.
- Dec 28: phone receiver buttons lower and shorter, so the QB and rush show; the referee banner only for a foul on you, not while you choose (the owner's asks).
- Dec 28: practice squad elevations stay used once the game is played (undo gave them back, so no limit); signing an elevated man to the 53 no longer lists him twice.
- Dec 28: after a reload the squad's copy of an elevated man was a second object, so he stayed ELEVATED after the game and Undo refunded it; both lists now hold one object.
- Dec 28: review loop round 1 (rules, menus, saves): a half no longer ends on the defense's foul; grounding from the end zone is a safety; accept/decline text on kicks; Fourth and Goal scenario is winnable as written; one franchise failing to sync no longer stops the rest (and says so); deleting a franchise deletes its account copy; semicolon spreadsheets import; Resume checks the week and covers tournaments; offseason roster boxes visible.
- Dec 28: review loop round 1 (screen): officials stand off a downed body, the control ring sits under a man on the turf, a missed kick's replay stays with the posts.
- Dec 28: review loop round 2 (franchise, controls): IR and sitting players stay out of simmed games; releasing an elevated man no longer copies him; trade offers close at the deadline and check the cap; releasing an IR man frees no roster spot; skin tones survive a league export; subs menu works on keyboard; line calls work on two-point tries; play art plus protection no longer spends a timeout; line shift capped; injury and challenge boxes ignore a skip press; band stops at the snap.
- Dec 28: review loop round 2 (online, side modes): both players hear an out-of-sync game; saved audibles and phone taps can't split an online game; Finish Game closes the link; scenarios and drills ignore your sliders; replay returns to a held play; two-player timeout goes to who paused.
- Dec 30: review loop round 3 (football, phone, crashes): CPU QB sets up when a blocker is on the drop spot; Hail Marys get thrown; CPU runs when two scores up late; Button Mapping can't stay armed into a game; a save that fails at commit now warns; tournament survives blocked storage; referee close-up picks a clear side; phone quick-call buttons clear the stat line.
- Dec 29: weekly cleanup: dead CSS (old credits table, franchise column and mini standings, toast), one unused function and import, done items out of docs/todo.md.
- Dec 29: security check (live Supabase rules read, repo and history scanned for secrets, packages audited). Online messages over the direct connection are cleaned like relayed ones; `supabase/part7.sql` adds per-account limits (run on the live project Dec 29, checked).
- Dec 30: fixed a crash from round 3 (every flag threw: a renderer field was named like the refShot method) and put back the franchise standings styles the weekly cleanup removed.
- Dec 30: review loop round 4 (words, stats): controls panel shows the right flip button; franchise stats keep assists, passes defended, pancakes and snaps; simmed interceptions match; possession counts the whole game clock; strip-sacks are credited; penalty first downs count; no New best on a 0 drill score.
- Dec 30: How To Play is open on phones (the owner's ask); the career rookie already plays every 2nd drive, so no change there (120 CPU games at 2 min quarters: he got in before overtime in all 240 team-games).
- Dec 30: running uses real motion capture (CMU): jog and run cycles plus the captured foot path; elbow swing from the clip works again (it was stuck inside a comment). Branch only, not on main.
- Dec 30: men lying face down after a tackle bend their knees instead of lying like planks. Branch only.
- Dec 30: a wrapped runner is jolted upright and twisted off the tackler for a third of a second before he drives. Branch only.
- Dec 30: review round 5 (last): cut players no longer vanish, used picks not offered, practice squads and free agents age, throw keeps the stick from release, late catch buttons ignored, low ball keeps side lead, blocker blow-up needs contact.
- Dec 29: five-point check fixes: team logos and the website picture have alt text; report and feedback limits are per sender (`supabase/part8.sql`).
- Dec 29: accessibility pass: menus read their focused item to screen readers, buttons and dialogs are labelled; part8.sql run on the live project.
- Dec 30: dead leg and juke are never worse than no move (a move with nobody ahead keeps full speed; dead leg brakes less and fools any man coming at him); Swat no longer moves your defender with the stick at rest.
- Dec 30: falls: the hit decides how a man lands, legs fold (FOLDS), tacklers hold on better, a head-on low cut gets to the ankles; docs/notes/scores.md rates each part 1 to 10.
- Dec 30: the wrap tackle drags (knee down, leg trailing, arms round the thighs) and the runner sags under the weight.
- Dec 30: men dive and stoop for a loose ball; throws and picks filmed and scored.
- Dec 31: replays keep how tackles and blocks looked (who holds whom, ball arm, protect, knocked).
- Dec 31: between plays, walkers keep off the whole length of a man lying after a tackle, dive or smother.
- Dec 31: catching: a waiting receiver crouches for a chest-high ball and no longer snaps upright on the catch.
- Dec 31: Franchise "Sim Game" crashed when a team had no healthy defender at any depth spot (live report). Players are now told the catch is automatic (the keyboard hint had offered catch buttons it does not have). A beginner who throws to the open man completes 50-60% on Pro, about 3% drops, so balance unchanged.
- Jan 1: fumbles: both sides now pile onto the man who falls on a loose ball.
- Jan 1: line play: blockers' trailing feet stay on the turf.
- Jan 1 (2027): pass blockers cut the rusher off instead of chasing him; CPU QB waits longer and CPU blockers shed sooner (128 CPU games: sacks 4% to 7.7%, completions 63%, points 27 to 26).
- Jan 1: line play: the man losing a block is stood up and bent back.
- Jan 1: crowd fans sit with legs, arms and hair and move in blocks; sideline staff, photographers and reserves stand in different ways.
- Jan 1: replays keep toe taps, body catches and the one-handed catching arm.
- Jan 1: video board flash (FIRST DOWN etc.) has stripes and repeated words, so a shot that catches only its edge no longer sees a plain slab. Phone-size check of the Jan 1 crowd: +1.5% triangles, frame time about the same.
- Jan 1: touchdown card head shot cuts a man standing in front of the scorer; snow on uniforms is separate flakes, not white patches.
- Jan 1: end-zone drum line has shoulders, tall band hats, arms and red drums (they read as red tubes in crowd shots). scenes.mjs works again (SCENES moved to sceneLibrary.js).
- Jan 1: tackles: head-on wraps drive on their feet instead of the same drag.
- Jan 1 (2027): run blockers take the free man beside them; interception returns score less often (blocks on returns come off sooner).
- Jan 1: running and throwing looks: cuts and stops have a planted foot, first steps lean, the quarterback drops tall and follows through.
- Jan 1: plant step no longer makes feet jump; bigger throw wind-up, lower truck and spin.
- Jan 1: sprint form: heel kick and knee drive at top speed.
- Jan 1: feet slide less than before the plant work; no more foot snaps on jukes and cuts, no kicking leg on the hip turn.
- Jan 1: resume: a franchise or tournament game closed on the final screen is no longer lost; career grade and ability goals carry over.
- Jan 1: resume: a decided franchise or tournament game comes back as its final, not as its last play call.
- Jan 1: player models: resting hands curl instead of spreading flat.
- Jan 1, first game drop-off: live play counts read (about 50 first visits: 45 ran a play, 14 finished a drive). Fixed the computer lesson and first drive prompts, dropped early Space presses, first visit now Rookie. A player comment about dropped passes is why. Vitest, fuzz, bots, smoke, menu walk passed.
- Jan 1: spin stays low on a pivot leg. Footwork detail is barely visible from the play camera; judge it in replays.
- Jan 1, second round: two tries a lesson on a first visit, Skip goes to the game, in-app browsers get a way out of the turn-your-phone cover, first visits recorded screen by screen (docs/notes/first-visit-numbers.md). Gates passed.
- 2027-01-01: Load on slow links: player body download 115 KB smaller, tackle physics fetched after the title. Desktop at 4 Mbps 12.3 s to 10.7 s to the title; phones about the same.
- 2027-01-01: Defense: ring turns gold when a press is worth it, scorebug says your tackle, miss or beaten coverage on keys and pad too, key hints. No sim change.
- Jan 1: play camera: players walk away from the pile after the whistle instead of standing in a wall; a sacked man sits above the scorebug.
- 2027-01-01: Title comes up before the 3D stadium is built. Phone profile: title 6 s to 2.6 s, first tap answered 9.4 s to 5.7 s.
- 2027-01-01: Defense round two: one swat/pick press a throw (mashing Y was as good as timing it), one rush move a block plus the counter, SWITCH pressed again goes on to the next man. CPU games untouched.
- 2027-01-01: Stadium builds in slices so phone taps get answered during it. Online link game checked in two tabs with one side still building: in sync.
- Jan 1: the website plays with no internet after one visit (phones too, for flights). Tested in an emulated phone with the server stopped, not on a real iPhone.
- 2027-01-01: Sound: recorded crowd loop, whistle, snap call, pad clack and catch snap (CC0); a pile makes one crunch. Owner approved the old/new video.
- 2027-01-01: Phone: on a punt the control jumped from the returner to a lineman (the punter holding the snap triggered the auto switch). No auto switch or HIT switch on the receiving side until the kick is fielded.
- Jan 1: a CPU team behind or tied no longer kneels before the half from its 20 on (unless only seconds are left).
- 2027-01-02: Defense: engaged hint (keys, pad) names the one best rush move for this blocker, and the counter after a miss. Phone PICK tap checked with real touch at phone size.
- Jan 2: engaged blocks posed as one pair (render/linePair.js); old block layers removed. Gates passed.
- Jan 2: line spacing: pocket shape, run lanes, blocks no longer pile up. 64 games: sacks 7.2%, 4.47 yds a carry, 25.0 pts.
- 2027-01-02: Catches: ball goes into the crook of the arm by 0.17 s (was held half a yard out in both hands for 0.4 s); receivers turn their shoulders to the ball. Drawing only. Gates passed.
- 2027-01-02: Diving catches (and diving drops) are drawn as a dive: laid out, slide in, ball pulled under him. Before, he stood with the ball and sat down. Drawing only. Vitest and smoke passed.
- 2027-01-02: Deep balls: the receiver keeps running downfield as he reaches and catches (was drawn backpedalling, square to the passer). Drawing only. Vitest and smoke passed.
- 2027-01-02: Balls thrown high are jumped for, hands overhead, and he lands (before: taken on the run, feet down). Drawing only. Vitest and smoke passed.
- Jan 2: played whole games through every mode (computer and phone size, day, night, rain, snow), offline play and a mid-game update. Fixed: the website's "Saving for offline play: 99%" stayed on screen for good. Vitest, fuzz, bots, smoke, menu walk passed.
- Jan 1: fumbles: gold ring under the loose ball.
- Jan 1: looks list re-filmed from the play camera (project notes). Fix 1: an incompletion no longer leaves receiver and defender standing like statues. Drawing only. Vitest and smoke.
- 2027-01-02: Carrying the ball on a phone: swipe moves (juke, truck, dead leg) now register; a move tapped during the last one fires instead of being lost; breaking a tackle shakes the camera, buzzes and says so on the scorebug.
- 2027-01-02: Every phone control checked with real touch (tools/touchcheck.mjs, now in the gates). Fixed: a thumb just off the stick no longer jukes, a thumb resting before the snap steers after it and no longer picks a receiver, a DIVE pressed as a move ends is not lost. Also: the replay rewind and fast forward now run while held (a tap moved 0.05 s and holding did nothing). Checked at Home Screen size too.
- Jan 1: phone camera 10% closer before the throw, men were specks. Rushers and QB stay in view. Drawing only.
- Jan 1: men round the pile no longer all stand alike after the whistle. Drawing only.
- Jan 1: rain no longer draws fat white beams near the camera. Drawing only. Smoke passed.
- 2027-01-02: 'Laggy, too many keys' (new player, computer): the quality ladder could never act on a slow machine, fixed and faster; first game shows 4 keys.
- 2027-01-02: Kicks: kickoff blockers take a man each and open a lane, returner starts quicker (fewer return TDs), kicked ball drawn bigger so it shows on a phone.
- 2027-01-02: Kickoff returns average about 26 yards again, with more 30 to 45 yard ones; return touchdowns stay rare.
- Jan 1: snow keeps the yard lines readable; no huge flakes at the lens. Drawing only. Smoke passed.
- 2027-01-02: Phones held upright get a 'Turn it for me' button (Android only).
- 2027-01-02: Settings: "Play offline" row, and Frame rate gains "30: battery saver". Checked in numbers, not on a real phone: kick needle spread 5% wider at 30, sim unchanged.
- 2027-01-02: Rookie: defenders knock away fewer of your passes (open throws caught 49% to 59% in the sim).
- Jan 1: backed up near your own goal, the goalpost no longer draws a yellow bar across the play. Drawing only. Smoke passed.
- 2027-01-02: Touch check was red on main: a tackle close-up hid the dead-ball buttons and the check never ended it; one swipe could miss on a busy machine (a failed scene now runs twice). Real bug found on the way: NO HUDDLE / SPIKE / TIMEOUT pressed during the huddle did nothing; fixed.
- Jan 1: play counts now record which bio link (ig, tt, yt) brought a visit (play_visits.source).
- 2027-01-02: Win by two touchdowns and the final screen offers the next difficulty with one tap.

- Jan 2, looks round 2: phone career CATCH tap now gives the small timed-catch boost with GOOD TIMING / TOO EARLY (coordinator's pick); photographers in vests instead of near-black. All gates passed.
- 2027-01-02: Kick camera keeps the ball on screen, during the swing to the returner and while you wait under a punt.
- 2027-01-02: Rookie catches about 77 of 100 open throws, and the scorebug says why a pass failed.
- Jan 2, looks round 2: a pass in the air is easy to see (bigger ball far off; on phone the dots are small and only ahead of it).
- 2027-01-02: Phone defense round three: one HIT send per ball situation and no rush try before contact (mashing paid 25% sacks, timing 14%); a throw far from the man you are steering hands you the best one; READY on defense snaps at once. CPU code untouched.
- Jan 2: tackled men lie on their sides, knees bent, instead of stretched flat.
- Jan 2, looks round 2: a receiver waiting in his route holds his hands up ready. Coverage checked on film, nothing changed.
- Jan 2: stalled wraps finish quickly.
- Jan 2: blockers, waiting pass protectors and the pocket passer keep their feet moving (render only); the block pose now reaches the planted feet.
- Jan 2, looks round 3: QB watches his pass; a ball no longer hangs in mid-air after the whistle.
- Jan 2: first second of a tackle filmed in CPU games from the play camera. The held runner's free arm now flies out for balance and reaches as he sags (render only). Deeper knees tried and dropped: not clearly better on film.
- 2027-01-02: Running feel: your runner plants and turns on a cut (square cut 0.4 s, was 0.6). Scripted dodging runner 4.8 to 5.05 yards a carry; CPU games unchanged. Throw filmed standing and on the run: left as it is.
- Jan 2, looks round 4: filmed sacks, picks, fumbles and fair catches. The returner now stands with the ball after a fair catch (he was spun to face it and shoved round in a crouch).
- 2027-01-02: A back reaches back for a toss (he ran on with arms pumping). Checked thumb wobble, sideline, starts, stiff arm and handoff: left as they are.
- 2027-01-02: First visit goes title, then straight to one drive (no lessons first, no penalties that game); the drive says how to run on a phone too.
- 2027-01-02: Offline failed on a real iPhone. The saved copy now answers every address on the site, checks its files before saying saved, and never saves a web page in place of a missing file. Tested in WebKitGTK and Chromium, not on an iPhone.
- Jan 2 (2027): two-deep safeties back up sooner; the CPU plays for a call you keep repeating (not on Rookie).
- 2027-01-02: Interceptions come down into a tuck (ball was held out at face height). A broken-up pass: the defender now gets a swat, follows through, and the ball leaves from the hand that hit it. Sim numbers identical. Tests and smoke passed.
- Jan 2, looks round 5: watched at real speed on the Mac. Blockers' legs no longer snap to a squat in one frame; the walk to the huddle and line no longer stutters.
- 2027-01-02: First game: 2-minute quarters, CPU snaps sooner, one halftime screen, and the after-drive question says what happened.
- Jan 2, looks round 6: no freeze on a first visit (title 3.7 s to 0.6 s on the Mac), no huddle leg flick or stance pop, drill pile gets up before walking back.
- Jan 2, looks round 7: two-minute warning and drill points off mid-screen; no headstand after a tackle; a hold is let go at the whistle. Safari / Firefox engines checked on the Mac.
- 2027-01-02: Phone rush has two moves on one button (stick across the line to the QB = speed, else power; BEST shows the better one). No scorebug credit or blame for a man the CPU is running for you.
- Jan 2, third check: every mode on computer and phone size, 200 CPU games (unchanged), offline update from a saved copy. Fixed: an offline player whose copy was saved by an older worker was told the save failed. Removed the unused lesson rep override. Vitest, fuzz, bots, smoke, menu walk, touch check passed.

- Jan 2 2027: hands and piles tried on a branch, not clearly better, not merged (docs/notes/tackling.md).
- Jan 2, defense round five: small arrow over your head that shows through a pile; on runs the block button is SHED toward the ball; phone hands you a free man when the run is past your blocked one (blocked at the tackle 51% to 39%, same yards); BEST under the rush word.
- 2027-01-02: Passing feel: a held stick no longer pushes the throw off its man while you slide; lobs drawn with a real arc; red ring when the pocket is closing. Pro standing completions and CPU games unchanged.
- 2027-01-02: Receivers: throws on a scramble now come down where the man can get to (your throws only; CPU games unchanged). Run-back heave picks 5% to 10%, a fair price; ordinary rollouts not hurt.
- Jan 2: motion: engaged hips can't drop in one frame (players.js); between-plays push is eased in and break paths set their own velocity (less side-to-side shake); no frozen mid-run pose at or after the whistle (anim.js, play.js).

- Jan 2 2027: tackler hands and pile overlap tried on a branch; not clearly better on the Mac, so only the note went to main.
- Jan 2 2027: a lob has its own throwing motion (high release, sits back, arm finishes up); same release time, render only.
- Jan 2 2027: ball-carrier moves: a timed hurdle clears a diver, stiff arm needs timing (people only), scorebug says when a move was too early or late.
- Jan 2: huddle jitter gone (pushed men stay put); passer and back no longer clash heads at the handoff (drawn only).
- Jan 2 2027: front and side wraps: the tackler is drawn against the runner and his hands hold him (docs/notes/tackling.md).
- 2027-01-02: First game shows fewer football words: no PRE-PLAY, NO HUDDLE, SPIKE or zone names; shorter defense line; no offense key card on defense; SHED is now BREAK FREE.
- Jan 2: lineman stances differ by man and position; a beaten pass blocker grabs after the rusher (drawn only).
- Jan 2 2027: referee / coach cap sits down on the head (white brim for the referee); between the whistle and the huddle standing men are eased off bodies on the turf and no longer pop back when the huddle starts. Drawing only.
