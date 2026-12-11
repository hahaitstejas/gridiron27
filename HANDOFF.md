# Gridiron 27: handoff for a new Claude Code session (Dec 11 2026)

Start the new chat with: **"Read HANDOFF.md, CLAUDE.md and docs/plan-2026-12-11-overnight.md in the repo first, then keep working through the plan."**
CLAUDE.md is the full developer guide (every system, file and tool); this file is the short version plus where we are.

## Who and how
- The owner is GitHub user `hahaitstejas`; repo `hahaitstejas/gridiron27` (public). The owner gave full permission to work on a
  branch and merge to `main` as you go (test → commit → push branch → `git push origin <branch>:main`).
- **Talk simply.** Short, plain words. Give every terminal command the owner should run as its own `bash` block.
- **Work style:** keep going through the list without asking at every step; ask only when something is really the owner's call.
  **Never stop on your own** in a long run: when one list is done, start the next batch of the plan (the owner asked "so why did
  you stop" when a session ended early). Stop only when the owner says so.
- **Batches (the owner's rule, Dec 11):** a cohesive group of changes → the gates that fit → read the diff → commit → push only
  when the gates pass. Never force-push, never commit half-done work. After each batch add a line to the Log at the end of
  `docs/plan-2026-12-11-overnight.md`. Push with
  `git push -q origin HEAD:claude/remove-ref-game-name && git push -q origin HEAD:main`.
- Owner requests that arrive mid-run come first: do them, commit, then go back to the plan.
  Send screenshots of every visual change (SendUserFile). Say plainly what you checked and what you didn't.
- **The owner's Mac update routine:**
  ```bash
  git pull
  ```
  ```bash
  npm install
  ```
  ```bash
  npm run dev
  ```
  then open http://localhost:5173/

## Hard rules (also in CLAUDE.md)
- **No NFL / NFLPA / EA / other video game names, logos, teams or trade dress in the game.** The owner's reference pictures and videos are
  for look, timing and feel only; build our own versions.
- **Outside assets:** CC0 / public domain / CC BY only, each listed in `src/assets/CREDITS.md` (and Settings → Credits when it asks
  for credit).
- **Personal content** (real names, logos, photos) stays in git-ignored `public/local/` only. Never commit it.
- **The sim is pure and deterministic:** `src/core`, `sim`, `ai`, `game`, `data` have no DOM / Three.js and no `Math.random()`.
- **Before each commit:** `npx vitest run` (227 tests now) and, for anything visual, `node tools/smoke.mjs http://localhost:5173/ <dir>`
  (fails on console errors). Gameplay changes also need `npm run sim -- --plays 2000` and `npm run bot` (targets in CLAUDE.md).
- **Never touch the helmet** ("the helmet is good, stop touching it"). Confirm dialogs always start on No.
- Update CLAUDE.md when you add or change a system.

## Where we are (Dec 11 2026, all on main, last commit `b459142` + this handoff)
The overnight plan `docs/plan-2026-12-11-overnight.md` (~100 items, sections A tackles, B readable plays, C play art, then animation,
camera, AI, graphics, modes / UI, robustness) is the work list. The owner reviewed it: foundations first, readability is a formal goal
(the readability table in section B), items are done only when their acceptance criteria hold, 20 games for regression and 100-200
seeded games for balance. Its Log section says what each batch did and measured.

Done in this run (details in the plan Log and CLAUDE.md):
- A0 tackle system: one style picker in the sim (`sim/tackleStyle.js`) that the renderer and replays read; `node tools/tacklemix.mjs
  --games 16` counts the mix (shoulder ~27%, wrap ~26%, form 13%, drag 13%, trip 8%, dive 8%, low 5%; ~1.0 yd after contact).
- A1 wrap-ups, A2 shoestring trips, A6 stagger after a broken arm tackle, A8 reaching the ball out at the goal line / sticks, A10 piles
  (bodies stack on each other, render only).
- Nobody goes under the turf (`floorLift` / `fixLimb` in render/players.js).
- The owner's notes: RT play-art camera wider (all 22 in frame), hard count never snaps the ball (a jump = dead-ball offsides), the
  FB depth chart is honoured, backs really scan / chip / release in protection.
- Also: Player of the Game card, defensive pressure view (hold RT on the defense play-call screen), 2-player returner camera, FG clock,
  3-4 edge rushers, play art closer to the reference shots.
- Owner asks at the end: Community Files → Menu → "A league.csv File" shares a CSV straight from disk (`shareCsv` in ui/online.js);
  Edit League → Rosters has a 6th tile, Free Agents (`faActions` in ui/rosterEditor.js; the pool is `BOOK.freeAgents`).

## Next steps (in order)
1. **Finish B0** (film every play result and judge it against the readability table). Clear already: incomplete, deflection, catch.
   Still to do: re-film **drop** (the last sheet caught the wrong moment), **interception** and **fumble** (their films broke because a
   src edit reloaded the page). Script: `/tmp/.../scratchpad/b0b.sh` is gone with the container; the command is
   `OUT=<dir> SEED=5 SPEED=8 node tools/shots/filmstrip.mjs <event> 8 0.45 0.15` (events: incomplete deflection drop interception
   fumble catch), then tile the frames into one sheet and look. **Don't edit anything under src/ while a film or measurement runs**
   (Vite reloads the page and the Playwright script dies).
2. Fix whatever doesn't read (B1-B16 in the plan), e.g. a livelier bounce on incompletions (passing.js `incomplete()`, horizontal
   speed x0.3).
3. Remaining tackle items: A3 hip drag, A4 high wrap, A5 gang push, A7 fall forward, A9 push out of bounds, A11 missed-tackle dive,
   A12 big-hit slow-down, A14 goal-line pile.
4. G16 pass-rush retune, I6-I8, then the rest of the plan in its order. Camera moves matched to the owner's gameplay videos are an
   open thread too.

Gates used in this run: `npx vitest run` (227), `npm run -s sim -- --plays 2000 [--seed 9]` (~4.4-4.8 ypc, no invariant
violations), `npm run -s games -- --games 20 --quarter 15` (~23-27 pts, ~370-390 yds, no violations), `npm run -s bot`,
`node tools/smoke.mjs http://localhost:5173/ <dir>` (no console errors), `node tools/tacklemix.mjs --games 16`.

## Older history
Dec 3-11 runs (new player body, arm animation, cleats on the turf, cut-scenes, touchdown graphic and crowd cut-away, patches on the new
body, breakaway camera, 100STYLE backpedal / shuffle, franchise styles and the deal room, GM desk, free agent frenzy, substitutions,
ability goals, career changes, snow / mud / stadium details): see `docs/plan-2026-12-10*.md`, `git log` and CLAUDE.md. Online: the owner
ran `supabase/extras2.sql` and `supabase/leagues.sql`; online leagues with friends still want a first real two-computer test.
The last itch.io upload is the Dec 11 build (`npm run build:itch` → `release/gridiron27-itch.zip`; the owner uploads it by hand).

**The owner said NO to:** changing the field's green to match the old game ("it's just like that back then"), floating in-stadium
callouts like "4TH DOWN!", a soundtrack / menu music (not for now). The 15 phone photos (IMG_3679-3696) in Drive are for something
else: ignore them.

**Never write the reference game's name in the repo** (code, comments, docs, file names). Call the pictures `ref04.N`
(the 2003-era set) and `ref16.N` (the 2016-era set): the same numbers as the Drive file names. Done Dec 9: every old mention
was taken out and the renders in `docs/renders/` renamed.

## Reference material (Google Drive)
- Folder "Gridiron 27", id `1j1Gbb754L0aj0Xq4tu2x-nmQMPk8td7T`: menu / in-game screenshots, the 2003-era (`ref04.*`) and 2016-era (`ref16.*`)
  pictures (named after the reference game in Drive; same numbers),
  `IMG_3762.jpg` (the touchdown graphic). Videos the owner drops in chat land under `/root/.claude/uploads/...`; pull frames with
  `ffmpeg -i clip.mp4 -vf "fps=1,scale=320:-1,tile=6x4" -frames:v 1 sheet.jpg` and look at the sheet.
- Updates doc "Gridiron 27 Updates (Prompt)", id `18TqfctQHvZvmepzDUorN4qUkOHma3AQ4J8-d3vxGU90`: check for new items.
- Notes: `docs/model-plan.md` (player model history and rules), `docs/overnight-tasks.md` (the last task lists),
  `docs/research-2016-look.md`, `UPDATE_PLAN.md`. Renders and sheets: `docs/renders/`.

## Tools and testing tips (cloud container)
- **Dev server:** `npm run dev -- --port 5173` (run it in the background with a long timeout; it gets killed after ~2 h).
  Dev hooks on `window.__g27`: `startGame`, `session`, `renderer`, `hud`, `speed` (0 freezes, 0.1 = slow motion).
- **Playwright** is preinstalled: in a script, `createRequire(process.cwd() + '/package.json')('playwright')`, launch with
  `--use-gl=swiftshader --enable-unsafe-swiftshader`. The software renderer runs far slower than real time: slow the game down
  before photographing motion. The saved .blend defaults to EEVEE, which needs a GPU: set `scene.render.engine = 'CYCLES'`.
- **Picture tools** (`tools/shots/`): `pose-live.mjs` (one player in a pose, close, side / front / back), `huddle.mjs` (a human
  game's huddle behind the play-call screen; `BREAK=n` films the break too), `huddle-break.mjs`, `filmstrip.mjs` (slow replay frames
  around a catch / tackle), `arm-motion.mjs`, `feet.mjs`, `anim-metrics.mjs`.
- **Rebuilding the player model** needs Blender's Python package and the MakeHuman data (both gone when the container resets):
  ```bash
  python3 -m venv /tmp/bpyenv && /tmp/bpyenv/bin/pip install bpy==5.2.5 pillow fonttools brotli
  ```
  ```bash
  git clone --depth 1 --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman /home/user/makehumancommunity/makehuman && cd /home/user/makehumancommunity/makehuman && git sparse-checkout set makehuman/data
  ```
  Then `/tmp/bpyenv/bin/python tools/blender/build_player.py -- /home/user/makehumancommunity/makehuman/makehuman/data art/model`
  (~90 s with renders, `--no-render` to skip), `.../python tools/blender/export_game_body.py -- art/model --tris 20000`, then
  `node tools/lod-human-b.mjs`. Action renders: `tools/blender/render_action.py -- art/model [--away] [--only=...]`.
- **Commit footer:**
  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: <the session URL the harness gives you>
  ```
