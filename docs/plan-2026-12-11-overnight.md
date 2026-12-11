# Overnight plan, Dec 11 2026

The owner: keep working, never stop. Priorities: tackling, catching / being able to tell what happened on a play, play art like the
reference shots; then anything good for the game: animations, graphics, gameplay bugs and features, every mode.
Each item: tests (vitest; sim / bot / games for gameplay; smoke for visuals), commit, push to main, tick it here.
~100 items: the list is the plan, not a promise.

## A. Tackling (top priority)
| # | Item | State |
|---|------|-------|
| A1 | Wrap-up tackles (runner drives on with the tackler hanging on) | done |
| A2 | Ankle / shoestring trip: a diving tackler from behind clips the feet, runner stumbles 1-2 steps and falls forward | |
| A3 | Hip drag: from the side, the tackler swings the runner around by the hips (runner rotates as he falls) | |
| A4 | High wrap / shoulder-pad yank on a runner in the open from behind (horse-collar look, no foul unless the rule fires) | |
| A5 | Gang tackle push: a second defender into a wrap adds a shove (the pile moves 0.5-1 yd) | |
| A6 | Stumble recovery: a glancing hit or a trip that does not finish makes the runner stagger and touch the turf with a hand, then carry on | |
| A7 | Runner falls forward for extra yards when tackled going downhill (lean, reach the ball out) | |
| A8 | Ball reach over the goal line / first-down line while falling | |
| A9 | Push out of bounds at the sideline: a shove, the runner stumbles out | |
| A10 | Tackler / runner landing order: the tackler lands on top, not through him (no clipping into the body on the ground) | |
| A11 | Missed tackle animation: a defender who whiffs dives and lands past him | |
| A12 | Big hit readability: a short slow-down of the animation clock on the hardest hits (render-side only) | |
| A13 | Tackle variety stats: measure the share of each tackle style in CPU games, keep a mix | |
| A14 | Goal-line pile: short-yardage plays end in a pile with bodies pushing | |

## B. Catching and reading the play
| # | Item | State |
|---|------|-------|
| B1 | Incomplete passes: the ball keeps flying and bounces on the turf, so you see it fall | |
| B2 | Catch secured beat: the ball snaps into the hands, then a visible tuck to the chest before he turns | |
| B3 | Sideline toe-tap pose (feet dragging in) on catches within a yard of the sideline | |
| B4 | Diving catch for low / far balls (lay out, land on the belly with the ball) | |
| B5 | Over-the-shoulder catch on deep balls from behind | |
| B6 | Pass breakup: the defender's hand hits the ball and the ball changes direction visibly | |
| B7 | Drop: ball pops up off the hands and tumbles to the ground | |
| B8 | Interception: defender high-points / undercuts, then runs with it tucked | |
| B9 | Contested catch: both players' hands on the ball, wrestle on the way down | |
| B10 | Receiver reaction on a catch for a first down (points upfield) | |
| B11 | QB reaction to a pick (hands on helmet) / to a TD (arms up) | |
| B12 | Official signals: incomplete wave timed with the ball landing; first-down point; TD arms | |
| B13 | Out-of-bounds catch: the official's incomplete signal and the receiver's frustration | |
| B14 | Camera holds a beat on the end of a play before the huddle walk | |
| B15 | Ball spin / spiral visible in flight; wobble on a pressured throw | |
| B16 | Fumble readability: the ball pops out visibly, players dive on it, a pile, the official points | |

## C. Play art like the references
| # | Item | State |
|---|------|-------|
| C1 | Block chevrons | done |
| C2 | Zone strokes: comet-like partial arcs (bright head, fading tail), not full loops | |
| C3 | Zone label placement: inside the ring, toward the back | |
| C4 | Route bands: sharper corners (miter joints), consistent thickness, a crisp dark edge | |
| C5 | Route colors by receiver button with the button icon at the route start (X / Y / A / B / RB circles) | |
| C6 | Man coverage: thin line to the receiver with a small marker | |
| C7 | Blitz lines: thicker red with a head into the gap | |
| C8 | Play art fade in / out with a short grow from the player | |
| C9 | Defensive hot route menu shows the new art | |

