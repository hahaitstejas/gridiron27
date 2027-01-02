# Notes: Tackles, contact rules, blocks, falls in the sim, line play, pancakes

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

## Contact rebuild (Dec 22 – Jan 5, docs/plan-2026-12-23-contact.md)
Owner (Dec 22): new animations are designed by us (Blender or the like), never taken from outside. The run cycles are hand-keyed in
`tools/anim/loco.mjs` (writes clips.json; edit the keys there). Shoulder pads are a rigid shell on
the chest (`pads_ride_chest` in build_player.py): they must not swing with the arms. The rebuild needs `bpy==5.2.5`, pillow, fonttools
and the MakeHuman repo; export_game_body.py then `node tools/lod-human-b.mjs`.
`node tools/contactlab.mjs` = the same fixed two / three man hits with no game around them (down %, broken %, speed kept, yards after
contact). The hits live in tools/contact-scenes.js; `node tools/shots/contact-film.mjs [dir]` films the same ones (dev server) and
prints body overlap, joints past limit, sliding feet and get-up pop.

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

### A person's timing on the ball-carrier moves (Jan 2 2027)
Hurdle: feet up (move.t 0.1-0.45) when a diving tackler reaches him from in front = he clears it and the dive plays out underneath
(before, being in the air only made the hit count for more, so the HUD's "HURDLE Y over a diver" was never true). Against a man on
his feet it still doesn't help. Stiff arm: full strength only if pressed within `STIFF_ON_TIME` (0.3 s) of contact, half after
(before, any press from 1.5 to 6 yd won the same 44%, mashing too). CPU carriers are unchanged. When a person's move fails for
timing the scorebug says so (`moveMiss` -> `moveFail` -> "HURDLE TOO LATE", "STIFF ARM TOO EARLY"). openfield.mjs has the cases.

### Hit feel and the whistle (Dec 22)
`contactTackle` emits `contact { player, tackler, force }` for every hit that lands (force = the bigger speed change of the two men / 8, 0..1.2): main.js
scales the pad sound, controller buzz and camera shake with it. `tackle` is only the soft thump of the body landing. `fallT` (play.js
tackleCarrier) 0.33-0.48 s = when a knee or elbow reaches the turf in the drawn falls.

### Feet (Dec 23)
The drawn feet are the sim's feet: `stepLen` / `dutyOf` / `STAND` in sim/contact.js are the one source for step length and time on the ground, and
gait.js drifts its phase into step with `p.stride` (even = left foot down, odd = right). Replays, walk-offs and dead plays run free. Sideline:
`feetAt(p)` = 'out' / 'in' / null (both feet in the air); play.js `checkRules` uses it for a man on his feet, the middle of the body for a tackled or
sliding one, and nothing until he lands for a dive or hurdle (`c.outX` = where the ball left the field = the spot). `drive` and `wrap` are in
`GAIT_ANIMS`: held men and hanging tacklers take short planted steps. contact-film `slide` still counts feet skimming low around lift-off and landing.

### Blocks with momentum (Dec 22, blocking.js)
`engage` starts a pair with the speed both men brought (by weight), their closing speed and their turn; `updateEngagement` then changes the
pair's speed at `PAIR_ACC`, closes the gap like bent arms (`gap` / `gapV`) and turns it (`spin`), so nobody snaps to a fixed 0.85 yd spot. Getting
off a block takes `OFF_T` 0.2 s of working round the blocker with his move showing (`e.off`), and he keeps that speed. A run defender notices
the runner is past him a beat late (`pastT`, awareness) and then fights harder to get off. Speed jump in one tick (yd/s): meeting 3.9 -> 1.0,
getting off 2.1 -> 1.7. Sim 4,000 x 2: sacks 6.9-7.1%, 4.6-4.7 yds a carry, 62% completions, pancakes 6.8 a game.
Online games check both sides run the same rules (`__SIM_ID__` in vite.config.js = a hash of src/core, data, sim, ai, game; ui/onlineGame.js).

Dec 24: a doll's joints are measured before its first step along the speed he had (`spawn(..., dt)`): each bone used to step by itself, which locked stretched legs and lost shoes into a fall.
White cloth and prints roll off under the bloom threshold (`NO_GLOW`, body.js); jerseys used to glow. Towels hang from the belt.

### Men on the turf are in the way (Dec 23, movement.js, no dice)
A downed man is a line from his spot (feet) 1.1 yd toward his head (`q.lie` = the way he was moving when he went down). Trunk: a man on his feet
slides round it and loses the speed he hit it with (`roundBody`, in `resolveCollisions`); for the first `FALL_T` all of him is solid. Legs: stepped
over, once a body: 12% speed and a bit of balance, and the runner may trip (play.js `bodyTrip`). CPU men bend round a body they can see
(`steerRound`). Hurdles, dives and slides go over. A missed tackler lunges beside the runner, or straight on if that is behind him (missTackle `lunge`): turning
round in the air left his drawn body 3 yd from his real spot. Drawing: gait.js `turf` lifts the swinging foot over the joints of men lying there
and never plants on them. Getting up: a man rises from where his body really lies (presentation.js `separate`, `drawn`), steps off the man beside
him and is lifted clear of anyone under him (`riseClear`). Scenes: `DOWN_MEN` in tools/contact-scenes.js; contact-film gets piles up top man first, as
the game does. Overlap in the film: median 0.054, over 0.15 yd in 2.6% of the touching frames, worst 0.27 (goal 0.15, not met: getting up out of a pile).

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

### Tackling IV (Dec 13 2026, plan DB / DH)
A held runner's fall can carry him forward (`o.secondEffort`). movement.js: big bodies (bulk) turn wider above 5 yd/s. human.js: the hit stick has a timing window like the dive
(0.6-1.2 yd = `move.timed`). The energy bar also shows sprint wind. tests/tacklemix.test.js keeps the style mix in range.

## Sacks (Dec 24)
`contactTackle`: a passer who isn't in a move of his own goes down to any hit with `arms` > 0.5 (`sacked`), and a diver is judged at once if the throw is in its
windup. Before, a user's hit stick on the passer failed ~23% of the time and a dive ~6%: he went through him and the ball got away. Now 0 of 159.

## Plan section 5 measured (Dec 24)
No unexplained falls: 2,899 downs, the only ones with no defender inside 1.3 yd were kneels, slides and diving catches. A two-man hold doesn't slide in the lab
(planted feet move under 0.4 yd/s); contact-film's high `slide` on 'two, both sides' is the run-up.
Overlap, later the same day: the physics dolls' arm and leg colliders (thigh 0.105, shin / upper arm 0.08) and the standing posts (`wall` 0.32) are fatter than the drawn limbs, so
dolls settle further apart. Worst 0.30 -> 0.27, frames over 0.15 about 4.5% -> 7.5% of touching ones (mostly one sack pile resting at 0.16); the deep ones in get-ups are gone (head-on set 0.30 -> 0.23, behind 0.23 -> 0.11).
What is left is the first ticks of a hit (head on head, drawn poses, not physics); 0.15 needs the tackle poses or the sim's contact distance changed. contact-film now ends a diver's move at get-up.

## Big hits knock him back (Dec 25)
`completeTackle`: a `bigHit` from in front sets `c.knocked`, speed 5-7 yd/s along the hit line, `fallT` 0.55 and a slower skid (play.js, 0.965 a tick): 1-2 yd
backward, spot kept by forward progress. players.js gives the doll that velocity (not the forward run it was drawn with) and lifts it. Replays don't carry `knocked`.

## Turnovers and mistakes (Dec 26)
- A change of possession (`setRunner`) and a fumble on the ground (`updateBlocking`, `ball.looseFrom`) drop every engagement: the old blockers chase, the men they held block or go for the ball.
- Scoop or fall on it: the team that dropped it needs 2.5 yds of room to run, the team taking it away 1.5.
- A hit stick that touches nobody ends in a 0.6 s stumble (`move.hit`). Late over the middle (in / dig / post / slant, 5+ yds past the break, |z| < 12) counts as `b.late` like a late out, and defenders break 40% sooner on any late ball. Same rules for CPU and user.
- Bad pursuit angle: nothing added; your defender has no assist, so it already gets beat.
- Measured (20,000 CPU plays): INT return mean 22 -> 18 yds, blockers on a return 3.5 -> 6.6, lost fumbles returned 46% -> 53%.

## Longer holds (Dec 27, owner's reference clips)
`stepHold`: a firm hold (any grip 0.45+) drains balance at (0.22 + 0.8*pull) and wears grips at 0.16, so he is dragged before he goes down (median hold 0.18 -> 0.33 s). A fingertip hold, the kind a good cut leaves, keeps the old quick numbers (0.45 + 1.9, 0.3): without that, a juke at 2 yd fell from 38% to 18% (tools/openfield.mjs; tests/contact.test.js guards it).

## Playing defense: when to press (2027-01-01)
`defTap` (sim/human.js) says when the defender button is worth it: rush just after contact, pick as the ball arrives near him, hit in diving range. It turns the ring gold (all inputs) and lights the phone button. `yourPlay` (main.js) posts your play on the scorebug, good or bad.

One press a throw (X/A swat, Y or PICK intercept, timed). One pass-rush move a block plus one counter; more presses only cost ground. SWITCH/B again within 1.5 s goes to the next man out.
- Jan 2: pocket and lanes (sim, `blocking.js`): a pass block is walked back down its own lane, a winning run block turns its man away from the hole, and neighbouring blocks ease apart (`spreadPairs`, pass 2.1 yd, run 1.5: wider on runs added half a yard a carry).

Phone: HIT sends the best man once per ball situation (1.5 s); a RUSH before 0.2 s of contact does nothing. A held stick keeps its man unless a throw lands more than 8 yds from him; then the stick is ignored until lifted or swung. READY before the snap (GO) ends the CPU wait.
- Jan 2: a wrap going nowhere (held over 0.7 s, under 1.7 yd/s) drains the runner's balance faster (tackling.js updateHold): two men stood locked upright looked frozen.

## Jan 2: runner's free arm in a hold
`case 'drive'` (players.js): the free arm flies out at the hit (`jolt`) and stays out as he sags; the ball arm is the carry block. Render only.
Filming trap: a film that steps the sim by hand lets pose and ragdoll time run on the real clock, so falls look instant. Use `page.clock` (install, pauseAt, runFor) so both move together.
- Jan 2: the fall-to-rest blend keeps the trunk flat (`levelTrunk`: a plain slerp went through upright, a headstand). `updateWrap` also runs while dead, so a hold on at the whistle is let go.

Phone RUSH: stick across the line to the QB = swim (speed, -0.05), otherwise disengage (power); `phoneRush` also says which is better here. `yourPlay` says nothing while `sim._auto` runs your man.
On a run (the ball carrier is not the QB) there is no choice: the button says SHED and goes at the ball. Run measure (Jan 2): handoff to tackle about 1.5 s; the man you start as is blocked at the tackle about half the time, teammates beat a steering player only about 9%.
On a run (the ball carrier is not the QB) there is no choice: the button says BREAK FREE (it said SHED: a new player doesn't know the word) and goes at the ball. Run measure (Jan 2): handoff to tackle about 1.5 s; the man you start as is blocked at the tackle about half the time, teammates beat a steering player only about 9%.
Phone: blocked (not yet shed) with the runner 4 yd past you hands you the free man nearest him (PAST_ME in human.js). Run measure: blocked at the tackle 51% to 39%, your tackles 29% to 35%, yards per carry the same.

## Wraps: body and hands on the runner (Jan 2 2027, on main)
- A tackler hanging on from in front or beside is drawn `HOLD_AT` 0.55 yd from the runner's spot and `HOLD_SIDE` 0.2 to the side (players.js, render only), moving there and away at a limited speed. It was about 0.9 yd: too far for any arm. Behind wraps are unchanged.
- `holdHands` then bends both arms so the hands land on the trunk or leg as drawn; hand speed, elbow swivel and elbow bend are all rate limited.
- Mac, single front/side wraps: air between trunks 0.30 -> 0.07 yd, a hand on him 32% -> 92% of frames, both 3% -> 72%, 60 fps.
- Open: the tackler's head is inside the runner's trunk in about 20% of frames (3% before; holding 0.05 farther did not help); gang tackles, behind wraps and piles untouched.
- Do not repeat: hands without moving the body (gain too small to see); lifting or sliding men at rest off each other (they float); reaching arms feeding `_low` (floats the man).
