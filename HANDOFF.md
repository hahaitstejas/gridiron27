# Gridiron 27: handoff for a new Claude Code session (Dec 9 2026)

Start the new chat with: **"Read HANDOFF.md and CLAUDE.md in the repo first, then start on the next steps."**
CLAUDE.md is the full developer guide (every system, file and tool); this file is the short version plus where we are.

## Who and how
- The owner is GitHub user `hahaitstejas`; repo `hahaitstejas/gridiron27` (public). The owner gave full permission to work on a
  branch and merge to `main` as you go (test → commit → push branch → `git push origin <branch>:main`).
- **Talk simply.** Short, plain words. Give every terminal command the owner should run as its own `bash` block.
- **Work style:** keep going through the list without asking at every step; ask only when something is really the owner's call.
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
- **Before each commit:** `npx vitest run` (200 tests now) and, for anything visual, `node tools/smoke.mjs http://localhost:5173/ <dir>`
  (fails on console errors). Gameplay changes also need `npm run sim -- --plays 2000` and `npm run bot` (targets in CLAUDE.md).
- **Never touch the helmet** ("the helmet is good, stop touching it"). Confirm dialogs always start on No.
- Update CLAUDE.md when you add or change a system.

## Dec 10 2026 run (docs/plan-2026-12-10.md, all done and on main)
Replays keep the ball's flight; shared draft classes (Community Files, My Draft Classes, New Franchise option; the owner runs
`supabase/extras3.sql` once for uploads); black-flash fix (bad-pixel scrub before bloom + NaN pose guard: ask the owner whether
Quick Play still flashes on their Mac); thrown penalty flags; HB screens (linemen release and wall); rally towels; breath vapor in
snow; thicker arms; leather ball; sharper shadows; pylon replay angle; QB cadence gestures; new franchises reset depth charts best
first; the player card's Overall tile scales every rating. Regression after it: sim 2000 plays and 8 full games clean, bot and fuzz
clean, all three builds OK.

## Dec 10 2026 run, part 2 (docs/plan-2026-12-10b.md, all done and on main)
Turf spray (grass / rubber pellets / snow / water off hard cuts and tackle landings); a kickoff tee that stays on the turf; camera
flashes in the stands at night; depth chart Menu = Rebuild Best First; Team overall row in the team editor (`setTeamOverall`);
sideline heaters steaming in snow. Owner requests in between: Community Files got a Type column and type tabs (All / Rosters /
Playbooks / Draft Classes / Team Looks / My Uploads), draft classes now share even without `supabase/extras3.sql` (stored as kind
'league' with a draft- file name, read back as draft classes; running extras3.sql is still nice but no longer needed); necks are
wider and fill the gap under the helmet. Regression: sim 2000 plays clean, smoke clean, all three builds OK.

## Dec 10 2026 run, part 3 (docs/plan-2026-12-10c.md, all done and on main)
Community Files share descriptions start with what's inside; water tables with team-color cups; grass / mud stains on knees, thighs,
hips and jerseys (body shader, by game time / weather / position); Manage Players → Actions: Set Overall and Shift Every <POS>;
stiff-arm locks onto the tackler's shoulder pad. Regression: sim 2000 clean, fuzz clean, smoke clean, all three builds OK.

## Dec 10 2026 run, part 4 (the owner's new screenshots + franchise styles)
Score banner at quarter ends / CPU halftime; Basic / Advanced franchise styles (chooser before the team pick); advanced franchises get
personas, persona-driven morale with extension demands, and the deal room for re-signing and extensions (base, signing bonus, years,
patience, interest). Features in the screenshots that the game doesn't have were listed for the owner to decide (see the chat).

## Dec 11 2026 run (the owner's feature list, docs/plan-2026-12-10e.md + plan-2026-12-10d.md, all on main)
Substitutions at the line (D-pad ▼); ability goals (stars' traits switch on when they meet a game goal; Settings → Ability goals); the
deal room got no-trade clauses, incentives and dealbreakers; a 48-hour free agent frenzy on a clock; Delegate to the GM (the Gameday
FRONT OFFICE DESK + GM Delegation). Owner requests in between: a career backup QB no longer calls plays; in a career the game sims
ahead (~2 s) to your next snap or the final whistle; every END OF / HALFTIME banner removed; in a career the club runs itself (no roster,
depth, contract, trade or FA screens) and can trade or release you. Plus: reserves sit on the benches; measurements on very close
spots (chains out, referee signals). Not checked in a browser end to end: a career trade / release (unit tests only).

## Where we are (all merged to main, last commit `5e36b7c`)
1. **New player model is the game's default body** (Dec 3). Built in Blender by script (`tools/blender/build_player.py` →
   `art/model/`), exported to the game's body format by `tools/blender/export_game_body.py` → `src/assets/human_b.json`, sideline
   copy by `node tools/lod-human-b.mjs`. `?model=a` in the URL = the old body. Same frame cost as the old body (~2.9M triangles).
   Fixed since: thin legs (old shader trim off for it), legs slanted back (all limb bones straightened), studs at ground level,
   flat number / name patches on the back (they were bent around the curved back).
2. **Arm animation** (the owner: "hands don't move except the QB"): live-play ready stance with working hands, pass-set punches,
   hand fighting in blocks, backpedal / shuffle arm pumps, hands fidget before the snap. Measured with `tools/shots/arm-motion.mjs`.
