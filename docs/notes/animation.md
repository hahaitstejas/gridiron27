# Notes: Poses, celebrations, ragdoll falls, gait, ball in the hands

## Face-down lie poses have bent knees (Dec 30)
`LIE_POSES.down`: legs were nearly straight, so tackles ended in planks. A minimum knee bend in the ragdoll was tried and dropped (not visible: the lie pose takes over at 0.6 s).

## Running is motion capture again (Dec 30)
`tools/anim/loco.mjs` builds `jog` and `run` from CMU trials (`tools/anim/bvh.mjs` reads them; downloaded to the temp folder, never committed) and keeps walk /
backpedal / shuffle hand-keyed. New this time: each run clip has `swing` = the captured path of the moving foot `[how far along, height]`, which `gait.js`
uses once he is running (planting is still IK, so no sliding). The Dec 26 try changed only arms because the legs stayed procedural. Trials need two
landings of the same foot; frame 0 of these files is a T pose. No sprint in CMU: above 3.9 yd/s the top cycle is exaggerated.

## The wrap drags (Dec 30)
`computePose` 'wrap': he hits high with his feet going, then over 0.12-0.52 s drops (`drag`): one knee on the turf, the other leg trailing (`p.id` picks which),
arms round the thighs, gait off so IK does not stand him up and walk him along. 'drive' (the runner) sags toward him over 1.1 s, leans back if held from behind.
The lab's "slide" number counts the dragged foot; that is meant.

## Tried and dropped: lower pass-block stance (Dec 31)
Deeper `crouch`/`lean` in `case 'block'` for both men filmed all but the same as before (measured hips 0.63-0.9 yd, heads 1.35-1.73). Constants will not fix the
hugging look; it needs the two men posed as a pair (one hand placement, one shared push and give), its own round.

## Falls are decided by the hit (Dec 30)
What other football games say they do: pick the start animation, let physics (weight, speed, angle) carry out the hit, pick what follows from how the bodies move,
keep every number between a floor and a ceiling. Ours now: `ragdoll.js` `FOLDS` = four ways the legs and trunk fold, one per fall; joints go to the fold
0.08-0.33 s in (`bendTo`) instead of to the flat lying pose. `kr` (how hard the hips are turned to the pose) fades 0.05-0.25 s in for the runner, 0.25-0.5 s
for the tackler, so he lands on a side, hip or back as the hit sends him. That pull was why everyone ended as planks. Hands that miss keep reaching 0.35 s, knees count
(`grab`). A head-on low cut (`cutting`) stays keyframed 0.24 s so he gets to the ankles before physics. `REST_AT` 1.4 s (was 0.6).
Tried and dropped: muscles at 0.15 with shared momentum (the tackler stood there); the `cutting` delay on dives and side hits (the men came apart).
Still open: a pile of three or more stacks flat. Lab scene `big hit` = a shoulder tackle.

## Center snap (Dec 27)
- The center's stance in `stance3` (and `snapperPose`) is tuned so his right hand sits on the ball (`hands[id]` measured: y about 0.28 over a ball at 0.12). Change hips / lean / arm together and re-measure.
- `centerSnap` swings that hand back for 0.32 s. It runs after the block hands (they overwrite arms) and lifts the arm speed limit, or the swing never shows.
- A shotgun / kick snap ball starts from the presnap spot (`renderer.js`, `_snapFrom`) and blends onto the sim's path over 0.12 s. Under center keeps the K14 hand-up.

## Bodies at rest come down (Dec 27)
- A man put to rest up high (in mid-air, or on a man who has since got up) drops until something is under him (`players.js`, beside `riseStep`). Scan for it by head height near hip height with hips over 0.8 yd after the whistle.

## Running weight (Dec 27)
- From the owner's running clip (learn the motion only): a ball carrier leans 0.14 rad further forward and pumps the free arm wider; a hard cut (turn over 1 rad/s) banks up to 25 degrees, long curves stay mild (`gait.js`).

