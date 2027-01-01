# Notes: Player model, uniforms, gear, faces, cloth

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### Uniform (Dec 22, body.js, new body = `vPart < -0.5`)
Painted by bind-pose position, not by normals (those gave wavy edges): pants stripe (`vBindZ` around the leg's outer line), belt (top band of
the pants: near black, or the team's stripe color on dark pants; loops in the pants color), two sleeve bands above the cuff, two-color
socks. Numbers are bigger (`decal_patch` sizes in export_game_body.py). The exporter smooths the armpit cloth's shape and weights
(`PIT_SMOOTH`), and region 0 falls back to the drawn surface's direction where the stored normal disagrees. Pose wrinkles are half as
strong, stains lighter and late in dry games. Still open: slight fraying behind the sleeve at a full throw. Close views: pose-live `armpit` / `armpitB`.

### New player model in the game (Dec 3 2026, the default)
`tools/blender/build_player.py` builds the model (art/model, Blender via pip `bpy`); `tools/blender/export_game_body.py -- art/model
[--tris 20000]` writes it in the game's body format as `src/assets/human_b.json` (bind pose with limbs straight down, the 60 bones
folded into the 13, a region per vertex from the piece it came from, `part` left out so the shader uses the region as is, jersey /
pants-stripe / face coordinates in `body`, the lineman build in `bulk`, flat printed-number / name patches in `decals` (dropped onto the shirt along z: the shader's angle-based print bent the back number and name); then `node tools/lod-human-b.mjs` = the sideline LOD, 30%: frame cost ~2.88M triangles, same as the old body). players.js `loadHuman` loads it (the old buildhuman.mjs body, human.json, was removed Dec 14 2026 to save ~1 MB) and then hides the rigid cleats (its own are in the mesh), turns off
the undershirt layer / shell tuck (`m.userData.layer`) and the old body's hip / thigh take-in (`BODY_UNIFORMS.takeIn` = 0: it made
the new legs sticks).
Patches on the new body (Dec 2026): the export also writes the patch decals, kinds 3..7 (left / right chest `PATCH_Y` / `PATCH_X`, left /
right sleeve `sleeve_patch`: a grid dropped along x onto the outside of the short sleeve at `SLEEVE_Y`, collar under the V at `G27_VTIP`),
uv straight into the 6-cell patch atlas. Check: `PATCHES=1 node tools/shots/pose-live.mjs B stand:0:QB:chest stand:0:QB:sleeveL
stand:0:QB:sleeveR` (PATCHES=1 gives every team a left-chest / sleeve logo; close views chest / back2 / sleeveL / sleeveR). Helmet = the game's own (same CC0 helmet). Arm-motion check: `node tools/shots/arm-motion.mjs [secs]`
(`players.onPose` hook).

### Thicker arms (Dec 2026)
body.js `buildPos` (new body only): forearms ~20% and upper arms ~7% thicker around the arm's own axis (bind x = +-0.205, z = 0.033),
weighted by how much of the vertex's skin is on the arm bones. Check: `node tools/shots/pose-live.mjs A stand:0:X:arms` (view `arms`).

### Necks and collars (redone Dec 24, the owner: "necks don't seem to exist")
The head sits higher and further back than in the bind pose (`NECK_UP` / `NECK_BACK`, players only). The neck is its own smooth instanced column (`P.neck`, from the
shoulders up into the helmet, wherever the head turns) and `P.traps` (`trapsGeometry`) fills the collar, which was hollow: grass showed through the shirt. body.js
discards the mesh's own neck and the undershirt's tight collar on padded players, and the head under the helmet is painted near black, so the vents show padding.
Jersey under the arm: `python3 tools/blender/smooth_armpit.py` (after export_game_body.py, before lod-human-b.mjs) slims and smooths it in real poses
(pit_poses.json, throws included); it used to look torn. It also spreads the sleeve's hold on the arm over the shoulder (cloth edges stretched past 2.5x at a full throw: 1,077 -> 75) and
moves the printed numbers and patches with the cloth. Then `tuck_flap.py` (before the LOD): the sleeve's loose lower rim follows the arm, not the chest (it was a spike of cloth from armpit to arm). `P.upper` = a plain arm inside each sleeve, which was hollow. The body mesh is drawn from both sides. Check: pose-live views neckS / neckB / neckF / neckH / neckL / pit / pit2.

### Grass / mud stains (Dec 2026)
body.js (fragment): patchy smears on the knees, thigh fronts, hip sides, jersey belly and sleeve backs (bind-pose masks x two-octave value
noise), `COL_LOOK.y` = how dirty (players.js: `dirt` from main.js by game time and weather x position: linemen / backs most, QB / K / P
least), `.z` = mud (rain / snow, `players.mud`) else grass. The old flat tint toward MUD is lighter now. Check:
`DIRT=1 [MUD=1] node tools/shots/pose-live.mjs D stand:0:LT:legs` (views legs / legsB).

### Snow on the players (Dec 2026)
body.js `uSnowCov` (`BODY_UNIFORMS.snow`, `players.setSnow`; main.js: 0.25 → 0.8 over a snow game): cloth facing up (shoulder pad tops,
(Jan 1: flakes kept separate so full snow does not read as paint patches.)
a man lying down) fills in with soft white flakes (two-octave value noise in world space). Check: `SNOW=0.8 node tools/shots/pose-live.mjs W stand:0:MLB:neckH`.

### Elbow pads (Dec 2026, research plan step 2)
Players.js picks who wears one (`COL_GEAR` texel: color + on; linemen ~70%, backers / TEs / backs ~40%, WR / DBs ~25%, never QB / K / P;
usually the arm sleeve's color; `p.look.elbow` = 'none' or a color word overrides). body.js: a padded band at the bind-pose elbow
(`uElbowY` = hipH + shY - upper from the skeleton) on the arm (old body: part 1; new body: bare-arm / arm-sleeve regions at that
height), a little bulk out along the normal, ribs and darker bound edges. The jersey mesh holes and the fabric normal map were already in.

### Uniform and end zone design (league book / uniforms.csv / stadiums.csv)
`src/data/design.js` is the one vocabulary (pure data): `FONTS` (20 bundled OFL fonts, ids like `bebas_neue`; `render/fonts.js` imports the matching @fontsource CSS, `ensureFonts()` loads them), patch shapes / `parsePatch` / `resolvePatches`, `ENDZONE_STYLES`, and `guideLines()`, the text written into the `[README]` section at the top of every exported league book (allowed values, formats, examples, and instructions for an AI model that is asked to design uniforms or end zones). Lines starting with `#` are comments in any CSV / book section.
- **[UNIFORMS]** extra columns: `number_font`, `name_font`, `patch_font`, `captain_patch`, `left_chest`, `right_chest`, `left_sleeve`, `right_sleeve`, `collar` (left / right are the WEARER's; `collar` = right under the V-neck, default the league logo on every team). A patch cell is an IMAGE LINK (web URL or a file in public/local/logos/, loaded by `attachLogos` into a hidden `_img`), `team_logo`, `league_logo`, `shape:text:bg:fg:border`, or `none`. Saved on `team.uniforms[kind]` as `numberFont / nameFont / patchFont / captainPatch / patches{slot}`.
- **Captains**: roster column `captain` (Y), `src/data/captains.js` (`assignCaptains`: QB, best defender, best other offensive player when a team names none; `captain` on sim entities). Only captains show the badge (the uniform's `captain_patch`; default a rounded patch with a C in the uniform colors), on the wearer's right chest in place of that patch.
- **Rendering**: `tools/buildhuman.mjs` builds patch decals (kinds 3..7) next to the number decals (front number lowered under the shield); `PlayerRenderer` paints a per-team patch atlas (6 cells: 5 slots + captain) and two number atlases (one font per team, `COL_NUMCOL.w` = 0 official / 1-2 team / +2 captain); the field's end zones read `team.stadium` (`endzone` style, `endzone_color(2)`, `endzone_text_color`, `endzone_outline_color`, `endzone_font`, `endzone_text_left/right`, `endzone_logo_left/right`, `yard_font`).

### Torso / pants pass (UPDATE 4.0)
V-taper: tools/buildhuman.mjs athletic base takes the jersey's sides in and flattens belly / lower back from the chest to the
belt (`tap`); the jersey cloth is thinner below the chest; body.js `buildPos` takes hips / seat in from the lower ribs down
(`lower` 1.34 -> 1.12, x 0.45, back 0.45, front 0.16) and the shell is snug at the hem (looseness there made a skirt).
Chest plate fair (buildhuman): each 2 cm slab's padded front is pulled onto one convex curve (no pec lumps in the middle).
Padded pants: the glute cleft is filled to the cheeks' depth (`seatBack`) and the seat is Taubin-smoothed; pants get a
softer down-facing occlusion (0.74). Thigh pad = a ~9 in plate on the front of the thigh, knee pad = a rounded cap (buildhuman clothing block), with soft creases at their edges in the pants fold shading (body.js `edge`). Measure with the close-up rig in the scratchpad (front / 3-4 / side / back).
Speckle fixes: the body under the shell is tucked 1.3 cm inside it (`uShell = -1` on the plain body and its shadow pass,
jersey / sleeve vertices); the fold shading reads the jersey angle per pixel from the bind normal (no interpolation across
the wrap under the left arm); the fold normal's derivatives are clamped (gFold jumps between arm and torso triangles, and
its 2x2-block derivative was black / white speckle); triangles across the fabric uv wrap (back centre) skip the knit map;
buildhuman smooths the shoulder cap / upper arm junction of the final padded shape (the cap folded over the deltoid).
Lighting normals come from the dressed shape (base + pads x 1.3, `buildHumanGeometry`), not the bare body: its pecs / abs
used to show through a smooth jersey; arms hang at `out` 0.24 (clear of the pads); the belly comes in over a long ramp
(`tf`, 1.5 -> 1.1 yd). Jersey / sleeve fold shading is now only the tuck wrinkles near the belt (gated by bind height): the
procedural drape / underarm / sleeve folds and the baked `jersey_fold.png` term jumped between arm and torso triangles and
left streaks on the shoulders (the pants' pad creases and hip / knee bunching stay).

### Freezes (UPDATE 5.5)
Face fitting (MediaPipe on the main thread) runs from a queue in ui/faces.js, one photo at a time and only while
`setFitGate` (main.js) allows it: never during a live snap or a replay; its localStorage cache is written in one batch
3 s later. UPDATE 5.8 (lag / crashes with a league full of photos): the Face Landmarker runs in a worker
(`render/faceFitWorker.js`: evaluates the wasm glue itself since module workers can't `importScripts`; falls back to the main
thread if the worker fails), only a <= 512 px copy of a photo waits for the fitter (full 1000+ px photos were ~4 MB each in the
queue), the photo cache is capped (`CACHE_MAX` 360, least recently used dropped) and the fit store keeps 4000 photos (was 400:
leagues refit every session). Measured with no photos: GPU geometries / textures and the JS heap stay flat over 5 games. `GameRenderer.adapt()` never steps the pixel ratio back up to one that was already too slow (`tooSlow`) and waits
20 s between raises: it used to bounce every 1.5 s, and each change reallocates the HDR / bloom targets.

### Photo faces fitted to the head (MediaPipe)
A player photo used to be a square crop painted on the face (eyes lined up by luck). Now, when the 3D renderer asks for a photo
(`faceImage(p, onLoad, { fit: true })` in ui/faces.js; menus never trigger it), the full photo is shrunk to <= 512 px and
`render/faceFit.js` runs Google MediaPipe's Face Landmarker (`@mediapipe/tasks-vision`, Apache-2.0; model
`src/assets/face_landmarker.task`, wasm from node_modules via `?url`; loaded lazily, CPU) to get 17 key points (`KEYS`: forehead,
brows, eye corners, face edges, nose tip, mouth corners, jaw, chin), cached per photo (hashed source, memory + localStorage
`g27.faceFit`). `render/faceWarp.js` `warpFace` draws the photo piece by piece (`TRIS`, a fixed triangulation; per-triangle affine
maps) so each point lands on our head's face layout (the painted face's spots: eyes 0.31 / 0.69 across at 0.585 up, nose 0.375,
mouth 0.215, chin 0), over a whole-photo eyes + chin fit for the border. The result (`canvas.warped`) replaces the crop and the
renderer draws it straight into the face atlas (players.js `paintFace`, 128 px cells in a 1024 canvas). No face found = the crop
stays. The offline single file skips it (`import.meta.env.MODE === 'offline'`: the ~13 MB model + wasm aren't inlined).

### Eye black (Dec 2026)
`COL_LOOK` (players.js): about a third of the players (45% at WR / HB / TE / DBs, 25% elsewhere, never K / P; `p.look.eyeBlack`
overrides) get a matte smear under each eye, drawn in the body shader on the photo face or the painted one (both put the eyes at
0.31 / 0.69, 0.585). Sweat was already in: `setSweat` (main.js, by game time and rain) makes skin glossier.

### Glove details (Dec 2026)
`COL_GLOVE` (players.js): skill players' gloves get a palm patch ~80% of the time (the team color that contrasts with the glove,
else gray), about half the linemen get two white tape wraps per finger. body.js (region 7, below the bind wrist `uRegY.z`): the palm
side is the one facing the body's middle in the bind pose (bind normal x against `vBindX`), fingers start ~0.12 yd below the wrist.
Check: `node tools/shots/pose-live.mjs G stand:0:LT:hands stand:0:X:hands` (pose-live views `face` / `hands`).

### Faces and officials' caps
The face frame for photos / the painted face is measured on the mesh (buildhuman `FACE`: chin at v = 0, the nose tip at
~0.37, ~0.25 yd tall); it used to sit 0.1 yd too high, which put the painted eyes on the forehead. Officials and coaches
wear a real ball cap (`parts.capC` crown + `parts.capB` curved brim, fit in `CAP` on the skull frame `hg`; the referee's
is white with a black brim); body.js tucks the top of an unpadded body's skull in a little (`fl.z == 0`) so it never pokes
through. Visors are glossy polycarbonate (opacity 0.4, `VISOR_COLORS` clear = cool grey).

### Layered jersey (shell over the body)
The jersey is its own layer: `parts.shell` draws the torso / upper-arm triangles again (`human.json` `shellIndex`, `buildHumanShellGeometry`) with `uShell` pushing every vertex out along its normal by the cloth thickness (`buildPos` in body.js: ~1 cm, looser toward the hem and at the sleeve ends), double-sided (the inside is darker) and cut per pixel to the real jersey / sleeve zones; the plain body (`under: true`) paints those zones as a dark undershirt layer, so the arm shows inside the sleeve and the hem and cuffs have depth. The printed numbers / patches (`decalMaterial(env, 1.25)`) ride on the shell's surface. Sideline LOD bodies skip the shell.

### Proportions (measured against the reference jersey / pants)
Slim build, sole to head: shoulder width ~0.64 yd, chest depth ~0.30 and hip / thigh width ~0.40 on the CC BY reference; ours were 0.72 / 0.45 / 0.48, so cap width (0.055), plate depth (0.035) in tools/buildhuman.mjs and the hip take-in (0.3) in render/body.js `buildPos` were tightened.

### Sideline LOD
`human.json` carries `lodIndex` (~4.2k tris, same vertices, `tools/buildhuman.mjs`). Instances after the 22 players + 7 officials (the bench and coaches) are drawn by `parts.bodyLod`, a second body mesh whose material reads the bone texture from row `rowOff` (shader uniform `uRowOff`); printed numbers are skipped for them. Measured: 2.6M triangles per frame in a live play (was 3.4M).

### Baked folds
`tools/bakefolds.mjs` unrolls the CC BY reference shirt around the torso into `src/assets/jersey_fold.png` (x = our jersey angle, y = height waist..collar, 128 = flat); it was dropped from the game (Dec 14 2026: weight 0 since it seamed against the arm triangles; the png is gone).

### Fabric
`render/body.js` `fabricNormal()` loads `src/assets/fabric_normal.jpg` (ambientCG Fabric030, CC0) as the body's tiling normal map (repeat 0.6 of the geometry uv, normalScale 0.6); a flat normal stands in until it loads.

### Hands
`tools/buildhuman.mjs` locks the gloves-region vertices (fingers, thumbs) so the simplifier cannot melt them (`simplifyWithAttributes` with a vertex lock, `useExperimentalFeatures`): ~1.9k hand triangles per player (hands first cut to `HAND_RATIO` 0.6, then locked) on top of the half-cut body (~14k tris per player; the whole frame measured ~3.3M triangles incl. the shadow pass with 16.6k bodies, so keep an eye on it). `curlFingers` bends each phalanx about its joint in the base pose (relaxed curl, `CURL` radians); finger bones are not added (one rigid hand).

### Cleats
Left / right fix (tools/buildhuman.mjs `classify`): MakeHuman's ".L" limbs sit at +x, where OUR R bones are; they used to be folded by name, so
every visible limb was driven by the opposite side's bones (the skinned mesh still looked right, but the rigid cleats and the carried ball,
which ride on the real bones, sat on the other leg / arm). Now folded by position. The shoe region is weighted 100% to its foot bone, and the
ankle is clamped to a real range (players.js: foot vs shin -0.9..0.5 rad). Measured (CPU-skinned sock-bottom vertices to their own cleat):
median 0.96 -> 0.09 yd.
`src/assets/cleat.json` (tools/buildcleat.mjs, from the CC BY Sketchfab model) is a rigid shoe in foot-bone space (toe +z, sole at y = -0.079, `parts.shoe` right / `parts.shoeL` mirrored geometry); it covers the slightly smaller MakeHuman foot, colored by the team cleat color.

### Uniform details II (Dec 12 2026, plan J3 / J7 / J10 / J12 / J14; body.js + players.js)
Socks get fine knit ribs and ankle creases; about 40% of sleeve wearers get a compression sleeve on the forearm with a printed
pattern (`COL_STYLE`: rings / one stripe in a contrasting team color; `p.look.sleevePattern` 'rings' | 'stripe' | 'none'); eye black is
a smear or two short stripes (`COL_LOOK.x` 1 / 2; `p.look.eyeBlack` true | 'stripes'); rain games darken and gloss the cloth
(`players.setWet(k)`, main.js 0.55 -> 1 over the game); each slide / dive adds a grass streak down the outside of one thigh and hip
(`COL_STYLE2`, `players.slides`). `TEX_W` is 77. Check: `WET=1 SLIDES=3 node tools/shots/pose-live.mjs J stand:0:QB:thighL stand:0:QB:armC`.

### Uniform details III (Dec 12 2026, batch 23; body.js + players.js, render only)
Printed numbers get a stitched twill edge; shiny pants (metallic / satin colors) get a sheen; cleats a second accent color, white tape on
some linemen; some skill players wear a towel on the front of the hip that sways with the run; QBs / centers in cold games wear a hand-warmer
pouch; the shoulder-pad edge lifts with a raised arm; hard falls untuck the jersey hem a little (`COL_STYLE3`, `TEX_W` 78, `players.tuckAll()`
at halftime / new game); a warm skin rim at arm / neck edges; snow sticks to the back of a player who lay in it. Poses: QB head-first dive
near the line, a rare hurdle over a low diver, the TE / back chip punch (`p.chipT` from offense.js).

## Sleeve on a raised arm (Dec 24)
The jersey stays on the pads, so a throw showed bare arm from the chest. `P.cap` (players.js) = a short open sleeve on the upper arm that grows out of the shoulder
as the arm comes past level. Plain sleeve color, no stripes. Radius 0.128 yd: thinner is hidden inside the arm. Check: pose-live `throw:0.09:QB:neckB throw:0.17:QB:neckH`.

## Number outline (Dec 26)
`uni.outline` reaches the lettering shader as `COL_OUTLINE`. The number atlas has a black rim (8px) inside a blue one (22px): the blue one is
drawn only when the outline differs from jersey and number (`twoTone`, render/body.js), else the look is the old one (trim or dark edge).

## Numbers in a stance (Dec 27)
The exported model hung the back numbers 80% on the hips, so a bent lineman's number stretched to nearly twice its height. `ridePads` (body.js) moves hip / spine weight to the chest from the waist up, on the body, shell and printed patches. Don't narrow the 1.0 to 1.33 band: a short band squeezes all the bend into the belt and it draws three times as tall.