3. **Cleats on the turf:** a ground-contact pass (`groundFeet` in render/players.js) keeps every upright pose's soles on the grass;
   `tools/shots/feet.mjs` measures it (0% of frames under the turf now).
4. **Between-play cut-scenes:** a TV huddle (QB / defensive signal caller out front, two rows), a real huddle break (clap, players run
   out at real speeds, set; the line-up window is now 2.0 s), linemen wait hands-on-knees and go down together, help-ups from a bent
   base, the kneel-down on the turf, a believable TD leap, teammates celebrate each in their own way.
5. **Online:** the owner ran `supabase/extras2.sql` and `supabase/leagues.sql` and deleted the test accounts (verified Dec 9:
   leagues tables, `league_role`, the `leagues` bucket all exist; only the owner's account is left). Online leagues with friends
   (UPDATE 7.0) are ready for a first real two-computer test.
6. **Captains ("C" badge):** stays as it is: the roster CSV `captain` column (Y / N), and a team that marks nobody gets the default
   three (QB, best defender, best other offensive player). The owner is fine with that.

## Next steps (the owner approved this list, in this order)
1. **New touchdown graphic** from the owner's reference `IMG_3762.jpg` (Drive reference folder): one bottom-third for every
   touchdown (either team; also PICK SIX / SAFETY) replacing both current ones (`hud.tdTitle` and `hud.tdBand` in src/ui/hud.js):
   the scorer's photo (or drawn portrait) cut out over angled team-color panels on the left, a dark name tag with animated chevrons,
   a huge chrome / grooved "TOUCHDOWN" with a dark outline and a light sweep across the bottom; slide in, hold ~3 s, wipe out; stat
   strips / notes hide while it's up. Check it against every scorebug layout (standard + prime-time box / slim / shield), with and
   without the league ticker, at 1280x720 and 1920x1080, then send screenshots.
   Then the touchdown sequence from the owner's 2004-era game clips: ribbon board flashes TOUCHDOWN → scorer close-up (exists) →
   **a new cut-away shot of fans celebrating in the stands** in front of the video board → the play call.
2. **Patches back on the new body:** chest, sleeve and collar patches and the captain C badge vanished when the new body became the
   default. Add them to `export_game_body.py` as flat decal patches (kinds 3..7, the same way as the number / name patches, see
   `decal_patch` there and `tools/buildhuman.mjs` for the old body's layout).
3. **Cut-scenes:** referees jog in and spot the ball (chain crew follows); teammates mob the scorer in the end zone; after a tackle
   or sack players stay down a moment and get up at different times (the 2004-era sack clip).
4. **Breakaway camera + speed check:** a lower chase camera from the sideline on long runs; check that fast players clearly pull away
   (the Vick clip: speed gaps are huge there). Measure on long runs before changing anything.
5. **More motion capture:** backpedal, shuffle, cuts, catches on the run (CMU library via `tools/mocap.mjs`; today only straight
   running uses mocap).
6. **Performance check on the owner's Mac** (60 fps target) after all of this.

**Progress (Dec 10 2026, all merged to main):**
- 1 done: `hud.tdGraphic` (every layout / ticker / size checked: `tools/shots/td-graphic.mjs`), the crowd cut-away
  (`renderer.crowdShot`, `tools/shots/td-sequence.mjs`).
- 2 done: chest / sleeve / collar patches and the captain C on the new body (`PATCHES=1 node tools/shots/pose-live.mjs ...`).
- 3 done: the nearest official takes the ball from the carrier, jogs it to the spot and sets it down; a 3-man chain crew walks with
  the gear (the back pole now marks where the series started); staggered get-ups; four teammates mob the scorer
  (`tools/shots/between-plays.mjs`). Only shows in games with a human (CPU-only games wait 0.7 s between plays).
- 4 done: breakaway camera (`tools/shots/breakaway-cam.mjs`). Speed check (`node tools/breakaway.mjs`): ratings already separate
  players about right (a chaser 5+ SPD faster closes ~1 yd/s, a runner 20+ faster pulls away ~1.5 yd/s), so speeds are unchanged.
- 5 tried, nothing shipped: CMU has no football backpedal / shuffle / cut clips (its backward and sideways walks barely move the
  arms; details in `tools/mocap.mjs`). The 100STYLE set (CC BY 4.0, crouched walks / runs backwards and sideways) would fit, but
  zenodo.org is blocked in the cloud container: allow that host for a session (or download it on the Mac) to try it.
  `tools/shots/move-film.mjs` films one player moving in any animation, for judging this.
- 5 follow-up: with zenodo.org allowed (gridiron27 environment), the backpedal / shuffle now layer 100STYLE motion (Neutral backward /
  sideways runs, `node tools/mocap.mjs --add100 ...`). Subtle: every 100STYLE backward / sideways style keeps the arms nearly still.
- 6 done by the owner: 60 fps on the Mac. The small black flash between plays is fixed (a resolution change cleared the canvas after
  the frame was drawn; the 30 fps menus counted as slow frames).
- After the list: elbow pads; players shade each other up close (`occluders`). Still needs the owner: FreeMoCap recordings (throws,
  catches, jukes, tackles) and Sketchfab gear downloads (cleats, gloves, pads; CC BY / CC0).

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
