import { counted, setCounted } from '../online/playStats.js';
import { injuryLine } from '../franchise/health.js';
import { UNIFORM_NAMES, UNIFORM_KINDS, uniformFor, uniformsClash, cpuUniform, isDark as uniDark } from '../data/uniforms.js';
import { passerRating } from '../game/boxscore.js';
import { playerOfGame } from '../game/potg.js';
import { traitsOf, TRAITS } from '../data/traits.js';
import { el } from './nav.js';
import { notice } from './dialog.js';
import { PLAY_BY_LINK } from '../online/config.js';
import { setVolumes } from '../audio/audio.js';
import { faceImg } from './faces.js';
import { logoCanvas } from '../render/logo.js';
import { teamRatings } from '../data/positions.js';
import { DIFFICULTY, DIFFICULTY_KEYS } from '../ai/difficulty.js';
import { TOUCH } from '../input/touch.js';
import { keymap, setKeymap, keysFor, keyName, applyControls, mouseMode, padText, KEY_ACTIONS } from '../input/keyboard.js';
import { REMAPPABLE, BUTTONS } from '../input/actions.js';
import { DRILLS, DRILL_IDS, MEDALS, medalFor, LESSONS, LESSON_IDS } from '../game/drills.js';
import { SCENARIOS } from '../game/scenarios.js';

const SETTINGS_KEY = 'g27.settings';
const ACCEL_VALUES = [0, ...Array.from({ length: 35 }, (_, i) => i + 1)]; // off, or run the play clock down to any second 1-35
export const DEFAULT_PREFS = { home: 20, away: 28, side: 'home', controls: null, difficulty: 'dynamic', dynLevel: 1, dynAsked: false, quarterMinutes: 5, accelClock: 20, penalties: true, weather: 'random', time: 'random', gameDay: 'auto', gameStyle: 'sim', franchiseStyle: 'sim', coach: false, coachCam: 'sideline',
  textSize: globalThis.g27Phone ? 'large' : 'normal', contrast: false, shake: 1, pressure: true, nameTags: true, abilityGoals: true, catchTiming: false, movePrompts: true, simplePlays: false, fullBook: false, colorBlind: false, statCard: true, autoReplay: true, autoSpeed: true, intro: true, careerCam: 'player', camera: 'standard', camZoom: 1, graphics: globalThis.g27Phone || /CrOS/.test(globalThis.navigator?.userAgent || '') ? 'low' : 'high', sliders: null, leftHanded: false, dragThrow: false,
  practiceSide: 'offense', practiceYL: 25, practiceSit: '1-10', practiceAfter: 'reset', practiceBoth: false, autoNumbers: false,
  volume: 0.8, crowdVolume: 0.7, sfxVolume: 0.8, menuMusic: 0.7, bandMusic: 0.7 };

const VOL_STEPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const volLabel = (v) => (v ? `${Math.round(v * 100)}%` : 'Off');

// What each setting does (the description panel on settings-style screens), keyed by the row's label, lower case.
/** Play Now game day (UPDATE 5.3): the broadcast package and, with Time of day on Random, the usual kickoff time. */
export const GAME_DAYS = {
  auto: { label: 'Any', slot: null },
  sun: { label: 'Sunday', slot: null, time: 'day' },
  sun_night: { label: 'Sunday Night', slot: 'SNF', time: 'night' },
  mon: { label: 'Monday Night', slot: 'MNF', time: 'night' },
  thu: { label: 'Thursday Night', slot: 'TNF', time: 'night' },
  sat: { label: 'Saturday', slot: 'Saturday', time: 'dusk' },
  opener: { label: 'Season Opener', slot: 'Opener', time: 'night' },
  thanksgiving: { label: 'Thanksgiving', slot: 'Thanksgiving', time: 'day', holiday: 'thanksgiving' },
  christmas: { label: 'Christmas', slot: 'Christmas', time: 'night', holiday: 'christmas' },
  intl: { label: 'International', slot: 'International', time: 'day' },
};
export const GAME_DAY_KEYS = Object.keys(GAME_DAYS);
export const OPTION_HELP = {
  'how you play': 'Keyboard + mouse: throw by pressing your receiver’s number, or click it. Controller: every receiver has a button. The game also switches by itself when you pick up the other one.',
  'move prompts': 'On: while you carry the ball, the move that fits shows over your runner for a moment (SPRINT in the open, JUKE or TRUCK at a tackler in front, SPIN from the side, STIFF ARM up close, HURDLE over a diving tackler, DIVE inside the 4) with its button, and a small bar under it for your sprint. Off: nothing over him.',
  'catch timing': 'On: when you press a catch button matters. Right as the ball gets there is a much surer catch, a press way too early makes it harder. Off: the press only picks the kind of catch.',
  'ability goals': 'On: a star\'s trait (Sure Hands, Lockdown, Cannon...) starts each game switched off and comes on once he meets its goal, like two catches or a pass defended. Hold RT at the line to see your stars\' progress. Off: traits work from the first snap.',
  'game style': 'Simulation plays like a TV game: timeouts with water on the field, the scorer mobbed on the sideline, bench shots. Arcade skips the cut scenes. Quick Match is always Arcade.',
  'franchise game style': 'For franchise games. Simulation plays like a TV game; Arcade skips the cut scenes.',
  'franchise style': 'Basic: contracts come up at the end of the season and morale stays level (no extension or trade demands); trades, trade offers, free agents and injuries work as usual. Advanced: everything in Basic plus the deal room (extend players during the season with base salary, signing bonus and years), player personas, morale that moves with results, playing time and contracts, extension and trade demands.',
  'first draft class': 'Generated makes a new class of prospects. Or pick one of My Draft Classes (made from a CSV or saved from a franchise): those prospects go into your first draft, topped up with generated ones if the class is short.',
  'season length': 'Games in the regular season. 17 plays the full schedule with byes, prime time and holidays; 6 or 10 is a quick season with home and away balanced and division rivals first.',
  'button mapping…': 'Swap the controller buttons used in games (menus keep A select / B back) and rebind any keyboard key. Reset puts the defaults back.',
  'menu music': 'The rap that plays in the menus. Turn it off to play your own.',
  'band music': 'The marching band and drums during a game. Crowd and hit sounds have their own settings.',
  'credits…': 'Who made the art and fonts this game is built on, and the licenses they come under.',
  'quarter length': 'Minutes in each quarter. Longer quarters mean more plays, more points and bigger stats.',
  'accelerated clock': 'Between plays the play clock runs down to this many seconds before the snap is allowed, so short quarters still have realistic play counts.',
  'difficulty': 'Rookie gives the easiest challenge; Legend is the toughest. Dynamic gets harder when you lead big and easier when you fall behind, a little at a time between drives. Difficulty changes CPU reactions, accuracy, tackling, blitzing and play calling.',
  'default difficulty': 'The difficulty new games start with. Rookie is the easiest; Legend is the toughest test of your skills. Dynamic adjusts to how you play.',
  'opponent difficulty': 'How good the CPU is in practice reps: reactions, accuracy, tackling and play calling.',
  'penalties': 'Flags on or off. With them on, holding, offsides, interference and the rest are called and enforced.',
  'camera distance': 'Moves the game camera closer (under 100%) or farther back and higher (over 100%), on top of the camera package.',
  'camera': 'The broadcast angle during plays. You can also switch cameras during a game.',
  'autoSpeed': '60 turns extras off if the game runs slow: softer shadows, then no glow and rougher edges. Full look keeps them all. Battery saver draws 30 frames a second, so a phone lasts longer and runs cooler. The game plays at the same speed.',
  'graphics': 'High adds bloom and color grading; Low is for Chromebooks and older computers: no shadows, simpler players, a thinner crowd.',
  'left handed': 'Puts the stick on the right and the buttons on the left.',
  'text size': 'Large makes the small words in menus and on the scorebug about a fifth bigger.',
  'high contrast': 'On: black menu backgrounds, solid white text and a yellow ring around what is picked.',
  'camera shake': 'How much the camera jolts on big hits.',
  'coach mode': 'You pick every play, call timeouts and take or decline flags. Your team plays the snaps and kicks on its own.',
  'coach camera': 'The view in coach mode: from the sideline, or your usual camera.',
  'pressure moments': 'Loud road games and must-make kicks: the kick needle runs a little faster and the screen trembles slightly.',
  'name tags': 'Names under the player you control and the ball carrier.',
  'post-play stat card': 'A small card after each play with the key players and their game line.',
  'auto replay big plays': 'Touchdowns, interceptions and big hits replay automatically once the play is over.',
  'master volume': 'Everything you hear: the crowd, whistles, hits, kicks and menu clicks (all made live in the browser, no sound files).',
  'crowd volume': 'The stadium: it murmurs between plays, gets loud on big downs and the home team\'s big plays, and groans when the visitors score.',
  'effects volume': 'Whistles, pad hits, kicks, the snap call, catches, the touchdown horn and menu clicks.',
  'pregame intro': 'The stadium flyover and run-out before kickoff. A, B or Menu skips it.',
  'career camera': 'In Career mode: the camera behind your player, or the broadcast view.',
  'franchise signings: jersey #': 'You pick a new signing\'s number from the ones he can wear, or the game gives him one.',
  'your team': 'The team you control.',
  'opponent': 'The team on the other side of the ball.',
  'practice': 'Run your offense or your defense against the opponent\'s CPU.',
  'ball on': 'Where every rep starts.',
  'situation': 'Down and distance for every rep.',
  'after each play': 'Back to the same spot every rep, or keep the drive going.',
  'start practice': 'Take the field with these settings.',
  'skills drills': 'Short scored drills: passing, rushing, kicking, pass rush and coverage, with medals.',
  'scenarios': 'Late-game challenges: two-minute drills, goal-line stands and comebacks.',
  'start game': 'Kick it off.',
  'stadium': 'Home stadium, or a neutral site with no home crowd.',
  'weather': 'Rain makes the ball slick, snow slows footing and kicks, wind moves kicks and deep passes.',
  'play result text': 'CAUGHT / BROKEN UP / DROPPED / INTERCEPTED / FUMBLE text over the field. Off (default) = read the play from the players, the officials, the camera and the crowd, like a TV broadcast.',
  'time of day': 'Day, dusk or a night game under the lights.',
  'game day': 'The day of the game: Sunday, a prime-time night (its own broadcast scorebug), Thanksgiving, Christmas, an international game. With Time of day on Random, the usual kickoff time for that day.',
  'gameplay sliders': 'Fine-tune passing, blocking, catching, tackling and more, separately for you and the CPU.',
  'season length': 'Games in each regular season.',
  'teams': 'How many teams enter the bracket.',
  'rosters': 'Keep the league\'s rosters, or empty them all into a fantasy draft.',
};

// Gameplay sliders (0..100, 50 = default); `user` applies to human teams, `cpu` to the CPU's.
export const SLIDER_KEYS = [
  ['qbAccuracy', 'QB accuracy'], ['passBlocking', 'Pass blocking'], ['catching', 'WR catching'], ['runBlocking', 'Run blocking'],
  ['fumbles', 'Fumbles'], ['passCoverage', 'Pass coverage'], ['interceptions', 'Interceptions'], ['passRush', 'Pass rush'],
  ['runDefense', 'Run defense'], ['tackling', 'Tackling'], ['fgPower', 'FG power'], ['fgAccuracy', 'FG accuracy'],
  ['puntPower', 'Punt power'], ['puntAccuracy', 'Punt accuracy'], ['kickoffPower', 'Kickoff power'],
];
export function defaultSliders() {
  const side = () => Object.fromEntries(SLIDER_KEYS.map(([k]) => [k, 50]));
  return { user: side(), cpu: side(), penalties: 50, fatigue: 50, injuries: 50 };
}

export const CAMERAS = { standard: 'Standard', wide: 'Wide', tight: 'Tight', high: 'High (overhead)', all22: 'All-22 (coaches film)', skycam: 'Skycam (behind the play)', endzone: 'End zone', cable: 'Sideline cable cam' };
const FIELD_SPOTS = [[20, 'Own 20'], [25, 'Own 25'], [35, 'Own 35'], [50, 'Midfield'], [65, 'Opponent 35'], [80, 'Red zone (opp 20)'], [90, 'Opp 10'], [97, 'Goal line (opp 3)']];
const SITUATIONS = [['1-10', '1st & 10'], ['2-6', '2nd & 6'], ['3-3', '3rd & 3'], ['3-8', '3rd & 8'], ['3-15', '3rd & 15'], ['4-1', '4th & 1']];

