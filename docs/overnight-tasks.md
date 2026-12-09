# Overnight tasks (Dec 2 → Dec 3, 2026)

Work window: now → **11:31 AM Central, Dec 3** (hard stop). Check-ins at 1:30 AM and 6:30 AM (usage limit resets).
Workflow per item: test → commit → push → merge to main (pre-approved). Tick items off here as they land.
Rules: no NFL / EA IP, CC0 / CC BY assets only (credit them), never commit `public/local/`, confirm dialogs start on No.

## 1. Smaller fixes and polish
- [x] Offline single file 11.9 MB → 6.3 MB (half-size stadium light maps + no duplicate woff fonts); checked it runs from disk.
- [x] Starred plays per franchise: a franchise keeps its own list (starts as a copy of yours, saved with the franchise).
- [x] Bug sweep: sim (2000 plays: 66% cmp, 2.5% INT, 8.0% sacks, 4.1 yds/carry), 16 games (26.1 pts, 386 yds), fuzz and the
      smoke test all clean, no invariant violations.

## 2. Online game fixes
- [x] Reconnect after a dropped connection: acks + re-sends of lost inputs, the game waits through a dropout (no 25 s
      cut-off) and carries on by itself; tested with 15% message loss + a 3 s blackout, still in sync.
- [x] Spectators: Friends → Watch Their Game (IN A GAME via presence); the host streams the input log, the watcher runs the
      same game (catches up when joining late). Unit test: replay identical tick for tick; 3-tab mock check works.

## 3. UPDATE 7.0: online franchise with friends (the big one)
- [x] Design: `docs/online-franchise.md`.
- [x] Backend: `supabase/leagues.sql` (the user runs it once) + backend functions (Supabase and the mock).
- [x] Screens: Online → Leagues: create / invite / join, the league page (this week, standings, members, my depth chart).
- [x] Games: friend vs friend = an online game with the league's teams; result posted at game over; the rest simmed.
- [x] The owner advances the week (posted results + depth charts in, the rest simmed, offseason automatic).
- [x] Tests: engine (2 seasons) + browser end-to-end with the mock. Live two-computer game: after `leagues.sql` is run.

## Extra (after the list)
- [x] Head-to-head vs friends follows the account (hidden cloud save `_h2h`) + Recent Games in a friend's actions.
- [x] Player model: real cleats (the game's CC BY cleat at full detail), the jersey no longer pokes out at the belt.

## 4. Player model (art/model, Blender script) — renders for the user to review
- [x] Set up Blender (pip `bpy`) + the MakeHuman data in the container (a build takes ~40 s).
- [x] Neck and the gap between collar and helmet: a dark undershirt neck fills the collar.
- [x] Glove details: cuff under the wristband (no skin gap), knuckle pads, a strap band. Grip palm → stage 3 texture.
- [x] Folds: creases behind the knees and at the hips, socks bunch above the ankle.
- [x] Rounder tops on the shoulder pads (subtle: a dome across each shoulder).
- [x] Before / after renders: docs/renders/model-2026-12-03-*.png. (No animation until the user signs off the model.)

## 5. 2016-look pass on the player model (after "keep going until it's at the 2016 look", Dec 3 2-6 AM)
- [x] Materials: mesh-knit jersey (no holes in the twill), satin pants (anisotropic + coat, diagonal stretch wrinkles), stitched
      seams on the stripe / inseam, ribbed socks, raised twill on the numbers, name bar on the back, printing only outside.
- [x] Gear: belt + clip, black wristbands (cut straight), wrist tape, a black elbow sleeve, two-tone gloves (team-color backs).
- [x] Fit: rounder / slimmer pads, tighter sleeves cut square to the arm, tapered waist, jersey blouses over the belt, padded
      pant legs, the waistband / belt / hem ride the hips when bent over.
- [x] Face / skin: grown-man face (ethnicity mix + ~30 years), eye black, stubble, skin tone variation and sheen.
- [x] Bug: the lineman ("Heavy") shape was on in every render (bulky arms, skin through the arm gear). Off now.
- [x] Action renders (`tools/blender/render_action.py`): ready stance, sprint, standing; home + road (`--away`); options
      `--dark-gloves`, shoulder yoke (`G27_YOKE=1`).
- [x] Real-time: `tools/blender/bake_player.py` → art/model/game/player.glb; `tools/modelview/` (dev) shows it in three.js.
- [x] Game copy (`--lod`, ~25k triangles, 2.6 MB) and `/tools/modelview/?stadium&lod&team=11&pose=ready`: the model in the
      game's own stadium in real time (docs/renders/model-2026-12-03-in-stadium.png).
- [x] The cleat's lacing recess (a dark slot up close): its floor raised to the rim (`fill_recess`), reads as a tongue now.
- [ ] Into the game (stage 4): after the user signs off the model.

## 6. Next (the user, Dec 3 11:20 AM)
- [x] Cleats in the turf. Causes: the new body's lower legs slanted 13 cm back (its twist bones weren't straightened for the bind
      pose), so knees / feet swung about the wrong points; its studs sat 2.4 cm up; and stances bend the legs without moving the
      hips (the old body's two-point stance was 9 cm in the turf too). Fixed in export_game_body.py (all limb bones straight,
      studs at y = 0, `kneeZ` / `footZ` in the skeleton) and a ground-contact pass (players.js `groundFeet`: leg forward
      kinematics to the sole's heel / toe, the body moves up out of the turf, or down onto it in standing poses). Measured with
      `node tools/shots/feet.mjs`: 0% of frames under the turf for stances / standing (was 75-100%).
- [x] Cut-scenes, part 1: a TV huddle (QB / signal caller out front, two rows), a real huddle break (clap, run out at real speeds,
      set; LINEUP_T 2.0 s), brisker walk back, the kneel on the turf, a believable touchdown leap. Films: tools/shots/huddle.mjs,
      huddle-break.mjs. Sheet: docs/renders/anim-2026-12-03-between-plays.png.
- [x] Cut-scenes, part 2: help-ups from a bent base, the tired pose bends its knees, linemen wait hands-on-knees and go down
      together, teammates celebrate each on their own beat. Still to do: officials spotting the ball, a team pile-on.
- [x] Small knee bends read nearly straight on the new padded legs: the huddle pose bends deeper now (hip 0.6, knee 0.95).

## Waiting on the user
- Run `supabase/extras2.sql` once (team looks on Community Files), and later `supabase/franchise.sql` for 7.0.
- Delete the test accounts TestFriendA27 / TestFriendB27 in Supabase when done testing.
- "Anonymous play stats": only if the user confirms.

## Dec 9: next steps moved to HANDOFF.md
The approved list (touchdown graphic + crowd cut-away, patches on the new body, referees / pile-on / staggered get-ups, breakaway
camera + speed check, more mocap, performance check) is in HANDOFF.md. Not doing: field green change, floating in-stadium callouts,
soundtrack. Supabase extras2.sql / leagues.sql run and test accounts deleted (verified).
