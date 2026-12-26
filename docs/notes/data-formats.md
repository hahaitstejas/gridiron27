# Notes: Ratings, formations, plays, roster and league spreadsheets

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

## Data formats

### Ratings
0–99. Keys (CSV short code): speed SPD, acceleration ACC, agility AGI, strength STR, awareness AWR,
catching CTH, carrying CAR, breakTackle BTK, throwPower THP, throwAccuracy THA, runBlock RBK, passBlock PBK,
passRush PRS, blockShed BSH, tackling TAK, hitPower POW, coverage COV, routeRunning RTE, kickPower KPW,
kickAccuracy KAC. Overall is derived per position (`data/positions.js: overall()`): the weighted average of that
position's key ratings, plus an optional per-player offset `ovrAdj` set from an `OVR` column in roster.csv. Overall
is for display and depth-chart ordering only: gameplay reads the individual ratings.

### Formations (`src/data/playbooks/formations.json`)
```json
"gun_trips_te": { "name": "Gun Trips TE", "family": "Shotgun",
  "players": [ { "s": "QB", "p": "QB", "d": 0, "at": [-5, 0] }, ... 11 total ] }
```
`s` = slot id used by plays (QB, RB, FB, LT, LG, C, RG, RT, X, Z, Y, H…; defense LE, LDT, RDT, RE, LOLB,
MLB, ROLB, LCB, RCB, NB, FS, SS), `p` = depth-chart slot, `d` = depth index, `at` = [downfield, lateral]
from the ball. Defense `align: "L1" | "R1" | "slot"` lines a DB up over a receiver.

### Offensive plays (`offense.json`)
```json
{ "id": "gun_trips_slants", "name": "Slants", "formation": "gun_trips_te", "type": "pass",
  "concept": "Slants", "dropback": 3,
  "routes": { "X": "slant", "Z": "slant", "H": "slant", "Y": "flat", "RB": "block" },
  "read": ["H", "Z", "X", "Y"] }
```
Routes come from `src/data/routes.js` (`go, fade, seam, slant, quick_out, out, deep_out, in, dig, drag,
shallow, cross, curl, hitch, stick, comeback, post, skinny_post, corner, flat, arrow, swing, wheel, angle,
sit, whip, zig, out_up, screen, rb_screen`); suffix `_l`/`_r` forces a side. Non-routes: `block`, `stalk`.
Pass plays may add `"pa": true` (play action: the QB fakes to the back, which then blocks; linebackers and
safeties bite) and `"boot": 1 | -1` (QB rolls out to that side). Run plays add `"run": { "carrier": "RB", "aim": [1, 1.5], "mesh": [-4.2, 0.6], "scheme": "zone"|"gap",
"side": 1|-1, "pull": ["RG"] }`. `mirrorOffPlay()` flips any play.

### Special teams (`special.json`)
Same shape as the other playbooks, with `formations.offense/defense` and `offense`/`defense` play lists.
Offense: `st_kickoff`, `st_squib`, `st_onside`, `st_punt`, `st_fg` (also the PAT), `st_kneel`, `st_spike`;
defense: `st_kick_return`, `st_punt_return`, `st_fg_block`. Plays carry `"type": "kickoff" | "punt" | "fg" |
"kneel" | "spike"`; the session picks the matching defense automatically.

