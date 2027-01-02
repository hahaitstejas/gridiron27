# Notes: Throws, routes, coverage, catches, pocket, QB, bootlegs

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### The stick after a throw (Dec 24, the owner: "if they move the left joystick it moves the receiver so they don't catch the ball"; tests/stickLock.test.js)
human.js `sim._stickLock` (set by `followPass`): the man you threw to runs to the ball by himself. The left stick does nothing until he has it, or until A (possession) / X (run after
catch) is pressed with the ball in the air; a stick held at that press counts only once let go or swung 60+ deg. Y / LB pick a catch without handing him over. `npm run bot` smartTapStick
pushes the stick around after every throw: its completions must match smartTap (were 12% against 54%). Player lock / career and co-op player 2 steer their own man as before.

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

Camera flights (Dec 24, the owner: "never any camera like jump cuts"; tests/cameraCut.test.js; replaces every older note about cuts or a camera that never swings): each shot still just
sets the view it wants (`rig.aim` for what it looks at, `rig.setFov` for the lens). `renderer.draw` calls `CameraRig.glide(dt)`: when the wanted view jumps, the camera flies there from what was
last on screen (0.5-2.2 s by distance and turn, 1.2 s at most for the turn to the returner once a kick is away (`brisk`), x1.4 while a play is live), circling its subject, staying out of the stands. So a new shot needs no code of its own. A cut-away's clock (`boardT`), a replay's
first tick and the snap (`holdSnap`) wait for `rig.flying`. Goal-line end-zone shots start after the whistle; the 3rd-down face shot is always the MLB (he faces the camera).
Kicks (Dec 26, the owner: "it always has to go so the returner can see the field"; replaces Dec 25's stay-behind-your-coverage): every kickoff and punt
return is filmed from behind the returner, CPU returner too, and the stick turns with it (main.js sets `sim.camDir` once the kick is away, so forward on screen
stays forward). Online and coach mode still stay behind your coverage (`stayBack`, `kc.me`). An onside kick has its own shot, `onside` in camera.js: snap to whistle, one side, no turn.
A blocked field goal run back turns the camera and stick like an interception. Screen-up must always be the stick's up.
Ball in view (Jan 2, 2027): under a kick the shot tilts up to the ball (`keepUp` in camera.js, the human returner too: a punt was off his screen 71% of the time), and during the
swing to the returner the eyes stay on the ball (`rig.eyeOn`, 2 s).
Film tools: `rig.shown = null` starts the next frame right there. `node tools/shots/camera-cuts.mjs 95 --seed 5 -v` plays a human game, lists the flights and fails on any jump.
The official waits beside the scorer during his close-up. Coordinator shots only in games with a human.

Between plays (Dec 24; tests/ownSpots.test.js): presentation.js `ownSpots` keys every man's place by `rid` (`p.id` is only his place in that play's list: a new lineup
used to swap men around). Too far to run to the line in time = he starts 6 yds out while the camera flies to the new spot (`presentation.cut`); the same for a play with no walk to the line. A tackler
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

### Weak plays (Dec 24; `node tools/playaudit.mjs --only '__curl_combo$'`)
CURL COMBO's `read` lists the quick outs / swing / stick before the curls and hitches (they are covered by the time they break): 3.5 to 5.2
yards, 52 to 72% caught, 7 to 4% sacks (all passes: about 5.8, 57-62%). Smash (7.7 yds, 7% sacks) and the counters (4.4 a carry) measured healthy.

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
  Dec 24: base 0.4 (was 0.2), a miss waits 1.2 s (was 1.8), bull / long arm shed more often: moves land 44% (was 25%).
  `npm run bot` userEdgeMoves vs userEdgeStick measures it (~16% vs ~7% sacks).
  Rush stamina (Dec 2026): every move (and the CPU's counterInside) costs energy (`rushSpend`: 0.006 for PRS 95+ up to 0.02 at
  PRS 50, added to the play's fatigue cost via `p.rushSpent`); below 0.75 energy moves land less often (`rushTired`, -0.1 at 0.5,
  -0.3 at 0). tests/rushStamina.test.js.
