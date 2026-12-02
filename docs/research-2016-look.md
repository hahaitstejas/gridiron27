# Research: reaching the 2016-era look (plan only, nothing built yet)

Written Dec 2 2026 from the ~25 reference pictures in the Drive folder (`madden16.*`, `graphics*`). We copy **nothing** from
those games (no names, logos, menus, trade dress); they only set the bar for detail, lighting and motion.

## What the pictures show that we don't have yet

| Area | In the references | Ours today |
| --- | --- | --- |
| Helmets | Mirror-glossy shells with sharp stadium reflections, clear visors tinted by the env map, chin straps that move | Glossy, but soft reflections (RoomEnvironment), visors flat |
| Jerseys | Mesh / twill fabric you can see up close, tight fit over pads, folds at the belt and armpits, stretched numbers | Smooth cloth, fold shading only near the belt |
| Arms and gear | Compression sleeves, wristbands, gloves with logos / palm panels, taped fingers, elbow pads | Gloves and wristbands only |
| Faces | Eye black, sweat sheen, faces lit through the facemask | Photo faces; little lighting through the mask |
| Bodies | Lineman bellies, receiver taper, big traps and forearms | Close after UPDATE 4.0; arms a bit thin |
| Lighting | Strong key light with crisp shadows, rim light on shoulders, warm stadium bounce, deep background blur | Close (UPDATE 5.9); shadows soft, no real ambient occlusion between players |
| Motion | Catches with hands meeting the ball, celebrations, contested catches with both players airborne, pass rush hand fights | Procedural poses + CMU running; celebrations / catches are hand-posed |

## Downloads: what I (Claude) can fetch vs. what you have to do

**I can download and wire in** (public, free for any use; each goes into `src/assets/CREDITS.md`):
1. **Poly Haven HDRIs (CC0)**: a stadium-at-night and a sunny-day sky. Real image-based lighting = the mirror helmet look. Biggest single win.
2. **ambientCG textures (CC0)**: a jersey mesh / dazzle fabric normal map, rubber / foam for pads, glove leather. Detail up close.
3. **Quaternius animation packs (CC0)**: generic locomotion and celebrations to retarget (backup for CMU gaps).
4. **More CMU motion capture** (free for any use): subjects with running cuts, jumping catches, falls, throws (we already have the pipeline: `tools/mocap.mjs`).
5. **MakeHuman / MPFB assets (CC0)**: higher-detail athletic base meshes and skin maps (our body already comes from MakeHuman).

**You have to do** (needs an account, a login, Blender or your camera):
1. **Sketchfab models marked CC BY / CC0** (helmet, cleats, gloves, shoulder pads): downloading needs a free Sketchfab login. You download; I convert and credit them.
2. **Your own motion capture** (the real fix for football-specific motion): record yourself (or friends) doing a 3-step drop and throw, a catch over the shoulder, a juke, a stance and a tackle-dummy hit with two phones or webcams, then run **FreeMoCap** (free, open source; the output is yours) to get BVH files. I turn them into clips with the existing pipeline. About an hour of recording covers the big gaps.
3. **Blender (free)** on the Mac if we bake cloth wrinkles (a cloth sim over the padded body → a fold normal map). I write the script; you run it.

**Not allowed by our asset rule** (non-commercial or store licenses): Mixamo, AMASS, Bandai Namco motion set (CC BY-NC), Ubisoft LAFAN1 (CC BY-NC-ND), store-bought models. Rokoko's free library: check its license before use.

## Order I'd suggest (one update each)
1. HDRI lighting + real helmet / visor reflections + screen-space ambient occlusion (three.js GTAO pass) — no new body work, big visible change.
2. Jersey fabric detail (ambientCG normal + a mesh pattern in the shader) and compression sleeves / elbow pads as uniform options.
3. Your FreeMoCap session → throws, catches, celebrations, stances from real motion.
4. Sketchfab gear (after you download) for cleats / gloves / pads.
5. Baked cloth folds from Blender.
