# Notes: Menus, controls, settings, website and offline builds

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### Controls: mouse or controller (Dec 23)
`prefs.controls` is null (ask, `screens.controlChoice` before the menu), 'mouse' or 'pad' (Settings, "How you play"); rebinds live in
`prefs.mouseKeys` / `prefs.keys`. `applyControls(prefs)` in input/keyboard.js sets the live layout. Write hints as `.btn <button>` or run them through
`padText()`, and they show the right key by themselves. Mouse throw: `frame.aim` {x,z} plus ML / MR, `mouseTarget` / `mouseThrow` in sim/human.js (click =
lob, hold = bullet, right click = pump fake; the receiver is whoever's route gets him closest; full help inside 1 yd, none past 2.5). The aim goes online
in tenths of a yard. Film tools: set `controls` in `g27.settings` to skip the question.
Every tackle is contact (Dec 23, the owner: a QB went down with the diver 2 yd away): a dive counts inside `DIVE_REACH` 1.2 yd between their middles
(was 1.5-2.1), judged at its closest point; CPU dives start only if they can get there. Pass-rush shed rate 2 -> 2.7 to keep sacks at ~6.8%.
`SACKS` in tools/contact-scenes.js = hits on a standing QB; contact-film prints `gap` = the air between the drawn men as he goes down.
Tackle dive: `diveSpeed` (tackling.js) = his speed + 5, at most 1.12 of top speed: ~3.7 yd from a sprint, 4.9 on wet grass (was 4.2 / 6.2).

### Play Now: Custom Game / This Week's Games (UPDATE 6.0, `ui/weekGames.js`)
Quick Play → Play Now opens a two-tile chooser (`playNowChooser`): Custom Game = the team select; This Week's Games
(`weekGamesScreen`) = the league schedule (`localBook.schedule` from the league book's [SCHEDULE], else `public/local/schedule.csv`
via `scheduleFromRows`; none = a how-to message). `currentWeek(weeks)`: the first week whose last game date isn't past today;
no dates = the last week viewed (localStorage `g27.weekGames`). Matchup cards (both logos in team color, OVR, date / time); LB / RB
change the week, Y back to this week; A = team select with home / away and the game day (`gameDayOf`: Thursday / Monday / Sunday
night, Saturday, opener, Thanksgiving, Christmas) filled in.

### Menus (look and navigation)
UPDATE 3.1 design (the user's slides; the "UPDATE 3.1" blocks at the end of style.css override the older Monochrome theme):
Oswald (`@fontsource/oswald`, `--fo`) for display type (wordmark, titles, tabs, buttons), Saira Condensed for body text; dark
navy gradients, filled panels with no outlines, the focused item white; team colors come back on team-specific screens
(`el()` sets CSS custom properties with `setProperty`, so `style: { '--tc': … }` works).
- Load-in (`Screens.title(padName, LEAGUE.logo)`): black, `brandMark()` = GRIDIRON [league logo] 27, PRESS ANY BUTTON (any key / pad button).
- Home (`Screens.mainMenu`, the user's reference in black / white): a thin icon rail (wordmark on top, Quick Play / Franchise /
  Edit League icons, Settings at the bottom), the focused mode's crumbs, big title and one line, its sub-modes as big cards
  (Play Now / Practice / Skills Drills / Scenarios; Create / Load; Rosters / Teams & League / Playbook / Saves; Settings /
  Controls) on the darkened stadium, black hint bar. Items can pin a direction with `el.navTo = { left: el }` (nav.js).
- Play call: a see-through band (field + huddle visible), `TEAM / SELECT A PLAY` rail, pill help bar; the situation is in the scorebug.
- Scorebug: GRIDIRON [league logo] 27; scores take over the middle (`hud.bugTake`: TOUCHDOWN / FIELD GOAL in the team's color, 5 s).
- Hold RT: names under your skill players + slanted down & distance / play-clock badge (`Hud.artOverlay`, `hud.artOn`).
- Replays: `Hud.wipe(c1, c2)` chevron-stripe bumper with the GRIDIRON card in and out of every replay.
- Franchise: New Franchise / Season start with `teamPickScreen` (ui/teamPick.js: logo grid + team card with OVR/OFF/DEF, five best
  players, `leagueRanks`, franchise info, roster tiers) then the settings. Hub = tabs (LB/RB: Gameday, Weekly Hub, Manage Roster,
  Front Office, League; `this._tab`, `boxMenu(label)` maps the old boxes to tabs) + News Center ticker; Gameday (`gamedayPanel`):
  week strip, both teams big with OVR/OFF/DEF, kickoff time / venue / weather, Play / Sim / Preview / Advance / Sim to Playoffs.
  Standings = team-colored division columns with seeds; League Leaders opens on an overview (six categories, top three with photos).
  Draft: clock panel (with the next four teams), the focused prospect's header with a scouting report (the position's top four
  `OVERALL_WEIGHTS` ratings as letter grades, `letterOf` in ui/offseason.js; unscouted = shifted by the scouting error and marked ?),
  the board (# / GRADE / NEED fit from `needs()`), the wall of picks so far, a pick strip (THE PICKS), your roster needs.
- UPDATE 3.2 (the user's reference screenshots, black / white): Edit League and Rosters are tile hubs (`rx-tile`: title top-left,
  big line icon bottom-right; `rosterHub` in rosterEditor.js: Manage Players, Create Player, Order Depth Chart, Trade Players,
  Spreadsheets). Manage Players (`rosterScreen`, ti -1 = all teams) is one sortable table (LT team, RT position: a tap steps to the next, holding opens
  that list (`.rx-poslist`, `.lt` under the team chip); LB/RB still step teams; ◀▶ column,
  X sort; rating columns = SPD STR AGI ACC AWR + the position's `OVERALL_WEIGHTS` keys) under the focused player's header
  (`playerHero`: team-colored photo panel, first name thin / last name bold, bio, traits); A = Actions panel (Edit / Trade /
  Release). Player card (`playerCard`) = header + LB/RB tabs Player Info / Ratings (attribute tiles with bars) / Appearance.
  Free Agents (Dec 2026, the owner's ask: the hub's 6th tile) = the same table over the league's pool (`BOOK.freeAgents`: league.csv
  [FREE_AGENTS], plus anyone released in the editor outside a franchise: main.js `onRosters` `onRelease`); LB/RB picks the team to sign to,
  A = `faActions` (Sign to the <team> / Sign to Another Team… / Set Overall / Remove from Free Agents); signing = `addPlayer` (fresh id on a
  clash), saved with the league like the rest of the book.
  Depth chart (`depthChartScreen`, Dec 16 redo from the owner's reference): the focused player's `playerHero` (with DT: STARTER / 2ND
  STRING...) over one table SLOT | PLAYER | POS | OVR | AGE | that slot's rating columns (| ENERGY in games): the slot's order numbered,
  then eligible players not on it as "--" rows. A picks up / puts down (or adds a "--" man), X removes, Y reorders the slot best first,
  While held: only the depth order takes focus, stick / keys carry him, a pointer doesn't (`nav.pointer`); click / tap a row to drop there, drag with a
  mouse, X removes, B puts him back. Mouse hints and chips are clickable; with keys + mouse the whole chart is View (G) since Esc is back.
 
  LT/RT = slot (a tap steps, holding opens the slot list like Manage Players), LB/RB = team (`opts.teams`: League only, never the franchise), Menu = whole-chart panel (Rebuild Best First, Play the
  Backups, Worst First, Starters Back In). Old `.dx-*` CSS stays for the cut-down screen.
  Class prefixes rx- / rt- / rh- / pcd- / dx- (pc2- belongs to the play-call screen).
- UPDATE 3.3: settings-style screens (`setup-screen` / `gs-screen`: Practice, Settings, New Franchise...) get a right-hand
  description panel (`Screens.frame` → `nav.onFocus`, text from `OPTION_HELP` by row label or `el.dataset.desc`); list menus
  (`menu-screen`: Saves, My Plays, Spreadsheets) render as tile grids with spatial nav (nav.js detects `.menu-screen .menu-list`);
  every `stats-screen` table and non-hub `hub-screen` page shares the monochrome table look. Shared helpers in rosterEditor.js:
  `playerTable` (header card + table + hint bar), `actionsPanel`, `numberPicker` (new signings pick a jersey number unless
  `prefs.autoNumbers`). Practice squad (`practiceSquadScreen`) and cut-downs (`cutDownScreen` in franchiseMore.js) use them.
- Quick Play Team Select, pause, post-game etc. keep their layouts with the new type / panels. Team Select (UPDATE 5.7): holding ▲▼
  keeps scrolling teams (`dirOf` repeat: 380 ms, then every 110 ms); the same team may take both sides: main.js `mirrorTeam` gives
  the away side a copy with its own player ids (+1e6) and depth chart, in whatever set was picked.
Tiles use `Nav.set(items, { spatial: true })`: the stick moves to the nearest item in that direction by on-screen
rectangles (any layout). Original line-art icons (`ICONS` in screens.js). The design is our own; don't copy other games'
menus or trade dress.

### Controls screen (UPDATE 5.4)
`Screens.controls({ onBack }, tab)`: every control by situation (LB/RB tabs: offense at the line, passing, ball in the air,
ball carrier, defense at the line, defense live, kicking & returns, game & menus), one row per control with the pad input and
the keyboard key(s) read from the live key map (`keysFor`), so Button Mapping changes show up; CSS `.ct-*`. The hexagon
under the controlled player follows where the body is drawn (`PlayerRenderer.drawnAt`, a tackler wrapped onto the pile is
drawn off his sim spot). Its look (the user's reference): a thin solid teal hexagon inside a broken bright-green one with a dark
edge, points to the sides (canvas texture, `hexTex` in the PlayerRenderer constructor; player 2 orange).

### Settings
Easier to read (Dec 24): Text size, High contrast (`ui/readable.js` rewrites the style sheet's own rules: small type x1.2, faded text solid) and Camera shake (`rig.shakeK`).
Settings (prefs in localStorage `g27.settings`, `DEFAULT_PREFS` in `ui/screens.js`): Camera distance (`camZoom` 0.8-1.3, multiplies the package zoom), camera (standard / wide /
tight / high — `CameraRig.zoom` and the `sky` mode), name tags, post-play stat card, auto replay of big plays
(touchdowns, interceptions, big hits, onside recoveries; not in practice).

Gameplay sliders (Settings → Gameplay sliders, `prefs.sliders`, `SLIDER_KEYS`/`defaultSliders()` in `ui/screens.js`):
`{ user: {...}, cpu: {...}, penalties, fatigue }`, 0–100 with 50 = default. The session hands each `PlaySim` per-team
sets (`slidersFor(team)`: user set for human teams); `sim.sl(team, key)` maps a slider to -1..1. Effects: QB accuracy
(throw scatter), pass/run blocking and pass rush/run defense (block shed rate), WR catching, interceptions, pass
coverage (reaction delay), tackling, fumbles, FG/punt/kickoff power and accuracy; penalties scale the foul rate,
fatigue scales energy costs.

### Guided tour (Dec 25, `ui/tour.js`)
After "How are you playing?" the home menu offers a tour once (`prefs.toured`), skippable; Settings → Take the tour replays it. It is a dialog (menu gets no input), one stop
per rail entry (`STOPS`), spotlight on `.mm2-body` (gold line, his pick), last stop on the How to Play screen. A new home-menu mode needs a stop. The music choice step goes before the tour.

### Phones and short screens (Dec 25)
A touch phone lays out 1400 px wide (`index.html`, `window.g27Phone`): large text, renderer pixel ratio 1, graphics Low by default, exposure up 35%
(renderer.js EXPOSURE_K). The viewport keeps `viewport-fit=cover`; `#hud`, `#touch` and menus are inset by `env(safe-area-inset-*)`.
Touch screens (`input/touch.js`, `TOUCH` = coarse pointer): on-screen stick, SPRINT and pause only (the owner, Dec 26) while a game
is up and no pad is connected. Throwing (Dec 26): a big numbered button per receiver
along the bottom, 1..5 from the offense's left as they line up, the same number and color over his head (`receiverNums` in main.js,
`REC_COLORS`): tap = lob, hold = bullet, arc and landing spot while the ball flies, the stick ignored around the throw, field taps
ignored. Phone throws skip the 0.2 s double-tap wait (`noPump`, no pump fake there). Those throws carry help (`cfg.throwHelp`, offline only; numbers in `HELP`, sim/passing.js). Settings → Throwing = Drag to
aim brings back the finger on the field (lift throws, LOB / BULLET picks the ball). Otherwise a tap is A (on defense it
carries the spot: tap a man to switch, the runner to tackle) and a swipe is the right stick; a `b.btn` letter in a hint or panel row
can be tapped. No keyboard/pad choice on first run. Menus: one `#back-btn` (a B press) top right; controller hint bars are rewritten into
tap buttons (`TouchPad.footers`); Team Select has its own touch buttons; no quick-start card. Phones have no recorded music at all (music.js, no mp3 fetched). The title
also starts on `touchend`, not only on click (home screen app, iOS). Offline on touch, a snap tap during the line-up is kept (`queueSnap`), the first four snaps say "Tap SNAP", and
on defense one button (virtual `GO`, sim/human.js) says HIT, PICK (ball in the air) or RUSH (blocked): it takes
the man best placed and sends him (`chaseT`); PICK tapped in the last 0.5 s of the throw goes for the interception, tapped earlier it knocks the ball down; RUSH is one try a block; the button turns gold when a tap is worth most (main.js tapNow). Players switch by themselves on a throw / catch /
handoff (virtual `AUTO`, held on defense), never while the stick steers one; such a man keeps his CPU job until the stick is touched (`sim._auto`). SWITCH = B. No controller or
stick words on touch (hud.js `chips`). With the ball, move buttons (hurdle, truck, stiff arm, spin, dive/slide) sit
beside SPRINT. Lessons show a thumb hint (`touch.hint`) and Exit / Skip. Settings → Left handed (`body.lefty`, CSS only) swaps
stick and buttons. Held upright, `#turn` covers everything and a game pauses. The viewport widens past 1400 when browser bars leave
a short screen (keeps 650 px). Phones also: title paints before the first 3D frame, ragdoll engine loads at the first play, crowd 35%, 14 sideline reserves. Home screen
icon 27-on-football: `site/` + manifest (tab icon stays plain 27); iOS keeps that app's saves apart from Safari's.
CDP test touches (Playwright) are in layout px, not screen px.
From the whistle to the play screen a phone shows NO HUDDLE / SPIKE / TIMEOUT (`quickCalls`); the play screen's hint bar has
no huddle, spike and timeout too. During celebrations and cut scenes (`onShow`) only pause stays; a tap still skips.
On touch: tab names tap (nav.js), LB/LT chips draw as arrows (CSS), franchise team pick shows first and takes a PICK button, rows are
at least 58 layout px, and This Week's Games is offered only when there is a schedule.
If the WebGL context is lost (iPhone: memory, coming back to the app) the canvas freezes under a live HUD: `render/pictureWatch.js`
+ `reloadForPicture` (main.js) hold the game, reload and resume (quick and franchise games from the last play call, via `resumeGame`; practice and drills start over) or ask for a tap. Do not remove.
Menus must fit ~650 px of height (the `max-height: 700px` block at the end of style.css). Tap / click passes the title; the B hint is clickable.

### Website (GitHub Pages)
`npm run build:web` (vite mode `web`: relative base, no `public/` copied, `dist-web/`) builds the public site;
`.github/workflows/pages.yml` runs it on every push to main and deploys to `https://<owner>.github.io/gridiron27/` (one-time:
repo Settings → Pages → Source "GitHub Actions"). Built from the repo only, so git-ignored personal files never ship; the
local-league reads (`localLeague.js`, franchise free agents / schedule CSVs) are skipped in that mode (`NO_LOCAL`). First
game in a browser: a small quick-start card (`Hud.quickstart`, localStorage `g27.seenHelp`) for the first three snaps.

`npm run build:itch` (tools/itch.mjs) = the same web build zipped for itch.io (index.html at the root, checks itch's 1000-file /
500 MB limits) → `release/gridiron27-itch.zip`; upload as Kind of project: HTML, "played in the browser".

### Offline single file
`npm run build:offline` (vite mode `offline`, `vite-plugin-singlefile`, then `tools/offline.mjs` renames it) inlines all JS,
CSS, fonts and assets into `dist-offline/Gridiron27.html` (git-ignored, ~6.3 MB: it had grown to 11.9 MB; vite.config.js
`halfEnvMaps` swaps in half-size stadium light maps (`src/assets/env/*_512.hdr`, made by `python3 tools/halfhdr.py src/assets/env/*_1k.hdr`)
and drops @fontsource's .woff fallbacks, so each font is inlined once as woff2). It never copies `public/` and skips the
`public/local/` spreadsheet fetches on `file:` (`localLeague.js`): a file opened from disk is its own browser origin, so
bring a league over with League → Saves & Files → export / import `.g27.json`.

## Controller or keyboard (Dec 25, owner's rule)
Any pad button or a real stick push connects the pad and switches `prefs.controls` to 'pad' (`input.onPad`). Only the K key switches back (Dec 25, owner's ask); otherwise it's the pause menu's "Switch to Keyboard" row or Settings -> How you play. A pad that disconnects mid-game pauses.
Leaving Settings with B saves too (Dec 25: B used to drop the change and the owner read it as broken).
- Dec 26, uniforms (owner: let people wear what they pick): Team Select no longer skips or swaps clashing sets; the preview and Game Settings warn. `cpuUniform` (data/uniforms.js) changes only a set no person picked.

**Phone, before the play (Dec 26):** SNAP (KICK for kicks) sits where SPRINT will be and a field tap never snaps. SNAP is a tap only (a held A would
throw). AUDIBLE beside it opens the pad's audible menu. Tapping a receiver opens six route buttons (`session.hotTap` / `hotPick`, hud `PHONE_ROUTES`); not online
or in drills. The stick is hidden until the snap (not for kicks) so wide receivers can be tapped.
Cut on purpose on a phone (bring back if asked): HURDLE and TRUCK buttons, catch-type choice (`sim.cfg.phone` picks: a defender within 1.5 yd aggressive,
open by 3 yd run after catch, else possession), catch timing, the over-the-runner move prompt, defense ball-in-air hints, punt styles and return calls.
Phone play call: no Flip / Pressure buttons; the Easy cards have big words. Phone pause: only the rows that work now, two columns.

## First visit (Dec 27, 2026)
No save and no tour seen: `startFirst` (main.js) goes from the title straight into one drive of a 2-minute-quarter game (Rookie, `prefs.simplePlays`). In that game (`settings.noDelay`) the CPU snaps after 3.5 s instead of 5 to 7.5, halftime is one screen (no jog, no board), and the after-drive question says how the drive ended. It also hides PRE-PLAY, NO HUDDLE / SPIKE / TIMEOUT and the zone names, and shortens the defense line (`body.newbie`).
No lessons first since Jan 2 (half of new players left inside lesson 1); they stay in How to Play. The drive says how to snap, throw and run, and that first game has no penalties (no flag, no accept / decline) and no automatic replay in the first drive.
After your first possession it asks once whether to play on; then "Was that fun? why" (to the `feedback` table) and one tap
into a franchise with that team (`franchiseUI.quickFranchise`).  The old two-card first screen is gone.

Phone defense audible (Dec 27): settings.bets (phones, not online) makes AUDIBLE on defense offer three bets, Blitz / Tight / Deep (audibles.js `defenseBets`).

- 2026-12-27: small computer windows (under 800 px tall): pause rows shrink to fit and the quarterback panel zooms to 0.72 (style.css). Phones have their own rules.

**Taps (Dec 27):** on a phone a new screen ignores taps for 350 ms (`Screens.frame`), so a double tap does not press what it just opened. In a
"◀ value ▶" row only the left half of the value steps back; a tap on the name steps on or opens it. BACK on Gameplay Sliders saves.

First game keys (Jan 1, "to many keys"): the quick-start card is Move, Sprint, Snap, Throw; no move prompts over the ball carrier in the
first-visit lessons or while that card is up; Easy play calling on a computer shows only "call play". Everything still works and is on H.
- 2027-01-02: Turn-your-phone cover has a 'Turn it for me' button where the browser can do it (Android: full screen, then orientation lock). Checked in phone emulation, not on a real phone. play_visits can not yet say menu vs turn screen (one row since the tags).
