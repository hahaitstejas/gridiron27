# Gridiron 27

A 3D American football game you play in your browser. Controller or keyboard. All teams, players and leagues are fictional.

## Play now

**[▶ hahaitstejas.github.io/gridiron27](https://hahaitstejas.github.io/gridiron27/)**: no install, no account.
Also on **[itch.io](https://hahaitstejas.itch.io/gridiron-27)**. Desktop Chrome, Edge or Safari.

Press any button, pick **Play Now**, choose two teams, play. Your first game shows the basic controls; press **H** in a
game for all of them. Saves stay in your browser.

## Your own league: one file

The whole league is **one spreadsheet**, `league.csv`: teams, colors, logos, rosters, ratings, depth charts, coaches,
uniforms, stadiums, schedule, free agents. Get it from **Edit League → Rosters → Spreadsheets → Export everything as one file**, fill it in,
and import it back. The top of the file has a README section that explains every column, so you can hand the file to an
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

- **Quick Play**: any two teams, vs the CPU (4 difficulties) or a friend on one screen (no peeking: calls stay hidden).
- **Franchise**: seasons, playoffs, trades, free agency, contracts and the cap, the draft, the offseason. Also a single
  season, a tournament and **Career** (one player, earn your way up).
- **Practice**: any play from any spot, skills drills with medals, late-game scenarios.
- **Edit League**: rosters, ratings, teams, logos, uniforms, depth charts, your own plays.
- **Online**: Community Files (download leagues other players made, like them, share yours) and Cloud Saves (your leagues
  and franchises on any computer). An account is optional: only these need one.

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

**Your own league (local copy):** `npm run export-league` writes `public/local/league.csv` (the same one file, plus the
separate sheets); edit it in any spreadsheet app (or have an AI fill it in) and reload. That folder never leaves your computer.

Developers: see [CLAUDE.md](CLAUDE.md) for architecture, data formats and tests. Credits for third-party art and motion
data are in Settings → Credits and [src/assets/CREDITS.md](src/assets/CREDITS.md).

© 2026 hahaitstejas. All rights reserved (see [LICENSE](LICENSE)).