export function loadPrefs() {
  let p;
  try { p = { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; } catch { p = { ...DEFAULT_PREFS }; }
  // A phone game is meant to take 10 to 15 real minutes: 2 minute quarters unless the player picked a length.
  if (globalThis.g27Phone && !p.qmPicked && p.quarterMinutes === DEFAULT_PREFS.quarterMinutes) p.quarterMinutes = 2;
  return p;
}
// The quarter length row marks the choice as the player's own (see loadPrefs).
const pickedRow = (p) => (row) => { const spin = row.spin; row.spin = (d) => { p.qmPicked = true; spin(d); }; return row; };
export function savePrefs(p) {
  setVolumes(p);
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
}

/** Menu screens rendered into a root element, navigated with Nav. */
// Simple line icons for the hub tiles (original artwork, 24x24 viewBox).
const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
export const ICONS = {
  ball: svg('<ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-35 12 12)"/><path d="M9 15l6-6M10 11.5l2.5 2.5M11.5 10l2.5 2.5M8.5 13l2.5 2.5"/>'),
  trophy: svg('<path d="M7 4h10v4a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 13v4M8 21h8M9 17h6"/>'),
  cone: svg('<path d="M10 3h4l4.5 15h-13z"/><path d="M8.2 10h7.6M6.7 14.5h10.6M3 21h18"/>'),
  shield: svg('<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
  board: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="M14 7l3 3M17 7l-3 3M9 16c2-3 5-3 7-6"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
  disk: svg('<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>'),
  play: svg('<path d="M7 4l13 8-13 8z"/>'),
  clock: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>'),
  chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 2.6 4 5.6 4 9s-1.2 6.4-4 9c-2.8-2.6-4-5.6-4-9s1.2-6.4 4-9z"/>'),
  people: svg('<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6M14 15c1-1 2-1.5 3-1.5 2.5 0 5 1.5 5 5"/>'),
  replay: svg('<path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 3v4h4"/><path d="M10 9l5 3-5 3z"/>'),
  exit: svg('<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>'),
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h3M14 14h3M7 18h3"/>'),
  list: svg('<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 5l1 1 2-2M4 11l1 1 2-2M4 17l1 1 2-2"/>'),
  money: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 9v6M18 9v6"/>'),
  swap: svg('<path d="M4 8h14l-4-4M20 16H6l4 4"/>'),
  medkit: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M12 10v7M8.5 13.5h7"/>'),
  star: svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.5 3.6-7 8-7s8 2.5 8 7"/>'),
  news: svg('<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 13h7M7 16h4"/>'),
  bracket: svg('<path d="M3 5h5v4H3M3 15h5v4H3M8 7h3v10H8M11 12h4M15 9h6v6h-6z"/>'),
  fast: svg('<path d="M3 5l8 7-8 7zM12 5l8 7-8 7z"/>'),
  clipboard: svg('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M8 10h8M8 14h8M8 18h5"/>'),
  mouse: svg('<rect x="2" y="9" width="12" height="9" rx="1.5"/><path d="M5 12h.01M8 12h.01M11 12h.01M5 15h6"/><rect x="16.5" y="7" width="6" height="10.5" rx="3"/><path d="M19.5 7v3.5"/>'),
  pad: svg('<path d="M6 8h12a4 4 0 0 1 3.8 5.2l-1.2 3.6a2.2 2.2 0 0 1-3.9.6L15 15H9l-1.7 2.4a2.2 2.2 0 0 1-3.9-.6l-1.2-3.6A4 4 0 0 1 6 8z"/><path d="M7 11v3M5.5 12.5h3M15.5 12h.01M17.5 13.5h.01"/>'),
};

/** A random top-rated player for the main menu (from the league's rosters), shown on his jersey. */
function featuredCard(teams, screens) {
  const pool = [];
  teams.forEach((t) => t.roster?.forEach((p) => { if (!['K', 'P', 'T', 'G', 'C', 'FB'].includes(p.pos)) pool.push({ p, t }); }));
  pool.sort((a, b) => (b.p.ovr ?? 0) - (a.p.ovr ?? 0));
  const top = pool.slice(0, 40);
  if (screens) screens.featured = null;
  if (!top.length) return el('div.mm-feature');
  // The menu is UI, not the sim: Math.random is fine here (a different star each visit).
  const { p, t } = top[Math.floor(Math.random() * top.length)];
  // The menu's field behind the card becomes his team's home field (main.js).
  if (screens) screens.featured = { p, team: t };
  const c = t.colors;
  const jersey = `<svg viewBox="0 0 200 220" class="mm-jersey"><path d="M58 14 L82 6 Q100 22 118 6 L142 14 L192 44 L172 96 L150 86 L150 214 L50 214 L50 86 L28 96 L8 44 Z" fill="${c.primary}" stroke="${c.secondary}" stroke-width="5"/>
    <path d="M82 6 Q100 22 118 6" fill="none" stroke="${c.secondary}" stroke-width="8"/>
    <text x="100" y="${p.last.length > 9 ? 62 : 64}" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="600" font-size="${p.last.length > 9 ? 17 : 21}" fill="${c.secondary}" letter-spacing="2">${p.last.toUpperCase()}</text>
    <text x="100" y="168" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="700" font-size="96" fill="${c.secondary}" stroke="${c.accent || '#fff'}" stroke-width="2">${p.number}</text></svg>`;
  const face = faceImg(p, 'mm-face');
  return el('div.mm-feature', {}, el('div.mm-jersey-wrap', { html: jersey }),
    el('div.mm-player', {}, ...(face ? [face] : []), el('small', { text: `${p.pos} · ${t.city.toUpperCase()} ${t.name.toUpperCase()}` }), el('b', { text: `${p.first} ${p.last}` }),
      el('div.mm-ovr', {}, el('b', { text: String(p.ovr) }), el('small', { text: 'OVR' }))));
}

/** A line-art controller with a label (Team Select / Controller Select). */
/**
 * A ring that fills with a percentage (full circle = 100%, empty = 0%): SVG arc from 12 o'clock, clockwise,
 * the value in the middle. Used for completion % on the pause and post-game screens.
 */
export function statRing(pct, label, sub, size = 140) {
  const r = 44, c = 2 * Math.PI * r, k = Math.max(0, Math.min(100, pct)) / 100;
  const d = el('div.ring', { style: { width: `${size}px`, height: `${size}px` } });
  d.innerHTML = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="6"/>`
    + `<circle cx="50" cy="50" r="${r}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="butt" stroke-dasharray="${(c * k).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 50 50)"/></svg>`
    + `<div class="ring-in"><b>${label}</b><small>${sub}</small></div>`;
  return d;
}

const clockShort = (c) => `${Math.floor(c / 60)}:${String(Math.floor(c % 60)).padStart(2, '0')}`;

/** Team indexes sorted by team name (Bears, Bengals, Bills…), then city (every team list in the game uses this order). */
/** GRIDIRON [league logo] 27 wordmark (the user's design): `big` on the load-in screen, `side` running down the home menu. */
export function brandMark(logo, size = 'big') {
  const px = size === 'big' ? 96 : 30;
  return el(`div.brand.brand-${size}`, {}, el('span', { text: 'GRIDIRON' }), logo ? el('span.brand-logo', {}, logoCanvas(logo, px, false)) : null, el('span', { text: '27' }));
}

export function alphaOrder(teams) {
  return teams.map((t, i) => i).sort((a, b) => `${teams[a].name} ${teams[a].city}`.localeCompare(`${teams[b].name} ${teams[b].city}`));
}

/** A team's star players: the best few with their traits (the "X-factor" look, our own names). */
/**
 * Team Select: the team's three headline players as cards (name, position and number, face photo or a jersey-number
 * badge, top trait or the overall). Our own layout; picks the best players with the most traits, one per position.
 */
function starCards(t) {
  const seen = new Set();
  // The faces of the team: the QB, then the best playmakers (no kickers / punters), at most one per position.
  const bonus = { QB: 12, WR: 4, HB: 4, TE: 2, DE: 3, OLB: 2, CB: 2, MLB: 1, FS: 1, SS: 1 };
  const stars = [...t.roster].filter((p) => !['K', 'P', 'LS'].includes(p.pos)).map((p) => ({ p, tr: traitsOf(p) }))
    .sort((a, b) => (b.p.ovr + b.tr.length * 3 + (bonus[b.p.pos] || 0)) - (a.p.ovr + a.tr.length * 3 + (bonus[a.p.pos] || 0)))
    .filter(({ p }) => { const g = ['T', 'G', 'C'].includes(p.pos) ? 'OL' : p.pos; if (seen.has(g)) return false; seen.add(g); return true; }).slice(0, 3);
  return el('div.ts-stars3', {}, ...stars.map(({ p, tr }) => {
    const face = faceImg(p, 'tsc-face');
    const pic = el('div.tsc-pic', {}, face || el('span.tsc-num', { text: String(p.number) }));
    if (face) face.onerror = () => { face.replaceWith(el('span.tsc-num', { text: String(p.number) })); };
    return el('div.tsc', { style: { '--team': t.colors.primary } },
      el('div.tsc-name', { text: `${p.first} ${p.last}`.toUpperCase() }),
      el('div.tsc-body', {}, el('div.tsc-pos', {}, el('b', { text: p.pos }), el('small', { text: face ? `#${p.number}` : `${p.ovr} OVR` })), pic),
      el('div.tsc-foot', { text: tr.length ? `★ ${TRAITS[tr[0]].name.toUpperCase()}` : (p.college || `${p.age} yrs`).toUpperCase() }));
  }));
}

/** The team's starting QB (depth chart), else its best one. */
function startingQB(t) {
  const id = t.depth?.QB?.[0];
  return t.roster.find((q) => q.id === id) || [...t.roster].filter((q) => q.pos === 'QB').sort((a, b) => b.ovr - a.ovr)[0] || t.roster[0];
}

/** A head-to-toe drawing of a player in a uniform (helmet, facemask, jersey with name and number, pants, socks, cleats). */
function uniformFigure(t, uni, p) {
  const c = t.colors, u = uni;
  const facemask = u.facemask || (uniDark(u.helmet) ? '#cfcfcf' : '#333333');
  const socks = u.socks || (uniDark(u.pants) ? '#f2f2f2' : c.primary);
  const stripe = u.stripe === 'none' ? u.pants : (u.stripe || (uniDark(u.pants) ? c.secondary : c.primary));
  const sleeve = u.sleeves || u.jersey;
  const skin = p?.skinColor || ['#f1c9a5', '#e0ac85', '#c68a62', '#a0663f', '#7a4a2c', '#53321e'][(p?.skin ?? 2) % 6];
  const num = p?.number ?? 1, last = (p?.last || '').toUpperCase();
  return `<svg viewBox="0 0 160 300" class="uni-fig">
    <ellipse cx="80" cy="292" rx="46" ry="6" fill="rgba(0,0,0,0.5)"/>
    <path d="M58 220 L54 278 L72 280 L78 222 Z M102 220 L106 278 L88 280 L82 222 Z" fill="${socks}"/>
    <path d="M50 280 L76 280 L76 290 L46 290 Z M84 280 L110 280 L114 290 L84 290 Z" fill="${u.cleats || '#151515'}"/>
    <path d="M52 150 L108 150 L112 228 L84 230 L80 186 L76 230 L48 228 Z" fill="${u.pants}"/>
    <path d="M50 158 L53 226 M110 158 L107 226" stroke="${stripe}" stroke-width="4"/>
    <path d="M26 82 Q30 64 52 60 L108 60 Q130 64 134 82 L138 126 L120 130 L114 100 L112 156 L48 156 L46 100 L40 130 L22 126 Z" fill="${u.jersey}"/>
    <path d="M26 82 Q30 64 52 60 L58 62 L46 100 L40 130 L22 126 Z M134 82 Q130 64 108 60 L102 62 L114 100 L120 130 L138 126 Z" fill="${sleeve}"/>
    <path d="M22 126 L40 130 L38 150 L24 148 Z M138 126 L120 130 L122 150 L136 148 Z" fill="${u.gloves || skin}"/>
    <path d="M68 60 L80 74 L92 60" fill="none" stroke="${u.outline || c.secondary}" stroke-width="4"/>
    <text x="80" y="128" text-anchor="middle" font-family="Oswald, sans-serif" font-weight="700" font-size="46" fill="${u.number}" stroke="${u.outline || '#000'}" stroke-width="2">${num}</text>
    <rect x="70" y="44" width="20" height="18" fill="${skin}"/>
    <path d="M52 30 Q52 6 80 6 Q108 6 108 30 L108 46 Q100 52 92 50 L68 50 Q60 52 52 46 Z" fill="${u.helmet}"/>
    <path d="M80 6 L80 46" stroke="${stripe}" stroke-width="3" opacity="0.9"/>
    <path d="M64 34 L96 34 M64 42 L96 42 M70 30 L70 50 M90 30 L90 50" stroke="${facemask}" stroke-width="3"/>
  </svg>${last ? `<div class="uni-name">${last}</div>` : ''}`;
}

const CLOSE_JERSEYS = 'Jerseys look close. The teams may be hard to tell apart.';

/** Team Select: both starting QBs side by side in the chosen uniforms, and whether the jerseys clash. */
function uniformPreview(teams, p) {
  const sides = [['away', 1], ['home', 0]].map(([key, ti]) => {
    const t = teams[p[key]], uni = uniformFor(t, p.uniforms[ti]), qb = startingQB(t);
    return { t, uni, qb, key, ti };
  });
  const clash = uniformsClash(sides[0].uni, sides[1].uni);
  return el('div.uni-prev', {},
    el(`div.uni-clash${clash ? '.bad' : ''}`, { text: clash ? CLOSE_JERSEYS : 'No color clash' }), // on top: the bottom bar covered it
    el('div.uni-pair', {}, ...sides.map((s) => el('div.uni-side', {},
      el('small', { text: `${s.key.toUpperCase()} · ${UNIFORM_NAMES[p.uniforms[s.ti]]}` }),
      el('div', { html: uniformFigure(s.t, s.uni, s.qb) }),
      el('div.uni-who', { text: s.qb ? `QB #${s.qb.number} ${s.qb.first[0]}. ${s.qb.last}` : '' })))));
}

function starPanel(t) {
  const stars = [...t.roster].map((p) => ({ p, tr: traitsOf(p) })).sort((a, b) => (b.tr.length - a.tr.length) || (b.p.ovr - a.p.ovr)).slice(0, 6);
  return el('div.ts-stars', {}, ...stars.map(({ p, tr }) => el('div.ts-star', {}, ...[faceImg(p, 'ts-face')].filter(Boolean), el('b', { text: `${p.pos} ${p.first[0]}. ${p.last}` }), el('span', { text: `${p.ovr} OVR` }),
    el('small', { text: tr.length ? tr.map((id) => TRAITS[id].name).join(', ') : '—' }))));
}

function padIcon(label) {
  return el('div.ts-pad', { html: `${ICONS.pad}<small>${label}</small>` });
}

const RATE_URL = 'https://hahaitstejas.itch.io/gridiron-27/rate';
const rated = () => { try { return !!localStorage.getItem('g27.rated'); } catch { return false; } };
function openRating() {
  const w = window.open(RATE_URL, '_blank');
  // A controller press isn't a "click" to the browser, so the new tab can be blocked: show the address instead.
  if (!w) { notice(RATE_URL.replace('https://', ''), { title: 'Rate us on itch' }); return; }
  w.opener = null;
  try { localStorage.setItem('g27.rated', '1'); } catch { /* no storage */ }
}

export const computerOnly = (title) => notice('The phone version is in very early testing. Play this one on a computer.', { title });

export class Screens {
  constructor(root, nav) {
    this.root = root;
    this.nav = nav;
  }

  // Reset the class too: a closed screen's class (e.g. pg-screen, which hides the scorebug) must not linger.
  clear() { this.root.innerHTML = ''; this.root.className = 'screen hidden'; this.nav.clear(); }

  frame(cls, ...kids) {
    this.dropKey?.(); // a "press a key" left waiting would fire in the next game
    // P2: a short fade / slide in, only when a screen opens or changes (not when the same one redraws, e.g. a tab switch).
    const fresh = this.root.classList.contains('hidden') || this.root.dataset.cls !== cls;
    // Phones: the second half of a double tap must not press something on the screen it just opened.
    if (fresh) this.openedAt = performance.now();
    if (TOUCH && !this.tapGuard) this.root.addEventListener('click', this.tapGuard = (e) => { if (performance.now() - this.openedAt < 350) { e.stopPropagation(); e.preventDefault(); } }, true);
    this.root.innerHTML = '';
    this.root.className = 'screen ' + cls + (fresh ? ' sc-in' : '');
    this.root.dataset.cls = cls;
    this.root.style.removeProperty('--snap');
    this.root.append(...kids.filter((k) => k !== null && k !== undefined && k !== false)); // optional pieces may be absent
    // Settings-style screens (rows of options): the focused row's name, value and what it does, in a panel on the
    // right (the reference's settings screens).
    this.nav.onFocus = null;
    if (/\b(setup-screen|gs-screen)\b/.test(cls)) {
      const side = el('div.ss-side');
      this.root.append(side);
      this.nav.onFocus = (it) => {
        const label = (it.querySelector('.opt-label, .tp-card-name')?.textContent || it.querySelector('.mi-label')?.textContent || it.textContent || '').trim();
        const val = (it.querySelector('.opt-val')?.textContent || '').replace(/[◀︎▶︎‹›]/g, '').trim();
        const desc = it.dataset?.desc || OPTION_HELP[label.toLowerCase()] || '';
        side.innerHTML = '';
        if (it.classList.contains('start-btn')) return; // or its own label floats beside it
        side.append(...[el('div.ss-title', { text: label }), val ? el('div.ss-val', { text: val }) : null, desc ? el('div.ss-desc', { text: desc }) : null].filter(Boolean));
      };
    }
  }

  title(padName, leagueLogo = null) {
    // Load-in screen (UPDATE 3.1 slide 1): black, the wordmark with the league logo, PRESS ANY BUTTON.
    this.frame('t31-screen',
      brandMark(leagueLogo, 'big'),
      el('div.t31-press', { text: TOUCH ? 'TAP TO PLAY' : 'PRESS ANY BUTTON' }),
      TOUCH && el('div.t31-early', { html: '<b>The phone version is in very early testing.</b><br>Things will break, and only Quick Play, Practice and Career are open. For the real game, play on a computer.<br>Found a problem? Settings, then Send Feedback.' }),
      el('div.t31-pad#padname', { text: padName ? `Connected: ${padName}` : '' }));
    this.nav.clear();
  }

  /** First time in: keyboard + mouse or controller (prefs.controls; Settings → How you play). `padA()` = a controller's A is down. */
  controlChoice({ onPick, padA, pad = false }) {
    const card = (v, icon, name, rows) => {
      const c = el('div.cc-card', {}, el('div.cc-art', { html: icon }), el('div.cc-name', { text: name }), ...rows.map(([a, b]) => el('div.cc-row', {}, el('span', { text: a }), el('b', { text: b }))));
      c.activate = () => onPick(padA() ? 'pad' : v); // A on a controller is the answer, whichever card is lit
      return c;
    };
    const cards = [card('mouse', ICONS.mouse, 'Keyboard + mouse', [['Move', 'WASD or arrows'], ['Sprint', 'Shift'], ['Snap', 'Space'], ['Throw', "Receiver's number"]]),
      card('pad', ICONS.pad, 'Controller', [['Move', 'Left stick'], ['Throw', "Receiver's button"], ['Snap', 'A']])];
    this.frame('mono-screen cc-screen', el('h1', { text: 'How are you playing?' }), el('div.cc-cards', {}, cards),
      el('div.cc-foot', { text: 'Click one, or use ◀︎ ▶︎ and Enter. You can change it in Settings.' }));
    this.nav.set(cards, { columns: 2, index: pad ? 1 : 0 });
    this.extraButtons = (f) => { if (f.pressed.Menu) this.nav.activate(); }; // Enter
  }

  /** First time in: our menu music, or off so the player can play their own (Settings → Menu music). */
  musicChoice({ onPick }) {
    const card = (mute, name, line) => {
      const c = el('div.cc-card', {}, el('div.cc-name', { text: name }), el('div.cc-row', {}, el('span', { text: line })));
      c.activate = () => onPick(mute);
      return c;
    };
    const cards = [card(false, 'Game music', 'Rap in the menus'), card(true, 'My own music', 'Menu music off. Play yours in another app.')];
    this.frame('mono-screen cc-screen', el('h1', { text: 'Menu music?' }), el('div.cc-cards', {}, cards),
      el('div.cc-foot', { text: 'You can change it in Settings.' }));
    this.nav.set(cards, { columns: 2 });
    this.extraButtons = (f) => { if (f.pressed.Menu) this.nav.activate(); };
  }

  /**
   * Home (UPDATE 3.1 slide 2): the wordmark running down the top-left, three modes, and the live stadium behind.
   * The focused mode opens a panel on the right (slide 9): its name, a line about it and its entries as cards.
   */
  mainMenu(acts, info = {}) {
    // The user's reference: a thin icon rail on the left (wordmark on top, one icon per mode, settings at the bottom), the
    // focused mode's summary (crumbs, big title, one line) with its sub-modes as big cards right on the darkened stadium,
    // and a black hint bar along the bottom. Black / white / gray.
    const { onPlayNow, onPractice, onDrills, onLessons, onScenarios, onFranchise, onRosters, onLeague, onPlaybook, onControls, onSettings, onSaves, onCredits, onCommunity, onCloud, onAccount, onFeedback, onLeaderboards, onFriends, onLeagues, onQuickMatch, onDaily, onLink, onResume } = acts;
    const fr = info.franchise;
    // Phones: until a mode's touch menus are redone, only these open (the owner, Dec 26).
    const OPEN = new Set([onResume, onPlayNow, onPractice, onLessons, onFranchise, onAccount, onSettings, onControls, onCredits, onFeedback]);
    featuredCard(info.teams || [], this); // picks the star whose home field turns behind the menu (main.js)
    const MODES = [
      { label: 'Quick Play', icon: 'ball', crumbs: ['Play Now', 'Training', ...(globalThis.g27Phone ? [] : ['Two Players'])],
        blurb: 'Pick any two teams and kick it off: alone, against a friend or side by side. Sharpen up first in practice, skills drills and late-game scenarios.',
        cards: [[info.resume ? `Resume · ${info.resume}` : 'Resume', 'play', onResume], [info.streak ? `Play · ${info.streak} won` : 'Play Now', 'play', onPlayNow], [info.daily || 'Daily', 'calendar', onDaily], ['How to Play', 'ball', onLessons], ['Practice', 'cone', onPractice], ['Skills Drills', 'clock', onDrills], ['Scenarios', 'clipboard', onScenarios]] },
      { label: 'Franchise', icon: 'star', crumbs: ['Franchise', 'Season', 'Career', 'Tournament'],
        blurb: 'Run a team year after year: the schedule, trades, free agency, the draft and the playoffs. Or one season, a career as one player, or a tournament.',
        cards: [[fr ? `Continue · ${fr.team}` : 'Create / Load', 'trophy', onFranchise]] },
      { label: 'Edit League', icon: 'board', crumbs: ['Rosters', 'Teams', 'Depth Charts', 'Playbook'],
        blurb: 'Your league, your way: rosters and ratings, teams, logos and uniforms, depth charts, spreadsheets and saves, and your own plays.',
        cards: [['Rosters', 'people', onRosters], ['Teams & League', 'shield', onLeague], ['Playbook', 'clipboard', onPlaybook], ['Saves', 'disk', onSaves]] },
      { label: 'Online', icon: 'globe', crumbs: ['Quick Match', 'Friends', 'Leagues', 'Cloud Saves'],
        blurb: info.user ? `Signed in as ${info.user}. Play friends, run an online league, and keep your saves on any computer.`
          : 'Play friends and keep your saves and franchises on any computer. An account is optional.',
        cards: [...(onCommunity ? [['Community Files', 'people', onCommunity]] : []), ['Play by Link', 'ball', PLAY_BY_LINK ? onLink : () => notice("Play by Link isn't switched on yet.", { title: 'Play by Link' }), PLAY_BY_LINK || 'Not available yet'], ['Quick Match', 'ball', onQuickMatch, true], ['Leaderboards', 'clock', onLeaderboards], ...(onFriends ? [['Friends', 'people', onFriends, true]] : []), ['Leagues', 'trophy', onLeagues, true], ['Cloud Saves', 'disk', onCloud], [info.user ? 'Account' : 'Sign In', 'shield', onAccount]] },
      { label: 'Settings', icon: 'gear', bottom: true, crumbs: ['Camera', 'Gameplay', 'Controls'],
        blurb: 'Camera, graphics, name tags, replays, difficulty, quarter length and the gameplay sliders. Controls shows every button.',
        cards: [['Settings', 'gear', onSettings], ['Controls', 'pad', onControls], ['Credits', 'list', onCredits], ['Send Feedback', 'clipboard', onFeedback]] },
    ];
    // A phone gets Career out of this tab; franchise, season and tournament wait for touch menus.
    if (info.locked) Object.assign(MODES[1], { label: 'Career', crumbs: ['Career'], blurb: 'Make a rookie and play only as that player, game after game.',
      cards: [['Career', 'user', onFranchise], ['Franchise', 'star', () => {}]] });
    let cur = -1, cards = [];
    const body = el('div.mm2-body');
    const rail = MODES.map((m, i) => {
      const it = el(`div.mm2-ico${m.bottom ? '.bottom' : ''}`, { html: `${ICONS[m.icon] || ''}<span>${m.label}</span>`, title: m.label });
      it.activate = () => { if (cards[0]) this.nav.focus(this.nav.items.indexOf(cards[0])); };
      it.onfocusitem = () => show(i);
      return it;
    });
    const show = (i) => {
      if (i === cur) return;
      cur = i;
      const m = MODES[i];
      rail.forEach((it, j) => it.classList.toggle('on', j === i));
      // A phone with closed modes lists what opens first.
      cards = m.cards.filter((c) => c[2]).sort((a, b) => !!(info.locked && !OPEN.has(a[2])) - !!(info.locked && !OPEN.has(b[2]))).map(([label, icon, act, testing]) => {
        const c = el('div.mm2-card', {}, el('div.mm2-art', { html: ICONS[icon] || '' }), el('div.mm2-lbl', { text: label }),
          testing && el('div.testing-tag', { text: testing === true ? 'Still in testing' : testing }));
        if (typeof testing === 'string') c.style.opacity = 0.45; // off: looks it
        c.activate = act;
        if (info.locked && !OPEN.has(act)) {
          if (typeof testing !== 'string') c.append(el('div.testing-tag', { text: 'Computer only' }));
          c.classList.add('locked');
          c.style.opacity = 0.45;
          c.activate = () => computerOnly(label.split(' · ')[0]);
        }
        return c;
      });
      if (cards[0]) cards[0].navTo = { left: rail[i] };
      rail[i].navTo = { right: cards[0] };
      body.innerHTML = '';
      body.append(el('div.mm2-crumbs', {}, m.crumbs.map((c) => el('span', { text: c }))), el('div.mm2-title', { text: m.label }),
        el('div.mm2-blurb', { text: info.locked && !i ? 'Pick two teams and kick it off, or warm up in practice.' : m.blurb }), el('div.mm2-cards', {}, cards));
      body.classList.remove('mm2-in'); void body.offsetWidth; body.classList.add('mm2-in');
      const keep = this.nav.items[this.nav.index];
      const items = [...rail, ...cards];
      // exact: the first tab is index 0, which set() reads as "no row asked for" and jumped to the last one picked (Online).
      this.nav.set(items, { spatial: true, exact: true, index: Math.max(0, items.indexOf(keep)), onBack: () => { if (this.nav.index >= rail.length) this.nav.focus(cur); } });
    };
    this.frame('mm2-screen',
      el('div.mm2-rail', {}, el('div.mm2-brand', {}, brandMark(info.leagueLogo, 'side')), el('div.mm2-icons', {}, rail.filter((_, i) => !MODES[i].bottom)),
        el('div.mm2-icons.low', {}, rail.filter((_, i) => MODES[i].bottom))),
      body,
      el('div.mm2-bar', { html: '<span><b class="btn A">A</b> SELECT</span><span><b class="btn B">B</b> BACK</span><span><b class="btn Y">Y</b> CONTROLS</span><span><b class="btn X">X</b> SAVES</span>' }));
    const start = Math.max(0, Math.min(MODES.length - 1, info.focus ?? 0));
    this.nav.set(rail, { spatial: true, index: start });
    show(start);
    this.nav.focus(start);
    this.extraButtons = (f) => { if (f.pressed.Y) { this.extraButtons = null; onControls(); } else if (f.pressed.X) { this.extraButtons = null; onSaves(); } };
  }

  menuItem(label, sub, action, disabled = false) {
    const it = el(`div.menu-item${disabled ? '.disabled' : ''}`, {}, el('div.mi-label', { text: label }), el('div.mi-sub', { text: sub }));
    it.activate = action || (() => {});
    return it;
  }

  /**
   * Quick Play, step 1 — Team Select: the two teams (◀▶ change the focused one) and the controllers (◀▶ move yours
   * to a side: left = away, middle = watch, right = home, or both for two players). A goes on to Game Settings.
   */
  /**
   * Quick Play, step 1 — Team Select. Every connected controller is an icon under the two teams: ◀▶ moves it to the
   * away side, the middle (watch) or the home side; ▲▼ changes the team on your side (alphabetical), LT picks a random
   * one; A opens your side's menu (Ready, Star Players, Advanced Settings, Uniforms). When everyone on a side is ready
   * the game settings come up. Player 2 joins by pressing A on a second controller. Driven by `this.custom` (main.js
   * hands it both controllers' frames) instead of the usual focus navigation.
   */
  playNow(teams, prefs, { onStart, onBack, p2 = null, online = false }, p = { ...prefs }) {
    const order = alphaOrder(teams);
    p.coin ||= 'receive';
    p.styles ||= ['balanced', 'balanced'];
    p.uniforms ||= ['home', 'away'];
    // Controller columns: 0 = away, 1 = middle (watch), 2 = home.
    const st = this._ts || (this._ts = { cols: [p.side === 'away' ? 0 : p.side === 'home' || p.side === '2p' ? 2 : 1, p.side === '2p' ? 0 : 1], ready: [false, false], menu: null, held: [null, null] });
    st.ready = [false, false]; st.menu = null;
    const sideKey = (col) => (col === 0 ? 'away' : 'home');
    const box = (key, label) => {
      const it = el(`div.ts-team.${key}`);
      it.draw = () => {
        const t = teams[p[key]];
        const r = teamRatings(t);
        it.innerHTML = '';
        it.append(el('div.ts-side', { text: label }), el(`div.ts-show.${key}`, {}, starCards(t), el('div.ts-logo.gloss', {}, logoCanvas(t.logo, 200))),
          el(`div.ts-card.${key}`, {}, el('div.ts-ovr', {}, el('b', { text: String(r.ovr) }), el('small', { text: 'OVR' })),
            el('div.ts-name', {}, el('small', { text: t.city.toUpperCase() }), el('b', { text: t.name.toUpperCase() })),
            el('div.ts-sub', { text: `OFF ${r.off} · DEF ${r.def}` })));
      };
      it.draw();
      return it;
    };
    const away = box('away', 'AWAY'), home = box('home', 'HOME');
    const keys = prefs.controls === 'mouse', clicky = TOUCH || keys; // finger or mouse: buttons on screen
    const pads = el('div.ts-pads');
    const menuHost = el('div.ts-menuhost');
    const note = el('div.ts-padnote');
    const players = () => [0, ...(p2?.() ? [1] : [])];
    const draw = () => {
      away.draw(); home.draw();
      pads.innerHTML = '';
      for (let c = 0; c < 3; c++) {
        pads.append(el(`div.ts-padcol${c === 1 ? '.mid' : ''}`, {}, ...players().filter((i) => st.cols[i] === c).map((i) => {
          const d = padIcon(`P${i + 1}${c !== 1 && st.ready[i] ? ' ✓' : ''}`);
          if (c !== 1 && st.ready[i]) d.classList.add('ready');
          return d;
        })));
      }
      const onSide = players().filter((i) => st.cols[i] !== 1);
      note.textContent = (players().length < 2 && !online ? 'P2: press the bottom face button on a second controller to join · ' : '') + (!onSide.length ? (online ? 'You play the home team' : 'Watch: CPU vs CPU') : onSide.length === 2 ? (st.cols[onSide[0]] === st.cols[onSide[1]] ? `Co-op: both players on the ${sideKey(st.cols[onSide[0]])} team (P2 runs a receiver / a defender)` : 'Two players, head to head') : `P${onSide[0] + 1} plays the ${sideKey(st.cols[onSide[0]])} team`);
      pads.append(note);
      menuHost.innerHTML = '';
      if (st.menu) {
        const m = st.menu;
        const items = sideMenu(m.player);
        const panel = el(`div.ts-menu.${sideKey(st.cols[m.player])}`, {}, ...items.map((x, i) => el(`div.ts-mi${i === m.idx ? '.on' : ''}`, { text: x.label, onclick: (e) => {
          e.stopPropagation(); if (!clicky) return;
          const open = !!m.sub && m.idx === i; m.idx = i; m.sub = null;
          if (x.label === 'READY') st.menu = null; else if (x.go) { if (!open) x.go(); } else x.spin(1); // a second tap closes Star Players: a phone's only way back
          draw();
        } })));
        if (m.sub) panel.append(el('div.ts-sub-panel', {}, m.sub));
        else if (items[m.idx]?.preview) panel.append(el('div.ts-sub-panel', {}, uniformPreview(teams, p)));
        menuHost.append(panel);
      }
      if (clicky) for (const [key, node] of [['away', away], ['home', home]]) {
        const col = key === 'away' ? 0 : 2, mine = st.cols[0] === col;
        node.append(el('div.ts-touch', {}, tbtn('◀︎', () => step(key, -1)), tbtn('Random', () => random(key)), tbtn('▶︎', () => step(key, 1)),
          tbtn(mine ? '✓ You play' : 'Play as', () => { st.cols[0] = mine ? 1 : col; st.menu = null; }, mine ? '.go' : '')));
      }
    };
    const tbtn = (text, fn, cls = '') => el(`div.tbtn${cls}`, { text, onclick: (e) => { e.stopPropagation(); fn(); if (this.custom) draw(); } });
    const step = (key, d) => {
      const i = order.indexOf(p[key]);
      p[key] = order[(i + d + order.length) % order.length]; // the same team on both sides is fine (UPDATE 5.7: Bears vs Bears)
    };
    const random = (key) => {
      p[key] = order[Math.floor(Math.random() * order.length)];
    };
    const sideIdx = (player) => (st.cols[player] === 2 ? 0 : 1); // team index in the game: 0 home, 1 away
    const STYLES = ['balanced', 'power', 'spread', 'westcoast', 'airraid'];
    const STYLE_NAMES = { balanced: 'Balanced', power: 'Power run', spread: 'Spread', westcoast: 'West Coast', airraid: 'Air Raid' };
    const COIN = { receive: 'Receive', defer: 'Defer (kick, ball 2nd half)', kick: 'Kick' };
    const UNI = UNIFORM_NAMES;
    const sideMenu = (player) => {
      const ti = sideIdx(player), key = sideKey(st.cols[player]);
      return [
        { label: 'READY', go: () => { st.ready[player] = true; st.menu = null; } },
        { label: 'Star Players', go: () => { st.menu.sub = starPanel(teams[p[key]]); } },
        { label: `Playbook: ${STYLE_NAMES[p.styles[ti]]}`, spin: (d) => { p.styles[ti] = STYLES[(STYLES.indexOf(p.styles[ti]) + d + STYLES.length) % STYLES.length]; } },
        { label: `Coin toss: ${COIN[p.coin]}`, spin: (d) => { const k = Object.keys(COIN); p.coin = k[(k.indexOf(p.coin) + d + k.length) % k.length]; } },
        { label: `Uniform: ${UNI[p.uniforms[ti]]}`, preview: true, spin: (d) => {
          const k = UNIFORM_KINDS; // every set, clashing or not: the preview only says so
          p.uniforms[ti] = k[(k.indexOf(p.uniforms[ti]) + d + k.length) % k.length];
          (st.picked ||= [])[ti] = true;
        } },
      ];
    };
    const finish = () => {
      const on = players().filter((i) => st.cols[i] !== 1);
      const asked = [...p.uniforms];
      p.uniforms = cpuUniform(teams[p.home], teams[p.away], p.uniforms, [0, 1].map((ti) => st.picked?.[ti] || on.some((i) => sideIdx(i) === ti)));
      const swapped = p.uniforms.findIndex((k, ti) => k !== asked[ti]); // say it on Game Settings, never swap silently
      this.kitNote = swapped < 0 ? null : `The ${teams[[p.home, p.away][swapped]].name} changed to their ${UNIFORM_NAMES[p.uniforms[swapped]].toLowerCase()} uniforms so the colors don't match.`;
      // Both controllers on the same side = co-op (one team, two players); on opposite sides = head to head.
      p.side = !on.length ? 'cpu' : on.length === 2 ? (st.cols[on[0]] === st.cols[on[1]] ? 'coop' : '2p') : sideKey(st.cols[on[0]]);
      if (p.side === 'coop') p.coopSide = sideKey(st.cols[on[0]]);
      p.p1Team = st.cols[0] === 2 ? 0 : 1; // 2 players: which game team (0 home / 1 away) player 1 has
      this.custom = null;
      this.gameSettings(teams, p, { onStart, onBack: () => this.playNow(teams, prefs, { onStart, onBack, p2, online }, p) });
    };
    const dirOf = (f, i) => {
      let d = null;
      if (f.down.Left || f.lx < -0.6) d = 'l'; else if (f.down.Right || f.lx > 0.6) d = 'r';
      else if (f.down.Up || f.ly < -0.6) d = 'u'; else if (f.down.Down || f.ly > 0.6) d = 'd';
      // Holding ▲▼ keeps scrolling through the teams (UPDATE 5.7): a first step, a pause, then a quick repeat.
      const now = performance.now();
      const fresh = d !== st.held[i];
      st.held[i] = d;
      if (fresh) { (st.rep ||= [0, 0])[i] = now + 380; return d; }
      if ((d === 'u' || d === 'd') && now >= (st.rep?.[i] || Infinity)) { st.rep[i] = now + 110; return d; }
      return null;
    };
    this.frame('mono-screen ts-screen', el('h1', { text: 'Team Select' }),
      el('div.ts-row', {}, away, el('div.ts-at', { text: '@' }), home), pads, menuHost,
      el('div.setup-help', { html: keys ? '◀︎▶︎ Pick your side &nbsp; ▲▼ Change team &nbsp; <b class="btn LT">LT</b> Random team &nbsp; <b class="btn A">A</b> Side menu / Ready &nbsp; <b class="btn B">B</b> Back' : '◀︎▶︎ Move your controller &nbsp; ▲▼ Change team (in the middle: away · <b class="btn LB">LB</b><b class="btn RB">RB</b> home) &nbsp; <b class="btn LT">LT</b> Random team &nbsp; <b class="btn A">A</b> Side menu / Ready &nbsp; <b class="btn B">B</b> Back' }));
    if (clicky) { // every choice by finger or mouse: the buttons under each team change it and pick your side
      const help = this.root.querySelector('.setup-help'), hint = keys ? el('div.ts-keys', { html: help.innerHTML }) : null;
      help.replaceChildren(
        tbtn('Playbook & uniform', () => { if (st.cols[0] === 1) st.cols[0] = 2; st.menu = st.menu ? null : { player: 0, idx: 1, sub: null }; }),
        tbtn('NEXT ▶︎', finish, '.go'));
      if (hint) help.append(hint);
    }
    this.nav.set([]);
    draw();
    this.custom = (frames) => {
      // A controller that just joined (its A press is swallowed) shows up at once.
      let changed = players().length !== st.seen;
      st.seen = players().length;
      for (const i of players()) {
        const f = frames[i];
        if (!f) continue;
        const d = dirOf(f, i);
        if (st.menu && st.menu.player === i) {
          const items = sideMenu(i);
          if (d === 'u') { st.menu.idx = (st.menu.idx + items.length - 1) % items.length; st.menu.sub = null; changed = true; }
          else if (d === 'd') { st.menu.idx = (st.menu.idx + 1) % items.length; st.menu.sub = null; changed = true; }
          else if ((d === 'l' || d === 'r') && items[st.menu.idx].spin) { items[st.menu.idx].spin(d === 'r' ? 1 : -1); changed = true; }
          else if (f.pressed.A) { const it = items[st.menu.idx]; if (it.go) it.go(); else it.spin(1); changed = true; }
          else if (f.pressed.B) { st.menu = null; changed = true; }
          continue;
        }
        if (d === 'l' || d === 'r') {
          const to = Math.max(0, Math.min(2, st.cols[i] + (d === 'r' ? 1 : -1)));
          // One player per side (head to head); player 2 can't play alone (player 1's controller runs the game).
          const taken = to !== 1 && players().some((j) => j !== i && st.cols[j] === to);
          if (!taken) { st.cols[i] = to; st.ready[i] = false; changed = true; }
        } else if (d === 'u' || d === 'd') {
          step(st.cols[i] === 1 ? 'away' : sideKey(st.cols[i]), d === 'd' ? 1 : -1); st.ready = [false, false]; changed = true;
        }
        if (st.cols[i] === 1 && (f.pressed.LB || f.pressed.RB)) { step('home', f.pressed.RB ? 1 : -1); changed = true; }
        if (f.pressed.LT || (f.lt > 0.6 && !st.ltHeld?.[i])) {
          if (st.cols[i] === 1) { random('away'); random('home'); } else random(sideKey(st.cols[i]));
          st.ready = [false, false]; changed = true;
        }
        (st.ltHeld ||= [false, false])[i] = f.lt > 0.6;
        if (f.pressed.A) {
          if (st.cols[i] === 1) { if (i === 0 && players().every((j) => st.cols[j] === 1 || st.ready[j])) { finish(); return; } }
          else { st.menu = { player: i, idx: 0, sub: null }; changed = true; }
        }
        if (f.pressed.B && i === 0) {
          if (st.ready[0]) { st.ready[0] = false; changed = true; }
          else { this.custom = null; this._ts = null; onBack(); return; }
        }
      }
      // Everyone on a side is ready (player 1 must be on a side or have pressed A in the middle).
      const on = players().filter((i) => st.cols[i] !== 1);
      if (on.length && on.every((i) => st.ready[i]) && !(players().includes(1) && st.cols[1] !== 1 && st.cols[0] === 1)) { finish(); return; }
      if (changed) draw();
    };
  }

  /** Quick Play, step 2 — Game Settings: quarter length, clock, difficulty, stadium, weather, time of day. */
  gameSettings(teams, p, { onStart, onBack }) {
    const option = (label, values, key, fmt = (v) => v) => {
      const row = el('div.opt-row');
      const draw = () => { row.innerHTML = ''; row.append(el('span.opt-label', { text: label }), el('span.opt-val', { html: `◀︎ ${fmt(p[key])} ▶︎` })); };
      row.spin = (d) => { const i = Math.max(0, values.indexOf(p[key])); p[key] = values[(i + d + values.length) % values.length]; draw(); };
      row.activate = () => row.spin(1);
      draw();
      return row;
    };
    const cap = (v) => v[0].toUpperCase() + v.slice(1);
    p.stadium ||= 'home';
    const rows = [
      option('Game style', ['sim', 'arcade'], 'gameStyle', (v) => (v === 'arcade' ? 'Arcade: quick, no cut scenes' : 'Simulation: like a TV game')),
      pickedRow(p)(option('Quarter length', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 'quarterMinutes', (v) => `${v} min`)),
      !TOUCH && option('Accelerated clock', ACCEL_VALUES, 'accelClock', (v) => (v ? `Run to ${v}s (quarters over 5 min)` : 'Off')),
      option('Difficulty', DIFFICULTY_KEYS, 'difficulty', (k) => DIFFICULTY[k].label),
      option('Coach mode', [false, true], 'coach', (v) => (v ? 'On: you call the plays, your team runs them' : 'Off')),
      option('Stadium', ['home', 'neutral'], 'stadium', (v) => (v === 'home' ? `${teams[p.home].city} (home crowd)` : 'Neutral site')),
      option('Weather', ['random', 'clear', 'rain', 'snow', 'windy'], 'weather', cap),
      !TOUCH && option('Game day', GAME_DAY_KEYS, 'gameDay', (k) => (GAME_DAYS[k] || GAME_DAYS.auto).label),
      option('Time of day', ['random', 'day', 'dusk', 'night'], 'time', cap),
      option('Penalties', [true, false], 'penalties', (v) => (v ? 'On' : 'Off')),
      option('Ability goals', [true, false], 'abilityGoals', (v) => (v ? 'On: stars earn their trait in each game' : 'Off: traits always on')),
    ];
    const start = el('div.start-btn', { text: 'Start Game' });
    start.activate = () => onStart(p);
    let shown = rows.filter(Boolean);
    // A phone shows the three that matter, so Start is right there; the rest behind More.
    if (globalThis.g27Phone) {
      const main = ['Quarter length', 'Difficulty', 'Weather'], extra = shown.filter((r) => !main.includes(r.querySelector('.opt-label').textContent));
      for (const r of extra) r.classList.add('gs-extra');
      const more = el('div.opt-row.gs-more', {}, el('span.opt-label', { text: 'More settings' }));
      more.activate = () => { more.parentElement.classList.toggle('open'); };
      shown = [...shown.filter((r) => !extra.includes(r)), more, ...extra];
    }
    const a = teams[p.away], h = teams[p.home];
    this.frame('mono-screen gs-screen', el('h1', { text: 'Game Settings' }),
      el('div.gs-match', {}, logoCanvas(a.logo, 44), el('span', { text: `${a.city} ${a.name}  @  ${h.city} ${h.name}` }), logoCanvas(h.logo, 44)),
      p.uniforms && uniformsClash(uniformFor(h, p.uniforms[0]), uniformFor(a, p.uniforms[1])) ? el('div.uni-clash.bad', { text: CLOSE_JERSEYS }) : this.kitNote ? el('div.uni-clash', { text: this.kitNote }) : null,
      el('div.gs-box', {}, ...shown), start,
      el('div.setup-help', { html: '▲▼ Move &nbsp; ◀︎▶︎ Change &nbsp; <b class="btn A">A</b> Start (on Start Game) &nbsp; <b class="btn B">B</b> Back to team select' }));
    this.nav.set([...shown, start], { columns: 1, onBack, index: shown.length });
  }

  practice(teams, prefs, { onStart, onDrills, onScenarios, onBack }) {
    const p = { ...prefs };
    const option = (label, values, key, fmt = (v) => v) => {
      const row = el('div.opt-row');
      const draw = () => { row.innerHTML = ''; row.append(el('span.opt-label', { text: label }), el('span.opt-val', { html: `◀︎ ${fmt(p[key])} ▶︎` })); };
      row.spin = (dd) => { const i = Math.max(0, values.indexOf(p[key])); p[key] = values[(i + dd + values.length) % values.length]; draw(); };
      row.activate = () => row.spin(1);
      draw();
      return row;
    };
    const teamIdx = alphaOrder(teams);
    const tname = (i) => `${teams[i].city} ${teams[i].name}`;
    const rows = [
      option('Your team', teamIdx, 'home', tname),
      option('Opponent', teamIdx, 'away', tname),
      option('Practice', ['offense', 'defense'], 'practiceSide', (v) => (v === 'offense' ? 'Offense' : 'Defense')),
      option('Ball on', FIELD_SPOTS.map((f) => f[0]), 'practiceYL', (v) => FIELD_SPOTS.find((f) => f[0] === v)?.[1] || v),
      option('Situation', SITUATIONS.map((s) => s[0]), 'practiceSit', (v) => SITUATIONS.find((s) => s[0] === v)?.[1] || v),
      option('After each play', ['reset', 'continue'], 'practiceAfter', (v) => (v === 'reset' ? 'Back to the same spot' : 'Keep the drive going')),
      option('Opponent\'s play', [false, true], 'practiceBoth', (v) => (v ? 'You pick it too' : 'CPU picks')),
      option('Opponent difficulty', DIFFICULTY_KEYS, 'difficulty', (k) => DIFFICULTY[k].label),
    ];
    const start = el('div.start-btn', { text: 'Start Practice' });
    start.activate = () => {
      if (p.home === p.away) p.away = (p.home + 1) % teams.length;
      const [down, toGo] = p.practiceSit.split('-').map(Number);
      onStart(p, { side: p.practiceSide, yardLine: p.practiceYL, down, toGo, after: p.practiceAfter, pickOpp: !!p.practiceBoth });
    };
    const drills = onDrills && el('div.start-btn', { text: 'Skills Drills' });
    if (drills) drills.activate = () => { if (p.home === p.away) p.away = (p.home + 1) % teams.length; onDrills(p); };
    const scen = onScenarios && el('div.start-btn', { text: 'Scenarios' });
    if (scen) scen.activate = () => { if (p.home === p.away) p.away = (p.home + 1) % teams.length; onScenarios(p); };
    this.frame('setup-screen practice-screen', el('h1', { text: 'Practice' }), el('div.setup-opts', {}, ...[...rows, start, drills, scen].filter(Boolean)),
      el('div.setup-help', { html: '<b class="btn A">A</b>/◀︎▶︎ change &nbsp; ▲▼ move &nbsp; <b class="btn B">B</b> back' }));
    this.nav.set([...rows, start, drills, scen].filter(Boolean), { columns: 1, onBack, index: rows.length });
  }

  /** Skills drills: one tile per drill with your best score and medal. bests = { id: score }. LB / RB pick your team, LT / RT the opponent (`p.home` / `p.away`, onTeams saves them). */
  drills(bests, teams, p, { onStart, onBack, onTeams }) {
    const icons = { passing: 'ball', rushing: 'cone', kicking: 'trophy', passRush: 'shield', coverage: 'people', tackling: 'shield' };
    const tiles = DRILL_IDS.map((id, i) => {
      const d = DRILLS[id], best = bests[id];
      const medal = best !== undefined ? medalFor(id, best) : -1;
      const sub = best !== undefined ? `Best ${best}${medal >= 0 ? ` · ${MEDALS[medal]}` : ''}` : `${d.reps} reps · ${d.side === 'offense' ? 'Offense' : 'Defense'}`;
      const t = el(`div.hub-tile${i === 0 ? '.feature' : ''}`, {}, el('div.ht-icon', { html: ICONS[icons[id]] || '' }),
        el('div.ht-text', {}, el('div.ht-label', { text: d.name }), el('div.ht-sub', { text: sub }), i === 0 ? el('div.ht-sub.dr-desc', { text: d.desc }) : null),
        medal >= 0 ? el(`div.dr-medal.m${medal}`, { text: MEDALS[medal][0] }) : null);
      t.activate = () => { this.extraButtons = null; onStart(id, { pick: pickOwn && !!d.pickable }); };
      t.onfocusitem = () => { help.innerHTML = `<b>${d.name}</b> — ${d.desc} <small>Medals: ${d.medals.join(' / ')}${d.pickable ? ` · Play calling: ${pickOwn ? 'you pick' : 'picked for you'}${TOUCH ? '' : ` (${padText('press X').replace(/^press /i, '')})`}` : ''}</small>`; };
      return t;
    });
    const help = el('div.dr-help', {});
    // X: pick your own plays in the passing / rushing drills (only that kind of play; no audibles) or have them picked.
    let pickOwn = false; try { pickOwn = localStorage.getItem('g27.drillPick') === '1'; } catch { /* private mode */ }
    const foot = () => `<b class="btn A">A</b> Start drill &nbsp;&nbsp; <b class="btn X">X</b> Play calling: ${pickOwn ? 'You pick' : 'Picked for you'} &nbsp;&nbsp; <b class="btn B">B</b> Back`;
    const footEl = el('div.hub-foot', { html: foot() });
    const order = alphaOrder(teams);
    const step = (key, d) => { // never the same team twice
      let i = order.indexOf(p[key]);
      do { i = (i + d + order.length) % order.length; } while (order[i] === p[key === 'home' ? 'away' : 'home']);
      p[key] = order[i]; onTeams(p); draw();
    };
    const picks = el('div.dr-teams', {});
    const pick = (key, label, l, r2) => {
      const t = teams[p[key]], arrow = (b, d) => Object.assign(el('div.dr-arrow', { html: `<b class="btn ${b}">${TOUCH ? (d < 0 ? '‹' : '›') : b}</b>` }), { onclick: () => step(key, d), role: 'button', ariaLabel: `${d < 0 ? 'Previous' : 'Next'} team, ${label}` });
      return el('div.dr-team', { style: { '--tc': t.colors?.primary || '#1a2230' } }, arrow(l, -1), logoCanvas(t.logo, 44, false), el('div.dr-tn', {}, el('small', { text: label }), el('b', { text: `${t.city} ${t.name}` })), arrow(r2, 1));
    };
    const draw = () => picks.replaceChildren(pick('home', 'Your team', 'LB', 'RB'), pick('away', 'Opponent', 'LT', 'RT'));
    draw();
    this.frame('drills-screen hub-screen', el('div.hub-top', {}, el('div.hub-logo', { html: 'SKILLS DRILLS' }), picks),
      el('div.hub-grid.drill-grid', {}, tiles), help, footEl);
    this.nav.set(tiles, { spatial: true, onTab: (d) => step('home', d), onBack: () => { this.extraButtons = null; onBack(); } });
    this.extraButtons = (f) => {
      if (f.pressed?.LT || f.pressed?.RT) { step('away', f.pressed.RT ? 1 : -1); return; }
      if (!f.pressed?.X) return;
      pickOwn = !pickOwn;
      try { localStorage.setItem('g27.drillPick', pickOwn ? '1' : '0'); } catch { /* private mode */ }
      footEl.innerHTML = foot();
      this.nav.items[this.nav.index]?.onfocusitem?.();
    };
  }

  /** How to Play (UPDATE 6.1): the four lessons as tiles, ✓ on the ones you've passed. */
  /** Lesson 0: what you are trying to do, in three pictures. */
  rules({ onDone, onBack }) {
    const pic = (body) => `<svg viewBox="0 0 200 110" font-family="Oswald, sans-serif" font-weight="700" text-anchor="middle"><rect width="200" height="110" fill="#2f6b2a"/>${body}</svg>`;
    const yards = [20, 60, 100, 140, 180].map((x) => `<path d="M${x} 0V110" stroke="#fff" stroke-opacity=".25"/>`).join('');
    const cards = [
      ['Four tries', pic(`${yards}<path d="M50 0V110" stroke="#2a7bff" stroke-width="5"/><path d="M150 0V110" stroke="#ffd400" stroke-width="5"/>${[1, 2, 3, 4].map((n) => `<circle cx="${30 + n * 28}" cy="${n % 2 ? 40 : 72}" r="11" fill="#fff"/><text x="${30 + n * 28}" y="${n % 2 ? 45 : 77}" font-size="13">${n}</text>`).join('')}`),
        'You get 4 tries, called downs, to move the ball 10 yards. Make it and you get 4 new ones.'],
      ['The two lines', pic(`${yards}<path d="M60 0V110" stroke="#2a7bff" stroke-width="6"/><path d="M140 0V110" stroke="#ffd400" stroke-width="6"/><text x="60" y="60" font-size="15" fill="#fff">START</text><text x="140" y="60" font-size="15" fill="#fff">GET HERE</text><path d="M80 80h38l-8-6m8 6l-8 6" stroke="#fff" stroke-width="3" fill="none"/>`),
        'Blue is where the play starts. Cross the yellow one for 4 new downs.'],
      ['Scoring', pic(`<rect x="0" width="60" height="110" fill="#1c3f7a"/><text x="30" y="52" font-size="28" fill="#fff">6</text><text x="30" y="72" font-size="11" fill="#fff">TOUCHDOWN</text><path d="M150 100V65M125 65h50M125 65V15M175 65V15" stroke="#ffd400" stroke-width="5" fill="none"/><text x="150" y="44" font-size="28" fill="#fff">3</text>`),
        'Carry or catch it into the end zone: 6, plus a try for 1 or 2. Kick it through the posts: 3.'],
    ].map(([name, svg, line]) => el('div.cc-card', {}, el('div', { html: svg }), el('div.cc-name', { text: name }), el('p', { text: line })));
    const go = el('div.menu-item', {}, el('div.mi-label', { text: 'Got it' }));
    go.activate = onDone;
    this.frame('mono-screen cc-screen', el('h1', { text: 'The rules in a minute' }), el('div.rules-pics', {}, cards), go);
    this.nav.set([go], { onBack });
  }

  lessons(done, { onStart, onBack, onRules }, focus = null) {
    const icons = { t_run: 'cone', t_pass: 'ball', t_tackle: 'shield', t_kick: 'trophy' };
    const help = el('div.dr-help', {});
    const tiles = LESSON_IDS.map((id) => {
      const L = LESSONS[id];
      const t = el('div.hub-tile', {}, el('div.ht-icon', { html: ICONS[icons[id]] || '' }),
        el('div.ht-text', {}, el('div.ht-label', { text: `${L.lesson}. ${L.name}` }), el('div.ht-sub', { text: done[id] ? 'Passed ✓' : `Up to ${L.reps} tries` })),
        done[id] ? el('div.dr-medal.m2', { text: '✓' }) : null);
      t.activate = () => onStart(id);
      t.onfocusitem = () => { help.innerHTML = `<b>${L.name}</b> — ${L.desc} <small>${(TOUCH ? L.touchTips : mouseMode() && L.mouseTips || L.tips).map(padText).join(' · ')}</small>`; };
      return t;
    });
    const all = LESSON_IDS.every((id) => done[id]);
    const rules = el('div.hub-tile.feature', {}, el('div.ht-icon', { html: ICONS.list || '' }), el('div.ht-text', {}, el('div.ht-label', { text: '0. The Rules' }), el('div.ht-sub', { text: 'What you are trying to do' })));
    rules.activate = onRules;
    rules.onfocusitem = () => { help.innerHTML = '<b>The Rules</b>: four downs, the two lines and how to score, in three pictures.'; };
    tiles.unshift(rules);
    this.frame('drills-screen hub-screen', el('div.hub-top', {}, el('div.hub-logo', { html: 'HOW TO PLAY' }), el('div.ps-brand', { text: all ? 'All lessons passed: try the Skills Drills next' : 'The rules, then four short lessons of about a minute each' })),
      el('div.hub-grid.drill-grid', {}, tiles), help,
      el('div.hub-foot', { html: TOUCH ? 'Tap a lesson to start &nbsp;&nbsp; <b class="btn B">B</b> Back' : '<b class="btn A">A</b> Start lesson &nbsp;&nbsp; <b class="btn B">B</b> Back &nbsp;&nbsp; In a game: H shows every control' }));
    const next = LESSON_IDS.findIndex((id) => !done[id]);
    const first = focus ? LESSON_IDS.indexOf(focus) + 1 : LESSON_IDS.some((id) => done[id]) ? next + 1 : 0;
    this.nav.set(tiles, { spatial: true, index: Math.max(0, first), onBack });
  }

  /** A lesson's result: passed → Next Lesson; not yet → Try Again. */
  lessonResult(drill, { next, onNext, onRetry, onDone }) {
    const L = LESSONS[drill.id];
    const btn = (t, fn) => Object.assign(el('div.start-btn', { text: t }), { activate: fn });
    const items = drill.passed ? [onNext ? btn('Next Lesson', onNext) : btn('Lessons', onDone), btn('Again', onRetry)] : [btn('Try Again', onRetry), btn('Lessons', onDone)];
    const last = drill.log[drill.log.length - 1];
    this.frame('drill-result setup-screen', el('h1', { text: `Lesson ${L.lesson}: ${L.name}` }),
      el('div.dr-score', {}, el(`div.dr-medal.big.${drill.passed ? 'm2' : 'm-1'}`, { text: drill.passed ? 'Lesson passed' : 'Not yet' })),
      el('div.dr-sub', { text: drill.passed ? (next ? `Next up: ${LESSONS[next].name}.` : 'That was the last lesson. You know the basics: try Play Now, or the Skills Drills for medals.') : `${last?.text || ''}. ${(TOUCH ? L.touchTips : L.tips).at(-1)}.` }),
      el('div.dr-btns', {}, items),
      el('div.setup-help', { html: '<b class="btn A">A</b> select &nbsp; <b class="btn B">B</b> lessons' }));
    this.nav.set(items, { columns: items.length, onBack: onDone });
  }

  /** Scenarios: late-game challenges; done = { id: true } for the ones you've beaten. */
  scenarios(done, matchup, { onStart, onBack, onDaily }) {
    const goal = { win: 'Win the game', td: 'Score a touchdown', stop: 'Get the stop' };
    const tiles = SCENARIOS.map((sc, i) => {
      const t = el(`div.hub-tile${i === 0 ? '.feature' : ''}`, {}, el('div.ht-icon', { html: ICONS[sc.side === 'you' ? 'ball' : 'shield'] }),
        el('div.ht-text', {}, el('div.ht-label', { text: sc.name }), el('div.ht-sub', { text: `${goal[sc.goal]} · ${sc.score[0]}–${sc.score[1]}, ${Math.floor(sc.clock / 60)}:${String(sc.clock % 60).padStart(2, '0')} Q4` })),
        done[sc.id] ? el('div.dr-medal.m2', { text: '✓' }) : null);
      t.activate = () => onStart(sc.id);
      t.onfocusitem = () => { help.innerHTML = `<b>${sc.name}</b> — ${sc.desc}`; };
      return t;
    });
    const daily = el('div.hub-tile', {}, el('div.ht-icon', { html: ICONS.calendar }), el('div.ht-text', {}, el('div.ht-label', { text: 'Daily Challenge' }), el('div.ht-sub', { text: 'New one every day' })));
    daily.activate = onDaily;
    daily.onfocusitem = () => { help.innerHTML = '<b>Daily Challenge</b> — the same late situation for everyone today. Beat it and share your score.'; };
    tiles.push(daily);
    const help = el('div.dr-help', {});
    this.frame('drills-screen hub-screen', el('div.hub-top', {}, el('div.hub-logo', { html: 'SCENARIOS' }), el('div.ps-brand', { text: matchup })),
      el('div.hub-grid.scen-grid', {}, tiles), help,
      el('div.hub-foot', { html: `<b class="btn A">A</b> Play &nbsp;&nbsp; <b class="btn B">B</b> Back &nbsp;&nbsp; <span class="tiny">${Object.keys(done).length}/${SCENARIOS.length} beaten</span>` }));
    this.nav.set(tiles, { spatial: true, onBack });
  }

  /** Scenario verdict: beaten or not, the final situation; A tries again. */
  scenarioResult(sc, verdict, { onRetry, onDone, onBoard = null, onShare = null, doneLabel = 'Scenarios' }) {
    const retry = el('div.start-btn', { text: 'Try Again' }); retry.activate = onRetry;
    const done = el('div.start-btn', { text: doneLabel }); done.activate = onDone;
    const board = onBoard ? Object.assign(el('div.start-btn', { text: 'Leaderboard' }), { activate: onBoard }) : onShare ? el('div.start-btn', { text: 'Share Score' }) : null;
    if (onShare) board.activate = () => onShare(board);
    this.frame('drill-result setup-screen', el('h1', { text: sc.name }),
      el('div.dr-score', {}, el(`div.dr-medal.big.${verdict.success ? 'm2' : 'm-1'}`, { text: verdict.success ? 'Challenge complete' : 'Challenge failed' })),
      el('div.dr-sub', { text: verdict.text }), el('div.dr-sub', { text: sc.desc }), el('div.dr-online'),
      el('div.dr-btns', {}, retry, done, board),
      el('div.setup-help', { html: `<b class="btn A">A</b> select &nbsp; <b class="btn B">B</b> ${doneLabel.toLowerCase()}` }));
    this.nav.set([retry, done, board].filter(Boolean), { columns: board ? 3 : 2, onBack: onDone, index: verdict.success ? 1 : 0 });
  }

  /** Drill results: score, medal, the rep log; A tries again, B back to the drills. */
  drillResult(drill, best, { onRetry, onDone, onBoard = null }) {
    const d = DRILLS[drill.id];
    const medal = medalFor(drill.id, drill.score);
    const next = medal < 2 ? d.medals[medal + 1] : null;
    const log = el('div.dr-log', {}, ...drill.log.map((l) => el('div.dr-rep', {}, el('span', { text: `Rep ${l.rep}` }), el('span', { text: l.text }), el('b', { text: `${l.pts > 0 ? '+' : ''}${l.pts}` }))));
    const retry = el('div.start-btn', { text: 'Try Again' }); retry.activate = onRetry;
    const done = el('div.start-btn', { text: 'Drills Menu' }); done.activate = onDone;
    const board = onBoard ? Object.assign(el('div.start-btn', { text: 'Leaderboard' }), { activate: onBoard }) : null;
    this.frame('drill-result setup-screen', el('h1', { text: d.name }),
      el('div.dr-score', {}, el('div', { text: String(drill.score) }), el(`div.dr-medal.big.m${medal}`, { text: medal >= 0 ? MEDALS[medal] : 'No medal' })),
      el('div.dr-sub', { text: `${drill.score > 0 && drill.score >= best ? 'New best!' : `Best ${best}`}${next ? ` · ${MEDALS[medal + 1]} at ${next}` : ''}` }),
      el('div.dr-online'), log, el('div.dr-btns', {}, retry, done, board),
      el('div.setup-help', { html: '<b class="btn A">A</b> select &nbsp; <b class="btn B">B</b> drills menu' }));
    this.nav.set([retry, done, board].filter(Boolean), { columns: board ? 3 : 2, onBack: onDone });
  }

  /** Gameplay sliders: LB/RB switch User / CPU / League; ◀▶ change by 5. */
  sliders(prefs, { onSave }, tab = 0, draft = null) {
    const s = draft || JSON.parse(JSON.stringify(prefs.sliders || defaultSliders()));
    const tabs = ['User', 'CPU', 'League'];
    const row = (label, get, set) => {
      const r = el('div.opt-row');
      const draw = () => { const v = get(); r.innerHTML = ''; r.append(el('span.opt-label', { text: label }), el('span.opt-val', { html: `◀︎ <span class="sl-bar"><i style="width:${v}%"></i></span> ${v} ▶︎` })); };
      r.spin = (d) => { set(Math.max(0, Math.min(100, get() + d * 5))); draw(); };
      r.activate = () => r.spin(1);
      draw();
      return r;
    };
    const rows = tab < 2
      ? SLIDER_KEYS.map(([k, label]) => { const side = tab === 0 ? s.user : s.cpu; return row(label, () => side[k], (v) => { side[k] = v; }); })
      : [row('Penalty frequency', () => s.penalties, (v) => { s.penalties = v; }), row('Fatigue', () => s.fatigue, (v) => { s.fatigue = v; }),
        row('Injuries (0 = off)', () => s.injuries ?? 50, (v) => { s.injuries = v; })];
    const reset = el('div.opt-row.action', {}, el('span.opt-label', { text: 'Reset all to default' }));
    reset.activate = () => this.sliders(prefs, { onSave }, tab, defaultSliders());
    const save = el('div.start-btn', { text: 'Save' });
    save.activate = () => onSave(s);
    this.frame('depth-screen', el('h1', { text: 'Gameplay Sliders' }),
      el('div.pc-tabs', {}, tabs.map((t, i) => el(`div.pc-tab${i === tab ? '.on' : ''}`, { text: t }))),
      el('div.league-status', { text: tab === 0 ? 'Your team (higher = better for you)' : tab === 1 ? 'CPU teams (higher = better for the CPU)' : 'Both teams' }),
      el('div.setup-opts.card-opts', {}, ...rows, reset, save),
      el('div.setup-help', { html: '◀︎▶︎ change &nbsp; <b class="btn LB">LB</b>/<b class="btn RB">RB</b> User / CPU / League &nbsp; <b class="btn B">B</b> back' }));
    this.nav.set([...rows, reset, save], { columns: 1, onBack: () => onSave(s), onTab: (d) => this.sliders(prefs, { onSave }, (tab + d + 3) % 3, s) }); // BACK keeps the change, like Settings
  }

  /** Grid of all teams with logos; A picks one. */
  /** Team grid. `extra` = { label, sub, logo, onPick } adds a card in front (e.g. League & Conferences). */
  teamPicker(teams, focus, { title, onPick, onBack, extra = null }) {
    this.extraButtons = null;
    // Alphabetical (city + name): easier to find a team than in division order.
    const order = alphaOrder(teams);
    const cards = order.map((i) => {
      const t = teams[i];
      const c = el('div.tp-card', { style: { '--tc': t.colors.primary } }, logoCanvas(t.logo, 56), el('div.tp-card-name', { text: `${t.city} ${t.name}` }), el('div.tp-card-abbr', { text: t.abbr }));
      c.activate = () => onPick(i);
      return c;
    });
    focus = focus >= 0 ? order.indexOf(focus) : focus;
    if (extra) {
      const c = el('div.tp-card.tp-extra', {}, logoCanvas(extra.logo, 56), el('div.tp-card-name', { text: extra.label }), el('div.tp-card-abbr', { text: extra.sub }));
      c.activate = extra.onPick;
      cards.unshift(c);
      focus = focus < 0 ? 0 : focus + 1;
    }
    this.frame('setup-screen', el('h1', { text: title }), el('div.tp-grid', {}, cards),
      el('div.setup-help', { html: '<b class="btn A">A</b> pick &nbsp; <b class="btn B">B</b> back' }));
    this.nav.set(cards, { columns: 8, onBack, index: Math.max(0, focus) });
  }

  /**
   * Controls (UPDATE 5.4): every control in the game, by situation, in the menu style (LB/RB tabs). Each row: what it does,
   * the controller input, the keyboard key(s) from the live key map (Settings → Button Mapping changes them).
   */
  controls({ onBack }, tab = 0) {
    const km = mouseMode();
    const STICK = { LS: 'W A S D', RSdir: 'Q E R F' };
    const RS = { '←': 'Q', '→': 'E', '↑': 'R', '↓': 'F' };
    const key = (inp) => /^[1-9]/.test(inp) ? inp : inp.split(/\s*\+\s*|\s*\/\s*/).map((t) => {
      const b = t.replace(/^(tap|hold|click|double tap)\s+/i, '').replace(/\s+(click )?twice$/, '').trim();
      if (/click$/.test(b) && !/^[LR]S/.test(b)) return b; // the mouse
      if (/^(Left stick|LS dir)/i.test(b)) return STICK.LS;
      if (/^(RS )?[←→↑↓]$/.test(b)) return RS[b.slice(-1)];
      if (/^RS [←→↑↓]/.test(b) || /^(Right stick|Rotate RS|[←→↑↓/]+$)/i.test(b)) return STICK.RSdir;
      if (/^D-pad/.test(b)) return '1 2 3 4';
      if (b === 'LS click') return (keysFor('LS')[0] || 'F');
      if (b === 'RS click') return (keysFor('RS')[0] || 'R');
      if (b === 'Receiver button') return ['A', 'B', 'X', 'Y', 'RB'].map((x) => keysFor(x)[0]).join(' ');
      if (b === 'Both triggers') return `${keysFor('LT')[0] || 'E'} + ${keysFor('RT')[0] || 'Shift'}`;
      const k = keysFor(b);
      return k.length ? k.join(' / ') : '';
    }).filter((v, i, a) => v && a.indexOf(v) === i).join(' + ');
    // The owner's controller layout (Dec 2026), one tab per situation.
    const TABS = [
      ['Preplay offense', [
        ['Snap ball', 'A'], ['Switch player', 'B'], ['Audible', 'X'], ['Hot route', 'Y'], ['Fake snap', 'RB'], ['Custom adjustments', 'LB'],
        ['Pass protection', 'LT'], ['Show play art', 'RT'], ['Motion player', 'hold Left stick'], ['Player lock', 'LS click twice'],
        ['Pre-play menu (spike)', 'RS click'], ['Zoom camera in / out', 'D-pad ▲ / D-pad ▼'], ['Coach vision', 'D-pad ◀︎'], ['Pre-play subs', 'D-pad ▶︎'],
        ['Call timeout', 'View'],
      ]],
      ['Passing', [
        ...(km ? [['Throw: press his number, or click it (tap = lob, hold = bullet)', '1-5']]
          : [['Throw to receivers 1-5 (tap = lob, hold = bullet)', 'A / B / X / Y / RB'], ['Pump fake', 'double tap Receiver button']]),
        ['High pass modifier', 'LB'], ...(km ? [] : [['Free form placement', 'LT + Left stick']]), ['Scramble', 'Left stick + RT'],
        ['Playmaker', 'LT + Right stick'], ['QB special moves', 'RT + Right stick'], ['Throw ball away', 'RS click'],
        ['Zone read: keep it · RPO: pull and throw', 'hold LT'], ['Option pitch', 'LB'],
      ]],
      ['Ball in air', km ? [ // the keyboard has no catch types: the receiver picks by who is near him
        ['OFF catching is automatic: your receiver does it by himself', ''], ['DEF play receiver', 'A'], ['DEF swat', 'X'], ['DEF ball hawk', 'Y'], ['DEF defensive assist', 'LB'], ['Switch player', 'B'], ['Strafe', 'LT'], ['Sprint', 'RT'],
      ] : [
        ['OFF catching is automatic. These only pick how', ''], ['OFF possession catch · DEF play receiver', 'A'], ['OFF RAC catch · DEF swat', 'X'], ['OFF aggressive catch · DEF ball hawk', 'Y'],
        ['OFF spectacular catch · DEF defensive assist', 'LB'], ['Switch player', 'B'], ['Strafe', 'LT'], ['Sprint', 'RT'],
      ]],
      ['Running', [
        ['Sprint', 'RT'], ['Stiff arm', 'A'], ['Spin', 'B / Rotate RS'], ['Slide / give up (tap), dive (hold; any press inside the 4: dive for the goal line)', 'X'], ['Hurdle', 'Y'],
        ['Pitch', 'LB'], ['Protect ball', 'RB'], ['Truck', 'RS ↑'], ['Dead leg', 'RS ↓'], ['Juke', 'RS ←/→'],
        ['Effort reach', 'LT + RS ↑'], ['Celebration', 'LT + RT + A'],
      ]],
      ['Blocking', [
        ['Player movement / block on collision', 'Left stick'], ['Switch player', 'B'], ['Block steer / effort', 'RT'],
        ['Aggressive impact block', 'RS ↑'], ['Aggressive cut block', 'RS ↓'], ['Player lock (receiver)', 'LS click'],
        ['Locked receiver release: foot fire / just go / conservative / hop step', 'LT / RT / A / Right stick'],
      ]],
      ['Preplay defense', [
        ['Defensive hot route', 'A'], ['Switch player', 'B'], ['Audible', 'X'], ['Coverage audibles', 'Y'], ['Defensive keys', 'RB'],
        ['Custom adjustments', 'LB'], ['Global coverage', 'LT'], ['X-Factor vision (play art)', 'RT'], ['Move your player', 'Left stick'],
        ['DL shift / LB shift', 'RS ←/→'], ['Player lock', 'LS click twice'], ['Pre-play menu', 'RS click'],
        ['Zoom camera in / out', 'D-pad ▲ / D-pad ▼'], ['Coach vision', 'D-pad ◀︎'], ['Pre-play subs', 'D-pad ▶︎'], ['Call timeout', 'View'],
      ]],
      ['Defense engaged', [
        ['Player movement', 'Left stick'], ['Block steer / effort', 'RT'], ['Disengage', 'A'], ['Swat', 'Y'], ['Switch player', 'B'],
        ['Bull rush', 'RS ↑'], ['Club', 'RS ↑ + ←/→'], ['Rip', 'RS ←/→'], ['Spin', 'Rotate RS'], ['Swim', 'RS ↓ + ←/→'], ['Long arm', 'RS ↓'],
      ]],
      ['Defense pursuit & coverage', [
        ['Sprint', 'RT'], ['Strafe', 'LT'], ['Defensive assist', 'LB'], ['Strip ball', 'RB'], ['Dive tackle', 'X'], ['Switch player', 'B'],
        ['Breakdown tackle', 'A'], ['Hit stick', 'RS ↑'], ['Switch stick (in coverage, before the throw)', 'RS + direction'], ['Cut stick', 'RS ↓'], ['Blow up blocker', 'RS ←/→'],
        ['Coverage: swat / attempt interception', 'Y'], ['Coverage: press / chuck receiver', 'A + Left stick'],
      ]],
      ['Kicking & returns', [
        ['Kick meter: start, set power, set accuracy', 'A'], ['Aim the kick', 'Left stick'],
        ['Return call at the line (left / middle / right; punts: block / return / safe)', 'X / Y / B'],
        ['Fair catch (punts)', 'Y'], ['Kneel in the end zone (touchback)', 'X'], ['Block a kick: jump / lay out', 'A / X'],
        ['Tush push: snap on green', 'A'],
      ]],
      ['Game & menus', [
        ['Pause', 'Menu'], ['Timeout', 'View / Both triggers'], ['Instant replay (play-call screen)', 'RS click'],
        ['No-huddle (play-call screen)', 'LS click'], ['No-huddle (play just ended)', 'Y'], ['Spike (play just ended)', 'B'], ['Timeout (play just ended)', 'View'], ['Flip play (play-call screen)', 'RT'], ['Change formation tab / page', 'LB / RB'],
        ['Celebration after your touchdown', 'Right stick'], ['Menus: move · select · back', 'Left stick / A / B'],
        ['Controls panel in a game', ''], ['FPS overlay', ''],
      ]],
      ['Football words', [
        ['Downs', 'You get 4 tries to go 10 yards. Make it and you get 4 more'], ['1st & 10', 'First try, 10 yards to go'],
        ['Blue line / yellow line', 'Where the play starts / where you have to get to'], ['Snap', 'The play starts'], ['Touchdown', '6 points, then a try for 1 or 2 more'],
        ['Field goal', 'A kick through the posts, 3 points'], ['Punt', 'On 4th down, kick the ball far to the other team'], ['Interception', 'The defense catches your pass and takes the ball'],
        ['Blitz', 'Extra defenders rush the quarterback'], ['Man / zone', 'Defenders follow one receiver / guard one area'],
      ]],
    ];
    if (TOUCH) TABS.unshift(['Phone', [
      ['Move', 'Stick'], ['Sprint', 'SPRINT, or push past the stick'], ['Snap and kick', 'SNAP or KICK'], ['New route', 'Before the snap, tap your receiver'], ['Change the play', 'PRE-PLAY, before the snap'], ['Throw', 'Tap the number of your man'], ['Hard throw', 'Hold the number'],
      ['With the ball', 'Stiff arm, spin, hurdle, cover the ball, dive or slide'], ['Throw it away', 'THROW AWAY'], ['Option pitch', 'PITCH'], ['Show off on a long run', 'TAUNT'], ['Catches', 'Your man picks how to catch it'], ['Juke', 'Swipe sideways'], ['Defense', 'One button: HIT the runner, PICK the pass as it arrives, RUSH a block'], ['Switch defender', 'Automatic; SWITCH or tap a man to choose'], ['Pause', 'II'],
    ]]);
    if (TOUCH) TABS.splice(1, TABS.length - 2); // the controller's situations mean nothing on a phone: Phone and Football words
    const ti = ((tab % TABS.length) + TABS.length) % TABS.length;
    const [name, rows] = TABS[ti];
    const extraKeys = { 'Help (pause + controls) in a game': 'H', 'FPS overlay': '`' };
    const words = name === 'Football words', oneColumn = km || name === 'Phone' || words;
    const items = rows.map(([what, inp]) => {
      const r = el('div.ct-row', {}, el('span.ct-what', { text: what }), oneColumn ? null : el('span.ct-pad', { text: padText(inp) || '—' }), el('span.ct-key', { text: extraKeys[what] || (name === 'Phone' || words ? inp : key(inp)) || '—' }));
      r.activate = () => {};
      return r;
    });
    this.frame(`mono-screen ct-screen${oneColumn ? ' ct-keys' : ''}${words ? ' ct-words' : ''}`, el('h1', { text: 'Controls' }),
      el('div.ct-tabs', {}, el('b.btn.LB', { text: 'LB' }), ...TABS.map(([n], i) => el(`span${i === ti ? '.on' : ''}`, { text: n })), el('b.btn.RB', { text: 'RB' })),
      el('div.ct-head', {}, el('span', { text: name.toUpperCase() }), oneColumn ? null : el('span', { text: 'CONTROLLER' }), el('span', { text: words ? 'MEANS' : name === 'Phone' ? 'TOUCH' : km ? 'KEYBOARD + MOUSE' : 'KEYBOARD' })),
      el('div.ct-list', {}, ...items),
      el('div.setup-help.pz-help', { html: '▲▼ Move &nbsp; <b class="btn LB">LB</b>/<b class="btn RB">RB</b> Situation &nbsp; <b class="btn B">B</b> Back &nbsp; Settings → Button Mapping changes buttons and keys' }));
    this.nav.set(items, { columns: 1, onBack, onTab: (d) => this.controls({ onBack }, ti + d) });
  }

  /**
   * Button mapping: swap the controller's action buttons (used in games; menus keep the standard layout so you can always
   * get back here) and rebind any keyboard key. Saved with the settings (prefs.remap = { logical: physical }, prefs.keys, or
   * prefs.mouseKeys for keyboard + mouse, = { code: button }); Save on the Settings screen keeps them.
   */
  buttonMap(p, back, focus = 0) {
    p.remap ||= {};
    applyControls(p); // the layout picked in Settings, saved or not (main.js puts the saved one back)
    const rows = [];
    const label = (txt, val) => [el('span.opt-label', { text: txt }), el('span.opt-val', { text: val })];
    const head = (t) => el('div.bm-head', { text: t });
    // Controller: logical button -> the physical one that does it.
    const padRows = REMAPPABLE.map((b) => {
      const r = el('div.opt-row', {}, ...label(`${padText(b)} action`, `press ${padText(p.remap[b] || b)}`));
      r.dataset.desc = `Which button does what ${padText(b)} normally does in a game. ${padText('Press A')}, then the button you want: the two swap.`;
      r.activate = () => {
        r.lastChild.textContent = 'press a button…';
        this.extraButtons = (fr) => {
          const phys = REMAPPABLE.find((x) => fr.pressed[x] && !(x === 'A' && fr.held?.A > 0.25));
          if (!phys) return;
          this.extraButtons = null;
          const cur = { ...Object.fromEntries(REMAPPABLE.map((x) => [x, p.remap[x] || x])) };
          const other = REMAPPABLE.find((x) => cur[x] === phys);
          if (other && other !== b) cur[other] = cur[b]; // swap, so every button still does exactly one thing
          cur[b] = phys;
          p.remap = Object.fromEntries(Object.entries(cur).filter(([k, v]) => k !== v));
          this.buttonMap(p, back, rows.indexOf(r));
        };
      };
      return r;
    });
    // Keyboard: every button, the keys that press it; A rebinds (the next key pressed).
    const kbRows = BUTTONS.filter((b) => !['ML', 'GO', 'AUTO', 'SIMPLE', 'PUMP'].includes(b)).map((b) => {
      const keys = Object.entries(keymap()).filter(([, x]) => x === b).map(([c]) => keyName(c));
      const r = el('div.opt-row', {}, ...label(mouseMode() ? KEY_ACTIONS[b] : `Key for ${b}`, keys.join(' / ') || '—'));
      r.dataset.desc = `The keyboard key for ${mouseMode() ? 'this' : padText(b)}. Pick it, then press any key. Esc cancels. The key stops doing anything else.`;
      r.activate = () => {
        r.lastChild.textContent = 'press a key…';
        this.dropKey?.();
        const onKey = (e) => {
          e.preventDefault(); e.stopImmediatePropagation();
          this.dropKey();
          if (e.code === 'Escape') { this.buttonMap(p, back, rows.indexOf(r)); return; }
          const km = { ...keymap() };
          for (const [c, x] of Object.entries(km)) if (x === b) delete km[c]; // one key per button (the new one)
          km[e.code] = b; // (and the key leaves whatever it did before)
          p.mouseKeys = km; setKeymap(km);
          this.buttonMap(p, back, rows.indexOf(r));
        };
        window.addEventListener('keydown', onKey, true);
        this.dropKey = () => { window.removeEventListener('keydown', onKey, true); this.dropKey = null; };
      };
      return r;
    });
    const reset = el('div.opt-row.action', {}, el('span.opt-label', { text: 'Reset to defaults' }));
    reset.activate = () => { p.remap = {}; p.mouseKeys = p.keys = null; setKeymap(null); this.buttonMap(p, back); };
    const done = el('div.start-btn', { text: 'Done' });
    done.activate = back;
    const pad = [head('Controller (in games · menus keep A select / B back)'), ...padRows];
    const kb = [head(mouseMode() ? 'Keyboard + mouse (1-5 or a click on his number throws)' : 'Keyboard'), ...kbRows];
    const list = mouseMode() ? kb : [...pad, ...kb]; // no controller talk for a keyboard player
    rows.push(...list.filter((r) => r.activate), reset, done);
    this.frame('setup-screen bm-screen', el('h1', { text: 'Button Mapping' }),
      el('div.setup-opts', {}, ...list, reset, done));
    this.nav.set(rows, { onBack: back, index: Math.min(focus, rows.length - 1) });
  }

  /** Credits: the third-party assets and the attribution their licenses ask for (CC BY 4.0). */
  credits({ onBack }) {
    const rows = [
      ['Game', 'Gridiron 27: an original game. All teams, players, logos and leagues are fictional. Not affiliated with or endorsed by any professional league, players\' association or game publisher.'],
      ['Cleat model', '"American Football Player" by blakeallen25 / Stuffed Dog Digital (Sketchfab, sketchfab.com/3d-models/american-football-player-10bf41a1c05a4c9cb74676b7dd8cb18e), CC BY 4.0, creativecommons.org/licenses/by/4.0. Geometry adapted; original textures not used.'],
      ['Player body', 'MakeHuman base mesh and skeleton (makehumancommunity), CC0 1.0.'],
      ['Helmet', '"American Football Helmet" by Noseferrit (BlendSwap), CC0 1.0.'],
      ['Uniform reference', '"American Football Uniform" by ds89 (BlendSwap), CC0 1.0.'],
      ['Running motion', 'Motion capture from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.'],
      ['Sky lighting', '"Orlando Stadium" and "Stadium 01" (Poly Haven), CC0 1.0.'],
      ['Fabric', '"Fabric030" from ambientCG, CC0 1.0.'],
      ['Music', 'Menu songs by HoliznaCC0 (Free Music Archive), band and drum sounds from Freesound, all CC0 1.0.'],
      ['Fonts', 'Oswald, Saira Condensed and the uniform fonts via Fontsource, SIL Open Font License 1.1.'],
      ['Face fitting', 'Google MediaPipe Face Landmarker (model and @mediapipe/tasks-vision), Apache License 2.0.'],
      ['Tackle physics', 'Rapier physics engine by Dimforge (@dimforge/rapier3d-compat), Apache License 2.0.'],
      ['Engine', 'three.js (MIT), Vite (MIT).'],
    ];
    // UPDATE 6.0: the Controls screen's look (Oswald title, grouped full-width rows, the focused row white, stick scrolls,
    // B back). The wording of every row stays as the CC BY / OFL licenses ask.
    const GROUP = { Game: 'The game', Engine: 'Engine and tools', Fonts: 'Engine and tools', 'Face fitting': 'Engine and tools' };
    const items = [];
    const groups = [];
    for (const [a, b] of rows) {
      const g = GROUP[a] || 'Art and models';
      let grp = groups.find((x) => x.name === g);
      if (!grp) { grp = { name: g, rows: [] }; groups.push(grp); }
      const r = el('div.cr-row', {}, el('div.cr-k', { text: a }), el('div.cr-v', { text: b }));
      grp.rows.push(r);
    }
    const order = ['The game', 'Art and models', 'Engine and tools'];
    groups.sort((x, y) => order.indexOf(x.name) - order.indexOf(y.name));
    const list = el('div.cr-list');
    for (const g of groups) { list.append(el('div.cr-group', { text: g.name }), ...g.rows); items.push(...g.rows); }
    this.frame('mono-screen cr-screen', el('h1.cr-title', { text: 'Credits' }),
      el('div.cr-sub', { text: 'Gridiron 27 is built on free, openly licensed work. Thank you to everyone below.' }),
      list,
      el('div.mm2-bar', { html: '<span>▲▼ SCROLL</span><span><b class="btn B">B</b> BACK</span>' }));
    this.nav.set(items, { onBack });
  }

  settings(prefs, { onSave, onTour }) { // B saves too: a changed setting that came back undone read as broken
    const p = { ...prefs };
    const option = (label, values, key, fmt = (v) => v) => {
      const row = el('div.opt-row');
      const draw = () => { row.innerHTML = ''; row.append(el('span.opt-label', { text: label }), el('span.opt-val', { html: `◀︎ ${fmt(p[key])} ▶︎` })); };
      row.spin = (dd) => { const i = values.indexOf(p[key]); p[key] = values[(i + dd + values.length) % values.length]; draw(); };
      row.activate = () => row.spin(1);
      draw();
      return row;
    };
    const group = (text) => el('div.opt-group', { text }); // testers: one list of 30+ rows was a wall
    const countRow = () => { // saved at once, outside prefs: the website's counter reads the same flag
      const row = el('div.opt-row');
      const draw = () => { row.innerHTML = ''; row.append(el('span.opt-label', { text: 'Count my visits' }), el('span.opt-val', { html: `◀︎ ${counted() ? 'On' : 'Off'} ▶︎` })); };
      row.spin = () => { setCounted(!counted()); draw(); };
      row.activate = () => row.spin(1);
      draw();
      return row;
    };
    // The website saves itself for offline play (site/offline.js); other copies have no such row.
    const offlineRow = () => {
      const net = window.g27Offline, row = el('div.opt-row');
      const draw = () => { row.innerHTML = ''; row.append(el('span.opt-label', { text: 'Play offline' }), el('span.opt-val', { text: net.state() })); };
      row.spin = row.activate = () => {
        if (net.state().startsWith('Not')) net.save();
        const done = net.state().startsWith('Saved') ? 'This game is saved. It opens with no internet.' : 'Wait until this row says Saved before you lose wifi.';
        const phone = TOUCH && !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
          ? ' On a phone, add the game to your Home Screen first (iPhone: Share, then Add to Home Screen. Android: browser menu, then Add to Home screen), and open it once from the new icon while you have wifi.' : '';
        notice(done + phone, { title: 'Play offline' });
        draw();
      };
      draw();
      const tick = setInterval(() => { if (row.isConnected) draw(); else clearInterval(tick); }, 500);
      return row;
    };
    const rows = [
      group('Game'),
      ...(globalThis.window?.g27Offline ? [offlineRow()] : []),
      ...(TOUCH ? [] : [option('How you play', ['mouse', 'pad'], 'controls', (v) => (v === 'mouse' ? 'Keyboard + mouse' : 'Controller'))]),
      option('Default difficulty', DIFFICULTY_KEYS, 'difficulty', (k) => DIFFICULTY[k].label),
      pickedRow(p)(option('Quarter length', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 'quarterMinutes', (v) => `${v} min`)),
      option('Accelerated clock', ACCEL_VALUES, 'accelClock', (v) => (v ? `run to ${v}s` : 'Off')),
      option('Franchise game style', ['sim', 'arcade'], 'franchiseStyle', (v) => (v === 'arcade' ? 'Arcade' : 'Simulation')),
      option('Penalties', [true, false], 'penalties', (v) => (v ? 'On' : 'Off')),
      ...(import.meta.env?.MODE === 'web' ? [countRow()] : []), // only the website counts visits
      group('Picture'),
      option('Camera', Object.keys(CAMERAS), 'camera', (k) => CAMERAS[k]),
      option('Camera distance', [0.8, 0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3], 'camZoom', (v) => (v === 1 ? 'Normal' : `${Math.round(v * 100)}%`)),
      option('Graphics', ['high', 'medium', 'low'], 'graphics', (v) => ({ high: 'High (bloom, grade)', medium: 'Medium (grade)', low: TOUCH ? 'Low' : 'Low (Chromebooks)' })[v]),
      option('Frame rate', [true, false, 'battery'], 'autoSpeed', (v) => (v === 'battery' ? '30: battery saver' : v ? '60' : '60, full look')),
      ...(TOUCH ? [option('Left handed', [false, true], 'leftHanded', (v) => (v ? 'On' : 'Off')), option('Throwing', [false, true], 'dragThrow', (v) => (v ? 'Drag to aim' : 'Receiver buttons'))] : []),
      option('Text size', ['normal', 'large'], 'textSize', (v) => (v === 'large' ? 'Large' : 'Normal')),
      option('High contrast', [false, true], 'contrast', (v) => (v ? 'On' : 'Off')),
      option('Camera shake', [1, 0.4, 0], 'shake', (v) => (v === 1 ? 'Full' : v ? 'A little' : 'Off')),
      option('Coach camera', ['sideline', 'normal'], 'coachCam', (v) => (v === 'normal' ? 'Normal' : 'Sideline')),
      group('On the field'),
      option('Pressure moments', [true, false], 'pressure', (v) => (v ? 'On' : 'Off')),
      option('Name tags', [true, false], 'nameTags', (v) => (v ? 'On' : 'Off')),
      option('Post-play stat card', [true, false], 'statCard', (v) => (v ? 'On' : 'Off')),
      option('Auto replay big plays', [true, false], 'autoReplay', (v) => (v ? 'On' : 'Off')),
      ...(TOUCH || mouseMode() ? [] : [option('Catch timing', [false, true], 'catchTiming', (v) => (v ? 'On' : 'Off')),
        option('Move prompts', [true, false], 'movePrompts', (v) => (v ? 'On' : 'Off'))]),
      option('Color blind mode', [false, true], 'colorBlind', (v) => (v ? 'On: no red / green cues' : 'Off')),
      option('Easy play menu', [true, false], 'simplePlays', (v) => (v ? 'On: three plain choices first' : 'Off')),
      option('Playbook in games', [false, true], 'fullBook', (v) => (v ? 'Every play' : 'Short: the best mix')),
      option('Pregame intro', [true, false], 'intro', (v) => (v ? 'On' : 'Off')),
      group('Sound'),
      option('Master volume', VOL_STEPS, 'volume', volLabel),
      option('Crowd volume', VOL_STEPS, 'crowdVolume', volLabel),
      option('Effects volume', VOL_STEPS, 'sfxVolume', volLabel),
      ...(globalThis.g27Phone ? [] : [option('Menu music', VOL_STEPS, 'menuMusic', volLabel), option('Band music', VOL_STEPS, 'bandMusic', volLabel)]),
      group('Career and franchise'),
      option('Career camera', ['player', 'broadcast'], 'careerCam', (v) => (v === 'player' ? 'Behind your player' : 'Broadcast')),
      option('Franchise signings: jersey #', [false, true], 'autoNumbers', (v) => (v ? 'Automatic' : 'You pick')),
    ];
    const sliders = el('div.opt-row.action', {}, el('span.opt-label', { text: 'Gameplay sliders…' }));
    sliders.activate = () => this.sliders(p, { onSave: (sl) => { p.sliders = sl; this.settings(p, { onSave, onTour }); } });
    const mapping = TOUCH ? null : el('div.opt-row.action', {}, el('span.opt-label', { text: 'Button Mapping…' }));
    if (mapping) mapping.activate = () => this.buttonMap(p, () => this.settings(p, { onSave, onTour }));
    const credits = el('div.opt-row.action', {}, el('span.opt-label', { text: 'Credits…' }));
    credits.activate = () => this.credits({ onBack: () => this.settings(p, { onSave, onTour }) });
    const tour = el('div.opt-row.action', {}, el('span.opt-label', { text: 'Take the tour…' }));
    tour.activate = () => onTour(p);
    const save = el('div.start-btn', { text: 'Save' });
    save.activate = () => onSave(p);
    const last = [sliders, mapping, credits, onTour && tour, save].filter(Boolean);
    this.frame('setup-screen settings-screen', el('h1', { text: 'Settings' }), el('div.setup-opts', {}, ...rows, ...last));
    this.nav.set([...rows.filter((r) => r.spin), ...last], { onBack: () => onSave(p) });
  }

  /**
   * Pause menu in the hub style: a situation banner (score, clock, down) over icon tiles.
   * game = { home, away, score: [h, a], quarter, clock, down, spot, practice } (optional).
   */
  /**
   * Pause (the user's layout): the menu down the left, the two starting quarterbacks' game so far on the right, and
   * the scorebug left visible along the bottom. Items that don't apply right now are dimmed.
   */
  pause({ onResume, onTimeout, timeoutsLeft = 0, onChallenge, onSkip, skipNote = '', onReplay, onStats, onHistory, onDepth, onSettings, onControls, playWith, onPlayWith, onController, onRestart, onQuit, onFeedback, game = null }) {
    const items = [];
    const add = (label, action, note = '') => {
      if (TOUCH && !action) return; // a phone lists only what can be tapped now
      const it = el(`div.pz-item${action ? '' : '.disabled'}`, {}, el('span', { text: label }), note ? el('small', { text: note }) : null);
      it.activate = action || (() => {});
      items.push(it);
    };
    add('Resume', onResume);
    add('Timeout', onTimeout, `${timeoutsLeft} left`);
    add('Fast Forward', onSkip, skipNote);
    add('Challenge Play', onChallenge, onChallenge ? '' : 'nothing to challenge');
    add('Stats', onStats);
    // A phone gets a short list of big buttons: no history or controller sides.
    if (TOUCH && onDepth) add('Depth Chart', onDepth);
    if (!TOUCH) add('Play History', onHistory, onHistory ? '' : 'no plays yet');
    if (!TOUCH) add('Coaching', onDepth, onDepth ? 'depth chart · injuries' : 'your coach runs the team');
    add('Instant Replay', onReplay);
    add('Settings', onSettings);
    add('Controls', onControls);
    if (!TOUCH) add(playWith === 'pad' ? 'Switch to Controller' : 'Switch to Keyboard', () => onPlayWith(playWith));
    if (!TOUCH) add('Controller Select', onController);
    add('Send Feedback', onFeedback);
    add('Restart', onRestart);
    add(game?.lesson ? 'Quit Lesson' : game?.practice ? 'Quit Practice' : 'Quit', onQuit);
    const qb = (q, t, right) => el(`div.pz-qb${right ? '.right' : ''}`, {},
      el('div.pz-head', {}, ...[q && faceImg(q, 'pz-face')].filter(Boolean), el('div.pz-name', {}, el('small', { text: q ? `#${q.number}` : '' }), el('b', { html: q ? `${q.first.toUpperCase()}<br>${q.last.toUpperCase()}` : '' })),
        el('div.pz-logo', {}, logoCanvas(t.logo, 110))),
      el('div.pz-stats', {}, statRing(q ? +q.comp : 0, q ? q.comp : '0.0', 'COMP%', 170),
        el('div.pz-nums', {}, ...[['YDS', q?.yds ?? 0], ['TD', q?.td ?? 0], ['INT', q?.int ?? 0], ['RATING', q?.rating ?? '0.0']]
          .map(([k, v]) => el('div.pz-num', {}, el('b', { text: String(v) }), el('small', { text: k }))))),
      el('div.pz-line', { text: q ? `${q.cmp}/${q.att} passing` : '' }));
    const title = game?.lesson ? 'How to Play' : game?.practice ? 'Practice' : game?.mode || 'Play Now';
    this.frame('mono-screen pz-screen', el('h1', { text: title }),
      el('div.pz-main', {}, el('div.pz-list', {}, items),
        game?.home ? el('div.pz-matchup', {}, qb(game.qbs?.[1], game.away, false), qb(game.qbs?.[0], game.home, true)) : el('div')),
      el('div.pz-situation', { text: game ? `${game.practice ? 'Practice' : `${game.quarter} · ${game.clock}`} · ${game.down || ''}` : '' }),
      el('div.setup-help.pz-help', { html: '<b class="btn A">A</b> Select &nbsp; ▲▼ Move &nbsp; <b class="btn B">B</b> Resume' }));
    this.nav.set(items, { columns: 1, onBack: onResume });
  }

  /**
   * Play history (pause menu): every play so far, newest first, with the quarter / clock, the team with the ball (in its
   * color) and the down & distance; scores, turnovers and accepted flags stand out. Up / down scrolls, B goes back.
   */
  playHistory(m, onBack) {
    const log = [...(m.playLog || [])].reverse();
    const rows = log.map((p) => {
      const t = m.teams[p.team];
      return el(`div.ph-row${p.mark ? `.${p.mark}` : ''}`, {},
        el('small.ph-when', { text: `${p.q <= 4 ? `Q${p.q}` : 'OT'} ${clockShort(p.clock)}` }),
        el('b.ph-team', { text: t.abbr, style: { background: t.colors.primary } }),
        el('div.ph-text', {}, p.sit ? el('small', { text: p.sit }) : null, el('span', { text: p.text })));
    });
    this.frame('mono-screen ph-screen', el('h1', { text: 'Play History' }),
      el('div.ph-list', {}, ...(rows.length ? rows : [el('div.ph-empty', { text: 'No plays yet.' })])),
      el('div.setup-help', { html: '▲▼ Scroll &nbsp; <b class="btn B">B</b> Back' }));
    this.nav.set(rows.length ? rows : [], { columns: 1, onBack });
  }

  /**
   * Halftime studio board (Game Play 9 reference, our own design): before the halftime report, both teams side by side in
   * their colors with the score, each side's passer / rusher / receiver line with photos and a few team numbers; A goes on.
   */
  halftimeBoard(session, onDone) {
    const m = session.match;
    const ps = Object.values(m.stats.players);
    const pl = (team, rid) => m.teams[team].roster.find((x) => x.id === rid);
    const best = (team, k, n = k) => ps.filter((x) => x.team === team && x[n] > 0).sort((x, y) => y[k] - x[k])[0];
    const r = Math.round;
    const lines = (team) => [
      ['PASSING', best(team, 'passAtt'), (x) => `${x.passCmp}/${x.passAtt} · ${r(x.passYds)} YDS · ${x.passTD} TD · ${x.int} INT`],
      ['RUSHING', best(team, 'rushYds', 'rushAtt'), (x) => `${x.rushAtt} CAR · ${r(x.rushYds)} YDS${x.rushTD ? ` · ${x.rushTD} TD` : ''}`],
      ['RECEIVING', best(team, 'recYds', 'rec'), (x) => `${x.rec} REC · ${r(x.recYds)} YDS${x.recTD ? ` · ${x.recTD} TD` : ''}`],
    ].map(([k, st, f]) => {
      const p = st && pl(team, st.rid);
      return el('div.hb-line', {}, el('div.hb-photo', {}, ...[p && faceImg(p, 'hb-face')].filter(Boolean)),
        el('div.hb-txt', {}, el('small', { text: k }), el('b', { text: p ? `${p.first[0]}. ${p.last}`.toUpperCase() : '—' }),
          el('span', { text: st ? f(st) : 'No numbers yet' })));
    });
    const S = m.stats.team;
    const side = (team) => {
      const t = m.teams[team], s = S[team];
      return el(`div.hb-team${team === 0 ? '.home' : ''}`, { style: { '--tc': t.colors.primary } },
        el('div.hb-head', {}, el('div.hb-logo', {}, logoCanvas(t.logo, 84)),
          el('div.hb-name', {}, el('small', { text: t.city.toUpperCase() }), el('b', { text: t.name.toUpperCase() })),
          el('div.hb-score', { text: String(m.score[team]) })),
        ...lines(team),
        el('div.hb-nums', {}, ...[['YDS', r(s.yards)], ['1ST', s.firstDowns], ['3RD', `${s.thirdConv}/${s.thirdAtt}`], ['TO', s.turnovers]]
          .map(([k, v]) => el('div', {}, el('b', { text: String(v) }), el('small', { text: k })))));
    };
    const go = el('div.pz-item', {}, el('span', { text: 'Halftime Report' }));
    go.activate = onDone;
    this.frame('mono-screen hb-screen', el('div.hb-title', {}, el('b', { text: 'HALFTIME' }), el('span', { text: `${m.teams[1].abbr} ${m.score[1]} · ${m.teams[0].abbr} ${m.score[0]}` })),
      el('div.hb-board', {}, side(1), el('div.hb-vs', { text: 'VS' }), side(0)),
      el('div.hb-go', {}, go),
      el('div.setup-help.pz-help', { html: '<b class="btn A">A</b> Halftime Report' }));
    this.nav.set([go], { columns: 1, onBack: () => {} });
  }

  /** Final box score; `halftime: true` makes it the halftime report (no player of the game, Start 2nd Half). */
  /**
   * Post-game (and halftime) screen, after the user's mockup: a menu on the left (Finish Game, View Highlights, Player
   * Stats, Team Stats, Score Summary, Restart), the final score with both logos, each team's quarterback with a
   * completion ring, the top rusher / receiver / defender for each side, and the score by quarter. The right-hand
   * panel switches between the quarter chart, team stats and the scoring summary.
   */
  gameOver(session, { onDone, onStats, onHighlights = null, onRestart = null, onNext = null, onHarder = null, onDaily = null, note = null, doneLabel = 'Finish Game', halftime = false, restartLabel = 'Restart' }, panel = globalThis.g27Phone ? 'home' : 'quarters', focus = 0) {
    const m = session.match;
    const [h, a] = m.teams;
    const S = m.stats.team;
    const ps = Object.values(m.stats.players);
    const pl = (team, rid) => m.teams[team].roster.find((x) => x.id === rid);
    const top = (team, k) => ps.filter((x) => x.team === team && x[k] > 0).sort((x, y) => y[k] - x[k])[0];
    const qbOf = (team) => ps.filter((x) => x.team === team && x.passAtt > 0).sort((x, y) => y.passAtt - x.passAtt)[0];
    const qbCard = (team, right) => {
      const st = qbOf(team), p = st && pl(team, st.rid), t = m.teams[team];
      const comp = st?.passAtt ? (100 * st.passCmp) / st.passAtt : 0;
      return el(`div.pg-qb${right ? '.right' : ''}`, {},
        el('div.pg-qbhead', {}, ...[p && faceImg(p, 'pz-face small')].filter(Boolean), el('div.pz-name', {}, el('small', { text: p ? `#${p.number}` : '' }), el('b', { html: p ? `${p.first.toUpperCase()}<br>${p.last.toUpperCase()}` : '—' })),
          el('div.pg-logo.small', {}, logoCanvas(t.logo, 56))),
        el('div.pg-qbstats', {}, statRing(comp, comp.toFixed(1), 'COMP%', 104),
          el('div.pz-nums', {}, ...[['YDS', Math.round(st?.passYds || 0)], ['TD', st?.passTD || 0], ['INT', st?.int || 0], ['RTG', st ? passerRating(st).toFixed(1) : '0.0']]
            .map(([k, v]) => el('div.pz-num', {}, el('b', { text: String(v) }), el('small', { text: k }))))));
    };
    const leaders = (team) => {
      const rows = [['RUSH', top(team, 'rushYds'), (x) => `${x.rushAtt} car · ${Math.round(x.rushYds)} yds${x.rushTD ? ` · ${x.rushTD} TD` : ''}`],
        ['REC', top(team, 'recYds'), (x) => `${x.rec} rec · ${Math.round(x.recYds)} yds${x.recTD ? ` · ${x.recTD} TD` : ''}`],
        ['DEF', ps.filter((x) => x.team === team).sort((x, y) => (y.tackles + y.sacks * 3 + y.defInt * 4) - (x.tackles + x.sacks * 3 + x.defInt * 4))[0], (x) => [x.tackles ? `${x.tackles} tkl` : '', x.sacks ? `${x.sacks} sack` : '', x.defInt ? `${x.defInt} INT` : ''].filter(Boolean).join(' · ') || '—']];
      return el('div.pg-leaders', {}, ...rows.map(([k, x, f]) => { const p = x && pl(team, x.rid); return el('div.pg-lead', { style: { '--tc': m.teams[team].colors.primary } }, el('div.pg-lphoto', {}, ...[p && faceImg(p, 'pg-lface')].filter(Boolean)), el('small', { text: k }), el('b', { text: p ? `${p.first[0]}. ${p.last}` : '—' }), el('span', { text: x ? f(x) : '' })); }));
    };
    // Player of the Game card (final screen only): face, team color, name, position and stat line.
    const potgCard = () => {
      const g = halftime ? null : playerOfGame(m);
      if (!g) return null;
      const p = pl(g.team, g.rid), t = m.teams[g.team];
      return el('div.pg-potg', { style: { '--tc': t.colors.primary } },
        ...[p && faceImg(p, 'pg-potg-face')].filter(Boolean),
        el('div.pg-potg-txt', {}, el('small', { text: 'PLAYER OF THE GAME' }), el('b', { text: g.name.toUpperCase() }),
          el('span', { text: `${g.pos} · ${t.abbr}` }), el('em', { text: g.line })),
        el('div.pg-logo.small', {}, logoCanvas(t.logo, 48)));
    };
    // Right panel.
    const quarters = () => {
      const bq = m.byQuarter || [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]];
      const nq = m.quarter >= 5 || bq[0][4] || bq[1][4] ? 5 : 4;
      const cum = [0, 1].map((t) => { let c = 0; return bq[t].slice(0, nq).map((v) => (c += v)); });
      const max = Math.max(7, ...cum[0], ...cum[1]);
      const W = 300, H = 150, x = (i) => 24 + (i * (W - 40)) / (nq - 1 || 1), y = (v) => H - 18 - (v / max) * (H - 34);
      const line = (t, dash) => `<polyline fill="none" stroke="#fff" stroke-width="${t ? 2 : 3}" ${dash ? 'stroke-dasharray="5 4"' : ''} points="${cum[t].map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>`
        + cum[t].map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="${t ? '#000' : '#fff'}" stroke="#fff" stroke-width="2"/>`).join('');
      const labels = Array.from({ length: nq }, (_, i) => `<text x="${x(i)}" y="${H - 2}" fill="#999" font-size="11" text-anchor="middle">${i < 4 ? `Q${i + 1}` : 'OT'}</text>`).join('');
      const chart = el('div.pg-chart', { html: `<svg viewBox="0 0 ${W} ${H}">${labels}${line(1, true)}${line(0, false)}</svg>` });
      const tbl = el('table.pg-qtable', { html: `<tr><th></th>${Array.from({ length: nq }, (_, i) => `<th>${i < 4 ? i + 1 : 'OT'}</th>`).join('')}<th>T</th></tr>`
        + [1, 0].map((t) => `<tr><td>${m.teams[t].abbr} ${t ? '- - -' : '———'}</td>${bq[t].slice(0, nq).map((v) => `<td>${v}</td>`).join('')}<td><b>${m.score[t]}</b></td></tr>`).join('') });
      return el('div.pg-panel', {}, el('div.pg-ptitle', { text: 'SCORE BY QUARTER' }), chart, tbl);
    };
    const teamStats = () => {
      const row = (label, f) => `<tr><td>${f(S[1])}</td><th>${label}</th><td>${f(S[0])}</td></tr>`;
      return el('div.pg-panel', {}, el('div.pg-ptitle', { text: 'TEAM STATS' }), el('table.box', { html: `<tr><td><b>${a.abbr}</b></td><th></th><td><b>${h.abbr}</b></td></tr>
        ${row('First downs', (x) => x.firstDowns)}${row('Total yards', (x) => Math.round(x.yards))}${row('Passing', (x) => `${x.passCmp}/${x.passAtt}, ${Math.round(x.passYds)}`)}
        ${row('Rushing', (x) => `${x.rushAtt}-${Math.round(x.rushYds)}`)}${row('3rd down', (x) => `${x.thirdConv}/${x.thirdAtt}`)}${row('Sacks allowed', (x) => x.sacks)}
        ${row('Turnovers', (x) => x.turnovers)}${row('Penalties', (x) => `${x.penalties}-${x.penYds}`)}` }));
    };
    const summary = () => el('div.pg-panel', {}, el('div.pg-ptitle', { text: 'SCORE SUMMARY' }),
      el('div.pg-scoring', {}, ...(m.scoring || []).map((sc) => el('div.pg-sc', {}, el('small', { text: `${sc.q <= 4 ? `Q${sc.q}` : 'OT'} ${clockShort(sc.clock)}` }),
        el('b', { text: m.teams[sc.team].abbr }), el('span', { text: sc.what }), el('em', { text: `${sc.score[1]}-${sc.score[0]}` }))),
        !(m.scoring || []).length ? el('div.st-empty', { text: 'No points scored.' }) : null));
    // Injuries: the diagnosis is known now (during the game it was only "questionable" or "out").
    const injuries = () => el('div.pg-panel', {}, el('div.pg-ptitle', { text: halftime ? 'INJURIES' : 'INJURY REPORT' }),
      el('div.pg-scoring', {}, ...(session.injuries || []).map((i) => el('div.pg-sc', {}, el('small', { text: m.teams[i.team].abbr }), el('b', { text: i.pos }),
        el('span', { text: `${i.name}: ${halftime ? (i.status === 'out' ? 'out' : i.status === 'returned' ? 'returned' : 'questionable') : injuryLine({ name: i.type || i.name, weeks: i.weeks, severe: i.severe })}${i.setback ? ' (aggravated)' : ''}` }), el('em', { text: '' }))),
        !(session.injuries || []).length ? el('div.st-empty', { text: 'No injuries.' }) : null));
    // Win probability: the home team's chance after every play, 50% line, and the biggest swings.
    const winPanel = () => {
      const log = m.wpLog || [];
      const W = 300, H = 150;
      const x = (i) => 6 + (i * (W - 12)) / Math.max(1, log.length - 1), y = (v) => 8 + (1 - v) * (H - 16);
      const pts = log.map((e, i) => `${x(i).toFixed(1)},${y(e.wp).toFixed(1)}`).join(' ');
      const swings = log.slice(1).map((e, i) => ({ e, d: e.wp - log[i].wp })).sort((a2, b2) => Math.abs(b2.d) - Math.abs(a2.d)).slice(0, 3);
      const chart = el('div.pg-chart', { html: `<svg viewBox="0 0 ${W} ${H}"><line x1="0" x2="${W}" y1="${y(0.5)}" y2="${y(0.5)}" stroke="#555" stroke-dasharray="4 4"/>
        <text x="4" y="14" fill="#aaa" font-size="11">${h.abbr}</text><text x="4" y="${H - 4}" fill="#aaa" font-size="11">${a.abbr}</text>
        <polyline fill="none" stroke="#fff" stroke-width="2.5" points="${pts}"/></svg>` });
      const last = log.length ? log[log.length - 1].wp : 0.5;
      return el('div.pg-panel', {}, el('div.pg-ptitle', { text: 'WIN PROBABILITY' }),
        el('div.st-team-filter', { text: `${h.abbr} ${Math.round(last * 100)}% · ${a.abbr} ${Math.round((1 - last) * 100)}%` }), chart,
        el('div.pg-scoring', {}, el('div.pg-sub', { text: 'Biggest swings' }), ...swings.map(({ e, d }) => el('div.pg-sc', {}, el('small', { text: `${e.q <= 4 ? `Q${e.q}` : 'OT'} ${clockShort(e.clock)}` }),
          el('b', { text: `${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}%` }), el('span', { text: e.text.replace(/^.*?: /, '') }), el('em', { text: d > 0 ? h.abbr : a.abbr }))),
          !swings.length ? el('div.st-empty', { text: 'No plays yet.' }) : null));
    };
    // Right panel: one at a time, LB/RB switches (the menu stays short).
    const PANELS = [['quarters', 'Quarters', quarters], ['wp', 'Win %', winPanel], ['team', 'Team', teamStats], ['summary', 'Scoring', summary], ['injuries', 'Injuries', injuries]];
    const pi = Math.max(0, PANELS.findIndex(([k]) => k === panel));
    const right = el('div.pg-side', {},
      el('div.pg-tabs', {}, el('b.btn.LB', { text: 'LB' }), ...PANELS.map(([, label], i) => el(`span${i === pi ? '.on' : ''}`, { text: label })) /* a tap steps here: nav.js */, el('b.btn.RB', { text: 'RB' })),
      PANELS[pi][2]());
    const redo = (p, at = 0) => this.gameOver(session, { onDone, onStats, onHighlights, onRestart, onNext, onHarder, onDaily, note, doneLabel, halftime, restartLabel }, p, at);
    const item = (label, act) => { const it = el(`div.pz-item${act ? '' : '.disabled'}`, {}, el('span', { text: label })); it.activate = act || (() => {}); return it; };
    const items = [
      onHarder ? item(onHarder.label, onHarder.go) : null,
      onNext ? item('Next Game', onNext) : null,
      item(halftime ? 'Start 2nd Half' : doneLabel.toUpperCase(), onDone),
      halftime ? null : item('View Highlights', onHighlights),
      item('Player Stats', onStats),
      halftime ? null : item(restartLabel, onRestart),
      onDaily ? item('Daily Challenge', onDaily) : null,
      // Web build only, until clicked (itch players rarely think to rate).
      halftime || rated() ? null : item('Rate Gridiron 27', () => { openRating(); redo(panel); }),
    ].filter(Boolean);
    // A phone gets the score, four numbers and big buttons; the full screen is behind Stats (B comes back).
    if (panel === 'home') {
      const big = (label, act, cls = '') => { const it = el(`div.pz-item${cls}`, {}, el('span', { text: label })); it.activate = act; return it; };
      const buttons = [
        onNext ? big('Next Game', onNext) : null,
        onHarder ? big(onHarder.short, onHarder.go) : !halftime && onRestart ? big('Play Again', onRestart) : null,
        big(halftime ? 'Start 2nd Half' : doneLabel === 'Finish Game' ? 'Home' : doneLabel, onDone),
        big('Stats', () => redo('team')),
      ].filter(Boolean);
      const row = (label, f) => el('div.pgm-row', {}, el('b', { text: String(f(S[1])) }), el('small', { text: label }), el('b', { text: String(f(S[0])) }));
      this.frame('mono-screen pgm-screen', el('h1', { text: halftime ? 'Halftime' : m.ot ? 'Final / OT' : 'Final' }),
        el('div.pgm-score', {}, ...[a, h].map((t, n) => el('div.pgm-team', { style: { '--tc': t.colors.primary } }, logoCanvas(t.logo, 88), el('small', { text: t.name.toUpperCase() }), el('b', { text: String(m.score[n ? 0 : 1]) })))),
        el('div.pgm-stats', {}, row('Total yards', (x) => Math.round(x.yards)), row('Passing', (x) => Math.round(x.passYds)), row('Rushing', (x) => Math.round(x.rushYds)), row('Turnovers', (x) => x.turnovers)),
        note ? el('div.pgm-note', { text: note }) : null, // a career's only pointer to its skill points
        el('div.pgm-buttons', {}, buttons));
      this.nav.set(buttons, { columns: buttons.length, exact: true });
      return;
    }
    const teamHead = (t, right) => el(`div.pg-team${right ? '.right' : ''}`, {}, el('div.pg-logo', {}, logoCanvas(t.logo, 96)),
      el('div.pg-tname', {}, el('small', { text: t.city.toUpperCase() }), el('b', { text: t.name.toUpperCase() })));
    this.frame(`mono-screen pg-screen${halftime ? ' halftime-screen' : ''}`, el('h1', { text: halftime ? 'Halftime' : 'Post Game' }),
      el('div.pg-main', {},
        el('div.pz-list', {}, items),
        el('div.pg-center', {},
          // Final-score banner: the two teams' color halves meeting at a dark score box (the leader's number bright).
          el('div.pg-score.pg-banner', { style: { '--ta': a.colors.primary, '--th': h.colors.primary } }, teamHead(a, false),
            el('div.pg-num', {}, el('small', { text: halftime ? 'HALFTIME' : m.ot ? 'FINAL / OT' : 'FINAL' }),
              el('b', { html: `<span class="${m.score[1] < m.score[0] ? 'lose' : ''}">${m.score[1]}</span><i>-</i><span class="${m.score[0] < m.score[1] ? 'lose' : ''}">${m.score[0]}</span>` })),
            teamHead(h, true)),
          note ? el('div.pg-goal', { text: note }) : null,
          potgCard(),
          el('div.pg-qbs', {}, qbCard(1, false), qbCard(0, true)),
          el('div.pg-leadrow', {}, leaders(1), leaders(0))),
        right),
      el('div.setup-help.pz-help', { html: '▲▼ Move &nbsp; <b class="btn A">A</b> Select &nbsp; <b class="btn LB">LB</b>/<b class="btn RB">RB</b> Quarters · Win % · Team · Scoring · Injuries' + (halftime ? '' : ' &nbsp; <b class="btn B">B</b> Finish') }));
    const idx = Math.min(focus, items.length - 1);
    this.nav.set(items, { columns: 1, onBack: globalThis.g27Phone ? () => redo('home') : halftime ? () => {} : onDone, index: idx,
      onTab: (d) => redo(PANELS[(pi + d + PANELS.length) % PANELS.length][0], this.nav.index) });
  }
}
