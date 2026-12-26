// The sideline scenes and the rule about showing them (the owner, Dec 25: never the same cutscene twice in a game, at most 5
// times in a season). A scene is only its own row when a player would see something different: who, or what they do.
// x along the sideline, z yards off it (8.75 = on a bench), act = pose, at = who he looks at (row index; default the field),
// staff = a man in a polo, cap = helmet off, qb / star = shown as the quarterback / the man who scored, mate = walks in, in turn.
export const SEASON_MAX = 5;

const man = (x, z, act, extra) => ({ x, z, act, ...extra });
const bench = (x, ...acts) => acts.map((a, k) => man(x + k * 1.05, 8.75, a, k % 2 ? { cap: true } : {}));
// The man who scored (or two men) in the middle, teammates coming in around him.
const mob = (x, star, ...mates) => [man(x, 7.2, star, { star: true }), ...mates.map((a, k) => man(x + [-0.95, 0.95, 0, -0.7][k], 7.2 - [0, 0, 0.95, 0.85][k], a, { at: 0, mate: k }))];
const line = (x, z, ...acts) => acts.map((a, k) => man(x + k * 1.15, z + (k % 2) * 0.25, a));

/** id -> { moods, men }. Moods: calm (ball changes hands), bad (that team's mistake), good (its big moment), score. */
export const SCENES = {
  tablet: { moods: ['bad'], men: [man(-12.4, 8.75, 'sc_tablet', { cap: true, qb: true }), man(-11.45, 8.75, 'sc_point', { staff: true })] },
  chewOut: { moods: ['bad'], men: [man(5.4, 6.7, 'sc_coach', { staff: true, at: 1 }), man(6.3, 6.7, 'sc_nod', { at: 0, cap: true })] },
  alone: { moods: ['bad'], men: [man(15.2, 8.75, 'tired', { cap: true })] },
  console: { moods: ['bad'], men: [man(-3.9, 8.75, 'sc_rest', { cap: true }), man(-3.9, 7.6, 'slap', { at: 0 })] },
  fumes: { moods: ['bad'], men: [man(9, 6.2, 'frustrated', { cap: true }), man(10.3, 7, 'sc_nod', { at: 0 })] },
  talk: { moods: ['calm'], men: [man(-0.9, 8.75, 'sc_talk', { cap: true }), man(0.1, 8.75, 'sc_listen'), man(1.15, 8.75, 'sc_listen', { cap: true })] },
  water: { moods: ['calm'], men: [man(22.2, 7.3, 'drink'), man(21.1, 7.1, 'sc_pour', { cap: true }), man(20, 7.4, 'sc_nod', { at: 1 })] },
  board: { moods: ['calm', 'bad'], men: [man(12.7, 7.3, 'sc_board', { staff: true, at: 2 }), ...bench(11.6, 'sc_rest', 'sc_rest', 'sc_rest')] },
  thirsty: { moods: ['calm'], men: bench(3.4, 'drink', 'sc_rest', 'drink') },
  linemen: { moods: ['calm'], men: bench(-16.6, 'sc_rest', 'sc_rest', 'sc_rest', 'sc_rest') },
  tape: { moods: ['calm'], men: [man(17.6, 8.75, 'sc_rest', { cap: true }), man(17.6, 7.7, 'sc_board', { staff: true, at: 0 })] },
  coordQB: { moods: ['calm'], men: [man(-8.6, 6.4, 'readsheet', { staff: true, at: 1 }), man(-7.6, 6.4, 'sc_nod', { qb: true, cap: true, at: 0 })] },
  kneelRound: { moods: ['calm'], men: [man(0.2, 5.6, 'sc_coach', { staff: true }), man(-0.9, 4.4, 'kneel', { at: 0 }), man(0.2, 4.2, 'kneel', { at: 0 }), man(1.3, 4.4, 'kneel', { at: 0 })] },
  warm: { moods: ['calm'], men: line(-19, 4.2, 'getset', 'getset', 'getset') },
  watch: { moods: ['calm'], men: line(7, 2.2, 'huddle', 'huddle', 'huddle') },
  hype: { moods: ['good', 'calm'], men: line(-21.6, 3, 'sc_hype', 'sc_hype', 'sc_hype') },
  bump: { moods: ['good'], men: [man(-3, 4, 'chestbump', { at: 1 }), man(-2.1, 4, 'chestbump', { at: 0 })] },
  highFive: { moods: ['good'], men: [man(2.4, 4, 'hi5', { at: 1, cap: true }), man(3.2, 4, 'hi5', { at: 0 })] },
  ring: { moods: ['good'], men: [man(14, 4.6, 'celebrate'), man(13, 4, 'sc_hype', { at: 0 }), man(15, 4, 'sc_hype', { at: 0 }), man(14, 5.7, 'sc_hype', { at: 0 })] },
  robot: { moods: ['good'], men: [man(-10, 4.5, 'cel_robot'), man(-11.3, 5.2, 'clap', { at: 0 }), man(-8.7, 5.2, 'clap', { at: 0 })] },
  drums: { moods: ['good'], men: [man(18, 4.5, 'cel_drums'), man(16.7, 4.7, 'sc_hype', { at: 0 })] },
  guitar: { moods: ['good'], men: [man(-14, 3.8, 'cel_guitar'), man(-12.6, 4.6, 'celebrate', { at: 0 })] },
  moonwalk: { moods: ['good'], men: [man(10, 3.4, 'cel_moonwalk'), man(11.6, 4.6, 'celebrate'), man(8.6, 4.8, 'clap')] },
  flex: { moods: ['good'], men: line(-6, 3.2, 'celebrate', 'cel_roar', 'celebrate') },
  dap: { moods: ['score'], men: mob(-6, 'celebrate', 'hi5', 'hug', 'clap') },
  scorerBumps: { moods: ['score'], men: mob(4, 'chestbump', 'chestbump', 'celebrate') },
  scorerSits: { moods: ['score'], men: [man(-1, 8.75, 'sc_rest', { star: true, cap: true }), man(-2, 7.8, 'slap', { at: 0, mate: 0 }), man(0, 7.8, 'hi5', { at: 0, mate: 1 })] },
  scorerDances: { moods: ['score'], men: mob(9, 'cel_plane', 'clap', 'clap') },
  scorerBaby: { moods: ['score'], men: mob(-9, 'cel_baby', 'clap', 'celebrate', 'clap') },
  scorerQB: { moods: ['score'], men: [man(16, 5.5, 'hi5', { star: true, at: 1 }), man(16.85, 5.5, 'hi5', { qb: true, at: 0, mate: 0 })] },
  scorerRing: { moods: ['score'], men: mob(-17, 'celebrate', 'sc_hype', 'sc_hype', 'sc_hype') },
  scorerDrinks: { moods: ['score'], men: [man(20, 6.8, 'drink', { star: true, cap: true }), man(21.1, 6.6, 'sc_give', { staff: true, at: 0, mate: 0 }), man(18.9, 6.8, 'hug', { at: 0, mate: 1 })] },
};

