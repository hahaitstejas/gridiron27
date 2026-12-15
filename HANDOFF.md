# Gridiron 27: handoff for a new Claude Code session (Dec 15 2026)

Start the new chat with: **"Read HANDOFF.md, CLAUDE.md and docs/plan-2027-01-01-next100u.md in the repo first, then keep working through the plan."**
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
  `git push -q origin HEAD:<your branch> && git push -q origin HEAD:main`.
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
- **Before each commit:** `npx vitest run` (250 tests now) and, for anything visual, `node tools/smoke.mjs http://localhost:5173/ <dir>`
  (fails on console errors). Gameplay changes also need `npm run sim -- --plays 2000` and `npm run bot` (targets in CLAUDE.md).
- **Never touch the helmet** ("the helmet is good, stop touching it"). Confirm dialogs always start on No.
- Update CLAUDE.md when you add or change a system.

## Where we are (Dec 15 2026, on main; branch `claude/zen-euler-02rb0r`)
~430 commits from Dec 11 to Dec 15. Summary in `docs/progress-2026-12-11-to-15.md`. Every batch is logged in the plan files
`docs/plan-2026-12-1*.md` / `docs/plan-2026-12-2*.md` / `docs/plan-2026-12-3*.md` (lists 2-21, each ~100 rows) and
`docs/plan-2027-01-01-next100u.md` (list 22: gaps from the owner's running clips). Push with
`git push -q origin HEAD:claude/zen-euler-02rb0r && git push -q origin HEAD:main`.

### Agent work
All agent worktrees were reviewed, gated and merged or dropped on Dec 15 (none left). Clips 7.23-7.35 PM were reviewed (frames in
the scratchpad are gone with the container): list 22 rows UA11-UA15 came from them.

### Latest numbers (Dec 15, after the last merges)
vitest 259 pass; `npm run games -- --games 16 --quarter 15 --seed 1` 26.2 pts / 372 yds (seed 7, 24 games: 25.8 / 371);
sim cmp ~61%, sacks ~6%; anim-qa (NODRAW, 90 s): foot slide 7.6 per 1000 (was ~45), clipping 0.0, pose pops 2.3 per 1000 (worst:
run > block hands on kick-return blockers; 2.0 after the block ease-in), ball-to-hand p95 0.35; fgblock CPU ~3%, human edge with a
dive ~4-5%; clockbot leader timeouts before the half 39 -> 18; bot: smartTap 7.4 yds, holdBall sacked at 4.1 s, scramble 2.7.

### Checks added Dec 15
`node tools/shots/online-tabs.mjs [secs]` (online game between two tabs, mock backend, reports desync), `tools/shots/light-times.mjs`
(day / dusk / night from the game camera), `pose-live.mjs` view `belt` and `HIDE=<parts>`, `ONLY=<regex> npm run bot`,
`BOTHFLIP=1 | OFFFLIP=1 | DEFFLIP=1 npm run sim`, `tools/shots/live-play.mjs <out> [nth]` (a CPU game at the line and
0.8 / 1.8 / 2.8 s after the nth scrimmage snap).
Late Dec 15: pass-rush shed x2.15 (sacks had fallen to ~1.7 a team a game; sim now 6-7%), blockers square up to their man over the
first ~0.2 s of a block instead of snapping (players.js).

### Owner requests still open (Dec 15)
1. Watch every uploaded clip (`/root/.claude/uploads/<session>/*.mov`, `/mnt/user-data/uploads/*/*.mov`; frames with
   `ffmpeg -i clip.mov -vf "fps=4,scale=830:-1" out_%03d.png`, grids with `tile=2x3`) and close the gameplay gap: list 22 is the start.
2. Owner priorities (his list): catching / possession seen at 1x, every tackle variation at 1x, foot sliding / clipping, hands / faces /
   clothes, AI situational tests, stadium lighting, performance on the real MacBook Air (~60 fps), a real two-computer online test.
3. render/players.js is very large: the situational pose cues now live in `render/poseCues.js` (players.js 5,448 -> ~4,340 lines);
   put new pose work there or in another module like it.
4. The owner said NO to: floating text callouts mid-screen (PASS BROKEN UP etc.: off for good), music / commentary, quarter-end banners,
   field green changes.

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
