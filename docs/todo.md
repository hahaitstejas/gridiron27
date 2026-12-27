# To-do list (the owner's open requests)

One place for everything asked for and not done yet. Newest asks at the top of each part.
Tick an item off (move it to Done) only when it's in the game and checked.

## Now: plays (the owner, Dec 16: finish the plays first, start nothing else)
- [x] Offense playbook from the play pictures: ~8,700 plays (renamed Dec 24 to names made from the play data).
- [x] Defense playbook from the play pictures: all 1,438 plays / 88 formations (90 copies removed Dec 23, old ids in `playbooks/aliases.json`), renamed Dec 24 (keep special teams `st_*`).
- [x] Last unreadable pictures: 3 Pistol Bunch TE plays written by hand, goal line 5-3 read; 9 are the site's blank placeholder (nothing to read).
- [x] Smart-coach Suggested: more variety with the big book (one of each play name).
- [x] Drop or update tools/genplays.mjs (dropped Dec 16).

## Next (asked Dec 16)
- [x] More cut-scenes between plays (Dec 24): players on the bench looking at a tablet, coaches talking to players, players sitting and
      talking, drinking from cups. Less "play after play with nothing in between"; the little things make it feel premium.
- [x] Field goals: moving the aim up no longer adds range (Dec 24).
- [x] Kick meter: 1.3 s up on a chip shot, 0.79 s from 60 yds, never faster (Dec 24).
- [x] CMU motion library (Dec 26): tried the running clips; no visible difference on the field, so the hand-made ones stayed.

## Earlier asks still open
- [x] Play-call screen like the owner's reference (right-hand picture): tabs FORMATION / CONCEPT / PLAY TYPE / PLAYER /
      PERSONNEL GROUP / FAVORITES / RECENT on LB/RB, family list with uses % and avg yds, "TRIO - 2 PLAYS" header with the
      alignment as numbered dots, KEY PLAYERS with a star, the bottom hint bar, a "SELECT A PLAY" rail. Our own styling.
- [ ] Tackles look more real (all kinds).
- [x] Hit stick: a big hit you can see, knocked back a couple of yards, the hitter celebrates.
- [x] Players glide: running should look like running (feet plant, stride matches speed).
- [x] Fumbles: a free man scoops and runs (checked Dec 26: 9 of 21 recoveries are scoops, some go a long way); nobody just stays down.
- [ ] Ball in the hands / tucked arm for receivers, picks, backs, QBs.
- [ ] Speed: a 97 speed WR is never run down from behind by an 80 speed LB.
- [x] Sideline catch camera; a defender in the touchdown shot. (Motion blur left out: High already blurs fast swings.)
- [ ] Catch timing and huddle order follow-ups.

## Later (the owner, Dec 25: not until tackles, animations, running, returns and punishing mistakes are good)
- [x] Daily challenge (Dec 26): Quick Play → Daily, or ?daily. Same situation for everyone by date; score and share text.
- [x] Share a clip (Dec 26): Make Clip button on any replay saves or shares a short upright video with the game's name. Has sound (Dec 26).
- [ ] Play a friend by link (built Dec 26, greyed out until supabase/linkgames.sql is run and PLAY_BY_LINK in src/online/config.js is true): send a link, they tap, the game starts.
- [x] Timed goal-line push on QB sneaks.
- [x] Rivalries and loud home crowds: slight screen shake and less clear audibles for the away offense (shake has an off switch).
- [x] Coach mode: call plays only, also a franchise start choice; sideline view by default, switch to the normal view.
- [x] Pressure kicks: very small shake, faster needle in loud away games and must-make kicks (off switch; never under 0.79 s up).

## Done recently
- Nickel / safety blitzers line up near the line (3.5 yds off the ball).
- Light-blue lines in the play pictures read as pre-snap motion.
- Dec 25: Quick Match: a game against a random player, 30 second search, username only, through the server. quickmatch.sql run; tested on the real server.

## Left from the Dec 27 phone sweep (small)
- [ ] Extra point card says "Field goal"; with Easy play menu off, Suggested shows no go-for-2 play.
- [ ] Draft list shows under two rows on a phone; school names run into the Age column on Draft Scouting.
- [ ] Skills Drills / Scenarios from the main menu: BACK lands on Practice setup. Lesson pause menu is titled Practice.
- [ ] DELETE / SHARE CODE / DECLINE buttons show with nothing to act on; "Flip play" opens a panel with one row.