## Blocking, standing, cuts (Dec 26)
- Engaged men: hips lower (`crouch -0.34`), one foot staggered back and no high swing (`gait.js`, anim `block`).
- Between plays each man picks a stance from `REST` (players.js `restPose`) and changes it about every 7 s. Film: force `anim = 'idle'` in a lined-up game.
  Jan 1 2027: reserves (ids 200+, not coaches or chain crew) use it too, and each man has his own feet, soft knee, shoulder
  turn and look. Staff and photographers (sideline.js) pose by `ARMS` in the vertex shader; their shadows keep straight arms.
- Hard cut: outside foot plants wide and the hips drop; hard stop: `g.brake` drops the hips.

## Catching (Dec 26)
`reachForBall`: elbows stay soft (reach 72% of the arm) until the ball is within ~1 yd, and the receiver sinks: hips and knees are bent *together* there
because it runs after the gait's leg IK (changing `crouch` alone after it sinks the feet). `catchTuck` lets go of the meeting pose by 0.14 s.
Jan 2: shoulders turn to the ball (arms aimed from the turned chest), and `anim 'catch'` ends in CRADLE + COVER with the ball moved into the
crook of the arm by 0.17 s (`carryPoint`). Before, both hands held it half a yard out for the whole 0.4 s.
Jan 2 (round 2): a pick tucks like a catch (`pickPull`: at once for a low ball, after the high point for a high one). A defender who breaks a
pass up gets anim `swat` (the main breakup path in `resolveCatch` set none), follows through downward, and the ball is drawn leaving the
toucher's hand (`_tipped` in renderer.js).
A laid-out receiver (`laidOut`: `p.diving`) is drawn with anim `dive` through catch / falling / down: the sim sets dive and catch on the same
tick, so the dive never showed. Film: `live-film.mjs divingCatch`.
Tried the same day: putting the old CMU run cycles back changed nothing visible for a ball carrier (legs are foot-planting IK, one arm holds the ball), so the hand-keyed cycles stay.

## Throwing and handing off (Jan 2)
A lob has its own motion (`throwVariety`, render only, same 0.2 s release): he sits back, lets go high, the arm finishes up toward the target.
Filmed the same day and left alone: bullet, throw on the run, pitch and pitch catch, ball in the carrier's arm. At the handoff the two
bodies overlapped for a few frames (heads met: both leaned in, 0.76 and 1.1 rad, 0.84 yd apart). Fixed the same day, drawn
only (`players.js`): lean capped as they close and the two eased out to 1.1 yd. Sim and timing untouched.

Between plays a man shoved off his huddle spot by `separate` stays put unless more than 0.6 yd out (`presentation.js`);
walking back every frame against the push was the huddle jitter.

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### Tackles touch, hands reach (Dec 24; `node tools/shots/tackle-gap.mjs [plays] --seed n`, `catch-reach.mjs`, `live-film.mjs <event> <out.png>`)
Drawing only: `closeIn` (players.js) draws a free man closing on the runner in until the two bodies just touch (`airTo`: the air between their 11 capsules last frame,
render/bodyLines.js), and the defender nearest a catch lunges the same way. A diver in the air isn't a physics doll any more (he trailed a yard behind his spot).
Falls that start with daylight between the men: 55% -> ~6%, dives 75% -> 0. Hit sticks and break-downs get lower. The lab's head-on scenes lead the runner
less than under the old contact rules. Receivers put their hands out ~0.55 s before the ball; a miss (`drop` pose) starts from where the hands were.
passing.js `deflect(sim, p, how)`: 'knock' slaps it aside and down (one in three pops up), 'tip' glances off fingertips and flies on, 'bat' straight up at the line, 'drop'.
No words on screen for bats, toe taps or diving catches. tools/shots/ready.mjs `toLineup` gets any film tool to a snap in seconds (nothing drawn on the way).