- Catch types (ball in the air to the user's receiver, `b.catchType`): Y aggressive (traffic ×0.55, no run after), X run after
  catch (traffic ×1.35, full speed after), B possession (+6% clean, feet in at the sideline). Defense: Y = go for the pick
  (`b.pickT`: big INT bonus, more when he is nearer the ball than the receiver, 0.35 yd more reach, his try comes before a CPU teammate's; not timed,
  so tapping it is fine. Dec 24: a user in position who taps Y picks off 54%, it was 36%). `npm run bot` smartTapAggressive / RAC / Possession.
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
- Pocket feel (Y8, main.js `pocketWarn`): a human QB holding the ball behind the line gets a light pad pulse that grows as the nearest
  free rusher closes inside 2.5 yd.
- Passing: hold LB (high) / LT (low) while throwing (`b.place`: harder for defenders to play, -5% catch, no YAC);
  LS click = pump fake (coverage defenders may freeze ~0.4 s, less with awareness).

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

### Bootlegs (Dec 13 2026)
Boot passes were sacked 21% of the time (the QB stopped dead at the end of the roll-out and couldn't read until it was over). Now the
boot QB keeps drifting toward the sideline (offense.js `qbPass` set phase), the boot-side end / OLB crashes on the run fake for
0.35-1.25 s by awareness (defense.js `rush`), and a pressured boot QB reads on the move after 1.1 s (qb.js). Scratch check: count
`result.sack` over 600 boot plays (~10%). Reverses / boots: an aware backside edge man stays home for 1.6 s (defense.js `pursue`, DB8).
- Dec 27: on a punt or kickoff the returner camera opens upward so the ball stays in the picture (it left the frame for 84-90% of a punt).

## Keyboard and phone (Dec 27)
Both hold virtual `SIMPLE` in their input frame (sim/human.js): no catch types (the receiver picks by who is near; the one exception is the career CATCH tap below), a throw goes on release, the
receiver-button help applies. Keyboard: keys 1-5 (input/keyboard.js `nums`, set by main.js) or a click on the number; right-click pump fake is gone.
- Jan 2: a phone career CATCH tap did nothing. It now counts as a catch button (`b.ctAt`, +4% in the last half second) and the corner pill says GOOD TIMING or TOO EARLY (`b.tap`).
`mouseTarget` / `mouseThrow` are only the phone's drag-to-aim now. Words about buttons go through `padText` (keys or PlayStation names).

### Rush and protection (Jan 1 2027; tests/cutoff.test.js)
offense.js `passBlock` aims at the spot on the rusher's path to the QB nearest the blocker, not 0.9 yd off his chest (that was a tail chase: a free rusher on 22% of 5-man rushes
reached a man-controlled passer before 2 s, now 5%). The CPU QB's starting `threshold` is 4.2 (was 2.6: ball gone in 2.1 s, sacks 4%). CPU blockers shed at 5 (a person's line
keeps 2.7). 128 games: sacks 4 -> 7.7%, cmp 63%, points 27 -> 26, yards 363 -> 349. Deep balls (20+) are ~34% caught with a man behind every defender 2% of the time: left alone.
A man 12+ SPD slower running down a carrier from behind is ~0.3 a game and always after the carrier was slowed (hit, cut, held up): left alone.
- 2027-01-02: Rookie eases YOUR passes only: `humanTraffic: 0.15` (defenders get to and knock away fewer) and `humanMiss: 0.6` (the catch roll misses less; the mix of reasons is kept). That tuning was measured WITHOUT the phone / keyboard throw help (input SIMPLE, sim/human.js throwTo). With it, which is how those players throw (3,000 plays, tap to a man 3+ yd open): Rookie 67.5 before, 89 after; Pro 58 (hold 60), All-Pro 55, Legend 52; the CPU QB on its own throws to a man that open 62. A pad gets no help: Pro 42 tap, 47 hold. Always set SIMPLE when measuring a person's throws. A failed pass says why in the scorebug down box (`MISS_TAG`), the Easy play menu line and Play History (`stats.missWhy`).

### Two-deep safeties and a caller's habits (Jan 2 2027; tests/habit.test.js)
- defense.js `zone`: a deep man keeps up to 12 yd of cushion until he is about 7 past his landmark, so he is already backpedaling when the man gets there. Before, two-deep
  safeties stood at 14 yd and two-deep calls gave up more on go balls than one-deep (Pro deep lob: 13.1 -> 11.7 y/att, Tampa 2 16.5 -> 12.8). pInt x1.25 keeps picks at ~2%.
- A person who has called the same play 3 of the last 8 (`session.called`): the CPU lines up for its kind (`audibles.keyOn`) and reads it 0.65x as long. Only past calls.
  A repeated run: 5.1 -> ~2-4 a carry.
- None of this on Rookie (`difficulty.smart <= 0.7`), where go balls are still very easy (81% caught), as it was.
- Swept 100 common pass / run calls on Pro and All-Pro: nothing far above the rest once re-run with more snaps; crossers are not a problem against man.
- 2027-01-02, passing feel: (1) a stick already walking the QB no longer leads or lowers the ball (human.js `FRESH_LEAD` 0.35 s; LT still leads any time): sliding while throwing on keys / pad was 45% (Pro, keys) against 58% standing, now 57%. (2) A lob is drawn up to 2.5 yd higher (render/lines.js `lobLift`, render only): it looked like a bullet. (3) The ring under your passer turns red with a free rusher within 3 yd; phones also buzz inside 2.5.
- 2027-01-02, receivers: on a scramble a person's throw was aimed as if the drill receiver could turn at once; it landed up to 5 yds past him. `predictPos(..., TURN)` (0.45 s of momentum) for the person's throws only: with it the CPU passer held the ball and sacks went 3.0 to 3.6. Drifting throws (Pro, keys) 40% to 60%; pocket unchanged. Coming back to a short ball, the sideline and getting open measured fine.
- 2027-01-02, one easy habit (32 games each, whole games through `GameSession`, a scripted person on offense; Rookie / Pro / Legend): rolling out every pass vs staying in: points a drive 6.1 vs 6.0, 2.8 vs 2.9, 1.7 vs 1.5; yards a play 16.1 vs 16.0, 9.2 vs 9.5, 7.1 vs 7.0; sacks, picks and first downs alike. Always deep, the same slant and the same run all score less on Pro and Legend. Nothing changed.
