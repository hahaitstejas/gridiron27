# Player model restart (Option A: Blender scripts)

The user's call (Dec 2 2026): finish the player model first, then do animation once on top of it. No animation work until the
model is signed off. Reference pictures for the look: `madden16.5` (jersey fit, sleeves, gloves), `madden16.7` (QB vs. lineman
builds side by side), `madden16.9` (helmets, visors, arm gear close up) in the Drive folder. Look only: nothing copied.

## How it's built
Everything is a script, so any change is a re-run, not hand edits that get lost:

```
blender -b -P tools/blender/build_player.py -- <makehuman/data> art/model
```

(The same script runs with Python's `bpy` package, which is how it's built in the cloud: `pip install bpy==5.2.5 pillow fonttools brotli`.)
Blender 5.2 LTS (free) on a Mac opens `art/model/player_base.blend` to look around or tweak.

One model for now (the user, Dec 2): no lineman / heavy variant until this one is signed off.
More references: `madden04.1-10` (2003-era: big clean shapes, striped sleeves / pants, white wristbands, bright helmets).

Done so far (Dec 2): jersey hangs straight from square pads (no belly / pinch: a rounded-box section below the pads), tucked
into the pants at a straight waistband; sleeve stripes and collar trim (per-vertex mask, exact lines), pants side stripe, white
wristbands; numbers front / back / sleeves in Oswald 700 (projected, only on faces facing that way); cleats shaped as shoes;
helmet fitted. Next: arm / neck shape, glove details, socks and pants creases, skin and face (stage 3 textures).

## Stages
1. **Body + rig (done Dec 2):** CC0 MakeHuman body, football build (muscle between average and max, a "Heavy" shape key for
   linemen), 1.88 m, on a standard 60-bone game skeleton: pelvis, spine_01-03, neck_01, head, clavicles, upper / lower arms
   with twist bones, hands with 15 finger bones, thighs / calves with twist bones, feet, balls. Weights folded from MakeHuman's
   163-bone rig (4 per vertex). Out: `player_base.glb` + previews (`preview_*.png`, `pose_*.png` = a joint-bending check).
2. **Uniform pieces (first pass Dec 2: jersey over pads with flat chest / back plates and square caps, pants with thigh / knee
   pads, socks, gloves, cleats, the CC0 helmet fitted to the head; skin under the clothes deleted; still to do: the crease at
   the jersey's sides, a Heavy key for the clothes, sleeve / collar trim, the pants' belt):** jersey over real shoulder pads (cut at the hem and sleeves, room for the number areas), pants
   with thigh / knee pads, socks, gloves, cleats, all modeled on this body and weighted to the same skeleton (Blender's
   weight transfer + fixes at shoulders, elbows, knees). The helmet: the CC0 shell we already have, re-fit to the new head.
   Dec 3 (the user's list, overnight): a dark undershirt neck that fills the collar (the thin skin neck stood in a wide collar
   with a dark gap), the glove's cuff runs under the wristband (skin showed between them), knuckle pads and a strap across
   the back of the hand in the jersey color (a band cut with two planes: per-face colors on the coarse hand came out
   ragged, so the grip palm waits for the stage 3 glove texture), soft creases behind the knees / at the hips and socks
   bunching above the ankle (real geometry after one subdivision), rounder pad tops (a dome across each shoulder instead
   of a flat crest), harder toe melting on the cleats (toes still show: needs a real toe box). New close-up renders:
   `detail_neck_side / neck_34 / pads_top / glove / palm / legs / legs_back.png`; before / after in docs/renders/.
   Later the same night: the cleats are now the game's own cleat shape (the CC BY "American Football Player" by Stuffed Dog
   Digital, full detail from art/sketchfab, ~8k triangles each), fitted to each foot and riding the foot bone (no more toe
   bumps); the jersey is tucked again after the pants' fold subdivision with rays from the body's middle (a strip poked out
   at the front of the belt). New close-ups `detail_cleats.png`, `detail_waist.png`.
   Madden 16 pass 1 (Dec 3, early morning; madden16.1 / .2 / .5 / .13): mesh-knit jersey (dark holes, none in the numbers),
   satin pants (lower roughness, anisotropic along the leg, a light coat, a fine twill), a belt in the pants color with a dark
   clip, eye black, black wristbands, gloves with team-color backs (mask from each hand's bone frame), the pants' UV wrap
   fixed (thin stray lines on the thighs). Sheet: docs/renders/model-2026-12-03-madden16-pass1.png.
   Bug found Dec 3 (~4 AM): the body's "Heavy" (lineman) shape key was ON at full strength in every saved file and render, so
   arms / neck / face showed the lineman build while the uniform was built on the athletic one; skin poked through the arm
   gear. Now off (`hk.value = 0`): slimmer, skill-position arms (closer to madden16.13); a one-line change if the bulk is wanted.
   Option (off by default): `G27_YOKE=1` paints a shoulder yoke in a second color (madden16.1 style), per pixel; sample in
   docs/renders/model-2026-12-03-yoke-option.png (road set). A uniform-design choice for the league, so not on by default.
   Known small flaw: the cleat's lacing area is a deep recess that reads as a slot in front of the sock up close (the source
   model has no tongue). Tried a tongue cut from the body's foot (it doesn't line up with the fitted shoe) and filling holes
   (the shoe has none). Fixed (6:30 AM): `fill_recess` raises the recess floor to the rim around it (G27_FILL=0
   turns it off); it reads as a tongue with lace ridges, thin slits at its edges. (`tongue_for` is kept, off: G27_TONGUE=1.) Invisible at game distance.
   Dec 3 morning, the user: "honestly very good", but no satin: the pants are plain matte cloth in their base color now.
   Rules from the user (Dec 3): the helmet is done, don't change it. Animation feedback to act on later (after the model is
   signed off): apart from the QB, players' hands / arms barely move in game.
