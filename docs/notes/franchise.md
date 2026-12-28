# Notes: Franchise, career, traits, draft classes, league editing

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### Shared draft classes (Dec 2026, the user's request)
`franchise/draftPacks.js` (pure): `draftPack(players, name)` = `{ pack: 'draft', version: 1, name, players }` (who each prospect is
and his ratings; no ids, scouting or contracts), `badDraftPack`, `prospectsFrom` (fresh ids via generator.js `takePlayerId`, ratings
clamped 20-99, rookie deals), `useDraftPack(f, pack)` = the franchise's coming class (`f.draftClass`, `name`, scouting starts over,
topped up to `CLASS_SIZE` with generated late-round prospects), `packSummary`. `ui/draftClasses.js`: My Draft Classes in this
browser (localStorage `g27.draftClasses`, up to 15; `saveDraftClass`, `draftClassesScreen` with X delete and Import a CSV).
Where they show up: Online → Community Files (Menu → A Draft Class shares one, `[Draft class]` rows, A → Save to My Draft Classes;
needs `supabase/extras3.sql` once for uploads), Franchise menu → My Draft Classes, New Franchise → First draft class, and the
franchise Draft Class screen's Y (use a saved class / import a CSV / save this class). tests/draftPacks.test.js.

### League management (Phase 4)
Main menu → League (`ui/league.js` → `LeagueUI`):
- **Saves** (`data/league.js` + `data/storage.js`): `serializeLeague()` turns the league (teams, colors, logos incl.
  uploaded images as `logo.dataUrl`, rosters, depth charts, play-as team) into JSON; `deserializeLeague()` rebuilds
  and repairs it (missing depth slots rebuilt, unknown ids dropped, overall recomputed, `setNextPlayerId` past the
  highest id). Stored in IndexedDB (`gridiron27`/`saves`, localStorage fallback) under named slots; the active slot
  (`localStorage g27.activeSave`) loads at startup **instead of** the `public/local/` spreadsheets. A pending autosave is written to localStorage at once on `pagehide` or when the tab is hidden (`LeagueUI.flush`). Every editor
  calls `league.changed()` → autosave ~1 s later (the first edit creates "My League"). Saves & Files: save, save
  as, rename, load, delete (X), export/import a `.g27.json` file, start over with the default league.