## D. Animation
| # | Item | State |
|---|------|-------|
| D1 | QB dropback footwork: 3/5/7-step drops with a hitch | |
| D2 | QB throw variety: on the run, fading, side-arm under pressure | |
| D3 | Receiver release off the line: a hand swipe vs press | |
| D4 | RB handoff mesh: arms open, ball placed, both arms close | |
| D5 | OL pass set: kick slide steps, punch | |
| D6 | DL get-off: first step burst from the stance | |
| D7 | Celebrations: more variety after sacks / picks / TDs | |
| D8 | Idle at the line: defenders shifting, pointing, calling out | |
| D9 | Huddle break and walk-up variety | |
| D10 | Players getting up: roll over, push up, one knee, then stand | |
| D11 | Juke / spin readability: a stronger plant and turn | |
| D12 | Stiff arm landing on the defender (contact pose for him too) | |
| D13 | Kicker / punter approach steps | |
| D14 | Referee positioning and walk-off of penalty yardage | |
| D15 | Coaches on the sideline reacting to big plays | |

## E. Camera / presentation
| # | Item | State |
|---|------|-------|
| E1 | Carry / pass camera (done), more matching to gameplay1-8: push-in on tackles, swing on sacks | |
| E2 | TD camera follow through the end zone, then the celebration | |
| E3 | Replay angle presets that mirror broadcast (end zone high, sideline low) | |
| E4 | Kickoff camera: high behind the kicker, then drop behind the returner | |
| E5 | Punt camera similar | |
| E6 | Two-minute warning cut and quarter break cut | |
| E7 | First-down marker line pulse when a play gains the first down | |
| E8 | Down-and-distance tag: show "FIRST DOWN" style chip for 1 s after a first down | |
| E9 | Coin toss cut-scene before kickoff | |
| E10 | Injury cut-scene: trainers come out, player helped off | |
| E11 | Halftime / end of game stadium shot | |

## F. Graphics
| # | Item | State |
|---|------|-------|
| F1 | Turf wear / divots where plays happen (darker trampled grass) | |
| F2 | Ball shadow / contact shadows under feet | |
| F3 | Jersey cloth wrinkles moving with the pose | |
| F4 | Helmet reflections / visor tint variety | |
| F5 | Stadium lighting: night light pools on the field | |
| F6 | Crowd: more motion on big plays (standing / arms) | |
| F7 | Sideline: more props (benches, heaters, tables, cameras) | |
| F8 | Field paint: logo at midfield crisper (mip bias), yard numbers | |
| F9 | Sky / weather: clouds in day games | |
| F10 | Rain on the camera (drops), snow buildup on the field edges | |
| F11 | Sweat / dirt progression visible on uniforms | |
| F12 | Player shadows softer at long range (shadow cascade tuning) | |

## G. Gameplay
| # | Item | State |
|---|------|-------|
| G1 | Edge rushers at OLB (done) | done |
| G2 | Field goal clock (done) | done |
| G3 | Run blocking: second-level blocks on linebackers | |
| G4 | Pursuit angles: defenders don't run straight at the runner | |
| G5 | Zone defenders break on the throw | |
| G6 | QB scramble AI: throw on the run, slide | |
| G7 | Fatigue visible: tired players hands on hips (exists?) and slower | |
| G8 | Penalty variety: holding on runs, illegal block in the back on returns | |
| G9 | Audible AI for the CPU offense vs blitz looks | |
| G10 | Kick return blocking lanes | |
| G11 | Punt coverage: gunners, fair catch decisions | |
| G12 | Onside kick realism | |
| G13 | Two-point play calls by situation | |
| G14 | Clock: spike / kneel edge cases, run-off after penalties in the last minute | |
| G15 | Stat sanity check across 20 games (yards, comp %, sacks, INTs, penalties vs NFL averages) | |

## H. Modes and UI
| # | Item | State |
|---|------|-------|
| H1 | Two-player kickoff camera (done) | done |
| H2 | Hold-to-show stunts / blitz on play-call cards | |
| H3 | Practice mode: pick any play for both sides | |
| H4 | Franchise: weekly game plan / opponent tendencies card | |
| H5 | Franchise: player of the game after each game | |
| H6 | Career: per-game grade for your player | |
| H7 | Post-game: highlights reel of the top 3 plays | |
| H8 | Settings: camera height / zoom slider | |
| H9 | Pause menu: instant replay of the last play directly | |
| H10 | Online: rematch / reconnect checks | |
| H11 | Drills: tackling drill | |
| H12 | Scenario: new "goal line stand" variants | |

## I. Bugs / robustness
| # | Item | State |
|---|------|-------|
| I1 | Fuzz runs clean after each gameplay change | |
| I2 | Check foot sliding on new poses (drive / wrap) | |
| I3 | Check the ball never sits outside a carrier's hands in replays | |
| I4 | Long-session memory: 3 games in a row, heap flat | |
| I5 | Console errors across every menu (smoke extension) | |