### Celebrations (Dec 24, the owner: "awful ... make a bunch of different ones"; render/celebrations.js, tests/celebrations.test.js)
Our own keyframed clips: a clip = poses at times (`B` / `F` ball / free arm, `P` / `Q` legs, `ball: [when, how]` it leaves his hand, `team` = teammates'
places and parts). The file's header explains every field; a new one = one more entry in `CLIPS`. 12 solo (+ spinball, robot in players.js), 9 with the team
(bowling, rowing, boxing, fishing, a team photo, a train, a jump shot, push-ups, a nap), 6 after sacks and big hits, 4 after picks. presentation.js: the scorer jogs
clear, `castRoles` sends the nearest teammates to their places (`GATHER_T` 1.9 s at most), the act starts (`cel.act`), the ball leaves from where it is drawn
(`releaseBall`: spike, slam, bowl, shot, putt, top, flick). After a sack / pick he gets up first, then has `moment` to himself; the session holds 'post' 3.9 s for it
(8.2 s for a touchdown) in games with a human, not inside 2:00; A skips. Only `cel_slide`, `celebrate`, `cel_first`, `cel_leap` and those two are left of the old
ones, so older notes naming other `cel_*` are out of date. `node tools/shots/celebrate-film.mjs [dir] --only 'bowl|spike'` films them (sheets of moments).
The wide ground plane under the field is drawn first and without depth: it used to win over the painted turf in some frames (end zones and lines flickered).

### Close-ups and sideline scenes (Dec 24, the owner: "zoom in on celebrations... cutscenes should be more plentiful")
Dec 25 (the owner: scenes must relate to the game, "direct cut", no pan or zoom): every cutaway and close-up is one steady framing,
cut in and out (`rig.cuts`, camera.js `glide`). What shows when (main.js; `momentScene` in presentation.js, tests/momentScene.test.js):
pick / lost fumble = the man who did it on the bench with the tablet; safety, stop on 4th, missed kick = head coach; punt after a short
drive = the punt team talking; timeout (once in 3 plays) and two-minute warning = head coach; a quiet huddle now and then = your OC / DC
with a name card; big plays = close-up (a plain first down at most one in 3 plays); TD = celebration, crowd, walk back. No moment = no
scene. The play-call screen waits for a scene or close-up; A skips. `renderer.shotScene` is the scene's framing: never call it `scene`
(that is the THREE.Scene; doing so crashed Low graphics). Film: `node tools/shots/scenes.mjs out.png`, `celebrate-film.mjs`.
Touchdowns keep one beaten defender in the shot (`beaten` / `watch`); a pass to the sideline (|z| > 21) gets a longer lens (camera.js
`focus.air.side` / `focus.tight`).

