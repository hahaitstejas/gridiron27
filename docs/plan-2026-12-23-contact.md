# Plan: Roblox today, then two weeks on player looks and physical hits (Dec 22 – Jan 5)

## Context

You said two things about the comparison game: it is much better physically, and its players look much better than ours. I read 24 of its gameplay posts, looked closely at its pictures, and compared them with our own code and renders. You're right on both.

- **Hits:** our game rolls dice, then plays an animation of the result. Theirs works out the hit first, and the result comes from it.
- **Players:** theirs are big, clean, simple shapes with bright uniforms you can read from far away. Ours are thin, dark and busy. We added lots of small detail (folds, stains, knit) on a body whose basic shape is off.

Goal: by Jan 5 our players look clean and powerful, and who falls, which way, and where the ball is spotted come from weight, speed, angle, grip and feet. We keep realistic stats and every feature. No new modes in the main game. Play review stays paused.

You also asked for two more things: use the second devlog's physics posts, and put a first Roblox version out today. Both are in below.

I judged them from posts and still pictures, not from playing. You have played it, so your eye decides at each checkpoint.

### Player models: what's different

| | Theirs | Ours today | Fix |
|---|---|---|---|
| Shoulders | Wide, round pads that stand out from the chest | Slope into the arms, no clear pad edge | Bigger round caps with a clear edge |
| Body | Straight, solid barrel | Pinched waist, short jersey | Fuller trunk, lower hem |
| Arms and legs | Thick forearms, full thighs, clean knees | Thin arms, lumpy knees | Thicker, smoother limbs |
| Belt | Clear dark belt with loops | Almost invisible | Real belt band with loops |
| Stripes | Clean bands on sleeves, pants and socks | Pants stripe edge is jagged, socks mostly one color | Sharp stripes, two-color socks |
| Numbers | Huge and bright | Smaller, bend with the cloth | Bigger, flatter, brighter |
| Surface | Smooth, soft shading | Busy folds and dark patches | Take detail away |
| Light | Bright, colors stay true in shade | Navy turns black, whites blow out | Softer light on players |

### Physics: where we stand

| Area | Them | Us today |
|---|---|---|
| Piles | Look solid | Falling bodies only touch the grass and pass **through each other** (`ragdoll.js`) |
| Landing | Follows the hit | Pulled into one set pose; shoulders, hips and neck bend any way |
| Who wins a hit | Speed, weight, brace, angle | One dice roll with ~40 small bonuses (`attemptTackle`) |
| Feet | Planted foot decides drive and cuts | Feet are only drawn; the game doesn't know them |
| Two tacklers | Each has his own grip | One grip; any second man ends the play at once (`updateWrap`) |
| Open field | Tackler slows, squares up, commits | Juke is mostly an agility roll |
| Blocks | Hands off, a real move, then chase | Two men glued 0.85 yd apart, random shed timer |
| Down / sideline | Knee or elbow down, foot on the white | A fall timer, the middle of his body |

**Already level or ahead, leave alone:** run foot-plant, chips, line stunts, truck / stiff arm / hurdle, fumble scoops, speed realism, franchise, playbook, online.

**What "similar" means:** the same qualities (big clean shapes, bright, readable), built from our own model. We do not take their model, textures, logos, team designs, name or numbers.

**Your older rules still hold:** the helmet is not touched and the field green does not change. So the light fix is on the players' bodies only.

## How it will be built

1. **One new body, built from our own tool.** Change the shapes in `tools/blender/build_player.py`, then export with `export_game_body.py`. Same skeleton, so all animations, faces, gloves, patches and replays keep working. If Blender won't install here, I make the same shape changes on the finished mesh in `body.js` `buildPos`.
2. **The game decides hits, the picture follows.** Contact rules go in one new plain-math file, `src/sim/contact.js`: no Rapier, no `Math.random()`. Online needs both computers to agree.
3. **Rapier stays for looks only**, but gets real solid bodies.
4. **One switch while building:** `cfg.contact`. Old rules stay the default until Checkpoint 4 passes, so `main` is always playable. Old code is deleted on Day 14.

## Today (Dec 22): Roblox version 0.1

