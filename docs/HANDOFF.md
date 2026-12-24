# Handoff: Gridiron 27 (written Dec 24 2026)

For a new Claude Code chat. Read this first, then the top 250 lines of `CLAUDE.md` (the rules and the newest systems), then the end of the Log in
`docs/plan-2026-12-11-overnight.md`. `CLAUDE.md` is long: search it for the system you touch instead of reading it all.

## 1. What this is
A 3D American football game that runs in the browser (Three.js + Vite, plain JavaScript). It has quick games, practice, drills, franchise,
career, online games and leagues, and ~8,600 offense plays + 1,438 defense plays. The owner is not a programmer: he plays it and tells you what is wrong.

## 2. How to work with the owner
- Talk like a caveman: short blunt sentences, small words, at most three bullets, until he says stop. (Skill `caveman:caveman` if it is there.)
- Keep usage low: few pictures, short outputs, at most one helper agent and only if he says so.
- Do the work without asking. Send a screenshot of every visual change. Say what you did not check. Terminal commands for him: each in its own `bash` block.
- He gives feedback while he plays. His words are often right about the symptom and not about the cause: reproduce it first, in the real situation he was in
  (rolling out, replay scrubbed, practice mode), then fix the cause.
- **Do not build or send the itch zip unless he asks.** He updates with `git pull`, then `npm run dev`.

## 3. Hard rules
- No real league, team or player names, logos or art, and nothing from other games. Never write another football game's name in the repo (code, comments, docs, commits).
- His real logos, rosters and photos live only in `public/local/` (ignored by git). Never commit them, nor his play pictures or handoff zips. The repo is public.
- Outside assets only if public domain / CC0 / CC BY, listed in `src/assets/CREDITS.md`. Animations are our own.
- `src/core sim ai game data` is pure logic: no DOM, no Three.js, no `Math.random()`. Both computers in an online game must get the same result.
- Never touch the helmet or the green of the field. The camera zooms, cuts, never swings. Confirm boxes start on No.
- He said no to: floating words in the middle of the screen, music, commentary, quarter-end banners.
- Never put his name, email or project in a request to an outside service. No AI model names in commits, code or docs.

## 4. Git
Full permission to commit, push and merge to `main` when the checks pass. Work on the branch your session gives you, then push it to `main` too:
`git push origin HEAD:main`. Never force-push, never push half-done work, no pull request unless he asks. After each batch: one line in the Log, and `CLAUDE.md` when a system changed.

## 5. Checks before a push
```bash
npm install
```
```bash
bash tools/gates.sh
```
Runs vitest in 3 parts, the random-input games, the bots and the browser smoke test (~10 min; in a cloud session run it in the background and in a second
`git worktree`, so you can keep editing). After gameplay changes also:
```bash
npm run sim -- --plays 2000 --seed 3
```
Good numbers: 60-65% completions, 2-3% interceptions, 6-8% sacks, ~4.4 yards a carry; full games ~27 points and ~355 yards a team.
- `node tools/throwcheck.mjs`: does the ball come down where the man is, standing, rolling out, drifting. Run it after touching passing, routes or QB control.
- `node tools/playaudit.mjs`: every play's yards. `node tools/fgblock.js`, `tools/tacklemix.mjs`, `tools/contactlab.mjs`, `tools/pockettime.mjs`: see CLAUDE.md.
- Pictures: `tools/shots/` (`live-film.mjs --play '<regex>'`, `pose-live.mjs`, `fall-check.mjs`, `anim-qa.mjs`). They need the dev server.
- The cloud browser draws ~1 frame a second. For tests of flow (not looks) turn drawing off: `__g27.renderer.draw = () => {}`. `window.__g27` holds everything (session, renderer, screens, startGame...).

## 6. Done Dec 24, last batches
- Throws: rolling out, the ball went along the receiver's dead route (4.6 yds off, now ~0.2). Buttons now match the play's letters (Y man = Y, X man = X).
- Everybody comes into the huddle, then the play screen opens, then pick, clap, break (A skips the wait).
- Replay: men no longer stay lying down when you pause or wind back.
- Depth chart: a man can be moved up to the first spot.
- Field goals: aiming higher adds no range; the needle is slow on short kicks and tops out at 0.79 s from 60 yards. That is his limit: never faster.
- Skills Drills: LB / RB your team, LT / RT the opponent.
- Before that, the same day: necks, celebrations, tackles that touch, sharp routes, tighter coverage, bad throws punished, switch stick, whole-playbook audit.

## 7. Open
- **Ask him first how these feel now**: throwing on the run, the huddle wait (up to 5.5 s), the kick needle. All were only checked by machine.
- The left stick held while throwing leads the ball up to 3 yards that way (on purpose). If throws still feel off, look there first (`throwTo` in `src/sim/human.js`).
- The huddle wait is not in online games.
- Curl Combo still gets sacked ~20% of the time against a blitz. Not every play was looked at by eye.
- Contested falls: bodies still overlap a little when men get up out of a pile (CLAUDE.md, "Men on the turf").
- His older list: `docs/todo.md`. Contact work: `docs/plan-2026-12-23-contact.md`. The look to aim for: `docs/research-2016-look.md`.
- He has to run `supabase/security.sql` once in the Supabase dashboard (password recovery, safer league scores). Until then the game uses the old way.

## 8. Where things are
| What | Where |
|---|---|
| One play: snap to whistle | `src/sim/play.js` (`iconMap` = receiver buttons) |
| Throws, catches | `src/sim/passing.js` (`predictPos`, `release`) |
| Human controls | `src/sim/human.js`, `src/input/` |
| Tackles, blocks | `src/sim/contact.js`, `tackling.js`, `blocking.js` |
| Kicks | `src/sim/kicking.js` (`fgMeterSpeed`) |
| Routes, coverage, CPU QB, play calls | `src/ai/offense.js`, `defense.js`, `qb.js`, `playcaller.js` |
| Game flow, clock, rules | `src/game/session.js`, `match.js` |
| Huddles, celebrations, officials | `src/render/presentation.js`, `celebrations.js` |
| Bodies and poses, falls | `src/render/players.js`, `poseCues.js`, `ragdoll.js` |
| Menus, HUD | `src/ui/` |
| Everything wired together | `src/main.js` |
