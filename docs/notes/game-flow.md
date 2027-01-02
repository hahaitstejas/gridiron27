# Notes: Match rules, session, penalties, kicks, play calling, playbook reading, practice, drills, scenarios

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### The owner's bugs, Dec 24 evening (tests/passButtons.test.js, tests/navExact.test.js)
- Throws on the move: passing.js `predictPos` follows a receiver in the scramble drill (`task.drill`, `task.spot`), not his dead drawn route. Rolling out, the ball came down 4.6 yds from him (median), now 0.1. A person's
  left stick still leads the throw up to 3 yds.
- The huddle comes first: presentation.js `gathering(team)` holds the play-call screen (main.js) until that side is in (`HUDDLE_IN`, waiting at most `HUDDLE_WAIT` 1.5 s); A opens it at once, Y / B / View work meanwhile. Then pick,
  clap, break. Not in online games.
- A replay's bodies follow its own clock, scrubbed too; wound back they start clean (`PlayerRenderer.freshPoses`).
- `Nav.set(..., { exact: true })`: row 0 really means row 0 (else the remembered row wins). Use it for lists that redraw themselves.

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
  QB sneaks carry `"push": true` (Dec 26): the green-bar snap timing; CPU, career non-QB roll it.
  The push sets the gain (`PlaySim.driveSneak`, Dec 26): no steering, no moves; he stops in the pile and the men within 2 yds
  fall on him. Timed about 1-3 yds, missed stuffed (`tests/sneakPush.test.js`).
  Pressure moments (Dec 26, Settings on/off): `kickNerve(m)` speeds the kick needle ×1.08 on loud road kicks, ×1.12 on
  must-makes (last 2:00 / OT, tied or down 3; PAT down 1), never past `METER_MAX` (0.79 s up). main.js adds a tiny camera
  tremble then, and at the line when the road noise is `LOUD`+. Same-division games are ×1.25 noise (`rivals`); at `LOUD`+
  a visitors' hot route is missed 20% of the time.
  Defensive offsides is a live foul (`offsides_live`): `rollPresnapFoul` → the session snaps anyway, puts the jumper across
  the line and flags it (`jumpOffsides`) = a free play for the offense. The scorebug shows FLAG while any foul is on the
  field (`sim.fouls`) and during the accept/decline choice. False start / delay of game still kill the play.
  Fouls are seen (Dec 25): a false start or offsides runs `session.jumpEarly` first (the man moves 0.9 s, or 0.45 s before a free
  play; flag out at once; headless skips it). Poses: main.js `flagGestures`. A flag raised inside `snap()` must go through
  `flagAtSnap`, or the next tick clears its event.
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
  spot; punts the ring (both locked to the setup spot taken before the snap, `KickAim.anchor`: they used to slide back with the snapped ball). FG camera (camera.js `fg`, Dec 16, fitted to the owner's full-screen clip: holder 70% down the frame, the line 57%, the posts in view at the top): 17 yds behind the holder, 8.25 up, 15 deg down, 50 deg lens; once the kick is away it goes after the ball, aimed at it, and stops 16 yds in front of the posts (Dec 24). No cuts: the end-zone / behind-the-posts shots (AP2 / N11) are gone. The FG line is tight like the reference (special.json field_goal / fg_fake: 1.0-yd splits, wings at [-1.9, ±4.5]). The FG panel adds an AIM KICK (LS) cell. FG net (Dec 16, the owner: "awful"): stadium.js nets stay up through the whole kick (renderer `setNet` while `kick.type === 'fg'`), a finer 0.17-yd mesh; kicking.js `fgCoast` catches a ball 1.5 yds behind the posts, crossbar up, |z| < 6 (`kick.netHit`), and drops it straight down; the renderer calls `stadium.netHit` and the net bags out ~0.9 yd around the spot and swings back (`netBulge`).
  Kickoffs use the NFL's dynamic kickoff (`dynamicKickoff(sim)`: every kickoff except a declared onside): formation
  `kickoff` puts the kicker's ten teammates at the receiving 40 (25 yds from a kick at the 35), `kick_return` has nine in the
  setup zone (their 30-35) and two returners deep; nobody but the kicker and returners moves until the ball hits the ground
  or a player (`cover_wait` stands, launch gives coverage `task.hold`, `kr_block` waits). First bounce (`k.landYL`, yards
  from the receiving goal): past the 20 (`LANDING_ZONE`) → dead, `kickShort`; a returner standing short of the zone who
  touches it in the air does the same. One that comes down in the end zone is live: run it out or down it (Dec 24, rules
  checked). Touchbacks come out to the 35 (in the end zone on the fly or out the back) or the 20 (landed in the zone, then
  downed in the end zone: `kick.touchbackYL` → `result.touchbackYL`). Short or out of bounds → `match.badKickoffYL`: 25 yds
  from the kick (the 40 from the 35), 30 on a safety kick; the 40 / 30-35 alignment stays put wherever the kick is from.
  A kick the kicking team recovers is dead there (`recovered`). The CPU aims for the landing zone (deep ~the 5, squib ~the
  15); its returner takes a touchback on a ball caught in the end zone, brings out one that bounced in. Onside kicks
  (`st_onside`, declared any time) keep the old alignment (`kickoff_onside`) against the hands team (`st_onside_return`).
  Measured: avg start ~the 29, ~8% touchbacks, ~1.5% return TDs (was 23.6 / 26% / 5%). Special plays/formations are in
  `playbooks/special.json` (ids `st_*`; `listOffPlays()`/`listDefPlays()` hide them unless `all=true`).
- Reviews (`game/review.js`): after a play without flags, `closeCall(result, sim, rng)` finds a close call (sideline catch only since Dec 24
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
- Names (Dec 24, the owner: keep the plays, use our own names): every built-in formation and play is named from its own
  data (formation = family + who stands where; offense = concept + where it goes; defense = pressure + coverage). Ids are
  `formation-slug__play-slug` with '-', so none equals an old '_' id. Old ids live only as hashes in
  `playbooks/aliases.json`; `playId` / `formationId` (data/playbook.js) resolve them for saves, packs and share codes.
  Never pick plays by name in code or tests (only Sneak / Reverse / Boot and the defense's Blitz / Cover N words are read).
  The `name__name` ids in the history below are the old ones.
- Playbook (Dec 16 2026, the owner: "starting from scratch"): ~8,700 offense plays in 420 formations read from public play
  pictures (ids `slug(formation)__slug(play)`). The reader /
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
- Curls, hitches and hooks turn back to the QB (Dec 24, the owner: they "look like a very short go"): a `settle` route that ends running upfield needs a last leg back
  (1-2 yds back, 2.2 to the side) in the route data, so the card, the field art and the receiver all show it (tests/routes.test.js). The Dec 17 jitter cut had removed
  those legs (~3,100 uses put back). Backs who sit at the line keep the plain stop. Curl plays (tools run, 1,300 plays each): sit-down throws 56% -> 60% caught, 5.4 -> 5.1 yds a play.
- The defender you play never moves by himself (Dec 23, human.js): no stick = he stops; LB held = the AI plays him. Kick returners still track the ball.
- Tempo: on the play-call screen LS click = no-huddle (`session.noHuddle()` reruns `lastOffPlay`, no accelerated-clock
  runoff); at the line B = spike (`session.spike()` swaps in `st_spike` and snaps). View (or the Share button,
  gamepad button 17) calls a timeout between plays; the pause menu has Call Timeout too.
  Clock per snap (session.js): a huddle burns 40 - the accelerated clock, never under `NO_HUDDLE_T` 12. Full quarters (Dec 27, over 5 min): a no-huddle
  burns at least `NO_HUDDLE_T` 12 and a spike `SPIKE_T` 11 (real averages: 19 / 16 s snap to snap), capped at the clock less 2 s; the spike play
  itself costs 1 s. Short quarters add nothing: the clock runs while the men line up, and `noHuddleSet(last, sim)` says how long that takes (each man from where he ended
  up: distance / a jog from his speed and energy, + 0.9 s if he is on the ground; 4.5-11 s). `session.lineupT` is that time; presentation.js
  `lineup` runs them over it. CPU no-huddle 10-15 s, CPU spike 10-12. tests/tempo.test.js.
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
- Daily challenge (Dec 26): `dailyScenario(date)` builds the situation from the date; ids `daily-YYYY-MM-DD` go through `scenarioById`. main.js `startDaily` uses `quickSetup` teams and fixed settings (pro, arcade, clear day) so it is the same for everyone. No server or leaderboard; best and tries in `g27.daily`.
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
  it; a blitz = 5+ rushers by `pressureOf`. The sneak gains now (the sim bug was fixed Dec 23);
  on 3rd / 4th and 1 or less the CPU calls it 4 runs in 10, with any quarterback (Dec 26).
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
  Dynamic (Dec 25, default for new players): a level 0 (Rookie) to 3 (Legend), starting at Pro, blends the four tiers
  (`tierFor`). After each drive: up 0.25 if you lead by 10+, down 0.25 if behind by 7+, else 0.1 toward whoever just
  scored. The level is saved (`prefs.dynLevel`); the first finished Dynamic game offers the nearest fixed tier. Online,
  drills and scenarios play it as Pro.

## Dec 24: ball spot, routes, motion, coach picks
- Spot: `ydLine(yl)` rounds a spot once; `r.yards` = yard line to yard line; `m.toGoShown` for "& N". Teams change ends after Q1 / Q3: `ballZ` flips. Missed FG keeps the hash.
- Forward progress counts only while he is held (wrap / trip) or going down, not just with a man near (it gave up to 1.5 yds).
- Penalties: roughing / face mask / horse collar / unnecessary roughness with `tackOn` are added to the end of the play (play and stats count). Run holding past the line is
  walked off from the hold. DPI and fc_interference use the foul's side of the field; fc_interference = receivers' ball 15 yds on. Reviews never move the ball spot (only sideline catches).
- No huddle / spike: `session.hurry` resets every play call. 2 players: a queued spike picks the defense itself. Play screen waits `HUDDLE_WAIT` 1.5 s for the huddle;
  only a close-up or sideline scene that is on (or queued) holds it longer (main.js `cutOn`).
- Until the throw a man on a route stays in bounds (`PlaySim.stayIn`). Motion: at his spot he turns upfield, takes his stance, 0.4 s, then `motion.done`; a jet-style
  snap waits for that unless his first route leg carries on the way he is going (`motionEarly`).
- Suggested plays: 15 (`SUGGESTIONS`, five pages), safe / yards / change-up in turn.

## Coach mode (Dec 26)
`settings.coach` (Play Now → Game Settings, or "How you play" when starting a franchise, kept in `f.settings.coach`):
`session.coach` keeps the human on play calls, timeouts, flags and challenges, but the PlaySim gets no humans, so the CPU
snaps, plays and kicks. `session.on(team)` = does the human play it on the field. Camera: the sideline cable cam, or the
usual one with Settings → Coach camera. Not online, co-op, 2 players, career, practice or tournaments.

## CPU clock and late-game calls (Dec 25, owner's list)
Tied late with the kick in range (`bleedForFG`): run, no timeouts, kick as the last play (`drainForFG`, any down within a play clock). Before the half timeouts wait for `clock <= 30 + 15*TO`; the half-ending kneel weighs time, timeouts and field position (Jan 1: a team that isn't ahead kneels only inside its 20, or with 14 s less 4 per timeout inside its 35, and uses timeouts past its 20); tied 4th-and-3+ in its own half inside 1:00 punts; Q4 4th-and-4+ in comfortable range kicks when down 1-3 or 9-11 and goes when down 8 inside 5:00 (the win model has no two-point try); onside only when a deep kick can't get the ball back; plays that aren't gaining come up less (session.callStats). No chain measurement in the last 2 minutes or OT. tests/cpuClock.test.js.

Dec 25 (owner: CPU still stepped out too early): carriers head out only within 10 yds of the sideline with a free man within 4.5 yds in front, never a step short of the sticks. Tied with the kick in range (`bleedForFG`) they stay in bounds. tests/outOfBounds.test.js.

Special teams (Dec 25, owner): the starting back never plays a kick or return unit, and built depth charts give KR / PR to the fastest backups (hand-set charts stay). tests/specialTeams.test.js. After a kick's whistle the men are pushed apart too (presentation.js `unstack`).
- Dec 25: CPU defense drops calls that keep giving up yards today and brings more big bodies when the run is gashing it (`adjust`, playcaller.js).

## Fast Forward and Play Moments (Dec 26)
- `game/skip.js`: the CPU takes both teams (`session.fast`, `setHumans([])`) until the point picked, then `endSkip` gives them back. Pause → Fast Forward, between plays only. Not online, practice, drills or scenarios (scored).
- Moments (franchise "Play Moments", or Fast Forward → "Play moments only"): `momentAt` = Q4 under 5:00 within 8, last 2:00 of the first half within 16, or the ball inside a 20. The drive is played out, then it forwards again. Career games have none (they already skip).
- Called "Fast Forward" on purpose: the other-game name stays out of the repo.

- Before the first play is called there is no `session.sim`. Draw `session.lineup()` (a display-only lineup with its own rng), or the field is empty at the start of Daily, Practice and scenarios (Dec 26).

## Short play menu (Dec 26)
In games the play call shows `shortRows` (ui/playgroups.js): 12 plays a row, mixed by name, formation and concept, starred first; Formation tabs show 4 formations a family. Practice, the Playbook tab and Settings → Playbook in games → Every play show the whole book. The CPU's play choice doesn't use it.

- `startGame` resets everything that can hold the play menu (huddle, close-up, scene) and the menu waits 10 s at most. A start that throws shows Try again (Dec 26).

- 2026-12-27: an audible or hot-route menu opened on defense closes itself at 5 s on the play clock so the CPU can snap (`session.js`).

## Resume a game (Dec 27, fixed Jan 1; `game/resume.js`, `keepGame` / `resumeGame` in main.js)
Quick, franchise, career and tournament games are kept in localStorage `g27.resume` at every play call. A quick game is dropped at
the final. A decided franchise or tournament game is kept as its final (`match.over`) until Finish Game records it, so Resume opens
the final screen with the same score and stats and never replays a play.
Session state that a play changes must be added to `snapshot` (Jan 1: the career coach grade and met ability goals were missing).
- 2027-01-02: A quick-game win by 14+ shows a one-tap button on the final screen ("Next Game on Pro", phone "Try Pro") for the level above the one just played; the once-only "Your level" dialog waits when it shows. Feedback said too easy.
- Jan 2: a fair catch clears the catcher's `face` and `PlaySim` holds him still while dead (else facing the held ball spun him and `peelOff` shuffled him in a crouch). Test: tests/fairCatch.test.js.
