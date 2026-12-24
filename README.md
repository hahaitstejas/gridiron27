# Gridiron 27

**A free Madden alternative that runs in your browser.** Full 3D American football: no download, no account, no ads.
Controller or keyboard. All teams, players and leagues are fictional.

## [▶ Play now, free](https://hahaitstejas.github.io/gridiron27/)

Desktop Chrome, Edge or Safari. Also on [itch.io](https://hahaitstejas.itch.io/gridiron-27).

![A snap in the afternoon sun](docs/screens/day.jpg)

| Snow | Night |
|---|---|
| ![Snow game](docs/screens/snow.jpg) | ![Night game](docs/screens/night.jpg) |

## Why play it

- **Free.** Open the link and you're playing.
- **Deep playbook.** About 8,700 offense plays and 1,500 defense plays, plus your own.
- **Franchise and Career.** Draft, trades, free agency and the salary cap, or one player working their way up.
- **Play your friends.** On one screen or online, including online franchise leagues.
- **Make it yours.** Edit teams, rosters, logos, uniforms and stadiums. The whole league fits in one spreadsheet.
- **Physical football.** Tackled players fall with real physics, runners fight through wraps and piles get pushed.

## First game

1. Press any button, pick **Play Now**, choose two teams.
2. New to it? **Quick Play → How to Play** has four short lessons.
3. Press **H** in a game to see every control. Saves stay in your browser.

Found a bug or want something added? [Open an issue](https://github.com/hahaitstejas/gridiron27/issues/new).

## Your own league: one file

The whole league is **one spreadsheet**, `league.csv`: teams, colors, logos, rosters, ratings, depth charts, coaches,
uniforms, stadiums, schedule, free agents. Get it from **Edit League → Rosters → Spreadsheets → Export league.csv**, fill it in, and
import it back the same way. The top of the file has a README section that explains every column, so you can hand the file to an
AI (ChatGPT, Claude, …) and ask it to *"fill this in with my custom league"* or *"design uniforms for these teams"*.

## Controls (the essentials)

| | Controller | Keyboard |
|---|---|---|
| Move · sprint | Left stick · RT | Arrow keys · P |
| Pick a play · snap | X / A / Y · A | J / K / I · K |
| Throw to a receiver | his button (tap = lob, hold = bullet) | K L J I O (A B X Y RB) |
| Juke · truck | Right stick ◀▶ · ▲ | W A S D |
| Switch defender | B | L |
| Timeout · pause | View / both triggers · Menu | G · Enter / Esc |

Keyboard buttons: A = K, B = L, X = J, Y = I, LB = U, RB = O, LT = Y, RT = P, LS click = Shift, RS click = E,
D-pad = 1 2 3 4, help = H. Rebind any of them in Settings → Button Mapping.

Everything else (audibles, hot routes, coverage calls, rush moves, catch types) is on **H** (pauses the game and opens the controls) and in
Settings → Controls (every control, by situation).

## Modes

- **Playbook**: about 8,700 offense plays in 420 formations and 1,500 defense plays, plus your own.
- **Quick Play**: any two teams, vs the CPU (4 difficulties) or a friend on one screen (no peeking: calls stay hidden).
  **This Week's Games** sets up a game from your league's real schedule.
- **Franchise**: seasons, playoffs, trades, free agency, contracts and the cap, the draft, the offseason. Pick **Basic**
  (mostly games) or **Advanced**: player personas, a deal room for contracts (signing bonus, no-trade clause, incentives,
  dealbreakers), a 48-hour free agent frenzy, and a front office desk where you can hand jobs to your GM. Also a single
  season, a tournament and a fantasy draft.
- **Career**: one player, earn your way up. The club runs itself (it can trade or release you); when you're on the
  sideline the game sims ahead to your next snap.
- **Practice**: any play from any spot, skills drills with medals, late-game scenarios.
- **Edit League**: rosters, ratings (set any player's or team's overall), teams, logos, uniforms, stadiums, depth charts,
  your own plays and draft classes.
- **Online** (an account is optional: only these need one): play a friend online (with rematches and spectators),
  online franchise leagues with friends, leaderboards for drills and scenarios, Community Files (leagues, playbooks,
  team looks and draft classes other players made) and Cloud Saves.

## In a game

Call plays by what they do (quick passes, play action, screens, zone or man blitzes…) or by formation, star your
favorites. Hold RT at the line to see your play drawn on the field. Adjust at the line: audibles, hot routes, motion, pass protection, fronts and coverage, substitutions
(D-pad ▼). Stars have abilities that switch on when they meet a goal in the game (hold RT to see them). Hits
are physical: tackled players fall with real physics, runners fight through a wrap, and teammates push the pile. Weather, night
games, injuries, penalties you accept or decline, challenges and booth reviews, measurements on close spots, and
broadcast touches like coordinator cuts, a touchdown crowd cut-away and prime-time scorebugs.

## Run it yourself

Needs [Node.js](https://nodejs.org) 20.19+.

```bash
git clone https://github.com/hahaitstejas/gridiron27.git
cd gridiron27
npm install
npm run dev
```

Then open **http://localhost:5173**. No internet later? `npm run build:offline` makes one file,
`dist-offline/Gridiron27.html`, that you can double-click anywhere.

**Your own league (local copy):** `npm run export-league` writes `public/local/league.csv` (the same one file); edit it in
any spreadsheet app (or have an AI fill it in) and reload. That folder never leaves your computer.

## For developers

Three.js + Vite, plain JavaScript. The game rules (`src/core`, `sim`, `ai`, `game`, `data`) never touch the screen, so they run and
test without a browser; `src/render` draws, `src/ui` is menus and the scorebug.

| Folder | What's in it |
|---|---|
| `src/` | the game |
| `tests/` | `npm test` |
| `tools/` | headless games and checks (`npm run sim`, `npm run games`, `npm run fuzz`), film and screenshot scripts |
| `art/`, `tools/blender/` | the player model's source files and the scripts that build it |
| `supabase/` | database setup for the online features |
| `docs/` | the current plan and its log |

See [CLAUDE.md](CLAUDE.md) for the rules and the map, and [docs/notes](docs/notes) for the details.

Credits for third-party art are in Settings → Credits and [src/assets/CREDITS.md](src/assets/CREDITS.md).

Gridiron 27 is an independent, original game. It is not affiliated with or endorsed by Electronic Arts, the NFL or the
NFL Players Association. Madden NFL is a trademark of Electronic Arts.

© 2026 hahaitstejas. All rights reserved (see [LICENSE](LICENSE)).
