# Notes: Accounts, community files, online games, online leagues

Moved from CLAUDE.md on Dec 24 2026, word for word. Where notes disagree, the newest date wins, and the rules in CLAUDE.md win over all of them.

### Online (UPDATE 6.0, `src/online/`, `ui/online.js`; UI side only: the sim never sees it)
"Still in testing" box (Dec 25, `.testing-tag`): untested modes carry it (main-menu Friends and Leagues cards, Online hub Friends and Leagues tiles). Remove when real players have tried them.
Supabase (`supabase/schema.sql` + `supabase/README.md` = the one-time project setup, done Dec 2026: project `clnugyyjwlbkccgesnsx`; `src/online/config.js` holds the project URL
and the public anon key, overridable by `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`; empty = online off, the Online screens say
so). `online/backend.js` is one interface with two implementations: Supabase (`@supabase/supabase-js`, imported lazily only when
keys exist; never in the offline file) and a localStorage mock (`?mockOnline` or localStorage `g27.mockOnline` = '1'; tests and
trying the screens). Accounts are username + password (optional, only online features need one): Supabase logins are email based,
so a username maps to `<name>@players.gridiron27.app` (the project has "Confirm email" off); a trigger makes the `profiles` row.
Home menu → Online (`MODES` in screens.js, rail icon `globe`; cards Community Files / Leaderboards / Friends / Cloud Saves / Account): Community Files (`OnlineUI.community`: columns File / Type / By / Date / Downloads / Likes / Size, ◀▶ + X sort them via sortable.js on the fetched list (newest first); type tabs on LB/RB (Dec 2026, the owner's call: `SORTS` = All / Rosters (= leagues) / Playbooks / Draft Classes / Team Looks / My Uploads, `listFiles({ kind })`). Draft classes upload as kind 'draft' with a `draft-` file name (`tag`); a database without extras3.sql refuses that kind, so they go up as kind 'league' and `listFiles` reads the draft- name back as a draft class, Y search, Menu shares the current league, or a league.csv picked from disk (`shareCsv`, Dec 2026: applied to a copy of the current league like Spreadsheets → Import, your own league / league info untouched) (only full leagues: `notFull` = 2+ teams, 40+ players and a depth chart each, checked on upload and download) = `serializeLeague` without the franchise, A = Download
& Play (→ `LeagueUI.adoptLeague`: a new save slot; downloaded text is `clean`ed of `<` `>` first: some screens build HTML from names)
/ Like / Report (5 hide a file) / Delete your own), Cloud Saves (`OnlineUI.cloud`: back up the current league, A downloads a save
into its slot and loads it = `LeagueUI.loadSlot`; while signed in every league save backs up by itself 20 s later:
`cloudAutoBackup` → `league.onSaved`), Account (`OnlineUI.account`). Saves upload with `cacheControl: '0'` (the storage CDN served the old copy after an overwrite). Checked live (Node, `NODE_USE_ENV_PROXY=1`): sign up / in / out, duplicate names, cloud save push / pull / overwrite / delete, share / search / download / like / report / delete, and the row-level security refusing direct anonymous writes. Bug reports + feedback (UPDATE 6.0, `supabase/extras.sql`): `online/bugReports.js` `installBugReports(gameContext)` (main.js) sends
uncaught errors / unhandled rejections from BUILT games only (`import.meta.env.PROD`; never dev or tests) to `error_reports` (each message
once per session, max 10, browser noise skipped) with `GAME_VERSION`, the build mode and a small snapshot (screen, session state, mode,
quarter, clock, down, yard line, score, play id); `feedbackFlow(context)` in ui/online.js (pause menu Send Feedback, home → Settings card)
= `choose` (Bug / Idea / Other, ui/dialog.js) + `ask` → `feedback`. Both tables are insert-only for players; read them in the Supabase
dashboard (Table Editor). Sharing more than leagues (UPDATE 6.1, `ui/sharePacks.js`): Menu on Community Files asks League / My
Playbook / A Team Look; a playbook pack = your custom plays, routes, defenses and starred plays (`applyPlaybookPack` adds the ids you
don't have and re-registers them), a team look = one team's colors, logo, uniforms and stadium (`applyTeamLook(t, p, { names: false })`
on your play-as team; names stay so abbreviations never clash); the list tags them [Playbook] / [Team look] and A offers Add to My
Playbook / Use on My Team. Team looks need `supabase/extras2.sql` (adds 'look' to the kind check). Leaderboards (UPDATE 6.0, `public.scores` + `submit_score` in extras.sql): `BOARDS` in ui/online.js = every drill + scenario;
the drill / scenario result screens post the score when signed in (`postScoreLine` → `.dr-online`: "your best N · #rank"; scenarios
only on a win, `scenarioPoints` = 1000 + 10·margin + seconds left) and get a Leaderboard button; `OnlineUI.leaderboards(i, back)`
(home → Online → Leaderboards, LB / RB = board, top 25 + your own rank row). Backend: `submitScore` / `topScores`. Friends (UPDATE 6.0, supabase/friends.sql, `OnlineUI.friends`): challenges for you, friend requests, friends (green ONLINE NOW from
Realtime presence, else "seen N min ago" from `profiles.last_seen`, a 60 s heartbeat), requests you sent; A = accept / decline /
challenge / remove (confirm), Menu = add by username. `startSocial` (ui/online.js, at boot) keeps one Realtime channel per signed-in
player (`watchSocial`: presence + postgres_changes on friendships / challenges) and pops up "X challenges you" in the menus.
Test accounts made Dec 2 2026: TestFriendA27 / TestFriendB27 (delete in the Supabase dashboard when done).
Online games (UPDATE 6.0, first playable version): `ui/onlineGame.js` `OnlineGameFlow` = Friends → Challenge → Team Select → an
invite (`challenges.settings`: both teams' data via `teamsToWire` (embedded photos stripped), the game settings, seed, host team)
→ the waiting room (`openRoom(challenge.room)`: Realtime broadcast; the joiner says ready, the host says start) → `startGame(p,
{ online: { me, other, teams } })` on both computers. `online/netplay.js`: `Lockstep` (one encoded frame per 60 Hz tick per team,
scheduled `DELAY` 8 ticks ahead, batched; a tick runs only when both teams' frames are in, else WAITING FOR YOUR OPPONENT) +
commands stamped on a tick (`call` = play id / flip, or the whole play for a custom one; `timeout`; `nohuddle`) + a state hash every
120 ticks (`stateHash`, mismatch = out of sync); `connect()` upgrades the room to a WebRTC data channel (STUN only) and falls back
to the relay. main.js `netGame()`: your play-call panel only (`playcall.show(..., { full: true })`, its picks / timeouts / no-huddles
go out as commands), the sim input of a team that still has to call is null by session state (never by the UI), no replays /
freeze frames / camera-driven stick changes online, Menu = leave (confirm), the other side leaving or 25 s of silence ends it.
The HUD hides the opponent's pre-snap menus (`hud.onlineTeam`). tests/netplay.test.js: two sessions through two Lockstep queues
with random delay stay identical for 6000 ticks. Checked live: two browsers, challenge pop-up, both games start, WebRTC opens.
UPDATE 6.1: Menu pauses the game for both (no input goes out; `netStatus` tells the other side paused / halftime / over, shown in
`#netwait`, repeated every 5 s so a long pause never looks like a lost connection; only 25 s of real silence ends the game); the
final screen's Restart is Rematch (`OnlineGameFlow.requestRematch` / `checkRematch`: both ask over the same room, then both start
the same teams with home / away swapped and a new seed; lockstep messages carry the round `r`, early ones wait in `link.early`);
head-to-head record per friend (localStorage `g27.h2h`, Friends screen; since Dec 2026 `noteHeadToHead` / `h2hSync` in ui/online.js
also keep it in the hidden cloud save `_h2h`, merged on sign-in by `mergeHeadToHead`: per friend the record with more games and the
union of the last 10 games; the friend's actions panel has Recent Games).
Reconnects (Dec 2026): the relay doesn't promise delivery and one lost frame message used to stall the game for good (then end
it after 25 s). Now every `f` message carries `ack` (the next tick still needed from the other side), each side keeps what it
sent in `Lockstep.sent` until acked, and a side stuck on a missing tick sends `need` (every 400 ms) → the other re-sends from
there in 60-tick chunks (`resend`). A long silence no longer ends the game: the HUD says CONNECTION TO X LOST · RECONNECTING
(Menu → Leave Game ends it) and play carries on when messages flow again ("Reconnected" ticker). tests/netplay.test.js plays
6000 ticks with 15% of messages lost plus a 3-second total dropout: stays in sync (without re-sends it stalls after 8 ticks).
Spectators (Dec 2026): while in an online game, `setPlaying({ room, vs })` (backend.js) rides on the social channel's
presence, so friends see IN A GAME · vs on the Friends screen and get Watch Their Game (`OnlineGameFlow.watch`). The watcher
joins the game room and sends `watch`; the host (`link.host`, the challenger) answers with the setup in 60 KB `specSetup` pieces
and the input log so far (`link.log`: Lockstep `take().raw` = [tick, a0, c0, a1, c1] per tick), then `streamToWatchers` (main.js)
sends what's new about twice a second, packed (`packLog`: a frame equal to the one before goes as 0). All over the room
broadcast, never the players' direct channel. main.js `startWatch` / `watchGame` run the same GameSession from the log (catch-up
at up to 4x when joining late, Menu / B leaves; no head-to-head or league result for watchers). tests/netplay.test.js: the
host log packed into messages replays into a third session identical tick for tick. Not yet: rejoining after a page reload.

Play by link (Dec 26): `linkHost` / `linkJoin` in ui/onlineGame.js. The room is `g27-link-<32 hex>`, open to anyone with the code (supabase/linkgames.sql, no account, no rows). Both build the game from the code (`linkSetup`), only inputs go over, relay only (no direct connection). Switched on Dec 26 after two browsers played 12 snaps in sync on the real server; `?mockOnline` works in two tabs.

### Online franchise with friends (UPDATE 7.0, docs/online-franchise.md)
Online → Leagues (`ui/onlineLeague.js` `OnlineLeagueUI`): one shared league in the cloud, each friend runs a team. The league is a
normal franchise with `userTeam = -1` and `f.online.humans` (`franchise/onlineLeague.js`, pure: `createOnlineLeague`, `weekStatus`,
`gameKey`, `advanceOnline` = posted results in / sim the rest (friend games only when the owner says) / advance / `autoOffseason`,
`applyMoves` = members' depth charts, `resultFrom`; tests/onlineLeague.test.js). The engine keeps human teams' charts in the weekly
CPU rebuild and copes with no user team (`weeklyOffers`, season history). Cloud: `supabase/leagues.sql` (the user runs it once):
`online_leagues` (version, status), `league_members` (invited / joined, team), `league_results`, `league_moves`, the `leagues` bucket
(`<id>/league.json`: members read, the owner writes; `uploadLeague` refuses a stale `expect` version), `league_role()`, and league
mates may challenge each other. Friend games: Play <name> → `OnlineGameFlow.challengeWith(user, setup)` with every sim setting
spelled out in `setup.p` plus `setup.opts` (unavailable, conditions, noTies, neutral, gameDay) and `setup.league` { id, key, name };
main.js passes `opts` to `startGame` and `postOnlineLeagueResult` posts `resultFrom(matchToResult(match), injuries)` at game over
(both sides post; the first counts). League files carry their own league info: `withInfo` keeps the player's own LEAGUE untouched.
Dev hooks: `__g27.onlineLeagues`, `__g27.online` (the backend module). Not yet: members' trades, playing CPU games yourself.

Dec 24 additions: **Front Office** for every member (`office()` in ui/onlineLeague.js; a league move of kind 'office' = `{ stamp, year, list, keep }`): sign / release / extend moves are
checked by `officeMove` (franchise/onlineLeague.js, the normal rules) on a copy when made and again when the owner advances, worst record first; `weekStamp` keeps last week's list from running
again; `f.online.keep` = who to re-sign first. The CPU no longer trades or swaps men on friends' teams (`friendRuns`, manager.js); it still fills empty spots, free agency and the draft.
Dec 25: **friends draft their own picks** (no database change). The owner's advance stops the offseason at the draft (`inDraft`); members save picks as a league move of kind
'draft' = `{ year, picks: { [pick index]: id }, skip: [] }` (only the owner's `skip` counts = picks given to the CPU). Every computer replays the board from the same file and moves
(`runDraft`, deterministic); `f.online.drafters` = who drafts, fixed at draft start. `league_moves` has no Realtime, so the draft page polls every 6 s. Finish the Draft = `autoDraft`.
The mock backend reloads on `storage`, so two tabs are two players.
**supabase/security.sql** (the user runs it once): `post_league_result` compares both computers' scores (posted / confirmed / disputed), recovery codes reset a lost password (`newRecoveryCode`,
`resetPassword`); without it the game falls back to the old way. Community Files: Preview (`previewRows`) shows what's inside a file first.

Two-player desync check in two tabs (mock backend): `node tools/shots/online-tabs.mjs [seconds] [url]`.
Dec 25: **database part 6** (the owner runs it; add it to `supabase/` once they have). The game asks for `private_rooms()` after sign-in: if it's there, channels are private and
Delete Account works (`deleteAccount` removes files, then `delete_account()`). **Public file sharing is off** (`COMMUNITY = false` in backend.js; part 6 closes the server side; to reopen: flip it, undo part 6's last block, update the privacy page). `uploadCommunity` drops face pictures (`dropFaces`). Privacy page: `site/privacy.html`;
change it when what's stored changes.
Dec 25, updating the site while someone plays: nothing reloads them. A match loads what it needs at boot; a later load of a changed hashed file (Pages answers it with the
page) only skips a nicety (face fit, dusk light). Two versions can't start a game: `__SIM_ID__` (vite.config.js `simId`: sim folders + `netplay.js`) is checked on join, ready and watch.
Dec 25, live two-account run (real server): full games, pause, leave, rematch, 40 s drop, version refusal; a league made, joined, played, simmed a season, drafted by both and into 2028. A reload mid-game
can't rejoin: the host answers the new page's `ready` (new nonce `n`) with `late` and treats the old one as gone. The browser test drove two Chromium processes against `vite preview` + the real Supabase.

Dec 25: **Quick Match** (Online → Quick Match, `OnlineGameFlow.quickMatch`): polls `quick_match(simId)` every 2 s for 30 s, then "No one found right now, try again later." (the owner: no CPU offer).
A match is an 'accepted' challenge row made by `supabase/quickmatch.sql` (run on the server Dec 25; full two-account game tested there, overtime, flags, in sync), so part 6's private rooms let both in. Strangers: both computers build the game from the
server's seed (`quickSetup`: built-in teams, fixed settings, 3 min quarters), so no custom names or pictures cross; `connect({ relay: true })` = never a direct channel; no chat.
Part 6 is now in `supabase/part6.sql` (run on the server). The mock backend has the same matching for two tabs.

Dec 25, internet cut mid-game on the real server (15 s and 75 s): both sides reconnect and stay in step; a player gone for good can be left with Menu → Leave Game.
Rematch asked while the other side was offline got stuck: the ask is now repeated every 2 s until the rematch starts, and a side already in the new game answers a late ask (`OnlineGameFlow.onRematch`, tests/rematch.test.js).

## Roster follows the account (Dec 27)
`rosterSync` (ui/online.js) keeps the current non-franchise league in the hidden cloud save `_roster` (no new SQL). It copies only the side that changed since the last sync (`g27.rosterSync.<user id>`), asks when both did, and only acts on the home menus. Logos that are file paths in `public/local/` cannot travel to another device; pictures stored in the save do.

## Franchises and careers follow the account (Dec 27)
`franchiseSync` (ui/online.js; the pass is `syncFranchises` in ui/franchiseSync.js, tests/franchiseSync.test.js): every franchise save gets `franchise.id` and its own hidden cloud save `_fr-<id>` (about 1.5 MB, no new SQL; `cloudAutoBackup` now skips franchise saves). Same rule as the roster (`rosterMove`, stamps in `g27.frSync.<user id>`), it asks when both sides changed. Anything replaced stays on the device as a "spare copy" save that is not synced unless played. It never writes over the franchise in memory, and a franchise deleted on one device stays deleted there only. A half-played game, settings, tournaments and draft classes do not travel.

### Website plays offline (Jan 1)
`tools/site.mjs` writes `/sw.js` (from `tools/sw.js`, copied to `play/sw.js` for the first version's phones) with every file under `play/` listed; its scope is the whole site so any address opens the game offline (Jan 2: iPhone failed), and adds `site/offline.js` (registers it, shows "Saving..." and "Ready to play offline"). Website only, not itch or the offline file. The page is network first (4 s), so an online player gets the newest version; files are saved-copy first. Face-photo fitting (13 MB) and `.woff` fallbacks are not saved. Online menu actions check `navigator.onLine` in `main.js` (`net`). A new asset folder or a file outside `play/assets` must be added to the list in `site.mjs`.
Settings has a "Play offline" row on the website (`window.g27Offline` from `site/offline.js`): saved state, tap to retry, Home Screen steps on phones.