**The honest part first**
- Our game can't be converted. Roblox uses its own engine and language (Luau). This is a new, small game that shares our name and ideas.
- I can build the file and test its rules here. I **can't open Roblox Studio or publish**: Roblox's sites are blocked from here, and publishing needs your account. So you will be the first to actually play it.
- Roblox's own guide says a new game starts out for **ages 16+ only**, after an age check on your account and a content form. Reaching ages 5–15, where most of the fast plays would come from, needs a government ID, two-step login, a review, and a paid plan or a one-time fee (guides say 1,000 Robux). So "live today" is realistic; "lots of plays today" probably isn't.
- Big football games are already there, including an officially licensed one. We go small and different instead of trying to beat them at full football.

**What 0.1 is: a run-the-ball game built around big hits**
- You carry the ball. Four downs to get 10 yards, tacklers get tougher each first down, a touchdown pays a bonus, then it goes again.
- Sprint, juke, spin, truck, stiff arm, dive. Works on phone, controller and keyboard.
- Tackles turn into ragdolls. Heavier and faster wins, so it matches where the main game is going.
- Up to 8 players on a server, each on his own lane of one big field, able to watch each other. Leaderboard for longest drive and most touchdowns. Best scores save.
- Our own field and block-style uniforms on the player's Roblox avatar. No real teams, no shop, no paid items, no blood.

**How**
- New folder `roblox/`: small Luau files, a Rojo project, and `Gridiron27.rbxl` built from it. The server decides downs, yards and scores, so nobody can fake them.
- Rojo (builds the file) and Lune (runs tests) install from crates.io. If one won't build, a small script writes the place file directly.
- Tests: downs and yards, tackle rules, saving failures don't lose scores, bad messages from a player are ignored.

> **CHECKPOINT 0 (today): you can open it.** File builds, rule tests pass, and you get the file, an icon, a thumbnail, the description and short click-by-click publish steps. **You:** open it in Studio, press Play, tell me what breaks, publish. I fix what you find the same day.

**itch (515 plays, 9 downloads, 0 ratings):** people play in the browser and leave without being asked. After a finished game, the web version shows one small "Rate Gridiron 27" button on the final screen. It never pops up mid-game, and it stops showing once clicked. I need your itch page link.

After today, Roblox gets **one short fix batch per block** (Dec 26, Jan 1, Jan 5), from what players report. Version 0.2 (5-on-5 with real passing) waits until after Jan 5, using the hit rules we finish here.

## Learning from the second devlog