/** Cut-aways that are not a staged group, so the same rule covers them. */
export const OTHER_SHOTS = ['coachTimeout', 'coachUpset', 'coordOC', 'coordDC', 'waterBreak', 'crane', 'crowd', 'walkOff', 'aerial'];
export const TOTAL = Object.keys(SCENES).length + OTHER_SHOTS.length;

/**
 * What has been shown. `season` is the franchise's own count ({ id: times }, kept in the save); `games` the season's length.
 * `take(ids)` = the least seen of `ids` not yet shown this game (null when there is none: better nothing than a repeat).
 */
export function sceneLedger(season = null, games = 17) {
  const shown = new Set();
  const limit = season ? Math.ceil((TOTAL * SEASON_MAX) / games) : Infinity; // so a season doesn't run dry by week 6
  return {
    shown,
    take(ids) {
      if (shown.size >= limit) return null;
      const n = (id) => season?.[id] || 0;
      const id = ids.filter((i) => !shown.has(i) && n(i) < SEASON_MAX).sort((a, b) => n(a) - n(b))[0];
      if (!id) return null;
      shown.add(id);
      if (season) season[id] = n(id) + 1;
      return id;
    },
  };
}
export const byMood = (mood) => Object.keys(SCENES).filter((k) => SCENES[k].moods.includes(mood));