3. **Textures:** jersey fabric + number / name areas (UV layout made for printing), skin, pads, normal maps for folds.
3b. **Real-time check (Dec 3, ~6 AM):** `tools/blender/bake_player.py -- art/model` bakes every procedural material (knit,
   satin, trim, numbers, name, seams, skin paint) into color / roughness / normal images on a fresh UV layout and writes
   `art/model/game/player.glb` (~10 MB, WebP textures, tangents); the helmet is exported as it is. `npm run dev` →
   http://localhost:5173/tools/modelview/ shows it in three.js with the game's tone mapping and stadium light (dev only, not in
   any build; `?angle=30&dist=3&y=1.2`, `?nosheen`, `?nonormal`). Screenshot: docs/renders/model-2026-12-03-realtime.png.
   Learned: three.js's sheen is much stronger than Blender's (it washed the jersey out), so the bake drops it. The helmet's
   chin cup / strap read paler in real time (same material colors; three.js's light washes the pale yellow out); untouched. ~200k
   triangles (the helmet alone ~140k): the in-game copy needs a decimated helmet and body.
   Game copy (Dec 3, 6 AM): `bake_player.py -- art/model --lod 20000` decimates a copy (UV islands kept whole) and bakes onto
   it: `art/model/game/player_lod.glb`, ~25k triangles (1/8 of the full model), 2.6 MB, numbers / trim intact up close
   (`/tools/modelview/?lod`). The game's current body is ~14k + hands + gear per player, so this is in budget.
4. **Into the game** (plan written Dec 3, 4:30 AM; not started: it needs the user's sign-off on the renders first). Two ways:
   - **A. Reuse the game's pipeline (recommended first):** a `tools/blender/export_game.py` writes the Blender model in the
     format `src/assets/human.json` already has (positions in yards, Y up; MakeHuman bones folded to the game's 13; per-vertex
     `region` from the piece each vertex came from: jersey / sleeve / pants / stripe / socks / skin / forearm / gloves; `part`;
     the jersey's angle / height in `body` for the in-shader numbers; LOD + shell indices), behind a flag (`?model=b`) so the
     current body stays the default. The game's shader then gets the new shapes (pads, folds, belt, cleats, sleeves); the
     Madden 16 materials (mesh knit, satin pants, seams) are ported into body.js as shader terms (they are procedural here
     too: a Voronoi hole pattern, anisotropic-ish highlight along the leg, the seam grooves from the pants' UVs).
   - **B. Load the glTF directly** (`player_base.glb`, 60 bones) with a new instanced skinning path. More work (a 60-bone
     texture, retargeting the game's 13-bone poses onto 60) and only worth it with the motion-capture animation pass.
   Either way, measure: triangles per player (the game budget is ~14k + hands; the Blender model is heavier after the folds'
   subdivision, so it gets a decimated game copy), and the frame time with 22 players + sidelines.
   Old notes:  the renderer loads one glTF (body + gear, Heavy shape key), keeps GPU instancing (bone texture with the
   60 bones), and drops the old `buildhuman.mjs` / `body.js` patch-work. Faces (photo fitting) re-aimed at the new head.
4b. **In the game (Dec 3, ~10 AM): the default body.** Next / known: in a frozen huddle test shot the new model's legs read straight
   where the old body's bend (same pose numbers). Skin weights are right (thigh → hip bone, shin → knee bone, blended at the
   knee) and direct leg poses bend fully (kneel, three-point stance), so it's specific to that shot / pose: look again in a
   real huddle. Dec 3 PM: weights checked again (thigh 98-100% hip bone, shin knee bone) and the posed angles are right; small knee
   bends (~30 deg: huddle, a squat) read nearly straight on the new padded legs where the old body showed them: a stronger bend in
   those poses, or check the knee pivot height. The kneel is fixed (crouch from the skeleton).
   Animation pass 1 (the user's "hands don't move"): `node tools/shots/arm-motion.mjs [secs]` (STATE=live|presnap): median arm swing
   in live play 0.00 → ~0.3 rad (ready stance with working hands, pass-set punches, block hand fighting, backpedal / shuffle pumps),
   presnap fidgets, huddle hands. Only the 22 on the field (officials / bench keep a plain stand).
5. **Sign-off** by the user from renders and in-game screenshots → then animation (motion capture onto the 60 bones).
