# Online franchise with friends (UPDATE 7.0)

One shared league in the cloud; each friend runs a team. Friend vs friend games are played online, everything else is
simmed, and the league owner advances the week.

## One-time setup (the user)
Run `supabase/leagues.sql` once in Supabase → SQL Editor (after `schema.sql` and `friends.sql`). It adds the tables, the
private `leagues` storage bucket and the rules (row-level security). Until then Online → Leagues shows an error from the server.

## How it plays
1. **Create** (Online → Leagues → Create a League): a name, then your team. The league starts from a copy of your current
   league (rosters, logos, uniforms); your own league is untouched.
2. **Invite** (league page → Invite a Friend, owner only): friends from Online → Friends. They see the invite in Online →
   Leagues, pick a team nobody runs, and they're in. The owner can remove members (Members); members can leave.
3. **Each week** the league page shows your game:
   - against another friend: **Play <name>** sends them a challenge with the league game in it (both teams with both
     players' depth charts, injuries, weather, playoff rules). The other side sees **Play <name> Now**. It's the normal
     online game (lockstep). When it ends, both computers post the same result; the first one counts.
   - against a CPU team: nothing to do, it's simmed.
4. **Advance the Week** (owner): takes the posted results, every member's depth chart, sims everything else (and, if the
   owner says so, friend games nobody played), moves the week / round on and uploads the new league file. After the last
   game, progression, contracts and free agency run by themselves and the league stops at the draft.
   **The Draft:** friends pick when their team is up (league page → The Draft); CPU teams pick by themselves. The owner can
   let the CPU make an absent friend's pick, or use Finish the Draft for all that's left. Then cut-downs and next season.
5. **Live:** the league page redraws itself when the owner advances or a result comes in (`watchLeague`, Realtime).
6. **My Depth Chart**: your starters, saved for your team (used when the owner sims and in your online games).

## How it's built
- `src/franchise/onlineLeague.js` (pure, tested in `tests/onlineLeague.test.js`): the league is a normal franchise with
  `userTeam = -1` and `f.online.humans` (team indexes run by people). `weekStatus`, `gameKey`, `advanceOnline` (results in,
  sim the rest, advance, `autoOffseason`), `applyMoves` (members' depth charts), `resultFrom`. The engine keeps human teams'
  depth charts in the weekly CPU rebuild and copes with no single user team (trade offers, season history).
- `supabase/leagues.sql`: `online_leagues` (owner, name, version, status), `league_members` (user, team, invited / joined),
  `league_results` (game key → result), `league_moves` (a member's depth chart), the `leagues` bucket (`<id>/league.json`,
  members read, owner writes), `league_role()` for the rules, and a challenge rule so league mates can play each other even
  if they aren't friends.
- `src/online/backend.js`: `listLeagues`, `createLeague`, `leagueMembers`, `inviteToLeague`, `joinLeague`, `leaveLeague`,
  `removeFromLeague`, `deleteLeague`, `downloadLeague`, `uploadLeague` (refuses if the version moved: `expect`),
  `postLeagueResult`, `leagueResults`, `clearLeagueResults`, `saveLeagueMove`, `leagueMoves`; Supabase and the localStorage mock.
- `src/ui/onlineLeague.js` (`OnlineLeagueUI`): the screens. League files carry their own league / conference names;
  `withInfo` reads and writes them without touching the player's own.
- main.js: league games start with the invite's `opts` (injuries, weather, playoff rules), and `postOnlineLeagueResult`
  posts the result at game over.

## Checked
- Engine: two full seasons + offseasons with 8 human teams, results posted for every friend game, the league saved and
  loaded every few weeks; waiting on unplayed friend games; a member's depth chart survives the weekly CPU pass.
- Browser, mock backend (`?mockOnline`): two accounts become friends → create → invite → join (the owner's week-1 opponent)
  → Play sends a league challenge (the owner's page shows Play … Now) → a result is posted → the owner advances: Week 2, the
  score in the league file, both teams listed as human. No page errors.
- Not yet checked live (needs `supabase/leagues.sql` run): the real two-computer league game.

## Not yet (ideas for later)
- Trades for members; scouting points and pick trades in the online draft.
- Playing your CPU games yourself instead of simming them.