Search found the site for it and that episode 11 of the video devlog covers realistic blocks and tackles. **I haven't been able to read or watch any of it**: that site and Instagram are blocked from here.
- After you approve, I ask to add its site to the allowed sites (you'll get a card).
- Instagram needs a login. **You:** screen-record or save the 3–5 best clips into the Drive folder you used for the other clips. Blocks, tackles and getting up matter most.
- By Dec 27, before the physics work starts, I turn it into a short list of ideas: which ones we use, on which day, and which we skip. Ideas only, no code or art.
- If nothing arrives, the plan still works; it doesn't depend on this.

**Got so far (Dec 22): episode 17, which is about looks, not physics.** Its ideas:
- Flat two or three step shading with a fixed light, so uniform colors stay bright in shade.
- A soft painted texture over players and field so big flat colors don't look like plastic; crisper shader just for field lines.
- Editable pants, stripe, sock, shoe and glove colors (we already have most of this).

Use: at Checkpoint 1, show the new body in today's shading and in a two-step version, and the owner picks. No code or art taken.
**Episodes 11 and 12 (narration transcribed), the ones that change this plan:**

| Idea | Where it goes |
|---|---|
| The runner keeps his legs driving the whole time he's upright | Day 8-9 tackle |
| He twists hard to tear free from a glancing hit | Day 8-9 tackle |
| Shedding = push the blocker one way, go the other; strength, ratings, position, timing, speed and momentum decide it | Day 11-12 blocks |
| The player picks the shed side with a stick flick just before contact | Day 11-12 blocks (our right stick already does moves; add the timing) |
| Blockers seal a defender to open a lane, not just stay attached | Day 11-12 blocks |
| CPU runner picks truck / juke / hurdle from every nearby defender and his own ratings; a vision rating finds cutbacks | Day 10 open field |

**Episodes 6-9 (narration transcribed):**

| Idea | Ours today | Where it goes |
|---|---|---|
| The tackler visibly loads up (gets low) before the hit | Breaks down; no load before contact | Day 8-9 tackle |
| His arms stay free for a late reach, but an arm-only tackle is much weaker | One grip value | Day 8-9 (the grip per hand) |
| Get-up differs from the back and from the stomach; offense stays down longer after a big hit | One get-up | Day 5-6 (start from how he lies) |
| Cut tackle: high risk, lets a small man drop a big one, or get run over | We have the cut stick | Day 8-9 (keep the risk real) |
| A jump cut goes furthest sideways at middle speed, less when slow or flat out | Juke ignores this | Day 10 open field |
| Stiff arm: tap shoves, hold keeps the arm out; timing sets the force | Aimed arm, no hold | Day 10 |

## Owner's rules added Dec 22: the body and its motions

- Judge the body by how well it moves and reads, not by a side-by-side with anyone's.
- Animations are designed by us, in Blender or a tool like it; nothing taken from anywhere else.
  Today's run cycles (CMU motion capture) and backpedal / shuffle (100STYLE) come from outside and are to be replaced with our own.
- Limit found Dec 22: the game folds the model's 60 bones into 13 (no collarbones, one spine bend, no neck, rigid hands, no toes).
  Proposed before new motions are made: 21 bones (+2 collarbones, +1 spine, +neck, +2 hands, +2 toes). Owner to decide.

**The first five episodes (narration transcribed):**

| Idea | Ours today | Where it goes |
|---|---|---|
| One dial per body sets how much is animation and how much is ragdoll, and it moves with the hit | Ragdoll gain ramps on a timer | Day 5-6 (let the hit set the gain) |
| The runner braces with his free arm as he is hit; arms stop flailing, knees stop bending backward | Limits on knees; arms can flail | Day 5-6 |
| A test room for angle, force and tackle type | `tools/contactlab.mjs` + film | Done Dec 22 |
| Truck and stick moves have a timing window; better timing = more force | Fixed chance | Day 8-9 |
| Hurdling slows him, and he should not get balance back while in the air | No balance yet | Day 7 balance |
| Spamming the plant-and-cut slows him down | Third juke is weaker only | Day 10 open field |
| As the defender: strafe, break down, then wrap; a hit stick from a breakdown is weaker | We have breakdown | Day 8-9 (closing speed gives this) |

**Episodes 13-16 (ideas only):**

| Idea | Ours today | When |
|---|---|---|
| Linemen and backers each follow a "key" to fit the run | Fronts and gaps, no per-man read | With Day 11-12 blocks, if time |
| Hands, lean and body turn are adjusted on top of the catch clip, so nothing snaps into place | Hands reach for the ball; body doesn't turn | Catches (right after) |
| Catch difficulty comes from ball speed, placement and how far he had to adjust; top hands catch one-handed | Dice with rating and traffic | Catches (right after) |
| Little crow hop before a throw over about 80% power | No | Day 13, feel |
| Corner predicts the route by his rating; a good route runner fools him | Reaction delay and break accents | With catches |
| Touch vs bullet by how long you hold; arm = top speed, accuracy = scatter; stick leads the throw | Already have | None |

## The two weeks

Each day = one batch: build → gates → read the diff → commit → push → Log line. If a day finishes early, the next one starts.

### Block A: measure, then the new look

**Day 1 (Dec 23) — A way to measure "better"**
- New `tools/contactlab.mjs`: fixed two- and three-man hits with no game around them (head-on, side, behind, low, big on small, two tacklers, one foot planted). Prints speed kept, yards driven, who fell.
- New `tools/shots/contact-film.mjs` (from `filmstrip.mjs`): the same 12 hits from the same angles every time. It also measures body overlap, joints past their limit, sliding feet and pops on getting up.
- A fixed player photo set with `pose-live.mjs`: QB, WR, HB, LB, lineman; front, side, back, running; white and dark uniforms; day and night; plus the normal game camera.
- Save today's numbers over 16 games (a 4-game sample gave 1.16 yards after contact; per game 33 broken tackles, 29.5 wraps, 6.5 big hits).

**Day 2 (Dec 24) — Body shape** (`build_player.py`)
- Wide round shoulder caps, solid trunk, lower hem, thicker forearms and thighs, smooth knees, stronger calves, clean neck.
- Three clear builds you can tell apart from the game camera: skill, backer / back, lineman. They blend by the player's real weight and height.

**Day 3 (Dec 25) — Uniform** (`build_player.py`, `export_game_body.py`, `src/render/body.js`)
- Real belt with loops, clean sleeve ends and collar, sharp pants stripe, sleeve stripes, two-color socks. Colors come from the team's existing uniform data.
- Bigger, flatter numbers and names.

**Day 4 (Dec 26) — Surface and light** (`body.js`, `players.js`)
- Remove busy folds and noise. Keep soft creases only at the elbow, knee and waist. Stains start later in games and lighter.
- Softer light on bodies: dark uniforms keep their color in the shade, whites keep detail. Check day, dusk, night, dome, rain and snow.

> **CHECKPOINT 1 (Dec 26): the new players.** You get our old player, our new player and theirs side by side, same angle. **You say yes or tell me what's off.** Also: numbers readable from the normal game camera, dark uniforms not black at night, no holes at bent elbows or knees across the pose set, triangles per player no higher than today. If you say no, Day 5 is for your notes.

### Block B: hits

**Day 5–6 (Dec 27–28) — Solid bodies and piles** (`src/render/ragdoll.js`, `players.js` `ragPass`)
- Bodies hit each other: one collision group per doll, sized to the new body. Standing players near a pile are solid too.
- Limits on shoulders, hips, neck and spine. Weight from the player's real weight.
- Stop pulling him to the set pose once he lands; he rests where physics puts him, within 0.6 yd of his real game spot. Getting up starts from how he is lying.
- The tackler's hands hold the runner until the grip breaks.
- Remove the fake pile height (`pileLift`) and fake gang tacklers once real stacking works.

> **CHECKPOINT 2 (Dec 28): piles look solid.** Median overlap under 0.05 yd, worst under 0.15. No joint more than 10° past its limit. No pop over 0.15 yd on getting up. Nobody launched more than 1.5 yd up. Game results identical to before. **You get the 12 before / after films.**

**Day 7 (Dec 29) — Weight, balance and feet** (`contact.js`, `entities.js`, `movement.js`, `gait.js`)
- Real mass, balance, lean and a planted foot for every player. The drawn feet use the same foot.
- Bumps trade speed by weight (`resolveCollisions`). Cuts need an outside foot down; wet grass gives less push.

**Day 8–9 (Dec 30–31) — The new tackle** (`tackling.js`, `tackleStyle.js`)
- Where it lands, how square, closing speed, both weights and bracing give a push and a grip (none / one hand / two hands).
- The push takes balance. Off balance = he falls that way. A free leg lets him step out and stay up.
- Every tackler has his own grip. A cut or spin can peel off one while another holds.
- Low hits trip, high hits turn the shoulders, hard square hits lift or knock back.
- Ratings change strength, grip, balance and reaction. Difficulty, sliders and traits plug in there too.
- Tackle style names come from what happened, so film, stats, fouls, injuries and replays keep working.

> **CHECKPOINT 3 (Dec 31): the hit decides the result.** In `contactlab`: the heavier or faster man always moves the other more; a square hit beats a glancing one; losing one of two grips doesn't free him; same seed = same result; left / right mirror. Over 16 games: yards per carry 4.0–4.8, yards after contact 1.0–2.2, broken tackles 20–40 a game, fumbles within 20% of baseline. **You get film.**

**Day 10 (Jan 1) — Open field** (`ai/defense.js`, `ai/carrier.js`, `tackling.js`)
- The tackler slows, stays square, then commits to a wrap, the legs or a dive, and can't take it back.
- Juke works in his last 1–2 yards, poorly from 3+. Truck, stiff arm and hit stick use the same pushes and grips.

> **CHECKPOINT 4 (Jan 1): new rules on by default.** Lone tackler on Pro, 400 tries each: juke at 1–2 yd wins 35–55%, at 3+ yd under 15%, plain turn under 35%. Online sync tests pass. Every gate passes. **From here you can play it.** If it fails, old rules stay on and Day 11 goes to fixing it.

### Block C: blocks, spots, finish

**Day 11–12 (Jan 2–3) — Blocks that push** (`src/sim/blocking.js`)
- Two men with hands on each other instead of a glued pair: leverage, feet and weight move them.
- Getting off a block is a visible move toward the ball, after he notices the runner is past. The blocker recovers and finds another man.
- Double teams last about half a second, then one climbs to a backer. Linemen trade men on a stunt.

> **CHECKPOINT 5 (Jan 3): the line looks like a fight.** Over 2,000 plays: sacks 6–8.5%, yards per carry 4.0–4.8, completions 58–64%. Pancakes within 30% of baseline. In 20 filmed runs no pair drops hands and jogs off together. Blocked field goals unchanged (`tools/fgblock.js`).

**Day 13 (Jan 4) — Feet, spots and feel** (`play.js`, `presentation.js`, `camera.js`, `audio/`)
- Down when a knee, elbow, hip or shoulder touches (the game's own simple fall, not Rapier). Out when a planted foot touches the white. Forward progress kept while he's held.
- Hit sound, dust, camera bump and controller buzz scale with the real push.

**Day 14 (Jan 5) — Fix, clean, final check**
- Fix the worst 10 problems (yours first). Delete the old tackle / block rules and the switch. Update `CLAUDE.md`, including the new player look target.
- 32 full CPU games, photo set and 12-hit film next to Day 1, and a short honest list of what still isn't as good.

> **CHECKPOINT 6 (Jan 5): done** when all numbers hold, no known crash, no more than 10% slower per frame than Day 1 here and 60 fps on your computer, and you say it looks right.

### Right after (not in these two weeks)
Roblox 0.2 goes on this list too; you pick what comes first.

**First: catches in traffic** (defender must see the ball, hits on catchers, better jump balls). Adding the player models pushed it out. Then: sideline catch camera, play-call screen like your picture, bench cut-scenes, kick meter speed and long field goals, motion blur, play review from sheet 122.

## If we fall behind

Cut in this order: linemen trading men on stunts → scaled dust and buzz → planted-foot sideline. Never cut: new player models, solid piles, the new tackle, the checks.

**A checkpoint that fails stops the next block.** I get one extra day on it. If it still fails, I tell you plainly what's wrong and give you a choice.

## Main risks

- **Roblox eats the two weeks.** That's why it gets one batch per block and no more.
- **New body breaks prints or gloves.** Same skeleton and part names; the photo set checks every view. The old body stays in git.
- **Stats swing when dice go away.** Tune strengths against the ranges above, never by scripting results.
- **Online goes out of sync.** Plain math only, keep the sync tests, add balance and grip to `stateHash`. The invite must check both players have the same version.
- **Bodies explode or shake.** Ease collisions in over 0.1 s, cap speeds, fall back to today's springs for that player.
- **Slow computers.** Cap the dolls; far-away falls use the old springs.
- **Replays.** Recorded frames need the new values (`src/replay/replay.js` `PF`), or falls won't match.

## Reuse, don't rebuild

`build_player.py`, `export_game_body.py`, `lod-human-b.mjs` · `buildPos`, `COL_LOOK` (`body.js`) · `startWrap` / `updateWrap` / `completeTackle` (`tackling.js`) · `STYLES`, `tackleLog` (`tackleStyle.js`) · `integrate`, `resolveCollisions` (`movement.js`) · `RUSH_MOVES`, `shed`, `moveVis` (`blocking.js`) · `Ragdolls.drive` (`ragdoll.js`) · `IMP`, `limp` (`players.js`) · `forwardProgress` (`play.js`) · `stateHash`, `Lockstep` (`netplay.js`) · `tacklemix.mjs`, `anim-metrics.mjs`, `filmstrip.mjs`, `pose-live.mjs`, `profile.mjs`

## How we check

Every batch:
- `npx vitest run` (280 today), with new `tests/contact.test.js`: weight and speed rules, mirrored hits, grips, fall direction, same seed = same result
- `node tools/smoke.mjs http://localhost:5173/ <dir>` with no console errors
- For game rules: `npm run sim -- --plays 2000` with no rule violations, and `npm run bot`
- Pictures or film of anything you can see, with what I did and didn't check

At checkpoints also: `contactlab.mjs`, `tacklemix.mjs --games 16`, `npm run games -- --games 16`, `npm run fuzz`, `tests/netplay.test.js`, `profile.mjs`, `npm run build`.

Roblox: Lune rule tests and a clean build here; real play testing is yours in Studio.

First step after you approve: build Roblox 0.1. Then copy this plan to `docs/plan-2026-12-23-contact.md` (without the comparison pictures or the comparison game's name) and set up the task list from the seven checkpoints.
