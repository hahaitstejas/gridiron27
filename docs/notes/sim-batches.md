# Notes: Mixed gameplay batches (rules, kicks, bounces, late tuning)

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### Defense follows a flip (Dec 15 2026, from the owner's clips)
When the offense flips its play at the line (RB / the pre-snap menu), the session mirrors the defense too (`session.flipDefense()` ->
playbook.js `mirrorDefPlay`: alignment mirrored, `_l` / `_r` zones and man L# / R# swapped, `__flip` id; twice = the original), so the
coverage and blitz sides follow the strength; the scorebug note reads FLIPPED · COVERAGE FOLLOWS. defense.js ends' contain side reads
`sim.defPlay.flipped` (LE is on the right then). `BOTHFLIP=1` / `OFFFLIP=1` / `DEFFLIP=1 npm run sim` compare. tests/defFlip.test.js.

### Game rules pass (Dec 12 2026, batch 24, plan G8 / G9 / G13 / G14)
Illegal block in the back (`ibb`, fouls.js `rollReturnFoul` from blocking.js while a `kr_block` blocker is beaten behind the coverage
man, `applyReturnFoul` puts it on the result: 10 back from the spot, a return TD wiped out, declined if the play ended farther back;
`r.ibb` → session stats + message). Holding flags carry `run`. CPU audibles (`session.cpuAudible()` right before a CPU snap): vs a shown
blitz / sim / crowd look the QB checks to a quick pass or max protect (0.1 + 0.007·(AWR-55)). Two-point tries ~60% quick passes. Match
`penaltyRunoff`: an offensive foul with the clock running in the last minute of a half, defense ahead = 10-second runoff unless the offense
burns a timeout. `shouldKneel` never inside the own 4. tests/g8g14.test.js.

### Ball physics II (Dec 13 2026, plan DC / DG3 / DG6 / DG7)
kicking.js: a punt whose first bounce is a point hop checks up and kicks back toward the kicker 30% of the time (`b.line` flips,
`puntCheck`); field goals that reach the plane within 0.18 yd of an upright or 0.15 of the crossbar clang 60% (`fgDoink`: back out, or
over the bar 35% of crossbar hits; ~0.2 a game); `fgCoast` (from play.js in the dead state) keeps a decided field goal flying into the net
9 yd behind the posts or down to the turf. A returner already moving upfield at the catch starts quicker (`inStride`). play.js
`updateLooseBall`: a rolling fumble that a man fails to grab caroms off his legs once per man (`ballKicked`). Render: the punt spiral
wobbles in a crosswind, the ball shadow stays on while it rolls. `node tools/kickbounce.mjs` reports fumbles (`loose`) too.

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

## Pocket collapse (Dec 26)
Pass blocks give ground at 1.2 yd/s (was 0.6, `updateEngagement`). Rushers were beating blocks about 8 yds from the QB and the ball left first.
Over 80 games: sacks 1.6 -> 2.0 a team, points 27.0 -> 25.1, yards 364 -> 347. Faster shed rates, earlier sheds and a shed burst did not move sacks.

## Loose ball (Dec 30)
A CPU man 0.7-2 yd from a low loose ball dives (`play.js chaseLooseBall`) if his side dropped it or the other side is within 2.5 yd; an uncontested defender still scoops.
Who recovers stays about half and half. Render: `looseChase` stoops any standing or running man within 3.5 yd. Still open: no real pile on the ball.
- Jan 1: a man who falls on a loose ball in a crowd gets a pile on him (`pileOnBall` in tackling.js; up to 5 men of either side within 3.2 yd, never the person's man or an engaged one).

### Run blocking and interception returns (Jan 1 2027; tests/runpick.test.js)
offense.js `runBlock`: a free defender within 2.5 yd comes before a target farther than that (or none). CPU run blocks shed at 2.1x (a person's stays 1.5): about 4.4 a carry in 128 games.
Return blocks (escort after a takeaway) shed at 8x, not 3x: pick-sixes about 1 in 5 interceptions -> 1 in 6. Slowing the interceptor to gather the ball was tried and made more of them.

### Kickoff return lanes (Jan 2, 2027; kicking.js, tests/returnLanes.test.js)
At launch each `kr_block` takes one coverage man in order across the field (`task.man`) and drives him away from the lane (`returnSide * 9`, else the middle), so the
blockers no longer all converge on the runner. He keeps his man while within 8 yds, else the old most-dangerous pick. Returner starts faster (speedCap 0.8). 4000 kickoffs: men within 7 yds of the
runner 2.2 s after the catch 6.4 -> 3.6, return 24.4 -> 23 yds, TD per return 1.9% -> 0.8%. A kicked punt / kickoff ball is drawn bigger with distance (up to 3x, renderer.js) so it shows on a phone.
Same day, part two (longer returns): on the catch, kickoff coverage keeps lanes of 0.8 x its line-up spread (was 0.35; punts still 0.35), the two safeties (L5 / R5) come straight,
lanes end once the runner is 25 yds on (defense.js), and past 35 yds he tires (`TIRE_AT`, speedCap 0.8). 4000 kickoffs: avg 26.4 yds, 30-45 yd returns 2% -> 16%, TD per return 0.4%.

