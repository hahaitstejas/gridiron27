# Notes: Stadium, field, crowd, weather, light, frame rate

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### Light on the players and the stands (Dec 22)
The owner's day games looked like night. renderer.js patches two shared shader chunks: `opaque_fragment` adds back what the Neutral tone
mapping takes from dark colors, `lights_fragment_begin` gives 2.4x the sky light. The turf opts out (`fieldMat.defines.RAW_DARKS`): its
green must not change. The grade's contrast leaves darks alone (`dk`), vignette 0.16, day stands x1.8 (`applyDim`), stand shadow max 0.5.

### Suites and press box (Dec 2026, plan-f item 1)
stadium.js: a ring of glass suites on both long sides between the top row and the rim, and a press box (36 yds, glass over a home-color
band, `pressBandMat`) standing on the far (+z) rim at midfield. One canvas of window bays (mullions, ceiling light strip, a few people
per box) on `suiteMat` (basic): toned down by day, warm lit at night (`applyDim`).

### Stadium shadow (Dec 15, UB10, the owner's sunny reference clips)
stadium.js field shader (`uShade`, set by renderer.setConditions: clear day 0.8, dusk 1, overcast 0.15, night / dome 0): the far (+z)
stands shade the field past z ~9 (an edge with the aisles' notches) and the two inner light towers throw long streaks across it. It is
strong on purpose (`min(0.82, uShade)`): tone mapping squashed the old 18% band to nothing. Players in it darken too (body.js `uFieldShade`, same band on the world position `vAOP`; renderer passes `stadium.shade` each frame). Helmets stay lit.

### Busier sideline (Dec 15, UB12, the owner's reference clips)
presentation.js `makeBench`: 30 reserves a team (was 10): the 20 extra stand in a loose crowd along the front of the team area (x -24..24,
3-6 yds off the sideline, clear of the head coach); `PlayerRenderer` MAX 74 -> 114. They step back from a play coming at them (EH9), and a
runner who goes out of bounds into them knocks the men within 1.4 yd back (`bumpT` 0.9 s, `stagger` pose, pushed along his path, then they
drift back). Film: scratchpad side2.mjs (`renderer.benchShot(team, secs)`, bump forced by hand).

Dec 24: seated men with an even id study a tablet, standing reserves take a drink every half minute (pose `drink`); both props are the coaches' `sheet` part.

### Snow field tracks (Dec 2026, the owner's snow reference)
stadium.js: the snow layer's opacity follows `setSnowDepth(k)` (main.js: 0.35 → 1 over a snow game) and its `alphaMap` is a field-sized wear
canvas (`WEAR_PX` 8 per yd): renderer `wearSnow(sim)` stamps alternating footprints every 0.6 yd along each player's path plus a faint
wide path (`stadium.wearSnow(x, z, r, k)`), a patch where a body lands; cleared on `setConditions`. Grass shows through the trails.
The snow tile is soft drifts + grain (no dots).

### Frame rate (Dec 2026, the owner's 40-45 fps)
- Dec 24: 4.12M -> 3.39M triangles a frame at the line: the crowd is 14 slices of the bowl culled one by one (`crowdParts`; a fan's own number is `aId`, not gl_InstanceID), sideline
  men's chin straps draw only near a sideline (`players.benchNear`) and their helmets cast no shadow.
- Shadows: the field players cast their shadow from the light body (players.js `shadowBody`: its own geometry over the LOD body's
  buffers, an empty draw range except inside the shadow pass via `onBeforeShadow`; three.js tests layers against the MAIN camera in the
  shadow pass, so a layer trick doesn't work). The full body and the jersey shell no longer cast. 3.24M -> 2.73M triangles a frame.
- Body detail (Dec 25): the full body mesh (24.8k triangles) only when a man is taller than a quarter of the screen
  (`GameRenderer.closeUp`), else the sideline's lighter one: about 4 ms a frame on the owner's M3 Air, no visible change in play.
- Post buffers (Dec 25): R11F_G11F_B10F (4 bytes a pixel), and no depth resolve after MSAA: 18.9 -> 17.2 ms on the owner's M3 Air at
  full High, pinned camera; no visible change. `HalfFloatType` only without `EXT_color_buffer_float`.
- Zeroed instances (Dec 25): gear scaled to nothing still cost its triangles (433k of 2.5M at the line). `PlayerRenderer.packed` draws
  from packed copies of the per-instance buffers (`packInstances`); bodies and face are left out (their shaders go by instance number).
- Depth of field was removed (Dec 25): off since it cost ~21 texture reads a pixel over the stands.
- Quality ladder (`GameRenderer.adapt` / `shedStep`, Settings > Frame rate = `prefs.autoSpeed`: true default, false full look, 'battery' 30 fps cap (main.js `frame`, `renderer.saver`)): under 55 fps (mean frame,
  longest tenth left out) after two slow checks of 90 frames in a row (Dec 27) it turns one thing down, between plays only and never back up: 4096 -> 2048 shadow map, bloom off,
  MSAA 4 -> 2 -> 0, no post chain, lite (half crowd, no shadows, lighter bodies), then pixels (1.25, 1, on down), so names and numbers
  go last (down to 0.625). Under 40 fps it takes two steps at once, under 31 fps three (Dec 27, Chromebook). `tick()` learns the screen's own frame time from every animation frame, so a 30 Hz screen or power limit drops nothing.
  `setQuality` (a changed setting) puts everything back.
  Measured on the owner's M3 Air (Chrome, 1710x1073 at 1.5, High, night, pinned camera at the line): 26 fps with MSAA on every
  composer buffer, 39 with it on the scene only; 42 at MSAA 2, 50 at 0, bloom ~4 fps, shadow map ~2, half crowd ~1.
  Sideline figures (refs past the 7 officials) standing still are re-posed every 3rd frame (players.js `_refAt`), arms skip the floor fix
  when the shoulders are higher than the arm is long: pose JS ~4.2 -> ~3 ms a frame in the container (Dec 11 build: 2.5).
  `node tools/shots/profile.mjs [url]` = a JS profile (self + inclusive) of a live CPU game with the GPU draw stubbed out.

Jan 1: first load. The title waits on the CPU, not the network, above about 10 Mbps (phone emulation: renderer build ~1.5 s, first frame
~2.4 s at 4x CPU). Two download cuts: `smallBody` in vite.config.js rounds the player body's floats at build (780 -> 665 KB, under 0.13 mm),
and tackle physics (rapier, 1.6 MB) is fetched after the title. Desktop at 4 Mbps: title 12.3 -> 10.7 s; phone unchanged. Posing only the
sideline men in view was tried and gave about 2 of 43 bodies a frame: not kept.
Then the title moved ahead of the 3D build (main.js `buildStadium3d`, end of file). Phone profile: title painted 6 s -> 2.6 s, a tap on it
answered 9.4 s -> 5.7 s (the build still holds the page, so a tap waits for it). Anything that needs `renderer` from a menu goes through
`whenBuilt` (a "Building the stadium" notice until then); code that reads `session` right after `startGame` must be inside it.
`window.__g27` appears when the build is done.
The build is in slices (`GameRenderer.build` takes a `pause`): same profile, a click 0.2 s after the title is answered in about 0.3 s, it was
about 1.8 s. The biggest slices are still ~1 s (stadium, player body) and the first frame ~3 s.

Jan 1 night (a new player on a computer, " slow" in play_visits: "it's to laggy"): `tick()` had learned a slow machine's own frame time as
the screen's, so the ladder could never act. The refresh is now read at boot while nothing draws (main.js `buildStadium3d`) and never
counted as slower than 30 Hz. The check is 90 frames or 3 s, and a machine under 25 fps sheds 5 steps on the first check. Lite also
re-poses still sideline men every 6th frame. Not tried on a real weak laptop.

### Weather and time of day (`game/weather.js`, `render/weather.js`)
Conditions `{ type: 'clear'|'rain'|'snow', wind: {x, z} yd/s (world frame), time: 'day'|'dusk'|'night' }` from
`makeConditions(rng, weather, time, late)` (Play Now: Weather / Time of day / Game day options; Game day (UPDATE 5.3, `GAME_DAYS` in
screens.js: Sunday, Sunday / Monday / Thursday Night, Saturday, Season Opener, Thanksgiving, Christmas, International) sets the
broadcast package via `opts.gameDay.slot`, the holiday scorebug (below) and, with Time of day on Random, that day's usual kickoff time; franchise: `gameConditions(f, g)`,
snow only late in the season). The session passes them to each `PlaySim` (`cfg.weather`): `WEATHER_MODS` take points off
ratings in `R()` (rain: catching, carrying, accuracy; snow: footing, kick power), wind accelerates kicked balls in
flight (`WIND_PUSH`, landing prediction included) and adds drift + scatter to deep passes. `GameRenderer.setConditions()`
sets lights, fog, sky gradient (stadium `sky` uniforms), light-tower lamps, the snow layer on the field and
`Precipitation` (rain streaks / snow points, one draw call each, animated in the vertex shader around the camera).
The kick hint shows the wind (arrow from the camera's view). `npm run games -- --weather rain` measures the effect.

## Performance notes (target: 60 fps on an M3 MacBook Air, Chrome + Safari)
- Players: one skinned body InstancedMesh + ~8 gear InstancedMeshes; posing uses a preallocated matrix pool (no per-frame GC).
- Crowd is one instanced mesh (~15k boxes) animated in the vertex shader; stands/walls/posts are merged.
- One shadow-casting directional light (2048 map) that follows the ball.
- Frame cap (UPDATE 5.9, main.js `frame` / `nextRun`): games run at 60 fps and menus / pause / post-game at 30 on any refresh rate
  (a 120 Hz MacBook ran everything twice: a hot, slow laptop); pixel ratio max 1.5 (`maxPixelRatio`, was 2); 
- `GameRenderer.adapt()` lowers the pixel ratio if average frame time > 18.5 ms and raises it back when idle.
- Measured (Dec 12 2026, quality high, 1280x720, swiftshader; per frame incl. the composer passes and shadow pass, median of ~40 live / 12 replay frames, `renderer.info` with `autoReset = false` reset around each `draw`):

  | scene | draw calls live | triangles live | draw calls replay | triangles replay |
  |---|---|---|---|---|
  | day, clear | 96 | 2.93M | 96 | 1.74M |
  | night, rain | 101 | 2.93M | 101 | 1.74M |
  | night, snow | 105 | 2.93M | 105 | 1.74M |

  Live is dominated by the 22 players + sideline bodies (replays have no bench / officials drawn). ~0.4 ms JS per frame (sim + pose). Frame ms can't be measured under software GL (~0.6 fps).
- Memory over 5 full 1-minute-quarter CPU games in one page (`startGame` each time, after `gc()`): JS heap 54.5 -> 58.5 MB (+3 MB, mostly game 1), geometries 67 -> 68, textures 47 flat, one canvas: flat.

### Field and sky (Dec 11 2026, plan F1 / F9 / F10)
- Turf wear (F1): stadium.js keeps a field-sized canvas (`TW_PX` 4 per yd; R = trampled, G = divots, strokes add up) that the field shader
  reads: trampled grass loses its mowing sheen and goes a dull brown-olive, divots are dark brown chunks (grass only; artificial turf scuffs
  grey at ~0.35 strength, rain / snow make it dark and wet: `setTurfSurface`). renderer.js `wearTurf(sim)` (every 3rd draw, not in snow:
  snow has its own tracks) stamps each player's path every 0.9 yd (x1.6 near the ball, x2 near the goal posts), a divot on hard cuts and
  where a body lands. Cleared on `setConditions`. Uploads ~2.5x a second.
- Clouds (F9): the sky dome shader draws a 4-octave value-noise layer (`uCover` 0.25 clear / 0.85 rain / 1 snow / 0.1 clear night, dusk lit
  orange-pink, drifting with the wind; set in `setConditions`).
- No water on the lens (removed Dec 26, the owner did not like it).

### Light and crowd pass (Dec 13 2026, batch 29)
renderer.js: a soft contact blob under each drawn body (`this.blobs`, one instanced draw, from `players.drawnAt`, lighter at night /
snow); slow eye adaptation (exposure +-5% by how much stand vs turf is in view, ~1.5 s); the grade pass adds a dusk sun glare toward -x,
a tiny chromatic fringe in replays (not on low), a 9-tap whip blur when the camera turns > 1.6 rad/s (high only); `setPackage(id)` from
main.js tints prime / holiday packages; the ball's shadow shrinks and darkens as it comes down. stadium.js: puddles at night reflect the
light banks as streaks; end zones keep more of the light pool; crowd heads turn toward the ball (`setBall`, `uBall`); a visiting-fans block
in the +x/+z low corner (away colors, no towels); blowout fans walk up the steps before they vanish; rim flags and goalpost streamers
flap with the wind (`setWind`, one cloth ShaderMaterial + one pole mesh).

### Pyro and gear extras (Dec 12 2026, T4-T6 / U / W13)
render/pyro.js `Pyro` (one Points pool, glow adds light, smoke is see-through grey; updated from `renderer.draw` only while live): `flames(side)`
on the end-zone wall after a home touchdown, `fireworks(colors, secs)` over the bowl after a home win (not in domes); both only after dark,
not neutral / fast / practice / sped up (main.js `pyroOk`). Check: `node tools/shots/pyro.mjs <dir>`. Gear (body.js `COL_STYLE4`, TEX_W 79):
sagging socks, knee braces, rib protectors, wrist tape patterns; linemen's back towel (the towel part); `p.look.socks /
kneeBrace / ribs / backTowel / tape` override. Face-mask fouls: the fouler's `mask` hold gesture, the target's `jolt` (main.js `flagGestures`).
Final cut (E11 / X6): main.js `finalCut` draws in the menu branch (the game branch now skips `app === 'over' && finalCut`; before that the
orbit never showed): ~3 s orbit, then `POTG_CUT` 2.4 s pushing in on the player of the game (`playerOfGame`) if he was on the field, HUD hidden.
Stadium (Dec 12): drum line (+x low stands, `drumTick`), sideline LED boards (`ledTex` = a clone of the ribbon canvas), rain sheets under the
light banks at night (`setAtmos({ rain })`, faded when seen edge-on). Contact poses in players.js `accents`: pancake (run-block `eg.bal` 5+),
backside cut block, stiff-armed defender falling back, a wider spin.

### Low graphics / school Chromebooks (Dec 24)
`setQuality('low')` calls `setLite`: no shadow pass (contact blobs stay), field players draw the LOD index over the same vertices, every other
fan, 20 reserves a team (from the next game), 512 HDRIs when the page starts on Low. ChromeOS defaults to Low (`DEFAULT_PREFS`). The `adapt`
ladder also goes lite on a slow machine before dropping under 1x pixels. With no post chain the turf grades itself (`GRADE_GLSL`), so its green matches High. Measured in the cloud (software GL, 1366x768, at the kickoff):
3.40M -> 1.92M triangles, 120 -> 85 draw calls, ~2.3 MB less download. Never tried on a real Chromebook.

## Holidays (Dec 25)
Owner: nothing on the field or stadium; only the scorebug. `hud.holiday` (from `conditions.holiday`) puts `hol-christmas` (hat on each logo) or
`hol-thanksgiving` (leaves on the bar's corners) on `#scorebug` and keeps the plain bar, not a prime-time one. Art is inline SVG at the end of style.css.
- Dec 25, more cuts with no visible change (MacBook, full High): men outside the picture are not drawn (`players.packed(draw, cam)`: gear by
  its own position, bodies by moving the visible rows to the front of a copy of the bone texture, `cullBodies`; about 7 in 8 sideline men are
  off screen in a normal view), and the bloom works at half size (0.8 ms; 0.1% of pixels differ slightly).

- 2026-12-27: paint keeps the grass texture (owner: end zones and the first-down / scrimmage lines looked flat). The field shader gives painted pixels stronger blades and the mown patchiness; render/lines.js samples the same blade tile. The turf green is unchanged.
- Jan 1: rain near the lens is faded out (weather.js drops, stadium.js light-cone sheets): close up they were long white beams over the picture.
- Jan 1: snow: the crew's brushed strip along each line goes down to grass and is about 1 yd wide (it was 0.38 at 9% snow and the yard lines vanished from the play camera). Snow flakes fade near the lens like rain.
- Jan 1: goalposts and net of the end the camera is behind are hidden (fadePosts), from x 56: faded, an upright near the lens was still a fat yellow bar down the play.

- Jan 2: sideline photographers wear vests (white, gold, blue-grey): near-black ones read as flat black cut-outs on snow (sideline.js).
