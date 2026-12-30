# To-do list (the owner's open requests)

One place for everything asked for and not done yet. Newest asks at the top of each part.
Tick an item off (delete it; the log keeps the record) only when it's in the game and checked.

## Next (asked Dec 16)

## Earlier asks still open
- [ ] Tackles look more real (all kinds).
- [ ] Ball in the hands / tucked arm for receivers, picks, backs, QBs.
- [ ] Speed: a 97 speed WR is never run down from behind by an 80 speed LB.
- [ ] Catch timing and huddle order follow-ups.

## Later (the owner, Dec 25: not until tackles, animations, running, returns and punishing mistakes are good)
- [ ] Play a friend by link (built Dec 26, greyed out until supabase/linkgames.sql is run and PLAY_BY_LINK in src/online/config.js is true): send a link, they tap, the game starts.

## Left from the Dec 27 phone sweep (small)
- [ ] DELETE / SHARE CODE / DECLINE buttons show with nothing to act on; "Flip play" opens a panel with one row.
- [ ] Offseason free agency: the "Your roster" boxes are cut off at the bottom. Lesson 4 card covers the start of the kick hint.
- [ ] Career games log "NaN pose fixed" in the console (repaired on the spot, nothing seen on screen).

## Review findings, Dec 30 (not fixed yet)
For the tackle and animation batch:
- Tackle mix is 53% wrap: the wrap pose matters most.
- Replays drop `ballArm`, `reachOut`, `protect`, `wrapOn` and similar (`src/replay/replay.js`).
- Standing men are kept off men who are `down`, not off men lying in tackle, smother or slide poses (`render/presentation.js`).
- The drive-arm pose in `render/players.js` never runs (overridden later in the file).
- Some wraps never close their tackle log (`sim/play.js`).
- Looks: flat lying poses and piles, stiff standing catch, upright line play, heads overlapping on the hit stick, foot slide on two-man tackles and missed dives, no cut or plant clips, stiff idle men.
Owner's call (balance or rules):
- Dead leg and juke are worse than no move; Protect and Breakdown cost nothing; pass rush button mashing may be too strong.
- Swat (A) moves your defender by itself, against the "no stick = he stops" rule.
- No way to retire in career mode. League teams drift toward equal strength over many seasons. Saves grow about 0.1 MB a season.
