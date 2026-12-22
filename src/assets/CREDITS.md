# Third-party assets (public domain / free for any use)

| File | Source | License |
|---|---|---|
| `human_b.json` (player body: mesh, shape deltas, skin weights; built by `tools/blender/build_player.py` + `export_game_body.py`) | MakeHuman base mesh hm08, macrodetails targets (`universal-male-young-maxmuscle-*`), default skeleton and weights — https://github.com/makehumancommunity/makehuman | CC0 1.0 (released Sept. 2020 by Data Collection AB, Joel Palmius, Jonas Hauquier) |
| `env/orlando_stadium_1k.hdr` (midday stadium light / reflections for day games) | Poly Haven, "Orlando Stadium" by Dimitrios Savva and Greg Zaal — https://polyhaven.com/a/orlando_stadium | CC0 1.0 |
| `env/stadium_01_1k.hdr` (sunset stadium light / reflections for dusk games) | Poly Haven, "Stadium 01" by Sergej Majboroda — https://polyhaven.com/a/stadium_01 | CC0 1.0 |
| `helmet.json` (helmet shell, facemask, chin strap / padding / fixings, built by `tools/blender/export_helmet.py` from `art/blendswap/American Football Helmet.zip`) | "American Football Helmet" by Noseferrit, BlendSwap #76058 — https://blendswap.com/blend/13688 (NFL logos in its preview textures are NOT used: only the CC0 geometry) | CC0 1.0 |
| `art/sketchfab/american_football_player.zip` (reference for uniform / cleat construction; shape only, its brand-mark textures are NOT used) | "American Football Player" by Stuffed Dog Digital, Sketchfab | CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/ (credit: Stuffed Dog Digital) |
| `art/model/player_base.*` cleats (the same cleat at full detail, fitted by tools/blender/build_player.py; geometry only) | "American Football Player" by Stuffed Dog Digital, Sketchfab | CC BY 4.0 — credit: Stuffed Dog Digital |
| `cleat.json` (one cleat, ~2.2k tris, built by `tools/buildcleat.mjs` from the glTF in `art/sketchfab/american_football_player.zip`; geometry only, its textures are NOT used) | "American Football Player" by Stuffed Dog Digital, Sketchfab | CC BY 4.0 — credit: Stuffed Dog Digital |
| `fabric_normal.jpg` (jersey / pants knit normal map, 512 px copy of the 1K NormalGL map) | "Fabric030" from ambientCG — https://ambientcg.com/a/Fabric030 | CC0 1.0 |
| `face_landmarker.task` (face landmark model for fitting player photos onto the 3D head, render/faceFit.js) + the `@mediapipe/tasks-vision` runtime (npm) | Google MediaPipe Face Landmarker — https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker | Apache License 2.0 — https://www.apache.org/licenses/LICENSE-2.0 |
| `@dimforge/rapier3d-compat` (npm: the physics engine for the tackle ragdolls, render/ragdoll.js) | Dimforge Rapier — https://rapier.rs | Apache License 2.0 — https://www.apache.org/licenses/LICENSE-2.0 |