### Falls: limits and checks (Dec 22, the owner: "the player gets flung back")
ragdoll.js `tame`: no body part of a falling man goes up faster than `UP_MAX`, sideways `FLAT_MAX`, or spins past `SPIN_MAX` (a pose that
jumps in one frame, worst in the big-hit slow motion, used to throw everyone in the pile 3-4 yd up). The ball arm holds to his own chest
(`drive(..., tuck)`). After any change to tackles, falls or poses run `node tools/shots/fall-check.mjs` (a human sprinting into the pile;
worst hips height should stay under ~1.4 yd) and look at film. tests/ragdoll.test.js, tests/bodyMesh.test.js (no triangle ties the feet:
the belt buckle shares the cleats' region and was once bound to the toes).

### Lying poses after the fall (Dec 26)
Once a doll has been physical for `REST_AT` (0.6 s) and nobody lies over him, `LIE_POSES` (players.js, face down or on his back, three each) takes over where he lies: it reuses `riseFrom` / `riseStep` with `rise.rest`. A doll left to settle always ends flat. Getting up starts from the pose.

### Tackle kinds (Dec 26)
lift, hipdrag, collar and gang add their own tackler move on top of their family pose (players.js, end of the `tackle` case). It only shows until the physics doll takes over, so judge it in the first half second (contact-film with the kind forced).

### Lying still (Dec 23, ragdoll.js `drive`)
`REST` 0.35-0.85 s into a fall the pull of the animated pose fades out; from then on the bends he landed in (`restOf`, clamped to `LOOSE`) are his
pose, damping rises to `LIMP` and the engine lets him sleep. Before this, muscles fought the turf for the set lying pose and men twitched.
Hips: `hipLimit` (43 deg out, 25 across, 25 back; one man in ten used to lie in a split). Joint limits are pulled back at a rate, never in one snap (necks fastest, and also at rest).

### Animation notes (Dec 23)
**Sides:** `pose.arms[0]` / `legs[0]` are the player's RIGHT, `[1]` his LEFT (local +x = left). `sideOf` returns that index; `ballArm` -1 = right arm,
1 = left. Pose `twist` + turns him left, `headYaw` + turns his head right, `rootRoll` + leans him right. In pose code `loc()` / `bodyLoc` `lx` + = left, so
eyes toward a man are `headYaw -= sign(lx)`.
Kicks: `kickPose(pose, T, punt, k)` is one timeline, T = seconds from contact. A new anim's arm fade starts from the arms as last drawn (`_armPrev`);
`catchTuck` holds them where the ball was met. Ball-arm pose: `CRADLE` in poseCues.js. Run arm swing: `GAITS` in tools/anim/loco.mjs, then run it to
rewrite clips.json. `EARLY_UP`: a downed man starts his get-up 0.5 s before the sim's (drawing only). ragPass's teleport check uses his spot (p.x / p.z),
never his hips: turning a lying man swings them 2 yd.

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

### The 21 bones (Dec 22)
body.js `BONE`: 0..12 as before (hips, chest, head, arms, legs, feet) + 13..20 collarbones, spine (mid back), neck, hands, toes.
drawPlayer: the back bends 40% low / 60% high; neck and head share the turn and nod; collarbones shrug / reach by themselves from the
arm's direction (`arms[s].shrug` / `reach` override) and the arm keeps the asked direction; `arms[s].wrist` / `palm` (defaults by anim in
`HANDS`); toes flatten on push-off. Falls: ragdoll.js still has 13 solid parts (`RAG_BONES`); the other 8 ride on them (`RIDERS`).
The bone texels moved the COL_ columns up by 32 (TEX_W 113). Fingers are still one rigid hand.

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

### Pose cue module (Dec 15 2026)
The situational pose overlays (cuesD2, eventCues, qbCues2, lineCues / lineCues2, accents, kickCues, offensePost, offenseCues, backCues,
passCues, polishCues, defCues3, kickCues3 and their helpers) live in `render/poseCues.js` (players.js imports them; they import
`ONFIELD` / `GAIT_PH` / `BRACE_NO` / `bump` / `pointArm` / `sideOf` / `CUTBACKS` back). players.js went 5,448 -> 4,340 lines. New cues go there
or in another module like it, not in players.js.

### Line and QB poses (Dec 11 2026, plan D1 / D5 / D6 / G7, players.js)
`kickSlide` (pass-blocking linemen, first 0.62 s: outside foot back and out, punch at ~0.4 s; tackles full, guards 0.6, center 0.3),
`getOff` (first 0.35 s after the snap: low pads, long first step, arms ripping), QB drop rhythm in `qbCarriage` (hip / shoulder swing, a
gather at the set), `tired`: odd ids stand with hands on hips. Pass rush (G16, blocking.js): pass-block shed rate x1.45, x1.7 after 1.5 s.

### Locomotion touches (Dec 12 2026, batch 30, players.js, render only)
`footwork` kinds `start` (first steps from under 1.2 yd/s: pads over the feet, arms drive), `stop` (braking > 11 yd/s² from 4.5+: hips sink,
arms out), `burst` (a `plant` that ends at speed chains into 0.32 s of harder arm drive); `locoPost` after the gait: tired (< 0.5 energy)
players jog heavy, linemen roll hip to hip walking to the line, receivers jogging back look to the sideline, a carrier on a sideline run
glances back at the nearest pursuer. anim-qa unchanged (foot slide ~45-50 / 1000; the worst slides are still runs in replays).