### Defensive plays (`defense.json`)
```json
{ "id": "43_cover3", "name": "Cover 3", "formation": "43_base", "coverage": "zone",
  "assign": { "LE": "rush", "MLB": "zone:hook_middle", "LCB": "zone:deep_third_l", ... } }
```
Assignments: `rush`, `blitz`, `spy`, `zone:<id>` (ids in `src/ai/zones.js`), `man:L1|L2|L3|R1|R2|R3|RB|TE`
(L1 = outermost receiver on the offense's left). Man rules are hints: `matchMan()` resolves them against
the actual alignment and defenders shift pre-snap to their man.

### Roster CSV
One row per player, UTF-8, comma separated, header row required, quoted fields allowed:
```
team,first,last,pos,number,age,height,weight,college,SPD,ACC,AGI,STR,AWR,CTH,CAR,BTK,THP,THA,RBK,PBK,PRS,BSH,TAK,POW,COV,RTE,KPW,KAC
BOS,Marcus,Hale,QB,12,27,75,221,Granite U,72,75,70,58,80,40,60,50,90,85,30,30,30,30,30,30,30,30,30,30
```
`team` = team abbreviation; `pos` ∈ QB HB FB WR TE T G C DE DT OLB MLB CB FS SS K P (aliases accepted: RB→HB,
LB→OLB, ILB→MLB, NB→CB, S→FS, OT→T, OG→G, EDGE→DE, NT→DT, and the depth slot names LT/RT→T,
LG/RG→G, LE/RE→DE, LOLB/ROLB→OLB); height in inches, weight in lbs. Only `team`,
`first`, `last`, `pos` are required. An optional `OVR` column sets the displayed overall (exports include it). An optional `face` column (also `photo` / `headshot`) gives a face photo: a file name in `public/local/faces/` (git-ignored), a web link, or a data URL (`ui/faces.js` `faceSrc` / `faceImg`; the roster editor can upload one, stored as a 160 px JPEG in the save; exports write only names / links). Shown next to the name on the main-menu featured player, the post-play stat card, the roster player card, the pause / post-game QB panels and Star Players. In 3D the photo also gives the player his skin tone (`skinToneFromImage`: YCbCr skin pixels in the middle of the picture → `p.skinColor`, saved, unless the tone was picked by hand: `p.skinManual`; CSV `skin` column = 1-6 or #hex) and is painted on the face inside the helmet (`PlayerRenderer.faceMaterial` / `paintFace`: an 8×8 atlas, faded to the skin tone at the edges). Sim entities carry it as `photo` (`face` is the sim's facing target!) and `skinColor`; web links go through the game's own server (`/remote?u=` image relay, `tools/remote-images.cjs`: the dev server and the Mac app fetch + disk-cache the image, so hosts without CORS work; `viaRelay()` in storage.js, used by `loadImage`, localLeague and `faceSrc`; not in the offline file), and Players without a photo get a drawn portrait in the menus (`portraitSrc` in ui/faces.js: a deterministic SVG from the id / name and skin tone: head shape, hair style / color, facial hair; `faceImg(p, cls, { portrait: false })` opts out; the 3D face still paints only real photos), and `npm run fetch-faces` (tools/fetch-faces.mjs) downloads every linked photo into `public/local/faces/` and rewrites the links to file names (backups `*.bak`; failed downloads stay links). Blank/missing ratings use the position template; blank `number` keeps
or auto-assigns a number. A file may list just a few players: each one replaces the best generated player
at that position and is **pinned** to the top of the depth chart in file order (e.g. list CBs as
CB1, CB2, nickel, CB4). Implemented in `src/data/csv.js` (`parseCSV`, `importRosterRows`, `exportRosterCSV`).

### Local league spreadsheets (git-ignored, personal use)
`npm run export-league [-- folder]` writes ONE file, `public/local/league.csv` (or the folder given), keeping everything already there: older separate sheets (teams, roster, depth, coaches, uniforms,
stadiums, retired_numbers, free_agents, schedule) are folded in and moved into `backup-*/` with copies of every old file;
League → Spreadsheets → Export league.csv does the same from inside the game (as a download). Without a league save, the game loads whichever exist at startup,
in the order teams → roster → depth (`src/data/localLeague.js`). **`public/local/` is git-ignored: personal
content (e.g. real player names, logo images) must stay there and never be committed — this repo is public;
see the IP rule at the top.**
- `teams.csv`: `id,city,name,abbr,primary,secondary,accent,conference,division,logo_shape,logo_text,logo_image,helmet_logo,field_logo,play_as`.
  Rows are matched by `id` (0–31). Colors are hex.
  Alternate logos (UPDATE 6.1, `data/altLogos.js`): `helmet_logo` (the helmets' side logo) and `field_logo` (also `midfield_logo`:
  the logo at the 50) are optional images (a link or a file in logos/), saved as `team.helmetLogo` / `team.fieldLogo` = `{ image }`
  or `{ dataUrl }` (team editor upload / remove rows, a small preview under the scorebug chip); blank = the team logo; the
  scorebug and menus always use the team logo. `logoFor(t, which)` picks what to draw (players.js helmet atlas, fieldTexture.js
  midfield); `attachLogos` / localLeague load their `_img` (never saved); team-look share packs carry them. The helmet atlas key
  (`setColors`) now includes the logos, so a changed logo repaints the helmets even when the lineup is the same.
  Old sheets get the columns by themselves: `npm run dev` runs `predev` = `tools/upgrade-sheets.mjs [folder]` (pure logic in
  `data/sheetUpgrade.js`), which appends any missing team columns to the header row of public/local/league.csv [TEAMS] and
  teams.csv (rows untouched, the old file kept as `*.before-upgrade.csv`, quiet when nothing is missing). `npm run export-league`
  now keeps the book's FREE_AGENTS, SCHEDULE and stadium sites (it used to write them empty). `conference` = Liberty|Frontier, `division` = East|North|
  South|West. `logo_shape` = circle|shield|diamond|hex|star|triangle. `logo_image` = optional file name in
  `public/local/logos/` (PNG/JPG/SVG) that replaces the generated logo. `play_as = Y` picks your team.
  If you change an `abbr`, change the `team` column in roster.csv/depth.csv to match.
- `roster.csv`: format above. A team with 40+ rows is a **full roster** (replaces the generated one);
  fewer rows = partial (pinned starters).
- `depth.csv`: `team,slot,players[,names]` — `players` = jersey numbers in order, space separated;
  `names` is informational only. Slots: QB HB FB WR TE LT LG C RG RT LE RE DT LOLB MLB ROLB CB FS SS K P KR PR.
  Formations use WR1–3, TE1–2, CB1–3 (CB3 = nickel), DT1–2, etc. Unlisted slots are filled automatically.
- `league.csv` (one file for everything, `data/leagueBook.js`): sections LEAGUE (`key,value` rows: name, championship, logo_image,
  conference1_logo / conference2_logo or `<conference> logo`; images are links or files in logos/, kept as `LEAGUE.logo.image` /
  `confLogos[i].image`, loaded by `attachLogos` / localLeague), TEAMS, ROSTER, DEPTH, COACHES, UNIFORMS, STADIUMS,
  RETIRED_NUMBERS, FREE_AGENTS, SCHEDULE, each starting with a `[NAME]` marker row followed by that sheet's own header and
  rows (padding commas and blank rows are fine). Loaded instead of the separate files when present; FREE_AGENTS / SCHEDULE
  are used when a franchise starts (`localBook`). League → Spreadsheets exports / imports it; `npm run export-league` writes it.
  Imports also take other leagues' sheets: any two conference names (become `CONFERENCES`), web URLs in `logo_image`
  (loaded with CORS, else the generated logo), extra uniform kinds `throwback` / `color_rush`, salaries in dollars or $M,
  24-hour kickoff times (`20:20` → `8:20 PM`), duplicate numbers across offense / defense. Exports write salaries in dollars
  and team stadiums with kind `home`.
Home team priority: `?home=<index|abbr>` > `play_as` > the single team in a partial roster file > default.

## Depth chart: one starting spot a man (Dec 26)
`buildDepthChart` ends with `distinctStarters`: LG/C, FS/SS and LOLB/MLB draw on the same men, so a man off his own position gives way to the next one.