- **Set the overall** (Dec 2026, the owner's request): the player card's Ratings tab starts with an Overall tile; ◀▶ or A (type a
  number) calls `setOverall(p, target)` (data/positions.js): every rating scaled by one factor (found by bisection) so the overall
  lands on the target and the player keeps his strengths and weaknesses (clamped at 99). tests/setOverall.test.js.
- Manage Players → A → Actions also has Set Overall (type it) and Shift Every <POS> on the <TEAM> (-10 .. +10 for every player at that
  position on his team, each through `setOverall`).
- **Set a team's overall** (Dec 2026): Teams & Logos → the team → Team overall (◀▶ or A types it): `setTeamOverall(team, target)`
  (data/positions.js) moves every player's overall by the same points through `setOverall`, the shift found by bisection on
  `teamRatings().ovr`; within one visit it scales from the ratings the team had when you started (teamEditor.js `ORIGIN`).
- **Rosters** (`ui/rosterEditor.js`, edits via `data/rosterOps.js`: `addPlayer`, `releasePlayer`, `tradePlayer`,
  `changePosition` keep depth charts valid): team roster by position (LB/RB team), player card with name,
  number, position, age, height, weight, college and all 20 ratings (◀▶, hold to repeat; A types a value), live
  overall, add (X), trade, release.
- **Teams & Logos** (`ui/teamEditor.js`): city, name, abbreviation, conference/division, colors, your team, logo
  builder (shape, letters, colors, or an uploaded image downscaled to 256 px) with a live logo + score-bug preview.
- **Depth Charts**: the depth editor for any team. Menu (☰) = Rebuild Best First (confirm, starts on Cancel): `buildDepthChart` from the whole roster minus hurt / IR /
  practice-squad players, pins dropped (every depth chart screen: League, franchise hub, in-game coaching, online leagues).
- **Spreadsheets** (`ui/spreadsheets.js`, redone Dec 2026, the user's call: "one league csv file that has everything"): the whole
  league is ONE file, `league.csv` (data/leagueBook.js, every sheet as a [SECTION] incl. FREE_AGENTS and SCHEDULE). Tiles Export
  league.csv / Import league.csv / Reload league folder (not on the web / offline builds) next to a "What's in league.csv" panel
  (`bookContents(teams)`: a count per section). No separate-sheet exports any more; importing an older single sheet still works.
  The file's free agents / schedule live in one store, `BOOK` in leagueBook.js (`setBook`, `bookJSON`; localLeague.js re-exports
  it as `localBook`), saved WITH the league (`serializeLeague({ book: bookJSON() })` in LeagueUI saves / file export, cloud saves and
  Community Files; `deserializeLeague` returns `book`, applied by `LeagueUI.useBook` / `adoptLeague` and at boot). Before this a
  league save loaded at startup skipped league.csv entirely, so This Week's Games, new franchises and exports had no schedule /
  free agents; saves from before it read just those two sections from league.csv (`loadBookExtras`). Importing a book makes it
  the truth (an empty section empties the store).
Text fields and confirmations use in-game dialogs (UPDATE 6.0, `ui/dialog.js`, couch-friendly, no browser popups): `ask(label,
value, { type: 'text'|'number', max })` = a text box plus an on-screen keyboard / number pad driven by the controller (A types,
X deletes, Y space, Menu done, B cancel; a physical keyboard just types into the focused box, Enter / Esc), `confirmBox(text,
{ yes, no, title, danger })` (always starts on No / Cancel: the user's rule; danger paints Yes red), `notice(text, { title, code })`. All return Promises, so handlers that
use them are `async`; main.js gives the input frame to `modalUpdate` before the screen's Nav / `extraButtons` while one is open.
Leaving the player card or the team editor after edits asks "Undo your changes to …?" (`ui/undoGuard.js`: `snapOnce` when the
editor opens, `guardedBack` on B; Keep Changes preselected, since the editors autosave; LB / RB to another team drops the snapshot).
Never call `window.prompt` / `confirm` / `alert`. Dev: `__g27.dialog`.

- **Playbook** (`ui/playbookEditor.js`, logic in `data/customPlays.js`): "My Plays" — a small spec (formation, per-slot
  routes or block, primary read, drop, play action, bootleg; or a run: carrier incl. QB keeper, side, hole, zone/gap)
  → `buildPlay()` (same shape as offense.json, `custom: true`, `rev` for the diagram cache). Stored per browser in
  localStorage `g27.playbook` (not in league saves), registered at boot (`registerCustomPlays` → `setCustomPlays`).
  The play-call screen shows them in the My Plays tab only; the CPU play caller and audible menus ignore them.
  `game/playtest.js` `testPlay()` runs a play headless (editor's Test / save check).

### Franchise mode (Phase 5, `src/franchise/` + `ui/franchise.js`, `ui/offseason.js`)
The franchise state is plain JSON stored in the league save (`league.franchise`, `serializeLeague({ franchise })`),
so a franchise is a save slot: New Franchise copies the current league into a new slot (`franchise.baseSlot` = the league
it came from). A franchise is fictional: `toMenu()` → `LeagueUI.leaveFranchise()` saves it and reloads the base league
(`baseLeagueSlot()`: that slot, else the newest non-franchise save, else the default + spreadsheets), and startup never
loads a franchise save as the league, so trades/signings/career players never leak into Play Now, Practice or the editors; the Franchise menu lists
saves that hold one (`listSaves()` → `franchise` info). State: `{ userTeam, year, weeks, week, phase:
'regular'|'playoffs'|'offseason', schedule[week][{home, away, score}], stats{rid: season totals}, playoffs{seeds,
rounds}, history[], seed, offseason{step, …} }`.
- `season.js`: `makeSchedule` (6/10/17 weeks; one game a week each, division rivals twice in long seasons, home/
  away balanced), `standings`/`rank` (NFL tiebreak order: win %, head-to-head `row.vs`, division record for division
  rivals only, conference record, point differential), `seeds` (NFL: the 4 division winners are seeds 1–4 by record —
  1 gets the bye — and the 3 best other teams are wild cards 5–7, even with a better record than a division winner;
  Standings → Playoff Picture tab and the bracket screen show them), `nextPlayoffRound` (wild card → divisional → conference → championship),
  `addStats`/`leaders`.
- `quicksim.js`: `quickSim(home, away, seed)` — scores from `teamRatings()` off/def (+1.5 home field, ~22 pts/team),
  then team totals split into box-score lines for the depth chart's players (same fields as Match stats). CPU
  games and "Sim this game" use it; games the human plays record their real Match stats (`matchToResult`). The
  session gets `franchiseGame`; the final screen's button returns to the hub (`FranchiseUI.recordPlayed`).
- Hub (`FranchiseUI.hub`): the menu style (hub tiles, `ICONS` from screens.js, `--accent` = your team color): a next-game
  card with both logos and records (Play Game / Sim Game / Sim to Playoffs, or Finish the Week), then Season (standings tile
  with your division's top four, schedule, bracket, team stats, leaders), Team (my player, roster, depth chart, injuries,
  contracts, trade) and League (news, awards & records, transactions, main menu) columns; `hub(key)` refocuses a tile by
  label. The Franchise menu (`open()`) is tiles too: Continue (your logo), other saved franchises, New Franchise / Career.
- Single Season (Franchise menu → New Season): `createFranchise(..., { mode: 'season' })` (Season length 6 / 10 / 17, default 10: `f.games`;
  short seasons use `makeSchedule`, 17 the NFL formula; New Career's Season length too (`short: true`); franchises always play 17); after the
  championship `advance` sets `f.phase = 'done'` instead of the offseason and the hub shows `seasonOver()` (champion
  banner, your finish, awards; Play Another Season with the same settings, standings, bracket, leaders, awards).
- Tournament (Franchise menu → Tournament; `franchise/tournament.js` + `ui/tournament.js` `TournamentUI`): 4/8/16 teams
  (yours + the best by `teamRatings`), seeded by rating in standard bracket order (1 vs N, 1 and 2 in opposite halves),
  neutral sites (`settings.neutral`: no crowd noise, no home field in quick-sims), no ties (`settings.noTies`: Match keeps
  adding sudden-death periods — franchise playoff games use it too). Play / Sim Game / Finish the Round; state in
  localStorage `g27.tournament` (team indexes of the current league); the final screen's button returns to the bracket
  (`session.tournamentGame` → `recordPlayed`).
- Trade Finder (hub → Trade, `tradeFinder` in ui/franchiseMoney.js): LB/RB picks the position you want; the 60 best there on
  other teams, sortable, each with the cheapest package of yours that team would take (`cheapestPackage` / `tradeAssets` in
  trades.js: one to three players / picks, least overshoot that passes `evaluateDeal`); A loads it into the builder (Cancel
  returns to the finder), Y = pick a team the old way. Player Search (`playerSearch` in franchiseMore.js): a live name box
  (`.ps-search`, Menu jumps in; each word matches the start of a first / last name or team), empty = the league's best by
  overall. Position tabs everywhere are `POS_TABS` (sortable.js): All + each of the 17 positions (no DB / OL groups).
- In-season free agents (`franchise/freeAgents.js`, hub → Free Agents, `ui/freeAgents.js`): `f.freeAgents` from day one
  (`seedFreeAgents`: ~55 depth veterans, every position; generated free agents are aimed under the league's starters at their position, `posLevels` / `fitOverall`, practice squads take at most 1-2 per position (`PS_POS_CAP`) and `topUpPool` keeps 20+ at every position; old saves are tamed once, `tamePool` / `f.faTamed`), or the user's list — X on the screen imports a roster-format CSV
  (`freeAgentsFromRows` in csv.js, team column ignored), and `public/local/free_agents.csv` is loaded automatically when a
  franchise starts; either replaces the pool. `signInSeason`: one-year deal at `inSeasonAsk` (60% of market), must fit
  the cap; a full roster (53) picks someone to release first (he joins the pool, as does anyone released from the roster
  editor via `ctx.onRelease`). The pool joins the offseason free agents (`poolForOffseason`) and the unsigned come back
  next season (`poolAfterOffseason`).
- Fantasy draft (New Franchise / New Season → Rosters: Fantasy draft; `franchise/fantasy.js`, `ui/fantasyDraft.js`): after
  the franchise slot is created, `startFantasyDraft` empties every roster into `f.fantasy.pool` (saved with the franchise,
  so a reload resumes the draft) and sets a random snake order; the hub shows the draft until done. CPU picks by
  `draftValue` (overall + need toward `TARGET` 53-man shape − age; specialists late); the board's All tab is ranked the
  same way for you. A draft, X auto-pick, Y auto-draft the rest, LB/RB position filter. `finishFantasyDraft` builds depth
  charts and redoes the cap (`setupMoney`). Team ratings come out ~80-83 (vs 75-88 before).
- Hall of Fame (`franchise/legacy.js`, hub → Hall of Fame, `hallScreen` in ui/franchiseExtras.js): `archiveSeason(f, champ)`
  at the end of each season folds `f.stats`, that year's awards and championship rings into `f.careers[rid]`;
  `progressPlayers` → `retireCareers(f, retired)` inducts a retiring player with 5+ seasons and an MVP, 2+ major awards or
  a `careerScore` in the top 3% of established careers (`f.hof`, news, the offseason progression line; ~1 a year once
  careers build up). Tabs: Hall of Fame, Legends in the making (`topActive`), Franchise history (`f.history`).
- Hub Team Stats (`FranchiseUI.teamStatsScreen`): season totals in `f.stats` shown with the end-of-game `STAT_TABS`
  (+ GP), your team or the whole league (X).
- New franchises start every depth chart best first (`resetDepthCharts` at the end of `createFranchise`, the owner's request): the
  shared league file's charts are arranged around real-life injuries of the day; roster-file order pins (`p.pinned`) are dropped.
- `franchise.js`: `createFranchise`, `currentGames`, `userGame`, `simGame`, `simOthers`, `advance` (week → playoffs →
  rounds → offseason), `startNextSeason`.
- `contracts.js` (money): `p.salary` ($M/season) + `p.years`; `marketValue(p)` by overall, position (QB premium) and age;
  `setupMoney()` gives everyone a deal and sets `f.cap` from the league's median payroll (×1.12, so any league's
  ratings fit), squeezing over-cap teams; `payroll`/`fits`; rookie scale by pick; `tradeValue` (stars ≫ depth, youth,
  bad contracts subtract); `evaluateTrade(cpuTeam, gets, other, gives, cap)` (CPU wants ≥1.08× value, both under the
  cap); `cpuTrades` (CPU-CPU swaps before the deadline, 60% of the season). Hub: Contracts & Cap, Trade (pick a team,
  A toggles players, LB/RB switches roster, interest meter), Transactions (`f.transactions`, `logTransaction`).
  Offseason: re-signing at the asking price within the cap (`projectedPayroll`), free agents cost their asking price,
  cut-downs also get under the cap (`cutDown(team, 53, cap)`), short rosters refill with affordable FAs (`fillRoster`).
  Old saves get money on load (`upgradeFranchise`).
- Money (Dec 26): the cap grows 4-6% a year and new deals are priced 25% ahead of it (`level()`), so about 3-15% of the cap is
  left after a summer; `createFranchise` clears `useMoney` first. Mixed-position lists sort by `boardValue` (K / P / LS 12 lower).
  Past 30 `tradeValue` loses 13% a year. Next season's schedule is made at season end (`offseason.next`). Play by Link stays
  greyed out until `PLAY_BY_LINK` in online/config.js is true (after linkgames.sql is run).
- Trade values (calibrated on real veteran trades in pick terms, a 1st = 10): `tradeValue` = 11·e^(0.15·(ovr−90)) × position
  (POS_PAY clamped 0.45..1.5, K / P / FB 0.12) × age (QBs count 4 years younger, K / P 6); a young ~89 WR ≈ a 1st + 3rd, an elite
  28-year-old ≈ a 1st + 2nd + more, a good starting edge ≈ a 2nd, specialists ≈ late picks. `evaluateDeal` discounts players
  the CPU takes in (best ×0.8, next ×0.5, ×0.35) so picks are the natural price and two good players never buy a star; the
  Trade Finder prefers pick-only packages. CPU-CPU player swaps are rare (`cpuTrades` ~1 in 10 weeks); most CPU deals are a
  contender buying a 28+ veteran for one or two picks (`cpuPickTrade`). Pick 32 ≈ 56% of pick 16.
- Contract talks (UPDATE 5.0, `franchise/negotiation.js`, offseason Re-sign step: A = `talksPanel`): each expiring player opens
  with a demand (`openingDemand`: market value, stars +6%, for `wantedYears`: 4-5 young, 3-4 prime, 2 at 30-32, 1 after);
  `makeOffer` judges money vs his ask, years away from what he wants, morale and whether the team wins (`teamMode`) →
  accept (`talks.done`, re-signed at those terms) / counter (he comes 30% of the way, years meet halfway) / walk after
  `PATIENCE` 3 (a lowball under 86% costs 2). Kept players without a deal sign at their current demand.
- In-season extensions (negotiation.js `canExtend` / `offerExtension` / `applyExtension`): hub → Contracts & Cap, A on a player in
  the last year of his deal opens the same talks (own store per season, `f.extTalks[year]`); an accepted deal is booked as
  `p.ext = { salary, years }` (YRS shows 1+N) and takes over in `progressPlayers` when his contract runs out, so he skips re-signing.
- Franchise style (Dec 2026, the owner's call): New Franchise / New Season start on a Basic / Advanced chooser (`FranchiseUI.styleChooser`,
  `.fs-*`; also a "Franchise style" row in the settings) → `f.style` (negotiation.js `FRANCHISE_STYLES` / `franchiseStyle`: saves without
  it are advanced). Basic = mostly games: no in-season extensions (`canExtend`), morale only drifts toward 70 (`updateMorale`), no
  extension / trade demands; re-signing uses the old `talksPanel`. Trades, trade offers, free agents and practice injuries stay
  (the owner: basic drops only the very complex stuff).
  Advanced = everything plus: personas (`personaOf(p)`, from the id: focus money / security / winning / loyalty + two trait words;
  they weight morale: winners swing with results, money / security players in the last year past 40% of the season lose morale and
  ask for an extension once (`p.wantsExt`, news), loyal ones settle faster) and the deal room (`ui/dealRoom.js`, `.dr-*`, re-signing
  and extensions): the offer = base / signing bonus / years (`t.room`, opening 80% of his ask), `roomMoves` shows 4-5 `MOVES`
  cards (raise base 5 / 10%, bonus, add / take off a year, trim, hold firm), `roomMove` → his answer (`roomValue`: the bonus counts
  x1.1-1.4 by persona, years off, team mode, morale; accept at 0.985 of his ask) with patience (25-85, each miss costs) and interest
  meters and persona lines. A bonus is spread over the deal (`capHit`; `p.bonusPer` from `resign` / `applyExtension`) and all that's
  left is dead money on a cut (`deadSplit`). tests/franchiseStyle.test.js.
- Contract extras (Dec 2026, the owner's list; advanced deal room, negotiation.js): move cards Add a No-Trade Clause (`o.ntc`, worth
  +0.02-0.05 to him by persona) and Add Incentives (`o.incent` = 15% of his ask a year, valued by his chance of earning it: ovr 72 -> 10%,
  87+ -> 60%); `t.done` carries them, `applyTerms` puts `p.noTrade` / `p.incentive` on him (re-signing, extensions; a plain deal or an
  expired one clears them). No-trade players are left out of the trade builder, Trade Finder, trade block and every CPU trade.
  Incentives pay when he makes the All-Star Game or an All-Pro team (`selectHonors` adds them to `team.deadNext`, news for your team).
  Dealbreakers (`dealbreakerOf`, deterministic, ~35% of 82+ players, 12% of the rest; from the persona: money = a signing bonus 5%+,
  security = the years he asked for, winning / loyalty = a no-trade clause): unmet, he won't sign (`roomValue` caps v at 0.97,
  `broken`; his line says so once the money is close). Shown in the Mindset panel (`.dr-db`, green once met).
 tests/contractExtras.test.js.
- Trade AI (UPDATE 5.0): `teamMode(f, teams, ti)` = contend / middle / rebuild from the record (more weight as the season
  goes) and roster strength; `evaluateDeal` values incoming players by fit (need ×1.12, surplus ×0.82; rebuilders discount
  29+ year-olds ×0.7 and like youth, contenders like vets), picks ×1.15 for rebuilders / ×0.88 for contenders, guards a
  starting QB (×1.35 ask), never gives up its only K / P, and contenders hold their starters in season; CPU-CPU pick trades
  only go contender ← non-contender.
- Long franchises hold still (Dec 24; `node tools/seasons.mjs [--years 13] [--seed n]` prints ratings, ages, rosters and pay year by year): growth is trimmed by how far the league's best 22s
  crept from year one (`f.strength0` / `f.creep`), players over 85 grow less, CPU teams keep money back for empty roster spots (`spendCap`), honors lift an ask by 18% at most and a tag costs at most 1.35x his value.
- `extras.js`: news feed (`addNews`, `f.news`: notable results, your games, injuries to your players / stars, trades,
  awards, records, draft headlines, the champion), records (`f.records.game/season` for `RECORD_CATS`, announced only
  after the first season, `recordsSince`), awards at the end of the regular season (title-game MVP: `championshipMVP` from `recordGame`) (`giveAwards`: MVP, OPOY, DPOY,
  offensive/defensive rookie of the year from `p.rookieYear`; `f.awards[year]`), draft scouting (`setupScouting`: each
  prospect's shown overall is a range around a hidden error, potential '?', `SCOUT_POINTS` per draft reveal the truth
  with X; the CPU drafts on true value). Hub: News, Awards & Records (awards, season/game records, champions).
- Practice squad / dead money (UPDATE 5.0): only fringe players sign to a practice squad (`psEligible(team, p, levels)`:
  more than `PS_GAP` 7 under `posLevels` at the position = he wants a real deal); moving one up pays `promoteAsk` (the in-season
  ask) within the cap (`promoteFromPS(team, p, cap)`); releasing a player charges `deadMoney` (rest of this season's salary +
  25% of each later year) to `team.deadCap` (`team.deadNext` in the offseason, rolled over in `startNextSeason`), counted in `payroll`.
- Roster upkeep (bug sweep, Dec 2026): injured reserve doesn't count against the 53 anywhere (`activeCount`; `signInSeason`, CPU
  in-season signings and `ensureSpecialists` count non-IR players, `canActivate` needs a spot); CPU teams bring healed players back
  from IR (`cpuInjuredReserve`) and release their lowest-rated healthy depth each week while over 53 active (`advance`); the offseason
  heals everyone (`offseasonHeal` when the phase turns to offseason, before re-signing and cut-downs). Elevated practice-squad A played game marks them `elevated: 'played'` (`recordGame`), so the elevation can no longer be undone.
  players keep `p.practiceSquad`, so `activeCount` (the Free Agents / hub roster counts too) skips them.
- Opening cut-down (`trimRosters`, at `createFranchise` and once for older saves via `upgradeFranchise` / `f.trimmed`): CPU teams
  over 53 send the least valuable (`cutDown`) to the practice squad (youngest first, `addToPS`), the rest to free agency; your team
  gets `f.needsCut` and the hub opens `cutDownScreen` until you're at 53 (UPDATE 6.0, depth-chart style, `.cd-*` on the `dx-` look:
  positions on the left with have / typical `ROSTER_COUNTS` and "N extra" / "short", the position's players best first under the
  focused player's header, a running N / 53 count; A = practice squad / release / keep, going under a position's minimum asks first
  (starts on Keep Him), Y = auto-cut, X = continue at 53; the offseason cut-down uses it too). CPU depth
  charts are rebuilt every week (`advance`).
- Delegate to the GM (Dec 2026, the owner's list; `franchise/gm.js`, our own design): the Gameday page shows a FRONT OFFICE DESK of up
  to four story cards for your team (`gmCards`: a hurt starter still first on the depth chart, a position two healthy players short with
  the best affordable free agent, a starter in the last year of his deal (advanced), a trade request). A on a card = Let the GM handle it
  (`gmHandle`: rebuild the depth chart best first / sign that free agent, releasing spare depth if the roster is full / extend at his ask
  if next season fits the cap / talk him round, +12 morale) · I'll do it (opens the depth chart, free agents, contracts or trade block) ·
  Not now (`gmLater`, hidden for the week). Front Office → GM Delegation (`f.gmAuto`) hands whole kinds to him every week (`gmWeekly` from
  `advance`). Not in a career (nobody manages a team there). `.gd-desk` / `.gd-card` tests/gm.test.js.
- Free agent frenzy (Dec 2026, the owner's list; offseason.js `FA_HOURS` 48, `faClock`, `faAsk`, `advanceFreeAgency`): offseason free
  agency runs on a clock you advance (Y 1 hour, X 6 hours). Each hour every CPU team with needs may sign the best player at one of its
  short positions (stars go first: half the 78+ players are gone by hour 6, nearly all by hour 24), and every price drops (to 70% of the
  ask by the last hour). The screen (`.fa-*`) shows the clock and the latest signings (`fa.feed`); Finish runs the rest of the clock,
  then `cpuFreeAgency` and the draft. tests/faFrenzy.test.js.
- `offseason.js`: steps summary → progression (`progressPlayers`: age +1, growth/decline by age and hidden `pot`,
  retirements, contract `years`--) → resign (`expiring`, `resign`, `finishResigning` → free-agent pool) →
  freeagency (`signFreeAgent`, `cpuFreeAgency` by `needs`) → draft (`makeDraft`: 224 picks, worst record first,
  rookie class; `makePick`, `simToUserPick`, `finishDraft`) → cutdown (`cutDown` to 53 keeping position minimums)
  → `startNextSeason`.

### Traits (`data/traits.js`)
Original star abilities derived from ratings at eligible positions (`traitsOf(p)`, no save data; ~9% of players): Sure Hands,
Route Technician, Bruiser, Pocket Poise, Cannon, Edge Bender, Brick Wall, Lockdown, Ballhawk, Enforcer, Big Leg. Sim players
carry `traits` (entities.js); hooks use `has(p, id)` in passing.js (accuracy, pPlay, pInt, contest), tackling.js, blocking.js
(shed contest, rush moves), kicking.js. When the trait's own bonus decided the roll the sim emits `trait` → HUD ticker
"★ Sure Hands: K. Long". Shown on the roster player card and My Player (with what the rest need: a career goal).

Ability goals (Dec 2026, the owner's list, our own design; traits.js `GOALS` / `goalProgress`, Settings → Ability goals, default On,
`settings.abilityGoals`, always on online): in a game every star's trait starts off and comes on once he meets its goal from his own
game line (Sure Hands 2 catches, Route Technician 3 targets, Bruiser 6 touches, Pocket Poise 5 completions, Cannon 75 yds, Edge Bender a
sack or a tackle, Brick Wall 12 snaps, Lockdown / Ballhawk a pass defended or 3 tackles, Enforcer 3 tackles, Big Leg 2 kicks). The
session keeps `stars` and `goalsMet`, passes `cfg.traitOn` (PlaySim.place filters `sp.traits`), `checkGoals` after each play emits
`abilityOn` (ticker "★ X is ON" for your team). Hold RT at the line: `#abil` (hud `abilityPanel`, `.ab-*`) lists your stars on the field
with progress bars. New player stat `pd` (passes defended: a defender's deflection on an incompletion, or a pick; passing.js `deflect` →
`sim.stats.pdBy`). Off in practice / drills. Measured (8 CPU games): 55-100% of stars meet their goal, about a third of the way in.

### Career mode (`franchise/career.js`, `ui/career.js`)
Hands off the team (Dec 2026, the owner's call: "I should have no control over the team"): `franchise/manager.js` `managed(f)` = the team
the human runs = -1 in a career (`f.userTeam` still = the player's club: his games, news, the hub). Every CPU-only step uses it (weekly
depth charts, IR, elevations, in-season signings / releases, waivers, re-signing, free agency, the draft, cut-downs, CPU trades; no trade
offers come in). The club may trade or cut him after his rookie season (`protectedCareer`); `followCareer` (after every `advance` and
in the career offseason) moves `f.userTeam` to his new club, or signs him right away with the club that needs his position most if he
was released (news either way). The hub drops Roster / Depth Chart / Practice Squad / Contracts / Free Agents / Trade / Trade Block /
Offers / Waivers / Draft Scouting (tabs My Team / Around the League); the offseason is Season summary → Progression → "Continue: the front
office handles the rest" (`careerOffseason` in ui/offseason.js); in games the pause menu's Coaching is off and the coach makes the
injury-return and penalty calls (`session.lock`).
A franchise with `f.career = { rid, xp, points, spent, games[] }` (Franchise menu → New Career: name, position from
`CAREER_POSITIONS`, number, team). `createCareerPlayer` adds a 21-year-old flagged `p.career`, slotted into his position's depth chart by overall
(`slotCareer`; training moves him up past anyone he now out-rates). A backup goes in every other drive, from the second on (`session.spell`, `cfg.spell`; simmed games give him half of the last starter's line, `spellBackup`); three backup games averaging B (graded ×2) win the job (`p.pinned`, dropped if he changes team) (never retired; the CPU may trade or cut him after his rookie season; re-signs himself; only age fades him, growth comes from points). Every game he
plays or sims gives `gameXP(line)` (`awardCareerGame` from `recordGame`), `XP_PER_POINT` = 100; My Player (hub) spends
points on `careerKeys(pos)` at `upgradeCost(v)`. In games `settings.lockPlayer = rid`: `session.calls(team)` — the human
calls plays only as QB (offense) / MLB (defense) and only while he is the first healthy man there on the depth chart
(`lockStarts`; Dec 2026 fix: a backup QB used to get the play call for snaps he watched), and the CPU snaps otherwise; `lockOn(sim)` sets `sim.lockId` (no B
switch, no control change on catches/turnovers) or, when he isn't on the field (kicks: unless he's the kicker/returner),
runs the snap CPU vs CPU (`session.watching`). Sim-ahead (Dec 2026, the owner's call): main.js `careerAhead()` (CPU calling, he's not on the
field) runs the session headless (`session.fast`, ~60 ms of ticks a frame, no 3D draw) behind `hud.skipCard` (ON THE SIDELINE, `.sk-*`) until
a snap he's in or the final whistle (a whole 5-minute-quarter game in ~8 s in the slow test browser). Camera: Settings → Career camera (`prefs.careerCam`,
default behind your player = rig mode `follow` for non-QBs; a defender's stick is flipped to match via `settings.playerCam`
→ `sim.camDir` in `lockOn`), or Broadcast (kept between him and the ball).

### League identity (`data/leagueInfo.js`)
`LEAGUE = { name, championship, logo }` plus the two conference names (written into `CONFERENCES` in place, so every
screen picks them up; the last `PLAYOFF_ROUND_NAMES` entry follows `championship`). Saved in the league file (`info`,
applied by `deserializeLeague` → `setLeagueInfo`). Edited in League → Teams & Logos → "League & Conferences" card
(`leagueEditor` in teamEditor.js, shares `rowKit` with the team editor; logo builder or uploaded image; conference logo uploads `LEAGUE.confLogos[i] = { dataUrl }`, saved in `info`, shown in the end zones instead of the initials badge). The field
(`makeFieldCanvas(home, away, { championship })`) paints the league logo at both 25-yard lines and, in the
championship game (`renderer.setTeams(..., { championship })` from startGame), at midfield.

## Dec 25: ratings level, cap growth, kickers
- Ratings stay near where the franchise started: `f.mean0` (mean overall of every rostered player); what's above it comes off every weighted rating at progression (`progressPlayers`). Check drift with `tools/seasons.mjs`.
- The cap rises 7-14% each offseason (`capGrowth`, franchise.js; owner: like the real one). `f.moneyLevel` rises with it and scales `marketValue` / `rookieSalary`, a tenth ahead (`useMoney(f)` says whose level applies); signed deals stay flat.
- `overall()` takes 8 off a kicker and 6 off a punter, unless an overall is pinned (`ovrAdj`, from a roster file). Kicking itself reads the raw ratings.
- Auto cut (`keepScore`, offseason.js): rating, depth spot, age and upside, last season, years left, dead money and overpay.
- CPU front offices (Dec 25): draft weighs how much better a prospect is than the man there (QB double); re-signing keeps starters first and 33-35 year old stars; roster room cuts use keepScore; free agency goes after a man 8+ better than anyone at the spot.

**Owner (Dec 26):** `franchise/owner.js`: three goals a season (fit to the roster's strength) and job security, judged in `advance` at season end; shown in Team Status on the hub. At 0% when a season is judged you're fired (`settings.noFire` turns it off: New Franchise option and the League tab's Owner tile); you pick one of the three weakest teams in the same league and start at 60%. Not in career or single-season mode. tests/owner.test.js.

## Dec 26: kicking specialists
- A team with a long snapper keeps one: no cut, trade or release of the last (`lastSnapper`, data/rosterOps.js).
- **No player is made up where the roster file had none** (K, P or LS): `ensureSpecialists` only covers a hurt one. A stand-in does the job badly (sim/kicking.js `standIn`): K / P get capped ratings and less range; a non-LS snap is slow, 24% high or low, 6% lost (live ball). `kickWarning` says why on the Gameday tab and depth chart. quicksim.js throws away field goals and extra points to match.
- Measured Dec 26 (300 CPU plays each): FG 42 yd 91% normal, 59% no LS, 37% no K; XP 98 / 78 / 57%; punt 45 yd, 29 yd with no P. Simmed games (4000): points 22.9 normal, 21.5 no LS, 20.7 no K, 20.0 with none of the three; no P gives the other side +1.1.
- The kicker is claimed before his holder (sim/play.js): with no punter the holder used to take the kicker and a halfback kicked.
- Still made up at franchise start: practice squads and the optional 800 extra free agents. CPU teams still sign a K / P in the offseason from the free agents.

## Dec 26, tester round 2
- One season (`mode === 'season'`) asks no franchise style (basic) and its hub has no scouting, contracts, cap or Hall of Fame.
- In season a trade may not push the active roster past 53 (`health.tradeFits`).
- A scout's shown range is ±4 and always holds the real overall.
- Leaving the franchise from an offseason screen asks first and clears `screens.extraButtons`.
- Quick-sim games tie about once a season.

## Phone career: your own player (Dec 27)
Dec 28: career is open to every phone player. Franchise, season, tournament, online and daily stay closed (`phoneClosed()` in main.js; `careerOnly` hides the rest of Seasons & More).
Phones only (`settings.readyUp`): every snap your player is on waits for READY with one line saying his job (`jobLine` in game/playArt.js). A route runner is moved by the stick only (`sim.manual`); after the throw the stick does nothing; CATCH (a possession catch underneath) is the one button while the ball is yours. Computers play career as before. A backup goes in on his side's 2nd, 5th, 8th drive.


## Career play grade and calling for the ball (Dec 27)
`game/playGrade.js`: `session.grade` starts at `f.career.trust` (65 new) and moves on every snap your man is in (routes, open, catches, runs, blocks; QB and defense too). `sim.cfg.favor` adds -1.2..+1.4 to your man in `evaluateTarget` (ai/qb.js). `matchToResult` carries the score home as `line.playGrade`; `awardCareerGame` sets `c.trust` (60% this game). Simmed games leave it alone. The backup job is still won on stat grades. A career receiver on a route presses Y (phone: CALL FOR BALL, the context button; `canCallBall`, `sim.ballCall`) and the CPU QB throws to him as soon as his drop allows, covered or not.

## Quarter length per week (Dec 28)
Gameday tab button "Quarters: N min" (also career and season) sets `f.settings.quarterMinutes`, kept until changed. Quick sims are always full length. Measured with `npm run games`: per team 6 pts / 95 yds at 2 min, 13 / 190 at 5, 24 / 324 at 15, so short games give your players fewer stats than simmed ones and long games do not inflate them; nothing is rescaled.