### Kick and catch poses (Dec 13 2026, plan DD / DF / DG, render only)
players.js `cuesD2` (after `eventCues`): receivers look back over the shoulder for a deep ball, shield a fresh catch from the nearest
defender, a punchy squib swing, gunners swipe at the vise, everyone near an onside pop-up goes up for it. `locoPost`: runners lean into
top speed, glance back at a pursuer on any open-field run, hold the ball up crossing the goal line when clear, reach for the pylon at the
corner. kicking.js: a touchback returner takes a knee. qb.js: a very fast QB under heavy pressure runs over a marginal throw, half the
time away from the nearest rusher.

## Running form (Dec 25)
gait.js `run` (0 at 3 yd/s, 1 at 6.5): the swing foot trails a moment then whips through, kicks up ~0.3 yd higher, the pads lean 0.1 more, the clip's arm swing x1.3.
Before, a 14 mph runner looked like he was power walking (the owner: "players glide"). When filming a runner by hand, stub `session.tick` too or the game moves your sim.
- Dec 26, everyone huddles: the next play waits (`session.holdHuddle`, set by main.js from `Presentation.forming`) until both sides are in, at most 9 s from the whistle. Practice too, not drills; not in a hurry, online, fast or watched career snaps. A or a phone tap opens the play screen early but never snaps without them (until Dec 26 `tempoTarget` null counted as a hurry, so a person's offense never waited). Cap 13 s. Before this a CPU game gave the huddle 0.7 s and under 1 man a side reached it.

## Missed tackle (Dec 26)
A broken tackle without a dive sets anim `slipoff` (tackling.js `missTackle`, pose in players.js): the arms clamp where the runner was,
slide off, and he pitches onto a knee and hands for 0.75 s. `stumble` stays for bumps and dead legs.


- Dec 27: engaged blocks keep moving (render only): feet step, each man in turn gives ground with elbows in and fires back (`players.js` `case 'block'` and the hands-on block after it).

- 2026-12-27: a ball carrier left lying face down pushes up to hands and knees about a second after he lands (liePose in players.js, `rest.age`). Men without the ball and men on their backs stay as they lay.
- Dec 31: a receiver waiting on the ball drops into a wide crouch and rises out of it after the catch (`stance` in players.js, used by reachForBall and catchStyle).
- Jan 1: a blocker's planted foot is kept within 0.72 yd of him and near the turf (gait.js): one left behind by a shove was out of reach and hung in the air. Found on close film; it was most of why line play looked wrong there.
- Jan 1: engaged blocks pose from the pair's push (`e.bal`): the man losing is stood up and bent back, block crouch never deeper than -0.4 (rush move dips put a knee on the turf).
- Jan 1: a wrap met head on stays on the tackler's feet, driving (players.js `case 'wrap'`, `front`); the knee-down drag is for side and behind.
- Jan 1: plant step (`gait.js`): smoothed velocity change over 9 yd/s² puts one foot out against it for 0.2 s (cut: outside foot; stop: braking steps; out of a backpedal), hips dip, the other foot stays low. Speeding up, feet strike back under the hips and he leans; braking, they reach ahead. Planted feet allow for body roll (they sank on cuts). QB drops tall; throw releases higher, arm finishes across, off arm rips back.
- Jan 1: feet ease into new spots (`ft.off`, 0.14 s); one-frame jumps are what to look for: step a scripted move at 60 Hz and read the ankle joints (`_ft`). Truck loads low with the shoulder; throw coils further (hips first, chest after); spin pads down. Stiff arm only reaches when a defender is there (stiffArmAim).
- Jan 1: above 5 yd/s the swing foot kicks higher, the knee drives through late and the arms pump harder (gait.js, `dash`): CMU has no sprint.
- Jan 1: gait foot rules: a plant released before its time leaves the next step under him; the swing target moves over (not in one frame); a swinging foot is never aimed past reach or raised high while turning; after `noGait` (spin, dive) the feet restart under him. Juke plants too. Foot slide (anim-qa Q2) was 6.8 before, 6.0 now: keep it there.
- Jan 1: hands not named in HANDS (players.js) rest half closed (curl 0.75); catching, picking and diving hands stay open.
- Jan 1: spin is authored legs (bent pivot leg, other one round wide), noGait.
- Jan 1: after the whistle, standing men within 5-8 yd of the ball walk off toward their own side (`PlaySim.peelOff`), and in the huddle they set off after 0.15-0.6 s, not 0.8 together. Judge it from the play camera (men are small there; a frozen wall of them reads worst).
- Jan 2: engaged blocks are posed as one pair (`render/linePair.js`, render only): both men read the same engagement clock and balance (pass anchor vs bull lean, drive block vs stacking defender), the blocker answers rush moves, and they are drawn an arm's length apart. It replaced the stacked block layers in players.js / poseCues.js; change it there, don't add a new layer on top.
- Jan 1: a pass on the turf gets a reaction (main.js passCallout): the target's hands go to his helmet unless he already claps for a drop; on a clean miss the nearest defender waves it off.
- Jan 1: after the whistle standing men vary by id (poseCues deadCues): hands on hips, head down, one hand on a hip, hands on the helmet. mixArm is (arm, pitch, elbow, out, k).
- Jan 2: a man at rest lies on a side with a knee drawn up in two of the three face-down poses (LIE_POSES `spin` = roll about his spine), and settles into it after 0.9 s (REST_AT), not 1.4.

- Jan 2: a receiver sat down in his route shows the QB his hands and dips his hips (`ready` in backCues); arms hanging, he looked switched off.
- Jan 2: **`linePair` must also run before `gait.apply`** (players.js): run only after it, its base and steps never reached the planted feet. `pose.chop = {hz, lift, sway}` (gait.js) steps the feet on a clock for engaged men, waiting pass blockers and a passer set in the pocket; `pose.stag` is the fore-aft base.

- Jan 2: once his pass is in the air the QB turns after it with his hands at his waist (offensePost). A ball still bouncing when the sim stops ticking (1.6 s after the whistle) drops to the grass in the renderer instead of hanging. Tried and dropped: foot chops in pass pro and a pocket bounce in the lower-body cue stage (planted-feet IK hides small leg changes, so they showed nothing).
- Jan 2, snaps at 60 steps/s: a foot that touches down far from where it is (slowing cut the swing short) eases there; chop starting or stopping eases too; the pair pose lets go over 0.15 s when a block re-engages (`pairEase`). Huddle and line walkers are drawn at alpha 1 and `lineup` reads time between ticks, else they freeze and double step on fast screens. Measure foot jumps with the `PlayerRenderer.onFoot` hook.
- Jan 2: shaders are built side by side (`GameRenderer.warmUp`), `draw` holds the last picture until they are ready, `checkShaderErrors` is dev only. Gait lean / brake crouch fade with `g.w` (dropped at once, men popped upright on leaving a run). `lineup` gets a downed man up before he walks.

## Lineman stances and the beaten blocker (Jan 2)
`stance3` (players.js) varies by position and by man (`p.id`, number; never the play): most tackles stay up with forearms on thighs, some
guards and down linemen load right up, stagger / lean / head differ. The center is untouched (his hand is on the ball).
`beaten` (linePair.js): after a shed the sim has the blocker `stumble` but his anim went back to a set pose, so he stood there; he now
turns and grabs after the rusher for those 0.45 s. From the play camera the rip / swim shapes are too small to tell apart (a lineman is
~35 px on a computer, less on a phone); body position is what reads. Replays don't record `moveVis`, so they show no rush moves.
