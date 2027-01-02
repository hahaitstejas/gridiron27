import { dynamicKickoff } from './sim/kicking.js';
import { defTap, phoneRush } from './sim/human.js';
import { tradeScreen } from './ui/franchiseMoney.js';
import { releasedPlayer, userGame } from './franchise/franchise.js';
import { lastSnapper } from './data/rosterOps.js';
import { deadMoney } from './franchise/contracts.js';
import { passerRating } from './game/boxscore.js';
// Bundled font (offline): Saira Condensed for every menu, HUD and canvas text.
import { downText, yardLineText, clockText, MISS_TAG } from './game/match.js';
import '@fontsource/saira-condensed/400.css';
import '@fontsource/saira-condensed/500.css';
import '@fontsource/saira-condensed/600.css';
import '@fontsource/saira-condensed/700.css';
import '@fontsource/saira-condensed/800.css';
import '@fontsource/oswald/300.css';
import '@fontsource/oswald/400.css';
import '@fontsource/oswald/500.css';
import '@fontsource/oswald/600.css';
import '@fontsource/oswald/700.css';
import { STEP, GOAL_X } from './core/constants.js';
import { defaultTeams } from './data/teams.js';
import { generateLeagueRosters } from './data/generator.js';
import { loadLocalLeague, loadBookExtras } from './data/localLeague.js';
import { setBook, BOOK } from './data/leagueBook.js';
import { setStarScope } from './data/starred.js';
import { deserializeLeague } from './data/league.js';
import { activeSlot, readSave, setActiveSlot } from './data/storage.js';
import { LeagueUI, attachLogos, baseLeagueSlot } from './ui/league.js';
import { rosterScreen, rosterHub } from './ui/rosterEditor.js';
import { teamEditor, leagueEditor } from './ui/teamEditor.js';
import { LEAGUE } from './data/leagueInfo.js';
import { spreadsheetScreen } from './ui/spreadsheets.js';
import { TournamentUI } from './ui/tournament.js';
import { modalUpdate, modalOpen, ask, confirmBox, notice, choose } from './ui/dialog.js';
import { runTour } from './ui/tour.js';
import { OnlineUI, cloudAutoBackup, feedbackFlow, postScoreLine, BOARDS, scenarioPoints, starSync, startSocial, h2hSync, noteHeadToHead, rosterSync, franchiseSync } from './ui/online.js';
import { pictureWatch } from './render/pictureWatch.js';
import { playNowChooser, weekGamesScreen, loadWeekSchedule } from './ui/weekGames.js';
import { OnlineGameFlow, teamsFromWire, packLog, quickSetup } from './ui/onlineGame.js';
import { OnlineLeagueUI } from './ui/onlineLeague.js';
import { stateHash, decodeFrame } from './online/netplay.js';
import { emptyFrame } from './input/actions.js';
import { mirrorOffPlay } from './data/playbook.js';
import { installBugReports } from './online/bugReports.js';
import { counted, installPlayStats } from './online/playStats.js';
import { GAME_VERSION } from './online/bugReports.js';
import { initOnline, sendFeedback, currentUser, onlineReady, listChallenges, postLeagueResult, setPlaying, COMMUNITY } from './online/backend.js';
import * as onlineApi from './online/backend.js'; // dev hooks only (__g27.online)
import { FranchiseUI } from './ui/franchise.js';
import { offseasonScreen } from './ui/offseason.js';
import { unavailableFor, gameConditions, recordOf, simOthers, currentGames, matchToResult } from './franchise/franchise.js';
import { resultFrom } from './franchise/onlineLeague.js';
import { PLAYOFF_ROUND_NAMES } from './franchise/season.js';
import { makeConditions, conditionsText } from './game/weather.js';
import { introShot, INTRO_T, SHOTS, shotAt, TOSS_T, TOSS_UP, TOSS_LAND, tossShot } from './render/intro.js';
import { TRAITS } from './data/traits.js';
import { RNG } from './core/rng.js';
import { ensureCoaches } from './data/extraCSV.js';
import { getOffPlay, getDefPlay } from './data/playbook.js';
import { PlaySim } from './sim/play.js';
import { InputManager } from './input/input.js';
import { IN_APP, TOUCH } from './input/touch.js';
import { GameRenderer } from './render/renderer.js';
import { loadRagdolls } from './render/ragdoll.js';
import { momentScene } from './render/presentation.js';
import { sceneLedger, byMood } from './render/sceneLibrary.js';
import { CLIPS } from './render/celebrations.js';
import { GameSession } from './game/session.js';
import { DIFFICULTY, DIFFICULTY_KEYS, suggestedDifficulty } from './ai/difficulty.js';
import { Hud } from './ui/hud.js';
import { Nav, el } from './ui/nav.js';
import { logoCanvas } from './render/logo.js';
import { applyReadable } from './ui/readable.js';
import { computerOnly, Screens, loadPrefs, savePrefs, ICONS, GAME_DAYS } from './ui/screens.js';
import { applyControls, mouseMode, setPad, keysFor } from './input/keyboard.js';
import { canPass, mouseTarget } from './sim/human.js';
import { flightTime } from './sim/passing.js';

import { PlayCallScreen } from './ui/playcall.js';
import { ReplayPlayer } from './replay/replay.js';
import { canClip, startClip, offerClip } from './ui/clip.js';
import { cpuUniform } from './data/uniforms.js';
import { snapshot, restore } from './game/resume.js';
import { skipOptions, startSkip, skipDone, endSkip, momentAt, momentOver } from './game/skip.js';
import { depthChartScreen, coachingScreen, gameStatus, resetBench } from './ui/depthEditor.js';
import { playbookScreen, loadAudiblePackages } from './ui/playbookEditor.js';
import { setAudiblePackages } from './game/audibles.js';
import { coverageRead } from './game/reads.js';
import { registerCustomRoutes, loadRoutes, registerCustomDefPlays, loadDefSpecs } from './data/customDesign.js';
import { loadEnabledMods } from './data/mods.js';
import { registerCustomPlays, loadSpecs } from './data/customPlays.js';
import { statsScreen } from './ui/statsScreen.js';
import { energyOf } from './game/fatigue.js';
import { playArt, userArt, jobLine } from './game/playArt.js';
import { letterFor } from './game/playGrade.js';
import { canCallBall } from './sim/human.js';
import { playerOfGame } from './game/potg.js';
import { scenarioById, recordDaily, scenarioFinal, dayKey, daySeed } from './game/scenarios.js';
import { shareText, SITE } from './ui/share.js';
import { LESSONS, LESSON_IDS } from './game/drills.js';
import { crowdNoise, LOUD } from './game/penalties.js';
import * as SFX from './audio/audio.js';
import { bandCue, updateMusic } from './audio/music.js';
import { setFitGate } from './ui/faces.js';
const SPECIAL_ART = new Set(['kickoff', 'punt', 'fg', 'kneel', 'spike']);

// ---- Boot ----
const params = new URLSearchParams(location.search);
const teams = generateLeagueRosters(defaultTeams(), 2027);
const prefs = loadPrefs();
// Sound: Web Audio may only start after a user gesture (a key, a click, a tap; pad buttons try too).
SFX.setVolumes(prefs);
if (TOUCH && prefs.controls) prefs.controls = 'pad'; // the on-screen buttons carry the controller's letters
applyControls(prefs); // keyboard + mouse or controller, with the player's own key bindings (Settings)
for (const ev of ['pointerdown', 'keydown', 'touchstart', 'touchend']) window.addEventListener(ev, () => SFX.unlockAudio(), { passive: true });
// A saved league (Phase 4) wins; without one, the optional spreadsheets in public/local/ apply.
let saved = null;
try {
  let slot = activeSlot();
  saved = slot ? deserializeLeague(await readSave(slot)) : null;
  // A franchise is fictional: start up on the league it came from, never on its rosters (it loads from the Franchise menu).
  if (saved?.franchise) {
    slot = await baseLeagueSlot(saved.franchise.baseSlot);
    setActiveSlot(slot);
    saved = slot ? deserializeLeague(await readSave(slot)) : null;
    if (saved?.franchise) saved = null;
  }
} catch (e) { console.warn('Could not load the saved league', e); }
let local = null;
if (saved) {
  teams.splice(0, teams.length, ...saved.teams);
  await attachLogos(teams);
  if (saved.book) setBook(saved.book); else await loadBookExtras(teams); // the league file's free agents / schedule
  if (saved.playAs !== null) prefs.home = saved.playAs;
} else local = await loadLocalLeague(teams);
if (local?.playAs !== null && local?.playAs !== undefined) prefs.home = local.playAs;
else if (local?.rosterTeams?.length === 1) prefs.home = teams.findIndex((t) => t.abbr === local.rosterTeams[0]);
if (prefs.away === prefs.home) prefs.away = (prefs.home + 8) % 32;
ensureCoaches(teams, 11); // a fictional staff for any team without one (coaches.csv overrides)

let input2 = null;
/** A final score split into four quarters (touchdowns and field goals), for the ticker. */
function splitQuarters(pts, seed) {
  const q = [0, 0, 0, 0];
  let left = pts, k = seed;
  const rnd = () => { k = (k * 16807 + 11) % 2147483647; return k / 2147483647; };
  while (left > 0) {
    const v = left >= 7 && rnd() < 0.7 ? 7 : left >= 3 ? 3 : left;
    // A leftover 1 or 2 joins a quarter that already scored: nobody has a 1-point quarter.
    const at = left >= 3 ? Math.floor(rnd() * 4) : Math.max(0, q.findIndex((x) => x > 0));
    q[at] += v; left -= v;
  }
  return q;
}
/** Either controller's input as one frame (menus in a 2-player game: whoever paused can work them). */
function mergeFrames(a, b) {
  const big = (x, y) => (Math.abs(x) >= Math.abs(y) ? x : y);
  const m = { ...a, lx: big(a.lx, b.lx), ly: big(a.ly, b.ly), rx: big(a.rx, b.rx), ry: big(a.ry, b.ry), lt: Math.max(a.lt, b.lt), rt: Math.max(a.rt, b.rt),
    down: {}, pressed: {}, released: {}, held: {}, flick: {} };
  for (const k of Object.keys(a.down)) { m.down[k] = a.down[k] || b.down[k]; m.pressed[k] = a.pressed[k] || b.pressed[k]; m.released[k] = a.released[k] || b.released[k]; m.held[k] = Math.max(a.held[k], b.held[k]); }
  for (const k of Object.keys(a.flick)) m.flick[k] = a.flick[k] || b.flick[k];
  return m;
}
/** The picked controls changed (the first-time choice, Settings). */
const useControls = () => { applyControls(prefs); hud.buildHelp(); };
const input = new InputManager({ other: () => input2?.padIndex ?? -1 });
input2 = new InputManager({ keyboard: false, other: () => input.padIndex }); // player 2 (local 2-player)
if (input.touch) input.touch.onAim = (x, y) => { Nav.mouse = { x, y }; };
document.body.classList.toggle('touch', TOUCH);
// Touching a pad switches to Controller by itself. Never the other way: back to keys is picked in the pause menu or Settings.
// Only a pad that is being used counts, not one that is just plugged in. Which kind it is picks Xbox or PlayStation names.
input.onPad = () => { setPad(input.padId); if (prefs.controls === 'mouse') { prefs.controls = 'pad'; savePrefs(prefs); useControls(); } };
input.onDisconnect = () => { if (app === 'game' && session && !session.online) { pause(); hud.ticker('Controller disconnected'); } };
input2.claiming = true; // a second controller joins whenever its A is pressed (Team Select shows it)
let p2Wait = null; // start callback waiting for player 2's controller
const hud = new Hud(document.getElementById('hud'));
import('./assets/human_b.json').catch(() => { }); // fetched alongside the fonts (loadHuman uses it)
// Canvas text (field numbers, end zones, jerseys, logos, video boards) is painted once: wait for the font first.
try { await Promise.all([...['500', '700', '800'].map((w) => document.fonts.load(`${w} 40px "Saira Condensed"`)), ...['600', '700'].map((w) => document.fonts.load(`${w} 40px "Oswald"`))]); } catch { /* fall back */ }
// The title comes up first and the 3D side is built behind it (buildStadium3d, at the bottom): a phone takes seconds over it.
// What needs the 3D side goes through whenBuilt: it runs now, or as soon as it's there, with a notice up meanwhile.
let renderer = null, built = false, waiting = null;
function whenBuilt(fn) {
  if (built) return fn();
  waiting = fn; // the notice covers the menu, so there is only ever one
  if (!document.getElementById('building')) document.body.append(el('div#building', {}, el('b', { text: 'Building the stadium' }), el('i')));
}
const nav = new Nav();
const screens = new Screens(document.getElementById('screen'), nav);
const playcall = new PlayCallScreen(document.getElementById('playcall'), new Nav());
// 2 players: a second play-call panel at the top of the screen for the away player (both call at the same time).
const playcall2 = new PlayCallScreen(document.getElementById('playcall2'), new Nav());
const hideCalls = () => { playcall.hide(); playcall2.hide(); };
const pcOpenNow = () => playcall.open || playcall2.open;
let huddleSkip = null; // the play whose huddle the player skipped with A
let huddleHeld = 0; // seconds the play menu has waited on a huddle or a scene
playcall.hud = hud; playcall2.hud = hud; // for the NO HUDDLE scorebug note
hud.prefs = prefs;
playcall.easy = () => prefs.simplePlays;
playcall.fullBook = playcall2.fullBook = () => prefs.fullBook;
// Face-photo fitting blocks the main thread for a moment: never during a live snap (it waits for the dead ball).
setFitGate(() => !(app === 'game' && session?.sim && session.sim.state === 'live') && app !== 'replay');

const league = new LeagueUI({
  teams, prefs, screens,
  onExit: () => toMenu(),
  // The default league plus any public/local spreadsheets (what a fresh start loads).
  loadDefault: async () => {
    const t = generateLeagueRosters(defaultTeams(), 2027);
    await loadLocalLeague(t);
    return { teams: t, name: 'My League' };
  },
  onLeagueReplaced: () => {
    prefs.home = Math.min(prefs.home, teams.length - 1);
    if (prefs.away === prefs.home || prefs.away >= teams.length) prefs.away = (prefs.home + 8) % teams.length;
    renderer?.setTeams(teams[prefs.home], teams[prefs.away]); menuFieldTeam = null;
  },
});
if (saved) { league.name = saved.name; league.franchise = saved.franchise; }
// The user's own plays (League → Playbook) live in this browser, outside league saves.
// Mod packs, then the user's routes (plays may use them), then their offensive and defensive plays.
try { loadEnabledMods(); } catch (e) { console.warn('Could not load mod packs', e); }
try { registerCustomRoutes(loadRoutes()); registerCustomDefPlays(loadDefSpecs()); } catch (e) { console.warn('Could not load custom routes / defenses', e); }
try { registerCustomPlays(loadSpecs()); } catch (e) { console.warn('Could not load custom plays', e); }
loadAudiblePackages(); // Playbook → Audibles
const pickTeam = (title, onPick, onBack, focus = prefs.home) => screens.teamPicker(teams, focus, { title, onPick, onBack });
const rosterCtx = { screens, teams, onBack: () => league.menu(0), onChange: () => league.changed(), pickTeam };
const teamCtx = { screens, teams, prefs, pickTeam, onChange: () => { savePrefs(prefs); league.changed(); },
  onBack: () => { renderer?.setTeams(teams[prefs.home], teams[prefs.away]); menuFieldTeam = null; league.onTeams(); } };
league.onTeams = (focus = prefs.home) => screens.teamPicker(teams, focus, {
  title: 'Teams & logos: pick a team', onPick: (i) => teamEditor(teamCtx, i), onBack: () => league.menu(1),
  extra: { label: 'League & Conferences', sub: `${LEAGUE.name} · logo, names`, logo: LEAGUE.logo,
    onPick: () => leagueEditor({ ...teamCtx, onBack: () => league.onTeams(-1) }) },
});
// Online (UPDATE 6.0): Community Files, Cloud Saves, Account. B goes back to the home menu's Online mode.
const onlineUI = new OnlineUI({ screens, league, locked: () => phoneClosed(), onExit: () => { menuFocus = 3; toMenu(); },
  onChallenge: (user) => onlineFlow.challenge(user), onJoinGame: (c) => onlineFlow.join(c), onLeagues: () => onlineLeagues.list(), onWatch: (game, name) => onlineFlow.watch(game, name), onQuickMatch: () => onlineFlow.quickMatch(), onLink: () => onlineFlow.linkHost() });
// Online franchise with friends (UPDATE 7.0): Online → Leagues.
const onlineLeagues = new OnlineLeagueUI({ screens, teams, onExit: () => onlineUI.hub(),
  challengeWith: (user, setup, back) => onlineFlow.challengeWith(user, setup, back), joinGame: (c) => onlineFlow.join(c) });
cloudAutoBackup(league);
rosterSync(league, { canAsk: () => app === 'menu' && !modalOpen(), onTaken: () => toMenu() });
franchiseSync(league, { canAsk: () => app === 'menu' && !modalOpen() });
starSync();
h2hSync();
// A friend challenges you: a pop-up in the menus (Friends shows it too), a ticker line in a game.
startSocial(async (row) => {
  let name = 'A friend';
  try { name = (await listChallenges()).find((c) => c.id === row.id)?.other || name; } catch { /* keep the generic name */ }
  if (app === 'menu' && !modalOpen()) { if (await confirmBox(`${name} challenges you to an online game!`, { yes: 'See Challenge', no: 'Later', title: 'Challenge' })) onlineUI.friends(0, toMenu); }
  else hud.ticker(`${name} challenges you to an online game (Online → Friends)`);
});
const onlineUp = initOnline(); // restores a signed-in session in the background; no keys = online stays off
// Built games report uncaught errors to Supabase (online/bugReports.js), with a small snapshot of where it happened.
installBugReports(() => gameContext());
installPlayStats(() => {
  const o = lastStart?.[1] || {};
  // A first visit is recorded screen by screen (play_visits.mode, 20 letters at most), so we see where new players leave.
  const upright = window.g27Phone && matchMedia('(orientation: portrait)').matches;
  const mode = !session ? (upright ? (IN_APP ? 'turn in-app' : 'turn') : app === 'title' ? 'title' : 'menu')
    : first ? (first === 'drive' ? 'first:drive' : 'first:more')
    : !session.humanTeams.length ? 'watch' : ['franchise', 'online', 'drill', 'practice', 'scenario', 'daily', 'tournament'].find((k) => o[k]) || 'quick';
  return { playing: ['intro', 'game', 'replay'].includes(app), session, mode };
});
function gameContext() {
  const m = session?.match;
  return { screen: app, state: session?.state ?? null, mode: session ? (session.franchiseGame ? 'franchise' : session.practice ? 'practice' : session.twoPlayer ? '2p' : 'quick') : null,
    q: m?.quarter ?? null, clock: m ? Math.round(m.clock) : null, down: m?.down ?? null, yl: m ? Math.round(m.yardLine) : null, score: m?.score ?? null,
    play: session?.sim?.offPlay?.id ?? null };
}

const tournamentUI = new TournamentUI({
  teams, prefs, screens, onExit: () => franchiseUI.open(), // back to Seasons & More, where it was picked
  playGame: (t, g, extra) => startGame({ home: g.home, away: g.away, side: g.home === t.userTeam ? 'home' : 'away', difficulty: t.difficulty, quarterMinutes: t.quarterMinutes },
    { tournament: g, noTies: true, neutral: true, ...extra }),
});
const franchiseUI = new FranchiseUI({
  teams, prefs, screens, league, pickTeam, tournament: () => tournamentUI.open(), careerOnly: () => phoneClosed(),
  onExit: () => toMenu(),
  halfPlayed: (g) => halfPlayed(g),
  playGame: async (g, { moments = false, ...extra } = {}) => {
    const f = league.franchise, k = !extra.resume && halfPlayed(g);
    if (k) { // a fresh kickoff would write over it
      const pick = await choose(`You have this game in progress (${k.label}).`, [['Resume', 'go'], ['Start over', 'new'], ['Not now', null]]);
      if (pick === 'go') resumeGame();
      if (pick !== 'new') return;
    }
    // The rest of the week is decided now (quick sims); the ticker reveals those scores quarter by quarter.
    simOthers(f, teams);
    const others = currentGames(f).filter((x) => x !== g && x.score);
    const tick = others.map((x, i) => ({ away: teams[x.away].abbr, home: teams[x.home].abbr, final: x.score, q: x.score.map((pts, k) => splitQuarters(pts, f.seed + i * 7 + k)).reverse() }));
    whenBuilt(() => {
      startGame({ home: g.home, away: g.away, side: g.home === f.userTeam ? 'home' : 'away', difficulty: f.settings.difficulty,
        quarterMinutes: f.settings.quarterMinutes }, { franchise: g, noTies: f.phase === 'playoffs', unavailable: unavailableFor(teams, g), moments, conditions: gameConditions(f, g), lockPlayer: f.career?.rid ?? null, careerGrade: f.career?.trust,
        gameDay: { short: (g.short || []).map((ti) => (ti === g.home ? 0 : 1)), prime: /Opener|TNF|SNF|MNF|Thanksgiving|Christmas|8:\d\d PM/.test(`${g.slot || ''} ${g.time || ''}`), slot: g.slot || null }, ...extra });
      if (session) session.ticker = tick;
    });
  },
  rosterScreen: (ti, back) => rosterScreen({ ...rosterCtx, onBack: back, locked: (t, p) => league.franchise && lastSnapper(t, p), onRelease: (p) => league.franchise && releasedPlayer(league.franchise, teams, teams[ti], p), deadMoney: (p) => (league.franchise ? deadMoney(league.franchise, p) : 0),
    onTrade: (p, from) => (from === league.franchise.userTeam ? tradeScreen(franchiseUI, { give: [p.id] }) : tradeScreen(franchiseUI, { team: from, get: [p.id] })) }, ti),
  depthScreen: (ti, back) => depthChartScreen(screens, teams[ti], { onDone: back, onChange: () => league.changed() }),
  offseason: (ui) => offseasonScreen({ screens, teams, league, onExit: async () => {
    if (!await confirmBox('Leave the franchise for the main menu? Everything is saved: Franchise → Continue picks it up again.', { yes: 'Main Menu', title: 'Leave Franchise' })) return;
    screens.extraButtons = null; // or free agency's Y / X keep working on the main menu
    toMenu();
  } }, ui),

});
league.onPlaybook = () => playbookScreen({ screens, teams, onBack: () => league.menu(3) });
// Starred plays: a franchise keeps its own list (saved with it); everywhere else the browser's list (data/starred.js).
setStarScope(() => league.franchise, () => league.changed());
league.onSpreadsheets = () => spreadsheetScreen({ screens, teams, prefs, onBack: () => league.menu(4), onChange: () => { savePrefs(prefs); league.changed(); } });
// Rosters hub (Manage Players, Create Player, Depth Chart, Trade, Spreadsheets); B goes back where it was opened from.
league.onRosters = (back = () => league.menu(0)) => {
  const ctx = { ...rosterCtx, onBack: back,
    // Outside a franchise a player released in the editor joins the league's free agents (Rosters → Free Agents).
    onRelease: (p) => { if (!league.franchise) BOOK.freeAgents = [...(BOOK.freeAgents || []), p]; },
    onDepth: (b) => screens.teamPicker(teams, prefs.home, { title: 'Depth chart: pick a team', onPick: (i) => depthChartScreen(screens, teams[i], { teams, onDone: b, onChange: () => league.changed() }), onBack: b }),
    onSpreadsheets: (b) => spreadsheetScreen({ screens, teams, prefs, onBack: b, onChange: () => { savePrefs(prefs); league.changed(); } }) };
  rosterHub(ctx);
};
league.onDepth = () => {
  // Pick a team, then edit its depth chart.
  const pick = (i) => depthChartScreen(screens, teams[i], { teams, onDone: () => league.menu(2), onChange: () => league.changed() });
  screens.teamPicker(teams, prefs.home, { title: 'Depth chart: pick a team', onPick: pick, onBack: () => league.menu(2) });
};
/** X7: the pregame conditions card. Temperature isn't simulated: a plausible one from the sky, time and game seed. */
function weatherInfo(team, ses) {
  const c = ses.settings.weather || {}, dome = team.stadium?.roof === 'dome';
  const n = (Math.imul((ses.rng?.seed ?? 7) + 1, 2654435761) >>> 0) % 1000 / 1000;
  const base = dome ? 72 : c.type === 'snow' ? 24 : c.type === 'rain' ? 48 : 66;
  const temp = Math.round(base + (dome ? 0 : (n - 0.5) * 14 - (c.time === 'night' ? 6 : c.time === 'dusk' ? 3 : 0)));
  const sky = dome ? 'Indoors' : c.type === 'snow' ? 'Snow' : c.type === 'rain' ? 'Rain' : c.time === 'night' ? 'Clear night' : c.time === 'dusk' ? 'Clear, sunset' : 'Sunny';
  const mph = dome ? 0 : Math.round(Math.hypot(c.wind?.x || 0, c.wind?.z || 0) * 2.045);
  return { venue: team.stadium?.name, temp, sky, wind: mph ? `Wind ${mph} mph` : 'No wind' };
}

// Broadcast camera packages (Settings → Camera, or D-pad ▲ in a game to cycle).
const CAM_MODE = { high: 'sky', all22: 'all22', skycam: 'skycam', endzone: 'endzone', cable: 'cable' };
const camMode = () => CAM_MODE[prefs.camera] || 'broadcast';
const applyCamera = () => {
  applyReadable(prefs);
  document.body.classList.toggle('lefty', prefs.leftHanded);
  document.body.classList.toggle('cb', !!prefs.colorBlind);
  if (!renderer) return; // buildStadium3d calls this again
  renderer.rig.mode = camMode();
  renderer.rig.zoom = ({ wide: 1.3, tight: 0.8 }[prefs.camera] || 1) * (prefs.camZoom || 1);
  renderer.rig.near = window.g27Phone ? 0.9 : 1;
  renderer.rig.shakeK = prefs.shake ?? 1;
  renderer.autoSpeed = prefs.autoSpeed !== false;
  renderer.saver = prefs.autoSpeed === 'battery';
  renderer.setQuality(prefs.graphics || 'high');
  renderer.lines.fourthColor = prefs.colorBlind ? 0xffffff : 0xff3b2f;
};
applyCamera();

let app = 'title'; // title | menu | game | paused | over | replay
let replay = null; // instant replay viewer state
let celWheel = null; // the touchdown celebration picker (RS)
let firstHelp = 0; // first game in this browser: session.plays count at which the quick-start card hides (0 = not shown)
let artView = false;
let goalSim = null; // N8: the goal-line snap whose carrier got within 4 yds of the goal line (renderer camera 'goalline')
let retStart = null; // N12: { sim, x } where a kick return began (the catch), to see when the returner is 10+ yds upfield
let breakSide = 1; // ...on the side of the field he was nearer when it started (kept, so the shot never swaps sides)
let carrySim = null; // the PlaySim whose ball carrier got past the line (renderer camera 'carry')
let breakaway = null; // the PlaySim whose ball carrier broke into the open (renderer camera 'breakaway': a low chase from the side)
let fgBroke = null; // the field-goal PlaySim whose kick was blocked / fumbled (camera back to broadcast)
let artSim = null, artReleased = false, coachVision = false; // RT play art needs a fresh press at the line (see the render loop) // RT play art: the camera pulls back over the whole field
let autoReplayPending = false; // a big play just happened: show it once the play is over
let session = null;
let speed = 1;
// Online game state (declared up here: a game can start during boot, e.g. ?auto, before the code further down runs).
let netAcc = 0, netWaitT = 0, netSt = null, netStT = 0;
let keepLink = false; // a rematch starts the next online game on the same connection
let snapCam = true;
let lastSim = null;
let padName = '';

let menuFocus = 0; // which home-menu mode to open on (set just before toMenu by screens that came from one)
// The guided tour of the home menu (ui/tour.js): offered once, and again from Settings.
function tour() {
  prefs.toured = true; savePrefs(prefs);
  runTour({ show: (i) => screens.nav.focus(i), lessons: phoneClosed() ? null : showLessons, menu: toMenu }).then((v) => { if (v) showRules(() => startLesson(LESSON_IDS[0])); });
}

// Resume (the owner's report: a closed tab lost the game): quick, franchise and tournament games are kept at every play call and dropped once the result counts.
const RESUME_KEY = 'g27.resume';
function keepGame() {
  if (!session?.resumeStart) return;
  const m = session.match, [h, a] = session.teams;
  try { localStorage.setItem(RESUME_KEY, JSON.stringify({ ...session.resumeStart, snap: snapshot(session), label: `${a.abbr} ${m.score[1]} · ${h.abbr} ${m.score[0]}${m.over ? ' · Final' : ''}` })); } catch { /* storage full or blocked */ }
}
/** A franchise game left half played (a phone reloads tabs on its own). */
const halfPlayed = (g) => { const k = keptGame(), f = k?.franchise; return f && f.slot === league.slot && f.home === g.home && f.away === g.away && sameWeek(f) ? k : null; };
// The same two teams meet again (playoffs, next season). A game kept before weeks were noted still counts.
const weekKey = () => { const f = league.franchise; return f ? `${f.year}.${f.phase}.${f.week}.${f.playoffs?.rounds.length || 0}` : null; };
const sameWeek = (k) => !k.week || k.week === weekKey();
function keptGame() { try { return JSON.parse(localStorage.getItem(RESUME_KEY)); } catch { return null; } }
async function resumeGame() {
  const k = keptGame();
  if (!k) return;
  const extra = { ...k.opts, resume: k.snap, noIntro: true };
  if (k.tournament) { if (!tournamentUI.resume(k.tournament, extra)) { localStorage.removeItem(RESUME_KEY); toMenu(); } return; }
  if (!k.franchise) { startGame(k.p, extra); return; }
  const { slot, home, away, moments } = k.franchise;
  if (league.slot !== slot || !league.franchise) await league.loadSlot(slot).catch(() => {});
  if (phoneClosed() && league.franchise && !league.franchise.career) { toMenu(); computerOnly('Franchise'); return; } // the save stays as it is
  const g = league.franchise && userGame(league.franchise);
  // played or simmed since (or the save is gone): nothing left to come back to
  if (!g || g.score || g.home !== home || g.away !== away || !sameWeek(k.franchise)) { localStorage.removeItem(RESUME_KEY); toMenu(); return; }
  franchiseUI.ctx.playGame(g, { ...extra, moments });
}

// The owner's own phone has "Count my visits" off, and keeps every mode open to test them.
const phoneClosed = () => !!window.g27Phone && counted();

function toMenu() {
  restoreDepth();
  firstHelp = 0; hud.quickstart(false);
  // Leaving a franchise: its trades and signings stay in its save; the menus get the real league back.
  if (league.franchise) { league.leaveFranchise().then(toMenu, (e) => { console.warn(e); league.franchise = null; league.slot = null; setActiveSlot(null); toMenu(); }); /* or the next roster edit writes over the franchise */ return; }
  app = 'menu';
  session = null;
  lastSim = null;
  hud.hideAll();
  hideCalls();
  const askMusic = () => window.g27Phone ? toMenu() : screens.musicChoice({ onPick: (mute) => { screens.extraButtons = null; delete prefs.askMusic; if (mute) prefs.menuMusic = 0; savePrefs(prefs); toMenu(); } });
  const stage = first; first = null;
  // A first visit (no save): straight into one drive.
  if (!prefs.controls && !prefs.toured) { startFirst(); return; }
  // A reload forgot `first`: the saved choice of team asks the question after that game ends.
  if ((stage === 'full' || (!stage && prefs.askFun != null)) && firstOver) { firstTeam = prefs.askFun ?? firstTeam; firstOver = false; setTimeout(afterFirst, 0); }
  if (prefs.askMusic) { askMusic(); return; } // came in through Play: asked on the way back
  if (!prefs.controls && TOUCH) { prefs.controls = 'pad'; savePrefs(prefs); useControls(); askMusic(); return; }
  if (!prefs.controls) { // first time in: keyboard + mouse or controller
    screens.controlChoice({ pad: input.connected, padA: () => input.padA, onPick: (v) => {
      prefs.controls = v; savePrefs(prefs); useControls();
      askMusic();
    } });
    return;
  }
  // With no internet, online things say so at once instead of spinning.
  const net = (fn) => () => (navigator.onLine === false ? notice('No internet right now. This part needs a connection.', { title: 'Offline' }) : fn());
  screens.mainMenu({
    onPlayNow: async () => {
      // UPDATE 6.0: Custom Game (team select) or This Week's Games (the league schedule).
      const week = (await loadWeekSchedule(teams))?.length; // no schedule, no chooser
      const custom = (p) => { screens._ts = null; screens.playNow(teams, prefs, { onStart: startGame, onBack: week ? chooser : toMenu, p2: () => input2.connected }, p); };
      const chooser = () => playNowChooser(screens, { onCustom: () => custom(), onBack: toMenu,
        onWeek: () => weekGamesScreen(screens, teams, { onBack: chooser, onPick: (g) => custom({ ...prefs, ...g }) }) });
      if (week) chooser(); else custom();
    },
    onPractice: showPractice,
    onDrills: (p) => showDrills(p, toMenu), // BACK returns where you came from
    onLessons: () => showLessons(),
    onScenarios: (p) => showScenarios(p, toMenu),
    onDaily: () => startDaily(),
    onResume: keptGame() ? resumeGame : null,
    onLeague: () => league.menu(),
    onRosters: () => league.onRosters(() => { menuFocus = 2; toMenu(); }),
    onFranchise: () => franchiseUI.open(),
    onControls: () => screens.controls({ onBack: toMenu }),
    onCredits: () => screens.credits({ onBack: toMenu }),
    onSettings: () => {
      const save = (p) => { Object.assign(prefs, p); savePrefs(prefs); useControls(); applyCamera(); toMenu(); };
      screens.settings(prefs, { onSave: save, onTour: (p) => { save(p); tour(); } });
    },
    onPlaybook: () => playbookScreen({ screens, teams, onBack: toMenu }),
    onSaves: () => league.saves(0, toMenu),
    onCommunity: COMMUNITY ? () => onlineUI.community() : null,
    onCloud: net(() => (currentUser() ? onlineUI.cloud() : onlineUI.account(() => onlineUI.cloud()))),
    onAccount: net(() => onlineUI.account()),
    onLeaderboards: net(() => onlineUI.leaderboards(0, toMenu)),
    onFriends: net(() => onlineUI.friends(0, toMenu)), onQuickMatch: net(() => onlineUI.quickMatch()), onLink: net(() => onlineFlow.linkHost()),
    onLeagues: net(() => (currentUser() ? onlineLeagues.list() : onlineUI.account(() => onlineLeagues.list()))),
    onFeedback: net(() => feedbackFlow({ screen: 'menu' })),
  }, {
    user: currentUser()?.username,
    focus: menuFocus, home: teams[prefs.home], away: teams[prefs.away], mine: teams[prefs.home], leagueName: league.slot ? league.name : null, teams, leagueLogo: LEAGUE.logo,
    franchise: league.franchise ? { team: teams[league.franchise.userTeam]?.name, year: league.franchise.year } : null,
    resume: keptGame()?.label, daily: dailyLabel(), streak: prefs.streak || 0, locked: phoneClosed(),
  });
  menuFocus = 0;
  if (!prefs.toured && !(TOUCH && keptGame())) tour(); // a phone coming back mid-game wants RESUME, not a tour
}

let first = null; // the first visit: 'drive' (one possession) → 'full' (he chose to play on)
let firstTeam = 0, firstHad = false, firstOver = false;
function startFirst() {
  screens.extraButtons = null;
  prefs.controls = TOUCH || input.padA ? 'pad' : 'mouse';
  Object.assign(prefs, { askMusic: !window.g27Phone, simplePlays: true, toured: true, dynLevel: 0 }); // a first visit starts at Rookie; Dynamic climbs from there
  savePrefs(prefs); useControls();
  // Straight into a real drive (Jan 2): the two lessons came first, and new players left inside them. They are in How to Play.
  const home = firstTeam = Math.floor(Math.random() * teams.length);
  const away = (home + 1 + Math.floor(Math.random() * (teams.length - 1))) % teams.length;
  first = 'drive'; firstHad = firstOver = false;
  whenBuilt(() => startGame({ home, away, side: 'home', quarterMinutes: 2 /* short: most visits never reached the end */, weather: 'clear', time: 'day', gameDay: 'auto', stadium: 'home', styles: null, coin: null, uniforms: null }, { quick: true, noIntro: true }));
  Object.assign(prefs, { askFun: home }); savePrefs(prefs); // still asked if the page reloads before the game ends
}
/** The first game is one drive: then ask, once, whether to play it out. */
async function endFirstDrive() {
  first = 'full'; app = 'paused';
  // Say what just happened, in words for somebody new to the game.
  const how = { Touchdown: 'Touchdown! You scored.', 'Field goal': 'You kicked a field goal: 3 points.', Punt: 'You punted: a long kick that gives them the ball.', Interception: 'They caught your pass.', Fumble: 'You lost the ball.',
    'Turnover on downs': 'You ran out of tries, so they get the ball.', 'Missed field goal': 'Your kick missed.', Safety: 'You were tackled in your own end zone: 2 points for them.' }[session.match.drives?.find((d) => d.team === session.humanTeam)?.result] || 'That was your first drive.';
  const stop = (await choose(`${how} Next they attack and you stop them.`, [['Keep playing', 'on'], ['Stop here', 'stop']], { title: 'First drive done' })) === 'stop';
  app = 'game';
  if (stop) { leaveGame(); first = null; toMenu(); afterFirst(); }
}
/** "Fun? Yes or no, and why" (it reaches the owner's feedback table), then one tap into a franchise with that team. */
async function afterFirst() {
  delete prefs.askFun; savePrefs(prefs);
  if (onlineReady()) {
    const fun = await choose('Was that fun?', [['Yes', 'yes'], ['No', 'no']], { title: 'One question' });
    if (!fun) return;
    const why = await ask('Why? (a few words)', '', { max: 300 });
    sendFeedback({ kind: 'other', message: `First game fun: ${fun}. ${why || ''}`, version: GAME_VERSION, build: import.meta.env?.MODE || 'web', context: { screen: 'first game' } }).catch(() => {});
    if (fun === 'no') return;
  }
  if (phoneClosed()) return;
  if (await confirmBox(`Take the ${teams[firstTeam].city} ${teams[firstTeam].name} into a franchise? Your own seasons, the draft and free agency.`, { yes: 'Start franchise', no: 'Not now' })) franchiseUI.quickFranchise(firstTeam);
}

let lastStart = null;
const MIRROR_ID = 1000000;
function mirrorTeam(t) {
  const roster = t.roster.map((p) => ({ ...p, id: p.id + MIRROR_ID }));
  const depth = Object.fromEntries(Object.entries(t.depth || {}).map(([k, ids]) => [k, (ids || []).map((id) => id + MIRROR_ID)]));
  return { ...t, roster, depth, ps: [], mirrorOf: t };
}

// A start that fails says so and offers another go, never an empty stadium.
function startGame(p, opts = {}) {
  if (!built) return whenBuilt(() => startGame(p, opts));
  try { buildGame(p, opts); } catch (err) {
    reportCrash(err);
    leaveGame(); toMenu();
    confirmBox('The game could not start.', { yes: 'Try again', no: 'Menu' }).then((again) => { if (again) startGame(p, opts); });
  }
}

function buildGame(p, opts) {
  huddleSkip = null; huddleHeld = 0; sceneCut = null; tdCut = null; breakCut = null; waterCut = null; renderer.boardT = 0; renderer.presentation.reset();
  renderer.players.downs.clear(); renderer.players.slides?.clear(); renderer.players._slid?.clear(); renderer.players._wasDown?.clear(); renderer.players._stainDirty = null; renderer.players.tuckAt = null; // a new game: clean uniforms
  autoReplayPending = false;
  hud.pendingDrive = null; // never carry a SCORING DRIVE card into a new game
  // Franchise games don't touch the Play Now preferences.
  // Franchise and online games don't touch the Play Now preferences (an online game's settings come from the invite).
  const keep = opts.franchise || opts.online || opts.quick || opts.daily || opts.scenario || opts.drill; // their forced settings (15 min quarters) stay theirs
  const cfg = keep ? { ...prefs, ...p } : Object.assign(prefs, p);
  if (!keep) savePrefs(prefs);
  if (opts.online) { cfg.side = '2p'; setAudiblePackages({}); } else loadAudiblePackages(); // saved audibles differ per computer: not online
  const home = opts.online ? opts.online.teams[0] : opts.daily ? opts.daily.teams[0] : teams[cfg.home];
  // The same team on both sides (UPDATE 5.7): the away side plays a copy of it (its own player ids, so injuries, stats and
  // depth edits stay with one side), in whatever uniform was picked for that side.
  const away = opts.online ? opts.online.teams[1] : opts.daily ? opts.daily.teams[1] : cfg.home === cfg.away ? mirrorTeam(teams[cfg.away]) : teams[cfg.away];
  // Local 2-player needs a second controller: ask player 2 to press A first.
  if ((cfg.side === '2p' || cfg.side === 'coop') && !input2.connected && !opts.online) {
    input2.claiming = true;
    screens.frame('mono-screen', el('h1', { text: '2 Players' }),
      el('div.league-status', { text: 'Player 2: press the bottom face button on the second controller' }));
    screens.nav.set([], { onBack: () => { p2Wait = null; toMenu(); } });
    p2Wait = () => startGame(p, opts);
    return;
  }
  // Co-op: both controllers on one team (Team Select: both icons on the same side).
  const coop = cfg.side === 'coop' && !opts.franchise;
  const humanTeam = cfg.side === 'cpu' || cfg.side === '2p' ? null : coop ? (cfg.coopSide === 'away' ? 1 : 0) : cfg.side === 'home' ? 0 : 1;
  lastStart = [p, opts]; // pause → Restart
  const seed = opts.seed ?? (Date.now() % 1e9);
  lastStart = [p, { ...opts, resume: undefined }];
  // Play Now game day (Game Settings): the broadcast slot and, with Time of day on Random, that day's kickoff time.
  const gd = !opts.franchise && !opts.practice && !opts.tournament && !opts.scenario ? GAME_DAYS[cfg.gameDay] : null;
  if (gd?.slot && !opts.gameDay) opts = { ...opts, gameDay: { short: [], prime: gd.time === 'night', slot: gd.slot } };
  let conditions = opts.conditions || makeConditions(new RNG(seed + 77), cfg.weather || 'random', (cfg.time || 'random') === 'random' && gd?.time ? gd.time : cfg.time || 'random');
  if (gd?.holiday && !opts.conditions) conditions = { ...conditions, holiday: gd.holiday };
  // A dome (or a closed retractable roof in bad weather) keeps the weather out: no rain, snow or wind.
  const roof = !opts.neutral && cfg.stadium !== 'neutral' ? home.stadium?.roof : null;
  if (roof === 'dome' || (roof === 'retractable' && conditions.type !== 'clear')) conditions = { ...conditions, type: 'clear', wind: { x: 0, z: 0 } };
  session = new GameSession({
    teams: [home, away],
    settings: { quarterMinutes: cfg.quarterMinutes, accelClock: cfg.accelClock,
      // Online games and leaderboard modes stay fixed, so they're the same for everyone.
      difficulty: cfg.difficulty === 'dynamic' && (opts.online || opts.drill || opts.scenario) ? 'pro' : cfg.difficulty, dynLevel: prefs.dynLevel, penalties: opts.practice || first === 'drive' /* no flags to learn about yet */ ? false : cfg.penalties, style: opts.online || opts.daily ? 'arcade' : opts.franchise ? prefs.franchiseStyle : prefs.gameStyle, practice: opts.practice || null, drill: opts.drill || null, scenario: opts.scenario || null, noTies: !!opts.noTies, neutral: !!opts.neutral || (cfg.stadium === 'neutral' && !opts.franchise && !opts.tournament && !opts.practice && !opts.scenario), sliders: opts.online ? cfg.sliders || null : opts.daily || opts.scenario || opts.drill ? p.sliders || null : prefs.sliders, unavailable: opts.unavailable || null, weather: conditions, lockPlayer: opts.lockPlayer ?? null, careerGrade: opts.careerGrade, abilityGoals: opts.online || opts.daily ? true : prefs.abilityGoals !== false, catchTiming: !opts.online && !opts.daily && !TOUCH && !!prefs.catchTiming, pressure: !!opts.online || !!opts.daily || prefs.pressure !== false, coach: !opts.online && !coop && !opts.drill && !opts.practice && !opts.scenario && !opts.tournament && !opts.quick && !!(opts.franchise ? league.franchise?.settings.coach : cfg.coach), throwHelp: !opts.online && !opts.daily && !(TOUCH && prefs.dragThrow), queueSnap: !opts.online && (TOUCH || !!first) /* a new player presses Space before the men are set */, noDelay: first === 'drive', readyUp: TOUCH && !opts.online, bets: !opts.online && TOUCH, coop, gameDay: opts.gameDay || null, playerCam: !opts.online && prefs.careerCam !== 'broadcast',
      styles: !opts.franchise && cfg.styles ? [...cfg.styles] : null, coin: !opts.franchise ? cfg.coin || null : null, openAt: opts.quick ? 25 : 0, coinTeam: cfg.side === '2p' ? 'any' : coop ? humanTeam : cfg.side === 'home' ? 0 : cfg.side === 'away' ? 1 : null },
    humanTeam,
    humanTeams: cfg.side === '2p' ? [0, 1] : null,
    seed,
  });
  session.franchiseGame = opts.franchise || null;
  session.moments = !!opts.moments; // only the big drives (game/skip.js)
  const oneOff = !opts.franchise && !opts.online && !opts.tournament && !opts.daily && !opts.scenario && !opts.drill && !opts.practice && cfg.side !== 'cpu';
  session.resumeStart = oneOff ? { p, opts: { quick: !!opts.quick, seed, conditions } }
    : opts.franchise ? { franchise: { slot: league.slot, home: opts.franchise.home, away: opts.franchise.away, week: weekKey(), moments: !!opts.moments }, opts: { seed, conditions } }
    : opts.tournament ? { tournament: { home: opts.tournament.home, away: opts.tournament.away }, opts: { seed, conditions } } : null;
  if (opts.resume) restore(session, opts.resume);
  // No cutscene twice in a game; in franchise, at most 5 times in a season (counted in the save).
  ledger = opts.franchise && league.franchise ? sceneLedger(league.franchise.scenes ||= {}, league.franchise.games || 17) : sceneLedger();
  session.p1Team = opts.online ? opts.online.me : cfg.side === '2p' ? (cfg.p1Team ?? 0) : 0;
  session.online = opts.online ? { me: opts.online.me, other: opts.online.other, league: opts.online.league || null, watch: !!opts.online.watch } : null;
  hud.onlineTeam = opts.online ? opts.online.me : null;
  netAcc = 0; netWaitT = 0;
  // Uniforms for this game (Team Select → side menu; franchise games: home / away).
  renderer.players.wear = !opts.franchise && !opts.tournament && cfg.uniforms ? [...cfg.uniforms] : cpuUniform(home, away, ['home', 'away'], [true, false]);
  session.drillPrefs = opts.drillPrefs || null;
  // Depth chart edits during a game (pause → Depth Chart) are for this game only: keep the saved charts to put back.
  session.depthSnapshot = session.teams.map((t) => JSON.parse(JSON.stringify(t.depth)));
  session.tournamentGame = opts.tournament || null;
  session.scenarioPrefs = opts.scenarioPrefs || null;
  // Season records on the scorebug (franchise games; exhibitions show 0-0).
  if (opts.franchise && league.franchise) session.records = [home, away].map((t) => { const r = recordOf(league.franchise, teams, teams.indexOf(t)); return `${r.w}-${r.l}${r.t ? '-' + r.t : ''}`; });
  // The championship game: league logo at midfield.
  const f = league.franchise;
  const championship = !!(opts.franchise && f?.phase === 'playoffs' && f.playoffs.rounds.length >= PLAYOFF_ROUND_NAMES.length);
  renderer.setTeams(home, away, { championship, neutral: !!session.settings.neutral });
  menuFieldTeam = null;
  renderer.setConditions(conditions);
  hud.ticker(conditionsText(conditions));
  screens.clear();
  hud.toggleHelp(false);
  // First game in this browser: a quick-start card with the essentials for the first three snaps (H = all controls).
  firstHelp = 0; hud.quickstart(false);
  try { if (session.humanTeam !== null && !session.twoPlayer && !session.drill && !localStorage.getItem('g27.seenHelp')) { localStorage.setItem('g27.seenHelp', '1'); firstHelp = session.plays + 3; hud.quickstart(true); } } catch { /* storage blocked */ }
  app = 'game';
  snapCam = true;
  lastSim = null;
  speed = opts.speed || 1;
  const tossMsg = session.events.find((e) => e.type === 'message' && e.kind === 'toss') || null; // the match's own coin toss (E9 only reads it)
  for (const e of session.events.splice(0)) onSessionEvent(e);
  // Broadcast package (scorebug accent + intro badge) by time slot: franchise prime-time windows, holidays, night games.
  hud.pkg = broadcastPackage(opts.gameDay, conditions, !!opts.practice, championship);
  hud.holiday = opts.practice ? null : conditions?.holiday || null;
  renderer.setPackage?.(hud.pkg?.id);
  // Pregame intro (not in practice, fast CPU games or when turned off in Settings).
  if (prefs.intro !== false && session.settings.style !== 'arcade' && !opts.practice && speed <= 1 && !opts.noIntro) {
    app = 'intro';
    intro = { t: 0 };
    hud.hideAll(); hud.quickstart(false); // Q7: on small screens the card covered the intro's lower third; back at endIntro
    const lg = championship ? `${LEAGUE.championship}` : opts.franchise && league.franchise ? `${LEAGUE.name} · ${league.franchise.year} season` : LEAGUE.name;
    hud.intro({ title: hud.pkg && hud.pkg.id !== 'title' ? `${hud.pkg.label} · ${lg.toUpperCase()}` : lg.toUpperCase(), home, away, recs: session.records, sub: conditionsText(conditions) });
  }
  // Coin toss cut-scene (E9): human games only, before the opening kickoff (after the intro, or alone when the intro is off).
  tossInfo = !opts.practice && !opts.noIntro && !opts.drill && !opts.scenario && speed <= 1 && !session.fast && !session.watching && !session.online && !session.practice
    && !session.drill && session.humanTeam !== null && session.match.quarter === 1 && session.match.phase === 'kickoff' && session.plays === 0
    ? { home, away, recs: session.records, sub: conditionsText(conditions), ...tossResult(session, tossMsg) } : null;
  if (tossInfo && app === 'game') startToss();
}

let tossInfo = null; // set by startGame when this game gets a coin toss
let toss = null; // the running cut-scene { t, sim, ... }
/** What the match already decided at the toss (read from its 'toss' message; nothing here changes who kicks). */
function tossResult(s, tossMsg) {
  const m = s.match, msg = tossMsg || (m.messages || []).find((x) => x.kind === 'toss');
  const text = msg?.text || '';
  const open = m.openingReceiver ?? m.possession;
  const winner = /will receive/.test(text) ? open : /defer/.test(text) ? m.secondHalfReceiver : /choose to kick/.test(text) ? 1 - open : open;
  const what = /will receive/.test(text) ? 'will receive' : /defer/.test(text) ? 'defer to the second half' : /choose to kick/.test(text) ? 'choose to kick' : null;
  return { winner, what, text };
}
function startToss() {
  if (!session.lineup()) { tossInfo = null; return; }
  app = 'toss';
  toss = { t: 0, caption: false, ot: /OVERTIME/.test(tossInfo.title || '') };
  hud.hideAll(); hud.quickstart(false);
  hud.intro({ title: tossInfo.title || 'COIN TOSS', home: tossInfo.home, away: tossInfo.away, recs: tossInfo.recs, sub: tossInfo.sub });
  for (const e of document.querySelectorAll('.in-shield')) e.remove(); // the package badge stood over the referee
  renderer.presentation._tossInit = null; renderer.presentation._tossCaps = null;
  renderer.presentation.tossT = 0;
}
function updateToss(f, dt) {
  toss.t = toss.hold ?? toss.t + dt; // (hold: dev film checks pin the clock)
  if (toss.t >= TOSS_T || f.pressed.A || f.pressed.B || f.pressed.Menu || f.pressed.X) endToss();
}
function endToss() {
  toss = null; tossInfo = null;
  renderer.presentation.tossT = null;
  renderer.presentation.refsPlaced = false; renderer.presentation.placedFor = null;
  renderer.setCoin(null);
  hud.introCaption(null);
  hud.intro(null);
  if (firstHelp) hud.quickstart(true);
  app = 'game';
  snapCam = false;
}

let intro = null;
let menuFieldTeam = null; // the team whose field the main menu shows (reset when a game sets its own)
function updateIntro(f, dt) {
  intro.t += dt;
  if (intro.t >= INTRO_T || f.pressed.A || f.pressed.B || f.pressed.Menu || f.pressed.X) endIntro();
}
function endIntro() {
  intro = null;
  renderer.presentation.introT = null; renderer.lampsOn(99); // skipped early: lights full on
  hud.introCaption(null);
  hud.introCard(null);
  hud.lineupCard(null);
  hud.intro(null);
  app = 'game';
  snapCam = false; // the game camera eases in from the last intro shot
  if (firstHelp) hud.quickstart(true);
  if (tossInfo) startToss();
}

/**
 * Instant replay of the last play, or (`reel`) a list of highlights played back to back: { items: [{ replay, label }],
 * onEnd } (the post-game screen's View Highlights).
 */
function startReplay(auto = false, reel = null, kind = null) {
  const rec = reel ? reel.items[reel.i ?? 0]?.replay : session?.lastReplay;
  if (!rec) { reel?.onEnd?.(); return; }
  const player = new ReplayPlayer(rec);
  const dir = player.ghost.dir;
  const tc = session.teams.map((t) => t.colors.primary);
  hud.wipe(tc[1], tc[0]); // away color on top, home below
  replay = { player, playing: true, speed: 1, yaw: dir > 0 ? Math.PI - 0.55 : -0.55, pitch: 0.42, dist: 24, fresh: true, auto: auto || !!reel, endT: 0, dir, angle: 0, reel };
  replay.pylon = pylonSpot(replay);
  // X13: auto replays of plays that went 15+ yds get a telestrator line along the ball's trip, drawn as the replay runs.
  if (replay.auto) replay.freezeAt = player.catchTime(); // AF1: a beat of freeze frame at the catch
  if (replay.auto) { const bp = player.ballPath(); if (bp.length > 2 && Math.abs(bp[bp.length - 1].x - bp[0].x) >= 15) replay.path = bp; }
  // A play that ends at the goal line (a touchdown run or catch) is shown from the pylon first.
  { player.seek(player.duration); const e = player.focus(); player.seek(0); if (Math.abs(e.x) > 47 && Math.abs(e.x) < 53) replay.angle = REPLAY_ANGLES.findIndex((a) => a.pylon); }
  // JI2: a big hit (and nothing bigger on the play) replays from the sideline, side-on to the collision
  if (kind === 'bigHit' && !REPLAY_ANGLES[replay.angle].pylon) {
    const a = REPLAY_ANGLES.find((x) => x.name === 'Sideline');
    Object.assign(replay, { angle: REPLAY_ANGLES.indexOf(a), yaw: (dir > 0 ? Math.PI : 0) + a.yaw * dir, pitch: a.pitch, dist: a.dist });
  }
  if (reel) hud.ticker(`Highlight ${(reel.i ?? 0) + 1} of ${reel.items.length}: ${reel.items[reel.i ?? 0].label}`);
  app = 'replay';
  screens.clear();
  hideCalls();
  hud.hideAll();
  renderer.players.setColors(player.ghost, session.teams);
  lastSim = null;
}

// Share a clip: play the replay from the top and record it (ui/clip.js).
function makeClip() {
  if (app !== 'replay' || !replay || replay.clip || replay.reel) return;
  const [h, a] = session.teams, s = session.match.score;
  replay.clip = startClip(renderer.renderer.domElement, `${a.abbr} ${s[1]} · ${h.abbr} ${s[0]}`, SFX.clipSound());
  Object.assign(replay, { auto: false, second: true, playing: true, speed: 1, endT: 0, hold: 0, path: null });
  replay.player.seek(0);
}
{
  const b = document.querySelector('#replay .rp-clip');
  // Its own press: a click here is not also a game button (mouse = keyboard.js, taps = touch.js).
  for (const t of ['pointerdown', 'mousedown']) b.addEventListener(t, (e) => e.stopPropagation());
  b.addEventListener('click', (e) => { e.stopPropagation(); b.blur(); makeClip(); });
}

function endReplay(skipAll = false) {
  replay?.clip?.cancel();
  const reel = replay?.reel;
  if (session) { const tc = session.teams.map((t) => t.colors.primary); hud.wipe(tc[1], tc[0]); }
  if (reel) {
    reel.i = (reel.i ?? 0) + 1;
    replay = null;
    hud.replayView(null);
    if (!skipAll && reel.i < reel.items.length) { startReplay(true, reel); return; }
    reel.onEnd?.();
    return;
  }
  replay = null;
  hud.replayView(null);
  app = 'game';
  snapCam = true;
  if (session?.sim?.state === 'live' && !session.online) turnFreeze = { sim: session.sim, t: 1 };
}

// Replay camera presets: yaw relative to the view from behind the offense.
const REPLAY_ANGLES = [
  { name: 'Broadcast', yaw: -0.55, pitch: 0.42, dist: 24 },
  { name: 'End zone', yaw: 0, pitch: 0.22, dist: 26 },
  { name: 'Sideline', yaw: -Math.PI / 2, pitch: 0.3, dist: 26 },
  { name: 'Reverse', yaw: Math.PI, pitch: 0.28, dist: 24 },
  { name: 'Sky cam', yaw: -0.2, pitch: 1.25, dist: 30 },
  { name: 'End zone high', yaw: 0, pitch: 0.62, dist: 38 }, // N2: high behind the offense, follows the ball up the field
  { name: 'Skycam follow', yaw: -1.1, pitch: 0.95, dist: 20 }, // N2: a skycam on the side, follows the ball
  { name: 'Tight', yaw: -0.9, pitch: 0.16, dist: 9 },
  { name: 'Defense', yaw: Math.PI, pitch: 0.12, dist: 11 }, // AP3: low behind the defense, the defenders' view
  { name: 'Pylon', pylon: true }, // a low camera in the front pylon at the goal line the offense attacks, looking up the field
];

/** The pylon camera's spot for a replay: the goal line the play ended nearest (or the one being attacked), the near sideline. */
function pylonSpot(r) {
  const p = r.player, t = p.t;
  p.seek(p.duration);
  const end = p.focus();
  p.seek(t);
  const gx = Math.abs(end.x) > 30 ? Math.sign(end.x) * 50 : r.dir * 50;
  const zs = end.z >= 0 ? 1 : -1;
  return { x: gx - Math.sign(gx) * 0.1, y: 0.42, z: zs * 26.6 }; // the pylon's field-side face (stadium.js: x = +-50, z = +-26.73)
}

function updateReplay(f, dt) {
  const r = replay;
  // An automatic replay gets out of the way as soon as you press anything (you're picking a play).
  if (r.reel && (f.pressed.B || f.pressed.Menu)) { endReplay(true); return; } // leave the highlight reel
  if (r.reel && f.pressed.A) { endReplay(); return; } // next highlight
  if (f.pressed.B || f.pressed.Menu || (r.auto && (f.pressed.A || f.pressed.X || f.pressed.Y))) { endReplay(); return; }
  // The bar (the owner's picture, Dec 27): LT rewind, A play / pause, RT forward, left stick move, right stick rotate, X / Y zoom
  // in / out, d-pad camera, LB / RB depth of field, right stick click hides the bar, B exit.
  if (f.pressed.View) makeClip();
  if (r.clip && r.player.t >= r.player.duration && (r.endT += dt) > 1) {
    const { clip } = r; r.clip = null; r.endT = 0;
    clip.finish().then(offerClip);
  }
  if (f.pressed.A) { r.playing = !r.playing; if (r.playing && r.player.t >= r.player.duration) r.player.seek(0); }
  if (f.pressed.RS) r.hide = !r.hide;
  r.dof = Math.min(1, Math.max(0, (r.dof || 0) + (f.pressed.LB ? 0.25 : 0) - (f.pressed.RB ? 0.25 : 0)));
  const turn = (f.pressed.Right || f.pressed.Up ? 1 : 0) - (f.pressed.Left || f.pressed.Down ? 1 : 0);
  if (turn) {
    r.angle = (r.angle + turn + REPLAY_ANGLES.length) % REPLAY_ANGLES.length;
    const a = REPLAY_ANGLES[r.angle], behind = r.dir > 0 ? Math.PI : 0;
    if (!a.pylon) { r.yaw = behind + a.yaw * (r.dir > 0 ? 1 : -1); r.pitch = a.pitch; r.dist = a.dist; }
    r.fresh = true; r.pan = null;
  }
  let t = r.player.t;
  // N1: the last second or so (the catch / tackle) slows down and the camera pushes in.
  const left = r.player.duration - t;
  r.push = r.playing ? Math.max(0, Math.min(1, (1.4 - left) / 1.4)) : r.push || 0;
  // LT / RT: a tap steps half a second, holding it runs.
  const scrub = (f.rt || 0) - (f.lt || 0) || (f.pressed.RT ? 10 : 0) - (f.pressed.LT ? 10 : 0);
  if (!r.auto && scrub) { t = Math.max(0, t + scrub * dt * 3); r.playing = false; }
  else if (r.hold > 0) r.hold -= dt; // freeze frame (AF1)
  else if (r.playing && !(t === 0 && renderer.rig.flying)) /* the play starts once the camera is there */ t += dt * r.speed * (1 - 0.55 * r.push);
  if (r.freezeAt != null && t >= r.freezeAt && r.playing) { t = r.freezeAt; r.freezeAt = null; r.hold = 0.7; }
  if (t >= r.player.duration) { t = r.player.duration; r.playing = false; }
  // An automatic replay closes itself shortly after the end.
  // AF2: a goal-line play (opened on the pylon) gets a second look from the reverse angle before closing.
  if (r.auto && !r.reel && !r.second && REPLAY_ANGLES[r.angle].pylon && t >= r.player.duration && r.endT + dt > 0.6) {
    const a = REPLAY_ANGLES.find((x) => x.name === 'Reverse');
    Object.assign(r, { second: true, angle: REPLAY_ANGLES.indexOf(a), yaw: (r.dir > 0 ? Math.PI : 0) + a.yaw * r.dir, pitch: a.pitch, dist: a.dist, fresh: true, endT: 0, playing: true, path: null, freezeAt: r.player.catchTime() });
    t = 0;
  }
  if (r.auto && t >= r.player.duration && (r.endT += dt) > 1) { endReplay(); return; }
  r.alpha = r.player.seek(t);
  r.yaw += (f.rx || 0) * dt * 2;
  r.pitch = Math.min(1.35, Math.max(0.08, r.pitch - (f.ry || 0) * dt * 1.5));
  r.dist = Math.min(60, Math.max(6, r.dist + ((f.down.Y ? 1 : 0) - (f.down.X ? 1 : 0)) * dt * 25));
  if (Math.hypot(f.lx || 0, f.ly || 0) > 0.2) { // left stick: slide the view over the field, up = away from the camera
    const pan = r.pan || (r.pan = { x: 0, z: 0 }), k = dt * 12, c = Math.cos(r.yaw), n = Math.sin(r.yaw);
    pan.x += (n * f.lx + c * f.ly) * k; pan.z += (n * f.ly - c * f.lx) * k;
  }
}

/** Halftime: the game stops on a full-screen report until the player starts the second half. */
// Pregame card data: the home head coach (seasons from his age and name, stable per coach; record from the franchise when
// there is one) and the starting quarterback (depth chart QB1).
function coachInfo(t) {
  const hc = t.coaches?.hc || {};
  const name = hc.name || [hc.first, hc.last].filter(Boolean).join(' ');
  let k = 0; for (const ch of name) k = (k * 31 + ch.charCodeAt(0)) >>> 0;
  const seasons = 1 + (k % Math.max(1, Math.min(14, (hc.age || 50) - 36)));
  const rec = session?.records?.[0];
  return { name, seasons, record: rec && rec !== '0-0' ? rec : '' };
}
/** X1: a team's starting eleven on each side from its depth chart (WR / CB / DT take the first two or three of their slot). */
function lineupOf(t) {
  const used = new Set();
  const at = (slot, n) => (t.depth?.[slot] || []).filter((id) => !used.has(id)).slice(0, n).map((id) => (used.add(id), t.roster.find((p) => p.id === id))).filter(Boolean);
  return { off: [...at('QB', 1), ...at('HB', 1), ...at('WR', 3), ...at('TE', 1), ...['LT', 'LG', 'C', 'RG', 'RT'].flatMap((s) => at(s, 1))],
    def: [...at('LE', 1), ...at('DT', 2), ...at('RE', 1), ...at('LOLB', 1), ...at('MLB', 1), ...at('ROLB', 1), ...at('CB', 2), ...at('FS', 1), ...at('SS', 1)] };
}
function qbInfo(t) {
  const p = t.roster.find((q) => q.id === t.depth?.QB?.[0]) || t.roster.find((q) => q.pos === 'QB');
  const r = p?.ratings || {};
  return { p, nums: p ? [['OVR', p.ovr ?? '—'], ['ARM', r.throwPower ?? '—'], ['ACC', r.throwAccuracy ?? '—'], ['SPD', r.speed ?? '—']] : [] };
}
/** Career: is the game in a stretch the player sits out (CPU calls, he's not on the field), so it can be simmed ahead? */
let skipping = false;
let skipScore = null; // the score when a skip began, to say what it brought
function careerAhead() {
  const s = session;
  if (!s || app !== 'game' || s.skip || s.lock === null || s.lock === undefined || s.online || s.practice || s.match.over || s.state === 'over') return false;
  if (halfWalk > 0 || s.needsHumanCall || ['penalty', 'injury', 'review'].includes(s.state)) return false; // the jog to the halftime board is not skippable time
  return s.state === 'presnap' || s.state === 'live' || s.state === 'post' ? s.watching : true;
}
/** Fast Forward isn't for online games (the other side is playing), challenges (they're scored) or practice. */
const canSkip = (s) => !!s && !s.online && !s.practice && !s.drill && !s.scenario && s.state !== 'over';
const betweenPlays = (s) => s.state === 'playcall' || (s.state === 'presnap' && s.sim?.state === 'presnap');
/** Start forwarding to `kind` (game/skip.js), dropping whatever shot or card the last play had queued. */
function beginSkip(kind) {
  if (kind === 'moments') { session.moments = true; session.momentDrive = undefined; return; } // the game loop takes it from here
  if (kind === 'all') { session.moments = false; return; }
  startSkip(session, kind); skipScore = [...session.match.score];
  playcall.hide(); playcall2.hide();
  sceneCut = null; tdCut = null; breakCut = null; autoReplayPending = false; hud.pendingDrive = null; turnFreeze = null; hitSlow = null; halfWalk = 0;
  renderer.boardT = 0; renderer.presentation.walkT = null;
  hud.hideAll();
}
/** A few milliseconds of headless game a frame until the asked-for point. */
function runSkip() {
  const s = session, t0 = performance.now();
  let over = false;
  while (!over && !skipDone(s) && performance.now() - t0 < 60) {
    for (let k = 0; k < 120 && !skipDone(s); k++) {
      s.tick(STEP, null);
      for (const e of s.events.splice(0)) if (e.type === 'gameOver') over = e;
    }
  }
  if (!skipDone(s)) { hud.skipCard(s, 'FAST FORWARD', s.moments ? 'On to the next big moment' : 'The CPU is playing this part'); return; }
  const kind = s.skip.kind;
  endSkip(s);
  hud.skipCard(null);
  lastSim = null; snapCam = true;
  if (over) { onSessionEvent(over); return; }
  const why = kind === 'moment' && momentAt(s.match, s.humanTeams[0]);
  if (why) hud.ticker(why);
  if (kind === 'offense') {
    const them = 1 - s.humanTeams[0], got = s.match.score[them] - skipScore[them];
    hud.note(got ? `THEY SCORED ${got}` : 'THEY GOT NOTHING', them, 5);
  }
}
function showHalftimeBoard() {
  app = 'halftime';
  hud.hideAll();
  hideCalls();
  screens.halftimeBoard(session, showHalftime);
}
function showHalftime() {
  app = 'halftime';
  hud.hideAll();
  hideCalls();
  screens.gameOver(session, { halftime: true, doneLabel: 'Start 2nd Half',
    onDone: () => { screens.clear(); app = 'game'; snapCam = true; const m = session.match; if (gfxOk() && m.phase === 'kickoff') hud.logoCard(m.teams[m.possession]); }, // BF3: the kicking team's logo sweeps in
    onStats: () => statsScreen(screens, session.match, { onBack: showHalftime }) });
}

function showPractice() {
  screens.practice(teams, prefs, { onStart: (p, practice) => startGame({ ...p, side: 'home' }, { practice }), onDrills: phoneClosed() ? null : showDrills, onScenarios: phoneClosed() ? null : showScenarios, onBack: toMenu });
}

// Skills drills: best scores per browser (localStorage g27.drills).
const drillBests = () => { try { return JSON.parse(localStorage.getItem('g27.drills') || '{}'); } catch { return {}; } };
// The home-menu cards call these without settings (the Practice screen passes its own): fall back to the saved prefs.
const practicePrefs = (p) => { const q = p || { ...prefs }; if (q.home === q.away) q.away = (q.home + 1) % teams.length; return q; };
function showDrills(p, back = showPractice) {
  p = practicePrefs(p || { ...prefs, home: teams[prefs.drillHome] ? prefs.drillHome : prefs.home, away: teams[prefs.drillAway] ? prefs.drillAway : prefs.away });
  app = 'menu';
  screens.drills(drillBests(), teams, p, { onTeams: (q) => { prefs.drillHome = q.home; prefs.drillAway = q.away; savePrefs(prefs); }, onStart: (id, o = {}) => startGame({ ...p, side: 'home' }, { practice: { drill: true }, drill: { id, pick: !!o.pick }, drillPrefs: p }), onBack: back });
}
// How to Play (UPDATE 6.1): the lessons menu and each lesson's result (passed ones in localStorage g27.tutorial).
const lessonsDone = () => { try { return JSON.parse(localStorage.getItem('g27.tutorial') || '{}'); } catch { return {}; } };
function startLesson(id, p = practicePrefs()) {
  whenBuilt(() => {
    startGame({ ...p, side: 'home', weather: 'clear', time: 'day' }, { practice: { drill: true }, drill: { id }, drillPrefs: p, noIntro: true });
  });
}
const showRules = (next) => { app = 'menu'; screens.rules({ onDone: next, onBack: () => showLessons() }); };
function showLessons(focus = null) {
  app = 'menu';
  screens.lessons(lessonsDone(), { onStart: (id) => startLesson(id), onBack: toMenu, onRules: () => showRules(() => showLessons()) }, focus);
}
// Touch: the lesson card's Exit and Skip buttons.
let lessonTap = 0;
hud.onLesson = (go) => {
  if (performance.now() - lessonTap < 700) return; // a double tap would skip the next lesson too
  lessonTap = performance.now();
  const id = session?.drill?.id, p = session?.drillPrefs || practicePrefs(), next = go === 'skip' && LESSON_IDS[LESSON_IDS.indexOf(id) + 1];
  leaveGame();
  if (next) startLesson(next, p); else showLessons(id);
};
function showLessonResult() {
  const drill = session.drill, p = session.drillPrefs;
  if (drill.passed) { const d = lessonsDone(); d[drill.id] = true; try { localStorage.setItem('g27.tutorial', JSON.stringify(d)); } catch { /* no storage */ } }
  leaveGame();
  const next = LESSON_IDS[LESSON_IDS.indexOf(drill.id) + 1] || null;
  screens.lessonResult(drill, { next, onNext: next ? () => startLesson(next, p) : null, onRetry: () => startLesson(drill.id, p), onDone: () => showLessons(drill.id) });
}
function showDrillResult() {
  if (LESSONS[session.drill.id]) { showLessonResult(); return; }
  const drill = session.drill, p = session.drillPrefs;
  const bests = drillBests();
  const best = Math.max(bests[drill.id] ?? -Infinity, drill.score);
  const prev = bests[drill.id];
  bests[drill.id] = best;
  try { localStorage.setItem('g27.drills', JSON.stringify(bests)); } catch { /* private mode: no bests */ }
  leaveGame();
  const board = BOARDS.findIndex((b) => b.kind === 'drill' && b.item === drill.id);
  const show = () => screens.drillResult(drill, prev ?? drill.score, { onRetry: () => startGame({ ...p, side: 'home' }, { practice: { drill: true }, drill: { id: drill.id, pick: !!drill.pick }, drillPrefs: p }), onDone: () => showDrills(p),
    onBoard: onlineReady() ? () => onlineUI.leaderboards(board, () => showDrills(p)) : null });
  show();
  postScoreLine(document.querySelector('.dr-online'), 'drill', drill.id, drill.score, { reps: drill.log?.length || 0, pick: !!drill.pick });
}

// Scenarios: beaten ones per browser (localStorage g27.scenarios).
const scenariosDone = () => { try { return JSON.parse(localStorage.getItem('g27.scenarios') || '{}'); } catch { return {}; } };
function showScenarios(p, back = showPractice) {
  p = practicePrefs(p);
  app = 'menu';
  const startScenario = (id) => startGame({ ...p, side: 'home', quarterMinutes: 15 }, { scenario: { id }, scenarioPrefs: p, noIntro: true });
  screens.scenarios(scenariosDone(), `${teams[p.home].abbr} vs ${teams[p.away].abbr}`, { onStart: startScenario, onBack: back, onDaily: () => startDaily() });
}
// Daily challenge: same teams, seed, settings and situation for everyone that day. Best score and tries kept per browser.
function startDaily(date = dayKey()) {
  const setup = quickSetup(daySeed(date));
  startGame({ ...setup.p, side: 'home', quarterMinutes: 15, difficulty: 'pro', weather: 'clear', time: 'day' },
    { scenario: { id: `daily-${date}` }, daily: { date, teams: teamsFromWire(setup.teams) }, seed: daySeed(date), noIntro: true });
}
/** The home card: done today, or the streak that is waiting for today. */
function dailyLabel() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem('g27.daily')); } catch { /* no storage */ }
  if (d?.date === dayKey()) return 'Daily · played ✓';
  const alive = d && Date.parse(dayKey()) - Date.parse(d.date) === 864e5;
  return alive ? `Daily · ${d.streak || 1} day${d.streak > 1 ? 's' : ''}` : 'Daily';
}
function showDailyResult() {
  const sc = scenarioById(session.scenario.id), date = sc.id.slice(6);
  const verdict = session.scenario.result || scenarioFinal(session.match);
  const pts = verdict.success ? scenarioPoints(session.match) : 0, [us, them] = session.match.score;
  let d = null;
  try { d = JSON.parse(localStorage.getItem('g27.daily')); } catch { /* no storage */ }
  d = recordDaily(d, date, pts, verdict.success);
  try { localStorage.setItem('g27.daily', JSON.stringify(d)); } catch { /* no storage */ }
  leaveGame();
  const text = `Gridiron 27 daily ${date}\n${sc.desc}\n${verdict.success ? 'Won' : 'Lost'} ${us}-${them}. Score ${pts}, best ${d.best}, try ${d.tries}.\n${SITE}?daily`;
  screens.scenarioResult(sc, { ...verdict, text: `${verdict.text} Score ${pts} · best today ${d.best} · try ${d.tries} · days played in a row: ${d.streak}` },
    { onRetry: () => startDaily(date), onDone: toMenu, doneLabel: 'Menu', onShare: (btn) => shareText(text, btn) });
}

function showScenarioResult() {
  if (session.scenario.id.startsWith('daily-')) return showDailyResult();
  const sc = scenarioById(session.scenario.id), p = session.scenarioPrefs;
  const verdict = session.scenario.result || scenarioFinal(session.match);
  if (verdict.success) { const d = scenariosDone(); d[sc.id] = true; try { localStorage.setItem('g27.scenarios', JSON.stringify(d)); } catch { /* no storage */ } }
  const pts = scenarioPoints(session.match), final = [...session.match.score];
  leaveGame();
  const board = BOARDS.findIndex((b) => b.kind === 'scenario' && b.item === sc.id);
  screens.scenarioResult(sc, verdict, { onRetry: () => startGame({ ...p, side: 'home', quarterMinutes: 15 }, { scenario: { id: sc.id }, scenarioPrefs: p, noIntro: true }), onDone: () => showScenarios(p),
    onBoard: onlineReady() ? () => onlineUI.leaderboards(board, () => showScenarios(p)) : null });
  if (verdict.success) postScoreLine(document.querySelector('.dr-online'), 'scenario', sc.id, pts, { score: final });
}

function showFinal() {
  screens.extraButtons = null;
  const g = session.franchiseGame, tg = session.tournamentGame;
  const done = g ? () => { const m = session.match, inj = session.injuries; localStorage.removeItem(RESUME_KEY); leaveGame(); franchiseUI.recordPlayed(g, m, inj); }
    : tg ? () => { const m = session.match; localStorage.removeItem(RESUME_KEY); leaveGame(); tournamentUI.recordPlayed(tg, m); }
      : session.online?.watch ? () => { session.watchLink?.room.close(); toMenu(); }
        : session.online ? () => { leaveGame(); toMenu(); } : toMenu;
  const hl = session.highlights || [];
  // Quick games count toward a win streak, so there is a next thing to play for.
  const quick = quickGame();
  if (quick && !session.streakCounted) {
    session.streakCounted = true;
    const me = session.humanTeam, sc = session.match.score;
    prefs.streak = sc[me] > sc[1 - me] ? (prefs.streak || 0) + 1 : 0;
    prefs.bestStreak = Math.max(prefs.bestStreak || 0, prefs.streak);
    savePrefs(prefs);
  }
  const note = g && session.lock !== null ? 'Spend your skill points under My Team, then My Player.'
    : !quick ? null : prefs.streak ? `Win streak: ${prefs.streak} (best ${prefs.bestStreak}). Next goal: ${prefs.streak + 1} in a row.`
    : `Win the next one to start a streak${prefs.bestStreak ? ` (your best is ${prefs.bestStreak})` : ''}.`;
  // A win by two touchdowns was too easy: the next level up is one tap away.
  const lv = session.settings.difficulty === 'dynamic' ? Math.round(session.level) : DIFFICULTY_KEYS.indexOf(session.settings.difficulty);
  const won = quick && session.match.score[session.humanTeam] - session.match.score[1 - session.humanTeam] >= 14;
  const harder = won && lv < 3 ? DIFFICULTY_KEYS[lv + 1] : null;
  const nextGame = (extra) => { // same team, a new opponent
    const [p, o] = lastStart, mine = session.teams[session.humanTeam], i = teams.indexOf(mine.mirrorOf || mine);
    const away = (i + 1 + Math.floor(Math.random() * (teams.length - 1))) % teams.length;
    leaveGame(); startGame({ ...p, home: i, away, side: 'home', uniforms: null, ...extra }, { ...o, seed: undefined }); // a new opponent: pick kits again
  };
  screens.gameOver(session, {
    note,
    onDaily: quick && !session.online && !phoneClosed() ? () => { leaveGame(); startDaily(); } : null,
    onNext: quick ? () => nextGame() : null,
    onHarder: harder ? { label: `Next Game on ${DIFFICULTY[harder].label}`, short: `Try ${DIFFICULTY[harder].label}`, go: () => { prefs.difficulty = harder; savePrefs(prefs); nextGame({ difficulty: harder }); } } : null,
    onDone: done, doneLabel: 'Finish Game', restartLabel: session.online && !session.online.watch ? 'Rematch' : 'Restart',
    onStats: () => statsScreen(screens, session.match, { onBack: showFinal }),
    onHighlights: hl.length ? () => { app = 'replay'; startReplay(true, { items: hl, i: 0, onEnd: () => { app = 'over'; showFinal(); } }); } : null,
    onRestart: session.online?.watch ? null : session.online ? () => {
      // Online: ask for a rematch over the same connection; it starts when both have asked.
      if (!onlineFlow.link || onlineFlow.link.bye) { notice(`${session.online.other} has left.`); return; }
      onlineFlow.requestRematch();
      screens.frame('mono-screen rx-screen', el('h1', { text: 'Rematch' }), el('div.rx-status', { text: `Asked ${session.online.other} for a rematch. Waiting for them…` }),
        el('div.mm2-bar', { html: '<span><b class="btn B">B</b> BACK</span>' }));
      screens.nav.set([], { onBack: showFinal });
    } : !g && !tg && lastStart && !session.drill ? () => { const [p, o] = lastStart; leaveGame(); startGame(p, o); } : null,
  });
  if (!harder) suggestDifficulty(); // not both: it could offer to stay down after a blowout
}

/** Once, after the first finished Dynamic game: offer the fixed level it settled near. */
function suggestDifficulty() {
  if (prefs.dynAsked || session.skippedPlays || session.settings.difficulty !== 'dynamic' || session.humanTeam === null) return;
  prefs.dynAsked = true; savePrefs(prefs);
  const key = suggestedDifficulty(prefs.dynLevel), name = DIFFICULTY[key].label;
  const fr = session.franchiseGame && league.franchise, tn = session.tournamentGame && tournamentUI.t;
  confirmBox(`We think ${name} fits you. Dynamic keeps adjusting as you play. You can change this any time in Settings.`,
    { title: 'Your level', yes: `Play ${name}`, no: 'Stay on Dynamic' }).then((yes) => {
    if (!yes) return;
    prefs.difficulty = key; savePrefs(prefs);
    if (fr) fr.settings.difficulty = key;
    if (tn) tn.difficulty = key;
  });
}

/** Back to the menus from a game (no main menu: the caller shows the next screen). */
/** Put back the depth charts the game started with (in-game changes only last for that game). */
function restoreDepth() {
  if (!session?.depthSnapshot) return;
  session.teams.forEach((t, i) => { t.depth = session.depthSnapshot[i]; });
  session.depthSnapshot = null;
  resetBench();
}

/** A one-off game against the CPU: the kind a win streak counts. */
const quickGame = () => !!session && !session.franchiseGame && !session.tournamentGame && !session.online && !session.practice && !session.scenario && !session.drill && !session.twoPlayer && session.humanTeam !== null && !!lastStart;
/** Walking out on a game you are losing ends the streak, the same as losing it. */
// shortcut: closing the tab still keeps the streak (the game can be resumed); count it at the next start if that gets abused.
function forfeit() {
  if (!quickGame() || session.streakCounted) return;
  const me = session.humanTeam, sc = session.match.score;
  if (sc[me] < sc[1 - me]) { prefs.streak = 0; savePrefs(prefs); }
}

function leaveGame() {
  if (session?.online) { if (!keepLink) onlineFlow.close(); hud.onlineTeam = null; netNote(false); }
  restoreDepth();
  firstHelp = 0; hud.quickstart(false); hud.job(null); // or the career line stays over the main menu
  app = 'menu';
  session = null;
  lastSim = null;
  hud.hideAll();
  hideCalls();
}

let pausedBy = null; // two players: whose pad opened the menu
function pause() {
  app = 'paused';
  const mine = session?.twoPlayer && pausedBy !== null ? pausedBy : session?.humanTeam;
  // P6: copy the frozen 3D picture behind the pause tiles (a frame or two later, once it has been drawn)
  setTimeout(() => requestAnimationFrame(() => {
    const src = document.querySelector('#game canvas'), c = document.createElement('canvas');
    if (app !== 'paused' || !src) return;
    c.width = 320; c.height = 180;
    c.getContext('2d').drawImage(src, 0, 0, 320, 180);
    screens.root.style.setProperty('--snap', `url(${c.toDataURL('image/jpeg', 0.7)})`);
  }), 300);
  helpFromKey = false;
  screens.pause({
    // Back into a live play: it holds still for a second, so the rush isn't on you before your thumbs are (tester, Dec 27).
    onResume: () => { screens.clear(); app = 'game'; if (session?.sim?.state === 'live' && !session.online) turnFreeze = { sim: session.sim, t: 1 }; },
    // Timeouts can be called between plays (play call or at the line before the snap), not in practice.
    onTimeout: session && mine !== null && !session.practice && session.match.phase !== 'kickoff' && (session.lock === null || session.calls(session.offTeam) || session.calls(session.defTeam)) && session.match.timeouts[mine] > 0 && !session.match.toBreak?.[mine]
      && (session.state === 'playcall' || (session.state === 'presnap' && session.sim?.state === 'presnap'))
      ? () => { session.callTimeout(mine); for (const e of session.events.splice(0)) onSessionEvent(e); screens.clear(); app = 'game'; } : null,
    timeoutsLeft: session?.match.timeouts[mine] ?? 0,
    onSkip: canSkip(session) && !session.skip && betweenPlays(session) ? () => choose('The CPU plays both teams up to the point you pick.', skipOptions(session), { title: 'Fast Forward', column: true })
      .then((kind) => { if (!kind) return; screens.clear(); app = 'game'; beginSkip(kind); }) : null,
    skipNote: !canSkip(session) ? 'not in this mode' : betweenPlays(session) ? '' : 'between plays',
    onHistory: session?.match.playLog?.length ? () => screens.playHistory(session.match, pause) : null,
    onStats: session ? () => statsScreen(screens, session.match, { onBack: () => { screens.extraButtons = null; pause(); } }) : null,
    onDepth: session && session.humanTeam !== null && session.lock == null ? () => (TOUCH // a phone goes straight to the chart
      ? depthChartScreen(screens, session.teams[session.humanTeam], { energy: (id) => energyOf(session.energy, session.humanTeam, id), onDone: pause, inGame: true, status: gameStatus(session, session.humanTeam) })
      : coachingScreen(screens, { session, team: session.humanTeam,
      energy: (id) => energyOf(session.energy, session.humanTeam, id), onDone: pause })) : null,
    onControls: () => screens.controls({ onBack: pause }),
    playWith: prefs.controls === 'mouse' ? 'pad' : 'mouse', // fixed now: the pad press that picks the row switches by itself first
    onPlayWith: (v) => { prefs.controls = v; savePrefs(prefs); useControls(); pause(); },
    onReplay: session?.lastReplay ? () => { screens.clear(); app = 'game'; startReplay(); } : null,
    // A close call against you is waiting for your decision: challenge it from here too.
    onChallenge: session?.state === 'review' && session.review?.phase === 'call' && session.isHuman(session.review.hurt)
      ? () => { session.challenge(); for (const e of session.events.splice(0)) onSessionEvent(e); screens.clear(); app = 'game'; } : null,
    onSettings: () => screens.settings(prefs, { onSave: (np) => { Object.assign(prefs, np); savePrefs(prefs); useControls(); applyCamera(); if (!session.online) session.settings.pressure = np.pressure !== false; pause(); } }),
    onFeedback: () => (navigator.onLine === false ? notice('No internet right now. Send it when you are back online.', { title: 'Offline' }) : feedbackFlow(gameContext())),
    // Controller Select: switch sides or watch (Quick Play only: franchise, career and 2-player games keep their sides).
    onController: session && !session.franchiseGame && !session.tournamentGame && session.lock === null && !session.twoPlayer && !session.practice && !session.scenario
      ? () => controllerSelect() : null,
    onRestart: lastStart && session && !session.drill ? sure(session.scenario ? 'Start this scenario again?' : 'Restart this game from the opening kickoff? This game\'s score and stats are lost.', 'Restart',
      () => { const [lp, lo] = lastStart; forfeit(); leaveGame(); startGame(lp, { ...lo, noIntro: true }); }) : null,
    // Quitting a franchise game goes back to the hub (the game isn't recorded: play or sim it again).
    onQuit: sure(session?.practice ? 'Quit practice?' : session?.franchiseGame ? 'Quit this game? It won\'t count: you can play or sim it again from the hub.'
      : session?.resumeStart && keptGame() ? 'Quit this game? Resume on the main menu brings it back at the last play call.' : 'Quit this game? The score and stats are lost.', 'Quit',
      session?.franchiseGame ? () => { localStorage.removeItem(RESUME_KEY); leaveGame(); franchiseUI.hub(); } : session?.tournamentGame ? () => { leaveGame(); tournamentUI.open(); } : () => { forfeit(); toMenu(); }),
    game: session ? pauseInfo(session) : null,
  });
}

// Leaving the app or the tab pauses: coming back to a live play meant a sack before your thumbs were there (tester, Dec 27).
document.addEventListener('visibilitychange', () => { if (document.hidden && app === 'game' && session && !session.online && !session.watching && !modalOpen()) pause(); });

/** The stadium video boards: the live score, or a flash after a score or a takeaway. */
let boardFlash = null;
// Touchdown sequence (the user's reference clips): ribbon / video board flash -> the scorer close-up -> a cut-away to the fans
// going wild under the video board (renderer.crowdShot) -> the play call. `tdCut` counts down to the cut-away.
let tdCut = null;
// Break cuts (E6): the two-minute warning and the end of Q1 / Q3 cut to a slow crane over the bowl; `breakCut` waits a beat for the play to finish.
let breakCut = null, breakN = 0;
// Sideline scenes (`sceneCut`: presentation.js momentScene) when the play that just ended calls for one; the aerials are shown once per half (`aerialKey`).
let sceneCut = null, sceneN = 0, quiet = 0, ledger = sceneLedger(), aerialKey = null, thirdFor = null, bigPlays = null;
/** Scorebug-strip graphics (drive summary, third-down record, second big play, two-minute warning): never in fast / watched / practice / sped-up games. */
const gfxOk = () => !!session && !session.fast && !session.watching && !session.practice && speed <= 1.5 && app === 'game';
// End of game (E11): a ~3 s high orbit of the lit stadium before the final screen; `finalCut` = { t, excite }.
let finalCut = null;
// Pyro only after dark, at a home stadium, in a game someone is watching at normal speed.
const pyroOk = () => renderer.cond?.time && renderer.cond.time !== 'day' && !session?.settings?.neutral && !session?.fast && !session?.practice && speed <= 1.5;
const FINAL_CUT = 4.5, POTG_CUT = 4.6; // both with the flight there
/** Cinematic cuts only in a game with a human at normal speed (never fast / sped-up / practice / watched / online). */
function cutsOk() {
  return !!session && session.settings.style !== 'arcade' && !session.fast && !session.watching && !session.practice && speed <= 1.5 && app === 'game'
    && (session.humanTeams?.length || session.humanTeam !== null);
}
let camSettle = 9; // seconds since the last camera cut-away ended (snap hold)
let timeoutAt = -9; // coordinator in the huddle (renderer.coachShot, hud.coordCard); the play of the last timeout shot
let sideCatch = null; // the play whose pass went to the sideline (camera.js `tight`)
let walkCut = null; // AP8 cut-away
let sceneFor = null, fumbled = null; // momentScene's inputs
let waterCut = null; // a break: the huddle and the water, after the coach
/** Crunch time (a half running out, or a one-score fourth quarter): with the clock still going, nothing cuts in. */
const crunch = (m) => (m.quarter === 2 && m.clock < 120) || (m.quarter >= 4 && m.clock < 300 && Math.abs(m.score[0] - m.score[1]) <= 8);
let towelT = 0, towelScore = null, towelScoreAway = null; // rally towels (stadium.setTowels)
function boardFrame(m, dt) {
  if (boardFlash && (boardFlash.t -= dt) <= 0) boardFlash = null;
  const ord = (q) => (q > 4 ? 'OT' : ['1ST', '2ND', '3RD', '4TH'][q - 1]);
  renderer.stadium.setBoardGame(m.teams[0], m.teams[1], { score: m.score, q: m.over ? 'FINAL' : ord(m.quarter), clock: m.over ? '' : clockText(m.clock),
    down: m.phase === 'scrimmage' && !m.over ? downText(m).toUpperCase() : '', flash: boardFlash,
    last: m.lastPlayPath || null, third: m.phase === 'scrimmage' && !m.over && m.down >= 3, possession: m.possession });
}
function flashBoard(text, team) { boardFlash = { text, color: session?.teams[team]?.colors.primary || '#c8102e', t: /TOUCHDOWN/.test(text) ? 6 : 4 }; }

/** Pause → Controller Select: move your controller to a side (or the middle to watch); applies at the line. */
function controllerSelect() {
  const s = session;
  const SIDES = ['away', 'cpu', 'home'];
  let side = s.humanTeams.length ? (s.humanTeams[0] === 0 ? 'home' : 'away') : 'cpu';
  const row = el('div.ts-pads');
  const draw = () => {
    row.innerHTML = '';
    const col = (n) => el(`div.ts-padcol${n === 1 ? '.mid' : ''}`, {}, ...(n === SIDES.indexOf(side) ? [el('div.ts-pad', { html: `${ICONS.pad}<small>P1</small>` })] : []));
    row.append(col(0), col(1), col(2), el('div.ts-padnote', { text: side === 'cpu' ? 'Watch: CPU vs CPU' : `Play ${s.teams[side === 'home' ? 0 : 1].name}` }));
  };
  row.spin = (d) => { side = SIDES[(SIDES.indexOf(side) + d + 3) % 3]; draw(); };
  row.activate = () => { s.setHumans(side === 'cpu' ? [] : [side === 'home' ? 0 : 1]); for (const e of s.events.splice(0)) onSessionEvent(e); pause(); };
  draw();
  const [h, a] = s.teams;
  screens.frame('mono-screen ts-screen', el('h1', { text: 'Controller Select' }),
    el('div.ts-row.small', {}, el('div.ts-team', {}, el('div.ts-side', { text: 'AWAY' }), el('div.ts-logo', {}, logoCanvas(a.logo, 140)), el('div.ts-card', {}, el('div.ts-name', {}, el('small', { text: a.city.toUpperCase() }), el('b', { text: a.name.toUpperCase() })))),
      el('div.ts-at', { text: '@' }),
      el('div.ts-team', {}, el('div.ts-side', { text: 'HOME' }), el('div.ts-logo', {}, logoCanvas(h.logo, 140)), el('div.ts-card', {}, el('div.ts-name', {}, el('small', { text: h.city.toUpperCase() }), el('b', { text: h.name.toUpperCase() }))))),
    row, el('div.setup-help', { html: '◀︎▶︎ Move your controller &nbsp; <b class="btn A">A</b> Confirm &nbsp; <b class="btn B">B</b> Back' }));
  screens.nav.set([row], { onBack: pause });
}

/** The broadcast look for this game's time slot (null = the regular afternoon look). Our own names and colors. */
function broadcastPackage(gameDay, cond, practice, championship) {
  if (practice) return null;
  if (championship) return { id: 'title', label: 'CHAMPIONSHIP', color: '#e8c15a' };
  const PK = { TNF: ['thu', 'THURSDAY NIGHT', '#8f6bff'], SNF: ['sun', 'SUNDAY NIGHT', '#3d8bff'], MNF: ['mon', 'MONDAY NIGHT', '#ff8a2f'],
    Thanksgiving: ['holiday', 'THANKSGIVING', '#e0782a'], Christmas: ['holiday', 'HOLIDAY GAME', '#e2393b'], Opener: ['open', 'SEASON OPENER', '#3ddc84'], Saturday: ['sun', 'SATURDAY SHOWDOWN', '#2fb36a'],
    International: ['intl', 'INTERNATIONAL SERIES', '#2fc4c4'], London: ['intl', 'INTERNATIONAL SERIES', '#2fc4c4'] };
  const p = PK[gameDay?.slot];
  // The slot's three-letter mark on the scorebug (our own: <day> Night Gridiron).
  const MARK = { TNF: 'TNG', SNF: 'SNG', MNF: 'MNG', Opener: 'KO', International: 'INT', London: 'INT' };
  if (p) return { id: p[0], label: p[1], color: p[2], mark: MARK[gameDay.slot] };
  if (gameDay?.prime || cond?.time === 'night') return { id: 'night', label: 'PRIME TIME', color: '#ffd34d' };
  return null;
}

function pauseInfo(s) {
  const m = s.match, [home, away] = m.teams;
  const ord = (q) => q > 4 ? 'OT' : ['1st', '2nd', '3rd', '4th'][q - 1];
  const down = m.phase === 'scrimmage' ? `${downText(m)} · ${m.teams[m.possession].abbr} ball on the ${yardLineText(m)}` : m.phase === 'try' ? 'Extra point try' : 'Kickoff';
  const mine = s.humanTeam !== null ? m.teams[s.humanTeam] : home;
  const lesson = !!s.drill?.id.startsWith('t_');
  // Each side's quarterback in this game and his line so far (the pause screen's matchup): whoever has thrown the
  // most, else the first healthy QB on the depth chart (a starter hurt before the game isn't the one playing).
  const qbs = [0, 1].map((t) => {
    const out = new Set([...(s.settings.unavailable?.[t] || []), ...s.injuries.filter((i) => i.team === t && i.status !== 'returned').map((i) => i.rid)]);
    const thrown = Object.values(m.stats.players).filter((x) => x.team === t && x.passAtt > 0).sort((x, y) => y.passAtt - x.passAtt)[0];
    const id = thrown ? thrown.rid : (s.teams[t].depth.QB || []).find((q) => !out.has(q));
    const p = s.teams[t].roster.find((q) => q.id === id);
    if (!p) return null;
    const st = m.stats.players[`${t}:${p.id}`] || {};
    const comp = st.passAtt ? ((100 * st.passCmp) / st.passAtt).toFixed(1) : '0.0';
    return { id: p.id, skin: p.skin, skinColor: p.skinColor, first: p.first, last: p.last, number: p.number, face: p.face, comp, yds: Math.round(st.passYds || 0), td: st.passTD || 0, int: st.int || 0,
      att: st.passAtt || 0, cmp: st.passCmp || 0, rating: passerRating({ passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, int: 0, ...st }).toFixed(1) };
  });
  const mode = s.franchiseGame ? (s.lock === null ? 'Franchise' : 'Career') : s.tournamentGame ? 'Tournament' : s.scenario ? (s.scenario.id.startsWith('daily-') ? 'Daily' : 'Scenario') : s.drill ? 'Skills Drill' : 'Play Now';
  return { home, away, score: m.score, quarter: ord(m.quarter), clock: clockText(m.clock), down, practice: !!s.practice, lesson, accent: mine.colors.primary, qbs, mode };
}

input.onConnect = (id) => {
  setPad(padName = id);
  hud.ticker('Controller connected');
  if (app === 'title') toMenu();
};
// A finger lifting gets past the title by itself: iOS does not always turn a tap on plain text into a click (the owner's home
// screen app stuck here, Dec 26). preventDefault: no second click onto the menu that appears.
window.addEventListener('touchend', (e) => { if (app === 'title' && !e.target.closest?.('#turn')) { e.preventDefault(); toMenu(); } }, { passive: false });
// A tap or click gets past the title too, and the B (Back) hint can be clicked: a phone has no keys.
window.addEventListener('click', (e) => {
  if (e.target.closest?.('#turn')) return;
  if (app === 'title') return toMenu();
  const back = e.target.closest?.('#screen .btn.B') || e.target.closest?.('#screen span')?.querySelector(':scope > .btn.B');
  if (back && !modalOpen() && !input.touch) screens.nav.onBack?.(); // on touch the letter is already a B press (touch.js)
});
// UPDATE 6.0: big, hard-to-undo actions ask first (in-game box, starts on No). `sure(text, yes, fn)` = a handler that confirms, then runs fn.
const sure = (text, yes, fn) => async () => { if (await confirmBox(text, { yes, title: yes, danger: true })) fn(); };
let helpFromKey = false;
function useKeys() {
  if (TOUCH || prefs.controls !== 'pad') return;
  prefs.controls = 'mouse'; savePrefs(prefs); useControls();
  if (app === 'paused') pause(); // its "Switch to ..." row is stale
}
window.addEventListener('mousedown', useKeys);
window.addEventListener('keydown', (e) => {
  // Any key: the player is on the keyboard now, so hints show keys (the owner, Dec 27). K is only the switch (Dec 25), not also an A.
  if (!e.repeat && prefs.controls === 'pad' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)) {
    if (e.code === 'KeyK') { input.keyboard.tapped.delete(e.code); input.keyboard.keys.delete(e.code); }
    useKeys();
  }
  if (app === 'title' && !e.repeat && !['ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight', 'AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'Backquote'].includes(e.code)) { // press any button
    input.keyboard.tapped.delete(e.code); input.keyboard.keys.delete(e.code); toMenu(); return; }
  // H = help: pause the game and open the controls screen inside the pause menu (B goes back to the pause menu); H again
  // while it's up goes straight back to the game. (The old in-game help panel is gone: the user found it messy.)
  if (e.code === 'KeyH' && !e.repeat) {
    if (app === 'game' && session) { pause(); screens.controls({ onBack: pause }); helpFromKey = true; }
    else if (app === 'paused' && helpFromKey) { helpFromKey = false; screens.clear(); app = 'game'; }
  }
  if (e.code === 'Backquote') hud.fpsShow = !hud.fpsShow;
});

// Debug hooks for automated testing.
const hooks = { screens, playcall, get onlineFlow() { return onlineFlow; }, onlineUI, onlineLeagues, online: onlineApi, get session() { return session; }, get toss() { return toss; }, get speed() { return speed; }, set speed(v) { speed = v; }, // speed: dev slow-motion checks
 get app() { return app; }, get replay() { return replay; }, sfx: SFX, input, hud, startGame, startReplay, teams, prefs, toMenu, league, franchiseUI, input2, showDrills, showScenarios, dialog: { ask, confirmBox, notice, modalOpen } };

// URL shortcuts: ?auto&speed=6 (CPU vs CPU), ?play (skip menus), ?home=..&away=..
const teamArg = (v) => (/^\d+$/.test(v) ? +v : teams.findIndex((t) => t.abbr.toUpperCase() === v.toUpperCase()));
if (params.has('home')) prefs.home = teamArg(params.get('home'));
if (params.has('away')) prefs.away = teamArg(params.get('away'));
document.getElementById('boot')?.remove(); // P3: the loading screen from index.html
if (params.has('auto')) startGame({ ...prefs, side: 'cpu', quarterMinutes: +(params.get('q') || prefs.quarterMinutes) }, { speed: Math.max(1, +(params.get('speed') || 1)), seed: +(params.get('seed') || 1) });
else if (phoneClosed() && (params.has('daily') || params.has('join'))) { history.replaceState(null, '', location.pathname); toMenu(); computerOnly(params.has('daily') ? 'Daily' : 'Play by Link'); }
else if (params.has('daily')) startDaily();
else if (params.has('join')) {
  const code = params.get('join');
  history.replaceState(null, '', location.pathname); // a reload goes to the menus, not back into a used room
  if (!prefs.controls) { prefs.controls = TOUCH || input.padA ? 'pad' : 'mouse'; savePrefs(prefs); useControls(); }
  onlineUp.then((b) => (b ? onlineFlow.linkJoin(code) : toMenu()));
}
else if (params.has('play')) startGame({ ...prefs, side: params.get('side') || 'home' }, { seed: +(params.get('seed') || Date.now() % 1e9) });
else if (sessionStorage.getItem('g27.pictureLost')?.endsWith(' resume')) { // reloadForPicture
  sessionStorage.setItem('g27.pictureLost', String(Date.now()));
  const again = JSON.parse(sessionStorage.getItem('g27.pictureStart'));
  if (again) startGame(again[0], { ...again[1], noIntro: true }); else if (keptGame()) resumeGame(); else screens.title(padName, LEAGUE.logo);
}
else screens.title(padName, LEAGUE.logo);

/** Make it obvious who ended up with a pass: a call-out with the player and a ring flash in his team's color. */
/** Short scorebug notes for adjustments at the line (2-player: no specifics, the other player is watching). */
function bugNote(e) {
  const m = session.match, off = m.possession, def = 1 - off;
  if (e.type === 'iced') return hud.note('ICING THE KICKER', e.team);
  if (e.type === 'quick') return hud.note({ nohuddle: 'NO HUDDLE', spike: 'SPIKE', timeout: 'TIMEOUT' }[e.kind], e.team, 2.2); // called while the play was dead
  if (e.type === 'hardCount') return e.result === 'none' ? hud.note('HARD COUNT', off, 1.8) : null;
  if (e.type === 'motion') return hud.note('MOTION', off, 2);
  if (e.type === 'playerLock') return hud.note(e.on ? 'PLAYER LOCK ON' : 'PLAYER LOCK OFF', off, 2);
  const team = e.type === 'hotRoute' || e.side === 'offense' ? off : def;
  if (session.twoPlayer) return hud.note(team === off ? 'OFFENSE ADJUSTS' : 'DEFENSE ADJUSTS', team);
  if (/^Too loud/.test(e.label)) return hud.note('TOO LOUD: HE DID NOT HEAR', team);
  if (e.type === 'hotRoute' || e.play === 'Hot route') return hud.note('HOT ROUTE', team);
  if (/^Reset/.test(e.label)) return null;
  if (e.play === 'Protection') return hud.note(({ 'Slide left': 'SLIDE LEFT', 'Slide right': 'SLIDE RIGHT', 'Max protect': 'MAX PROTECT', 'Everyone out': 'EVERYONE OUT' })[e.label] || 'PROTECTION', team);
  if (e.play === 'Front') return hud.note(/^Pinch/.test(e.label) ? 'LINE PINCHED' : /^Spread/.test(e.label) ? 'LINE SPREAD' : /^Show blitz/.test(e.label) ? 'SHOWING BLITZ' : /^Crowd/.test(e.label) ? 'CROWDING THE LINE' : /^Simulated/.test(e.label) ? 'SIM PRESSURE' : 'FRONT CHANGE', team);
  if (e.play === 'Coverage' || e.play === 'Return') return hud.note(e.side === 'defense' ? 'DEFENSE ADJUSTS' : 'ADJUSTMENT', team);
  if (e.label === 'Flip play') return hud.note(team !== off ? 'DEFENSE FLIPPED' : e.defFlip ? 'FLIPPED · COVERAGE FOLLOWS' : 'OFFENSE FLIPPED', team);
  const bet = /^(Blitz|Tight|Deep):/.exec(e.label || '')?.[1];
  return hud.note(bet ? `YOUR GUESS: ${bet.toUpperCase()}` : team === off ? 'AUDIBLE' : 'DEFENSE AUDIBLE', team, bet ? 4 : undefined);
}

/** R1-R4: a flag shows on the field: the pass interference tug, the holder's wrap, the late shove on the passer, the
 *  illegal contact / push-off two-hand shove, the false start's flinch, the offsides jumper's lunge (render only; the other man gets yanked / shoved back). */
function flagGestures(e) {
  const sim = session?.sim, p = e.live && sim?.players[e.player];
  if (!p || session.fast) return;
  const G = (id, kind, tgt = -1) => renderer.players.gesture(id, kind, sim, 0, 1.6, 0, tgt);
  const near = (r) => { let b = null, bd = r; for (const q of sim.players) if (q.team !== p.team && q.state === 'active') { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; b = q; } } return b; };
  const eg = p.engagement, t = e.foulType;
  let o = null;
  if (t === 'false_start') return G(p.id, 'flinch');
  if (t === 'offsides_live' || t === 'offsides') return G(p.id, 'lunge');
  if (t === 'opi' || t === 'illegal_contact') { o = t === 'opi' ? near(2.2) : sim.players[p.task?.target]; if (o) { G(p.id, 'shove', o.id); G(o.id, 'jolt'); } return; }
  if (t === 'dpi') o = sim.players[sim.ball.intended]?.team !== p.team ? sim.players[sim.ball.intended] : near(3);
  else if (t === 'holding_off' || t === 'holding_def') o = eg ? (eg.b === p ? eg.d : eg.b) : near(2.5);
  else if (t === 'roughing') o = near(4);
  else if (t === 'facemask_def' || t === 'facemask_off') o = near(2.2);
  if (!o || o.team === p.team) return;
  G(p.id, t === 'roughing' ? 'shove' : t === 'dpi' ? 'grab' : t.startsWith('facemask') ? 'mask' : 'wrap', o.id);
  if (t !== 'holding_off' && t !== 'holding_def') G(o.id, 'jolt');
}

// The reference: while a ball carrier runs, the middle of the scorebug shows his game line so far (2.5 s).
function carrierStat(e) {
  if (!gfxOk() || hud.pkg || session.twoPlayer || !session.sim || session.sim.isKick) return;
  const sim = session.sim, p = sim.players[e.type === 'handoff' ? e.to : e.player];
  if (!p || p.team !== sim.offIdx || p.slot === 'QB' || session.humanTeam !== p.team) return;
  const s = session.match.stats.players[`${p.team}:${p.rid}`];
  const run = e.type === 'handoff';
  if (!(run ? s?.rushAtt : s?.rec)) return; // nothing yet: "0 REC" over a catch read as if it didn't count
  const yds = Math.round(run ? s?.rushYds || 0 : s?.recYds || 0);
  hud.bugTake = { text: `${run ? `${s.rushAtt} CAR` : `${s.rec + 1} REC`} · ${yds} ${run ? 'RUSHING' : 'REC'} YDS`, team: p.team, until: performance.now() + 2500 };
  hud._bugKey = null;
}

/** On defense the scorebug says when the play was yours, good or bad (testers: your tackle looked like anyone's). */
function yourPlay(e) {
  const sim = session.sim, me = !session.twoPlayer && !session.coach && !session.watching && myMan();
  if (!me || me.team === sim.offIdx) return;
  if (sim._auto === me.id) return; // the CPU is running him (a switch you haven't taken up): neither your tackle nor your miss
  const p = sim.players[e.player];
  const did = e.type === 'interception' && e.player === me.id ? 'YOUR INTERCEPTION' : e.type === 'deflection' && e.player === me.id ? 'YOU BROKE IT UP'
    : e.type === 'tackle' && e.tackler === me.id ? (p?.slot === 'QB' && (p.x - sim.losX) * sim.dir < 0 ? 'YOUR SACK' : 'YOUR TACKLE')
    : e.type === 'brokenTackle' && e.tackler === me.id ? 'YOU MISSED THE TACKLE'
    : e.type === 'catch' && me.task?.type === 'man' && me.task.target === e.player ? 'YOUR MAN CAUGHT IT' : null;
  if (did) hud.note(did, me.team, 3);
}

const MOVE_NAME = { juke: 'JUKE', spin: 'SPIN', stiffarm: 'STIFF ARM', truck: 'TRUCK', hurdle: 'HURDLE' };

/** Your runner ran through a man or shook him: a jolt, a buzz (phones that can) and the scorebug says so (it read as nothing from the play camera). */
function yourBreak(e) {
  const me = !session.coach && !session.watching && myMan();
  if (!me || e.player !== me.id || session.fast) return;
  hud.note('BROKE A TACKLE', me.team, 2);
  renderer.rig.shake = Math.max(renderer.rig.shake, 0.2);
  if (session.twoPlayer) return;
  input.rumble(0.6, 120);
  navigator.vibrate?.(60);
}

function passCallout(e) {
  const sim = session?.sim;
  if (!sim || sim.isKick) return;
  const p = sim.players[e.player];
  yourPlay(e);
  if (e.type === 'catch') carrierStat(e);
  // Your pass fell: the scorebug says why, so a knockdown doesn't read as a drop.
  if (e.type === 'incomplete' && sim.isHuman(sim.offIdx) && sim.ball.intended != null && (e.why === 'ground' || e.why === 'oob')) hud.note(MISS_TAG[sim.stats.missWhy || 'missed'], sim.offIdx, 3.5);
  // Body language so the result reads without text: the defender who broke it up waves it off, a receiver who dropped it
  // puts his hands to his helmet (render only).
  if (e.type === 'deflection' && p && p.team !== sim.possTeam && sim.ball.kind !== 'throwaway') renderer.players.gesture(e.player, 'nope', sim, 0.35, 1.3);
  else if (e.type === 'drop' && p) renderer.players.gesture(e.player, 'clap', sim, 0.75, 1.1); // AB8
  else if ((e.type === 'fingertips' || e.type === 'oobCatch') && p) renderer.players.gesture(e.player, 'hands', sim, 0.75, 1.1);
  // A pass on the turf: without this the receiver (and on a clean miss his man) stood like statues while the camera held on them.
  else if (e.type === 'incomplete' && e.why === 'ground') {
    const r = sim.players[sim.ball.intended];
    if (r && !renderer.players.gestures?.has(r.id)) renderer.players.gesture(r.id, 'hands', sim, 0.4, 1.4); // a drop already claps
    if (r && !sim.ball.tipped) { // a broken-up pass is waved off by the man who broke it up
      let d = null, dd = 6;
      for (const q of sim.players) { const m = q.team !== r.team && q.state === 'active' ? Math.hypot(q.x - r.x, q.z - r.z) : 9; if (m < dd) { dd = m; d = q; } }
      if (d) renderer.players.gesture(d.id, 'nope', sim, 0.6, 1.3);
    }
  }
  // B9: a contested catch: the nearest defender's hand hooks the receiver's arm, the receiver is jostled (render only).
  if (e.type === 'catch' && e.contested && p) {
    let d = null, dd = 2.2;
    for (const q of sim.players) if (q.team !== p.team && q.state === 'active' && Math.hypot(q.x - p.x, q.z - p.z) < dd) { d = q; dd = Math.hypot(q.x - p.x, q.z - p.z); }
    if (d) { renderer.players.gesture(d.id, 'grab', sim, 0, 0.7, 0, p.id); renderer.players.gesture(p.id, 'jolt', sim, 0, 0.7); }
  }
  // B10: a catch past the line to gain: the receiver points upfield with his free arm (the one without the ball).
  if (e.type === 'catch' && p && sim.firstDownX != null && p.team === sim.offIdx && (p.x - sim.firstDownX) * sim.dir >= 0)
    renderer.players.gesture(p.id, 'point', sim, 0.55, 0.9, sim.dir > 0 ? 0 : Math.PI); // same world-angle convention as L11 below
  // L11: after a pick / a fumble the defense recovers, the new offense's nearby men point the new way (render only).
  if ((e.type === 'interception' || (e.type === 'recovery' && sim.stats.fumbleBy != null && sim.players[sim.stats.fumbleBy]?.team !== p?.team)) && p) {
    const ang = sim.teamDir(p.team) > 0 ? 0 : Math.PI;
    for (const q of sim.players) if (q !== p && q.team === p.team && q.state === 'active' && Math.hypot(q.x - p.x, q.z - p.z) < 14 && q.id !== sim.ball.carrier) renderer.players.gesture(q.id, 'point', sim, 0.25 + (q.id % 4) * 0.08, 1.3, ang);
    for (const q of sim.players) if (q.team !== p.team && /^(LT|LG|C|RG|RT)$/.test(q.slot) && q.state === 'active' && Math.hypot(q.x - p.x, q.z - p.z) > 8) renderer.players.gesture(q.id, 'dismay', sim, 0.6 + (q.id % 4) * 0.1, 1.2); // NI6: linemen far from it can only watch
  }
  if (e.type === 'tackle' && p && p.team === sim.offIdx && (p.x - sim.losX) * sim.dir < 2) // KF3: a stuffed run: the defensive linemen nearby point at the runner
    for (const q of sim.players) if (q.team !== p.team && (q.pos === 'DE' || q.pos === 'DT') && q.state === 'active' && Math.hypot(q.x - p.x, q.z - p.z) < 5) renderer.players.gesture(q.id, 'point', sim, 0.5 + (q.id % 3) * 0.1, 1.1, Math.atan2(p.z - q.z, p.x - q.x));
  const tk = e.type === 'tackle' && p && sim.players[e.tackler];
  if (tk && (tk.pos === 'FS' || tk.pos === 'SS') && (p.x - sim.losX) * sim.dir > 15) renderer.players.gesture(tk.id, 'point', sim, 0.9, 1.2, sim.dir > 0 ? Math.PI : 0); // KF9: the safety who saved the touchdown points the other way
  if (e.type === 'tackle' && p && p.team === sim.offIdx && (p.x - sim.losX) * sim.dir > 15 && 50 - p.x * sim.dir < 2.5) renderer.players.gesture(p.id, 'point', sim, 1.0, 1.2, sim.dir > 0 ? 0 : Math.PI); // MF9: stopped at the 1 after a long run, he points at the end zone
  if (e.type === 'tackle' && p && p.team === sim.offIdx && sim.down >= 3 && GOAL_X - p.x * sim.dir < 2 && (sim.firstDownX == null || (sim.firstDownX - p.x) * sim.dir > 0)) // NI4: a goal-line stand
    for (const q of sim.players) if (q.team !== p.team && q.state === 'active' && Math.hypot(q.x - p.x, q.z - p.z) < 6) renderer.players.gesture(q.id, 'cheer', sim, 0.5 + (q.id % 5) * 0.08, 1.6);
  if (e.type === 'dropInt' && p) renderer.players.gesture(p.id, 'hands', sim, 0.45, 1.4); // MI2: a dropped pick
  if (e.type === 'safety') hud.note('SAFETY: 2 POINTS', 1 - sim.offIdx, 5);
  if (e.type === 'safety') for (const q of sim.players) if (q.team !== sim.offIdx && q.state === 'active' && Math.hypot(q.x - sim.ball.x, q.z - sim.ball.z) < 12) renderer.players.gesture(q.id, 'cheer', sim, 0.4 + (q.id % 5) * 0.07, 1.8); // LI6
  if (e.type === 'catch' && p && p.team === sim.offIdx && (p.x - sim.losX) * sim.dir > 20) { const qb = sim.players.find((q) => q.slot === 'QB' && q.team === sim.offIdx && q.state === 'active'); if (qb) renderer.players.gesture(qb.id, 'point', sim, 0.2, 1.2, Math.atan2(p.z - qb.z, p.x - qb.x)); } // MI9
  if (e.type === 'gangPush') renderer.players.gesture(e.by, 'shove', sim, 0, 0.5, 0, e.player); // KA9: the second man's late shove shows
  if (e.type === 'interception') { const qb = sim.players.find(q => q.slot === 'QB' && q.team === sim.offIdx && q.state === 'active'); if (qb) renderer.players.gesture(qb.id, 'hands', sim, 0.6, 1.4); } // KF4: the passer's hands go to his helmet
}

/** Sounds for game events (audio/audio.js). Team 0 is the home crowd; neutral sites and practice have none. */
function soundFor(e) {
  if (!session || session.fast || session.watching || speed > 2) return;
  const sim = session.sim, crowd = !session.practice && !session.settings.neutral;
  const home = (team) => team === 0;
  const cheer = (team, amt) => { if (!crowd) return; if (home(team)) SFX.crowdSwell(amt); else SFX.crowdGroan(amt * 0.8); };
  const teamOf = (id) => sim?.players?.[id]?.team;
  switch (e.type) {
    case 'snap': SFX.hut(0.9 + ((sim?.offIdx ?? 0) ? 0.08 : 0)); break;
    case 'throw': SFX.whoosh(e.kind === 'bullet' ? 1.2 : 0.8); break;
    case 'catch': SFX.catchSound(); cheer(teamOf(e.player), 0.25); break;
    case 'interception': SFX.catchSound(); cheer(teamOf(e.player), 0.9); if (crowd && home(teamOf(e.player))) bandCue('stop'); break;
    case 'incomplete': if (crowd && sim && e.why !== 'spike') (home(sim.offIdx) ? SFX.crowdGroan(0.25) : SFX.crowdSwell(0.2)); break;
    // Pass outcomes you can hear (like a broadcast): a breakup is a sharp smack, a drop / tip a soft touch and the ball
    // bouncing on the turf, each with the crowd going the right way for the home team.
    case 'deflection': SFX.swat(1); if (sim) cheer(1 - sim.offIdx, 0.35); break;
    case 'drop': SFX.catchSound(); SFX.ballBounce(2, 0.9); if (sim) cheer(1 - sim.offIdx, 0.3); break;
    case 'fingertips': SFX.ballBounce(2, 0.8); if (sim) cheer(1 - sim.offIdx, 0.25); break;
    case 'recovery': cheer(e.team, 0.7); if (crowd && home(e.team) && sim && e.team !== sim.offIdx) bandCue('stop'); break;
    case 'contact': SFX.hit(0.15 + 0.95 * e.force); break; // as loud as the pads really met (contact.js)
    case 'tackle': SFX.hit(0.3); if (sim?.result?.sack) { cheer(1 - sim.offIdx, 0.6); if (crowd && !home(sim.offIdx)) bandCue('stop'); } break;
    case 'leadHit': SFX.hit(0.55 + 0.4 * (e.power || 0)); break;
    case 'bigHit': SFX.hit(1.3); cheer(teamOf(e.tackler), 0.45); if (!boardFlash) flashBoard('BIG HIT', teamOf(e.tackler)); break; // OI9
    case 'brokenTackle': cheer(teamOf(e.player), 0.35); break;
    case 'ballKicked': case 'puntCheck': SFX.ballBounce(1, 0.7); break;
    case 'fgDoink': SFX.hit(0.5); SFX.ballBounce(2, 0.8); break;
    case 'fumble': SFX.ballBounce(3, 1); cheer(sim ? 1 - sim.offIdx : 1, 0.6); break;
    case 'kick': SFX.kick(e.kind === 'fg' ? 0.9 : 1); break;
    case 'kickBlocked': SFX.hit(0.8); if (sim) cheer(1 - sim.offIdx, 0.8); break;
    case 'whistle': SFX.whistle(1); break;
    case 'touchdown': if (crowd) { cheer(e.team, 1); if (home(e.team) && !bandCue('touchdown')) SFX.horn(); } break; // the horn stands in with the band off
    case 'flag': if (e.presnap) SFX.whistle(2, 0.22); break;
    case 'message':
      if (e.kind === 'timeout') SFX.whistle(1, 0.4);
      else if (e.kind === 'turnover' && /on downs/i.test(e.text || '')) cheer(session.match.possession, 0.8); // KI2: the stop on fourth down
      else if (e.kind === 'score' && crowd && /field goal/i.test(session.match.lastScore?.what || '')) {
        cheer(session.match.lastScore?.team ?? 0, 0.8);
        if (home(session.match.lastScore?.team ?? 0)) bandCue('score', false);
      }
      break;
    default:
  }
}

function onSessionEvent(e) {
  soundFor(e);
  if (e.type === 'playcall') keepGame();
  // Decided: franchise and tournament results only count at Finish Game (showFinal), so the FINAL is kept until then (a kept
  // last play call would replay it, and could turn a loss into a win).
  if (session?.resumeStart && session.match.over) { if (session.franchiseGame || session.tournamentGame) keepGame(); else localStorage.removeItem(RESUME_KEY); }
  const tsim = session?.sim;
  if (tsim && !session.fast && !session.watching && speed <= 1.5 && (session.humanTeams?.length || session.humanTeam !== null) && (!tsim.isKick || tsim.offPlay.type === 'fg') // a blocked FG run back too
      && (e.type === 'interception' || (e.type === 'recovery' && e.team !== tsim.offIdx))) {
    tsim.turnCam = true; tsim.camDir = -tsim.dir; // the camera and the stick follow the new ball carrier's way
    turnFreeze = { sim: tsim, t: TURN_FREEZE, wait: 0.4 }; // the owner (Dec 15): the catch / scoop plays out first, then the freeze (it used to stop before the ball was in his hands)
  }
  // JI5: a muffed punt holds the frame half a second on the loose ball (same games as the turnover freeze)
  if (tsim && e.type === 'muff' && !onlineFlow.link && !session.fast && !session.watching && speed <= 1.5 && (session.humanTeams?.length || session.humanTeam !== null))
    turnFreeze = { sim: tsim, t: 0.5 };
  // A12: the hardest hits get a short slow-motion beat (game time only: the sim itself never knows), same games as the freeze.
  if (tsim && e.type === 'bigHit' && !onlineFlow.link && !session.fast && !session.watching && speed <= 1.5 && (session.humanTeams?.length || session.humanTeam !== null) && !tsim.isKick)
    hitSlow = { sim: tsim, t: 0 };
  renderer.presentation.onEvent(e, session);
  if (e.type === 'fumble') fumbled = { sim: session.sim, p: session.sim?.players[e.player] };
  if (e.type === 'touchdown' && session && !session.fast) {
    renderer.lightShow();
    const sm = session.sim, p = sm?.players[sm.ball.carrier];
    if (p) renderer.presentation.scorer = { team: p.team, rid: p.rid, fresh: true };
  }
  { const ts = session?.sim, qb = ts && ts.passThrown && ts.ball?.thrower >= 0 ? ts.players[ts.ball.thrower] : null; // AD10: both arms up after his TD throw
    if (e.type === 'touchdown' && qb && qb.team === e.team && qb.slot === 'QB' && !session.fast) renderer.players.gesture(qb.id, 'cheer', ts, 0.5, 2.2); }
  // Your touchdown: the celebration wheel (RS: up Dance, left Flex, right Spike, down Team) for a couple of seconds.
  if (e.type === 'touchdown' && session && !session.fast && speed <= 1) {
    const sc = session.sim?.players[session.sim.ball.carrier];
    if (sc && session.isHuman(sc.team) && renderer.presentation.cel) { celWheel = { t: 0, team: sc.team }; if (input.touch) input.touch.celPick = null; hud.celWheel(true); }
  }
  if (prefs.autoReplay && !session?.practice && session?.humanTeam !== null && ['touchdown', 'interception', 'bigHit', 'onsideRecovered'].includes(e.type)) autoReplayPending = autoReplayPending === 'bigHit' || !autoReplayPending ? e.type : autoReplayPending;
  if (e.type === 'message') {
    hud.message(e, session);
    if ((e.kind === 'twoMinute' || e.kind === 'quarter') && cutsOk() && ledger.take([e.kind === 'twoMinute' ? 'coachTimeout' : 'crane'])) breakCut = { t: e.kind === 'twoMinute' ? 0.3 : 1.1, coach: e.kind === 'twoMinute' };
    if (e.kind === 'half' && /half/i.test(e.text)) renderer.players.tuckAll();
    if (e.kind === 'half' && /half/i.test(e.text) && session.humanTeam !== null && !session.practice && speed <= 1) {
      if (session.settings.noDelay) showHalftime(); // a first game: one halftime screen, no jog and no board before it
      else if (cutsOk() && !session.twoPlayer) { halfWalk = 3.4; renderer.presentation.walkT = 0; renderer.presentation.walkFrom = null; } // AF10: jog to the tunnels first
      else showHalftimeBoard();
    }
    // R12: overtime starts with its own coin toss (the E9 cut-scene; the match already decided who receives).
    if (e.kind === 'half' && /^Overtime!/.test(e.text) && cutsOk() && speed <= 1) {
      const recv = session.teams.findIndex((t) => e.text.includes(`${t.name} will receive`));
      tossInfo = { home: session.teams[0], away: session.teams[1], recs: session.records, sub: 'Overtime · both teams get the ball', title: 'OVERTIME · COIN TOSS',
        winner: recv < 0 ? undefined : recv, what: 'will receive', text: e.text };
      startToss();
    }
    if (e.kind === 'score' && /touchdown|pick six/i.test(session.match.lastScore?.what || '') && !session.fast && !session.practice && speed <= 1.5)
      tdCut = { t: 3.0, side: Math.sign(session.sim?.ball.x || 1) || 1 };
    // T4: home touchdowns after dark fire the flame cannons on the end-zone wall the score came at.
    if (e.kind === 'score' && session.match.lastScore?.team === 0 && /touchdown|pick six/i.test(session.match.lastScore?.what || '') && pyroOk())
      renderer.pyro.flames(Math.sign(session.sim?.ball.x || 1) || 1);
    if (e.kind === 'drive' && e.drive && gfxOk()) { // X2: the drive that just ended, over its team's end of the scorebug
      const d = e.drive;
      hud.stripNote(d.team, 'DRIVE', `${d.plays} PLAY${d.plays === 1 ? '' : 'S'}   ${d.yards} YDS   ${clockText(d.secs)}   ${String(d.result).toUpperCase()}`, 6.5);
    }
    if (e.kind === 'turnover' && gfxOk()) { // BF9: turnover margin over the team that has the ball now
      const mt = session.match, t = mt.possession, tv = mt.stats.team, d = tv[1 - t].turnovers - tv[t].turnovers;
      hud.stripNote(t, 'TURNOVER MARGIN', `${d > 0 ? '+' : ''}${d} TODAY`, 5);
    }
    if (e.kind === 'twoMinute' && session && !session.fast) { // X10: both teams' timeouts left
      const mt = session.match;
      for (const i of [1, 0]) hud.stripNote(i, 'TWO-MINUTE WARNING', `${mt.timeouts[i]} TIMEOUT${mt.timeouts[i] === 1 ? '' : 'S'} LEFT`, 6);
    }
    if (e.kind === 'score') { const w = session.match.lastScore?.what || ''; flashBoard(/touchdown|pick six/i.test(w) ? 'TOUCHDOWN!' : /field goal/i.test(w) ? 'FIELD GOAL' : /safety/i.test(w) ? 'SAFETY' : '', session.match.lastScore?.team ?? 0); if (!boardFlash.text) boardFlash = null; }
    else if (e.kind === 'drive' && e.drive && /Touchdown|Field goal/.test(e.drive.result) && !session?.fast && !session?.practice) hud.pendingDrive = { ...e.drive, match: session.match }; // shown at the next kickoff call of THIS game
    else if (e.kind === 'timeout') {
      flashBoard('TIMEOUT', e.team ?? 0);
      // The head coach who called it (not in sped-up / headless-like games).
      if (cutsOk() && e.team != null && !(Math.abs(session.plays - timeoutAt) < 3)) {
        timeoutAt = session.plays;
        if (ledger.take(['coachTimeout'])) renderer.coachShot(e.team, 2, 'hc', true);
        if (!renderer.presentation.rushed(session) && ledger.take(['waterBreak'])) waterCut = { t: 2.1, team: e.team };
      }
    }
    else if (e.kind === 'turnover') {
      flashBoard(/Intercept/.test(e.text) ? 'INTERCEPTION!' : /downs/.test(e.text) ? 'STOPPED!' : 'TAKEAWAY!', session.match.possession); }
  }
  else if (e.type === 'result') {
    hud.statCard(e.statLines, session.teams);
    // E7 / E8: a first down (same test as presentation.js): the yellow line pulses at its old spot, FIRST DOWN in the bug.
    { const r = e.result, mt = session.match;
      if (r && !r.close && !r.touchdown && !r.turnover && r.offTeam === mt.possession && mt.down === 1 && mt.phase === 'scrimmage' && !session.sim?.isKick && (r.yards || 0) > 0
          && !r.kickType && !r.penalty && !session.fast && !session.practice && !session.watching && app !== 'replay') {
        renderer.lines.pulse(session.sim?.down === 4);
        hud.note('FIRST DOWN', r.offTeam, 1.4);
        const sm = session.sim, cr = sm?.players[r.carrierId]; // KI8: a sneak that moves the sticks: the line throws its arms up
        if (cr?.task?.sneak) for (const q of sm.players) if (q.team === r.offTeam && /^(LT|LG|C|RG|RT)$/.test(q.slot) && q.state === 'active') renderer.players.gesture(q.id, 'cheer', sm, 0.4 + (q.id % 4) * 0.08, 1.4);
      } }
    // R8: a two-point try: the side that got it cheers, the other puts its hands on its helmets (render only).
    if (e.isTry && e.result && !e.result.kickType && session.sim && !session.fast && !(e.outcome && e.outcome.accepted)) {
      const sm = session.sim, good = e.result.touchdown === e.result.offTeam;
      for (const q of sm.players) if (q.state === 'active') renderer.players.gesture(q.id, (q.team === e.result.offTeam) === good ? 'cheer' : 'dismay', sm, 0.5 + (q.id % 5) * 0.06, 1.8);
    }
    // Big plays get a spotlight (gameplay 8 reference): the camera close on the player. (UPDATE 6.0: the photo lower third
    // that came with it is gone, the user's call; his line shows in the scorebug's stat strips like every play.)
    const r = e.result, sim = session.sim;
    if (r && !r.close && sim && !session.fast && !session.practice && !session.watching && speed <= 1.5 && !r.touchdown && !r.kickType && !r.penalty) {
      const idx = r.interception ? r.intBy : r.sack ? r.tackler : (r.yards || 0) >= 20 && !r.turnover ? r.carrierId : null;
      const p = idx != null ? sim.players[idx] : null;
      // ... and so does every first down, stop and big hit with a celebration coming (presentation.js `moment`), unless in a hurry.
      const pr = renderer.presentation, mo = pr.moment, who = idx ?? (pr.rushed(session) ? null : mo?.idx);
      const plain = idx == null; // no big play: only if there was no close-up in the last two plays
      if (who != null && session.settings.style !== 'arcade' && sim.players[who]) pr.spotlight(who, mo?.dir && plain ? 1.6 : CLIPS[mo?.style]?.team ? 4 : 2.6, !!mo?.dir); // a first down is short: it is over before the play menu
      // X4: a player's second big play of the game: his game line in the scorebug strip.
      if (p && gfxOk()) {
        if (bigPlays?.m !== session.match) bigPlays = { m: session.match, n: new Map() };
        const n = (bigPlays.n.get(p.rid) || 0) + 1; bigPlays.n.set(p.rid, n);
        const s = n === 2 && Object.values(session.match.stats.players).find((q) => q.rid === p.rid && q.team === p.team);
        const txt = !s ? '' : s.recYds > 0 && s.recYds >= s.rushYds ? `${s.rec} CATCHES   ${Math.round(s.recYds)} YDS` : s.rushYds > 0 ? `${s.rushAtt} CARRIES   ${Math.round(s.rushYds)} YDS`
          : s.sacks > 0 ? `${s.sacks} SACK${s.sacks === 1 ? '' : 'S'}` : s.defInt > 0 ? `${s.defInt} INT` : '';
        if (txt) hud.stripNote(p.team, `${p.first?.[0] || ''}. ${p.last || p.name || ''}`.toUpperCase(), txt, 6);
      }
    }
  } // (the play-by-play strip is gone: Pause → Play History lists every play)
  if (['audible', 'motion', 'hotRoute', 'hardCount', 'iced', 'playerLock', 'quick'].includes(e.type)) bugNote(e);
  if (e.type === 'whiff' && session?.sim && !session.fast) renderer.players.gesture(e.player, 'hands', session.sim, 1.1, 1.2); // OI6: the man who laid out and missed
  if (e.type === 'touchdown' && session?.sim?.kick && e.team !== session.sim.offIdx && !session.fast) { // OI7: a return touchdown: the cover team can only watch
    const sm = session.sim;
    for (const q of sm.players) if (q.team === sm.offIdx && q.state === 'active' && sm.players[sm.kick.kickerId] !== q) renderer.players.gesture(q.id, 'dismay', sm, 0.5 + (q.id % 5) * 0.1, 1.4);
  }
  if ((e.type === 'fieldGoal' || e.type === 'fgMiss') && session?.sim?.kick && !session.fast) { // M10: the kicker's reaction (render only)
    const sm = session.sim, kk = sm.players[sm.kick.kickerId];
    if (kk && kk.state === 'active') {
      const far = Math.abs(Math.abs(sm.losX ?? 0) - 50) + 17 >= 45;
      if (e.type === 'fgMiss') renderer.players.gesture(kk.id, 'hands', sm, 0.6, 1.4);
      else if (far) renderer.players.gesture(kk.id, 'fist', sm, 0.5, 1.6);
      const ho = far && e.type === 'fieldGoal' && sm.players.find((q) => q.team === kk.team && q.slot === 'H' && q.state === 'active'); // MI8: the holder points at him
      if (ho) renderer.players.gesture(ho.id, 'point', sm, 0.9, 1.3, Math.atan2(kk.z - ho.z, kk.x - ho.x));
    }
  }
  if (e.type === 'measure') hud.note('MEASUREMENT', session.match.possession, 4.6);
  if (e.type === 'defAuto') hud.note('DEFENSE OUT OF TIME', e.team, 2.4); // 2 players: the 15 s call clock ran out
  if (e.type === 'audible' && session?.twoPlayer) hud.ticker(`${e.side === 'defense' ? 'Defense' : 'Offense'}: adjustment at the line`); // no names: the other player is watching
  else if (e.type === 'audible') hud.ticker(['Coverage', 'Protection', 'Front'].includes(e.play) ? `${e.play}: ${e.label}` : e.play === 'Hot route' ? `Hot route: ${e.label}` : `Audible: ${e.play}`);
  else if (e.type === 'review' && e.phase === 'review') {
    hud.ticker(e.booth ? 'The booth is reviewing the play' : `${session.teams[e.by].abbr} challenges the ruling`);
    hud.note(e.booth ? 'UNDER REVIEW' : '⚑ CHALLENGE', e.booth ? session.match.possession : e.by, 6); // X9: on the scorebug while it's reviewed
    renderer.challengeFlag?.(e); // R6: the coach's red flag on the turf
  }
  else if (e.type === 'reviewDone') { hud.note(e.reversed ? 'REVERSED' : 'CALL STANDS', session.match.possession, 3.5); hud.ticker(e.text); } // rulings ride the scorebug, never mid-screen
  else if (e.type === 'motion') hud.ticker(`Motion: ${e.player || e.slot}`);
  else if (e.type === 'hotRoute') hud.ticker(`Hot route: ${e.player || e.slot} — ${e.route.replace('_', ' ')}`);
  else if (e.type === 'flag' && e.presnap) { hud.flag(e.outcome.text, e.foul?.type, e.outcome.team, session); if (cutsOk() && !session.twoPlayer) renderer.refShot(3.4); if (e.foul?.type === 'delay_of_game') flashBoard('DELAY OF GAME', e.foul.team); }
  else if (e.type === 'handoff') carrierStat(e);
  else if (e.type === 'catch' || e.type === 'interception' || e.type === 'drop' || e.type === 'fingertips' || e.type === 'oobCatch' || e.type === 'incomplete' || e.type === 'deflection' || e.type === 'tackle' || e.type === 'gangPush' || e.type === 'safety' || e.type === 'dropInt') passCallout(e);
  else if (e.type === 'brokenTackle' && !session.sim?.isKick) { yourPlay(e); yourBreak(e); }
  else if (e.type === 'moveFail' && !session.coach && !session.watching && !session.fast && myMan()?.id === e.player) hud.note(`${MOVE_NAME[e.kind]} TOO ${e.why.toUpperCase()}`, myMan().team, 2); // why it didn't work
  else if (e.type === 'scenarioDone') hud.banner(e.success ? 'CHALLENGE COMPLETE' : 'CHALLENGE FAILED', e.text, 2.4, e.success ? 'score' : 'miss');
  else if (e.type === 'push') hud.ticker(e.quality >= 1 ? 'Perfect push!' : e.quality >= 0.6 ? 'Good push' : e.quality > 0 ? 'Late push' : 'Missed the push');
  else if (e.type === 'iced') hud.note('ICING THE KICKER', e.team, 2.4);
  else if (e.type === 'drillRep' && LESSONS[session?.drill?.id]) hud.banner(e.pts ? 'NICE!' : 'TRY AGAIN', e.text, e.pts ? 1.6 : 2.6, e.pts ? 'score' : 'miss'); // a drill's points show in its bar (hud #drillbar)
  else if (e.type === 'slip' && session?.sim?.players[e.player] && session.isHuman(session.sim.players[e.player].team)) hud.ticker('Lost his footing');
  else if (e.type === 'switchArm') hud.ticker(`Ball in the ${e.arm < 0 ? 'left' : 'right'} arm`);
  else if (e.type === 'pileSurge' && Math.abs(e.yards) > 0.8 && session?.humanTeam !== null) hud.ticker(e.yards > 0 ? 'The pile moves forward!' : 'Driven back');
  else if (e.type === 'kickStyle') hud.ticker(`Punt: ${{ normal: 'normal', coffin: 'coffin corner (out of bounds deep)', pooch: 'pooch (high and short)' }[e.style]}`);
  else if (e.type === 'rpoPull' && session?.humanTeam !== null) hud.ticker('RPO: pulled it, throwing');
  else if (e.type === 'fakeSpike' && session?.humanTeam !== null) hud.ticker('Fake spike!');
  else if (e.type === 'fairCatchSignal') hud.note('FAIR CATCH', session.sim.defIdx, 1.6);
  else if (e.type === 'juked' && session.isHuman?.(session.sim?.players[e.by]?.team)) hud.ticker('Juked him!');
  else if (e.type === 'downed' && session?.sim?.kick?.type === 'punt') { // NI8: pinned deep: the cover man who downed it points at the ball
    const sm = session.sim, b = sm.ball;
    if (GOAL_X - b.x * sm.dir < 5) {
      let best = null, bd = 4;
      for (const q of sm.players) { const d = Math.hypot(q.x - b.x, q.z - b.z); if (q.team === sm.offIdx && q.state === 'active' && d < bd) { bd = d; best = q; } }
      if (best) renderer.players.gesture(best.id, 'point', sm, 0.2, 1.4, Math.atan2(b.z - best.z, b.x - best.x));
    }
  }
  else if (e.type === 'kickBlocked') {
    const sm = session?.sim, bl = sm?.players[e.player]; // MI4: the blocker's teammates nearby celebrate with him
    hud.note(e.kind === 'punt' ? 'PUNT BLOCKED' : 'KICK BLOCKED', bl?.team ?? session.match.possession, 2.4);
    if (bl) for (const q of sm.players) if (q !== bl && q.team === bl.team && q.state === 'active' && Math.hypot(q.x - bl.x, q.z - bl.z) < 4) renderer.players.gesture(q.id, 'cheer', sm, 0.4 + (q.id % 4) * 0.1, 1.1);
  }
  else if (e.type === 'gameOver') {
    firstOver = true;
    if (session?.online && !session.online.watch && !onlineFlow.byLink) recordHeadToHead(session.online.other, session.match.score, session.online.me);
    if (session?.online?.league && !session.online.watch) postOnlineLeagueResult(session); // both computers post the same result; the first one counts
    finalCut = null;
    if (session.settings.difficulty === 'dynamic' && session.humanTeam !== null && !session.practice) { prefs.dynLevel = session.level; savePrefs(prefs); }
    if (cutsOk() && session.sim && !session.drill && !session.scenario) { // no sim: a finished game back from Resume
      const w = session.match.winner;
      finalCut = { t: 0, excite: w === null || w === undefined ? 0.6 : session.humanTeams.includes(w) ? 1 : 0.4 };
      // X6: then a close-up of the player of the game, if he was on the field for the last snap (camera only, no text).
      const g = playerOfGame(session.match), pl = g && session.sim?.players.find((q) => q.rid === g.rid);
      if (pl) finalCut.potg = { sim: session.sim, p: pl };
      hud.hideAll(); hud.quickstart(false); // the cut is clean: no scorebug or tags over it
      renderer.lightShow(FINAL_CUT);
      // T6: a home win at night ends under fireworks in the home colors (not in a dome).
      if (w === 0 && pyroOk() && session.teams[0].stadium?.roof !== 'dome') renderer.pyro.fireworks([session.teams[0].primary, session.teams[0].secondary, '#ffffff'], FINAL_CUT + 3);
    }
    breakCut = null; tdCut = null; sceneCut = null;
    app = 'over';
    hideCalls();
    setTimeout(() => { if (app === 'over' && session) { finalCut = null; hud.hideAll(); if (session.drill) showDrillResult(); else if (session.scenario) showScenarioResult(); else showFinal(); } }, session.drill ? 1500 : finalCut ? (FINAL_CUT + (finalCut.potg ? POTG_CUT : 0)) * 1000 : 2500);
  } else if (e.type === 'contact') { // the camera and the pad in your hands feel how hard it was: a brush next to nothing, a real shot a thump
    if (e.force > 0.7) renderer.rig.shake = Math.max(renderer.rig.shake, Math.min(0.3, (e.force - 0.6) * 0.5));
    input.rumble(0.1 + 0.7 * e.force, 60 + 160 * e.force);
  }
  else if (e.type === 'bigHit') { renderer.rig.shake = 0.5; input.rumble(0.9, 250); const hp = session?.sim?.players[e.player], ht = session?.sim?.players[e.tackler]; if (hp && ht) { const dx = hp.x - ht.x, dz = hp.z - ht.z, dl = Math.hypot(dx, dz) || 1; renderer.spray?.sweat(hp.x, hp.z, dx / dl, dz / dl); } } // AA8: sweat flicks off his helmet
  else if (e.type === 'timedTackle') input.rumble(0.7, 160); // FI1: a well-timed dive / hit stick: a firmer kick in the hands
  else if (e.type === 'flag') {
    renderer.showFlag?.(e); flagGestures(e);
    // EK4: a foul you get to accept or decline: cut to the referee giving the signal and pointing at the side that fouled, then the card.
    if (e.outcome && !e.pending && e.foul?.type !== 'kickoff_oob') hud.flag(e.outcome.text, e.foul?.type, e.outcome.team, session);
    if (e.outcome && cutsOk() && !session.twoPlayer) { renderer.refShot(3.4); if (e.pending) session.penaltyHold = 3.4; else session.wait = Math.max(session.wait || 0, 3.8); }
  }
  else if (e.type === 'trait') { const p = session?.sim?.players[e.player]; if (p) hud.ticker(`★ ${TRAITS[e.trait]?.name || e.trait}: ${p.name}`); }
  else if (e.type === 'hardCount') hud.ticker(e.result === 'jump' ? 'Hard count: the defense jumped! Free play' : e.result === 'flinch' ? 'Hard count: your line flinched' : 'Hard count: nobody bit');
  else if (e.type === 'abilityOn' && session?.humanTeam === e.team) hud.ticker(`★ ${TRAITS[e.trait]?.name || e.trait} is ON: ${e.name}`);
  else if (e.type === 'watching') hud.ticker('On the sideline: fast-forwarding to your next snap');
}

// ---- Main loop: fixed 60 Hz simulation, render every animation frame ----
let acc = 0;
let last = performance.now();
let time = 0;
// Animation clock: runs at the game's speed (slow motion, 4x career fast-forward, a paused or slow replay), so pose crossfades,
// the limp-limb springs and the gait stay in step with the sim instead of the wall clock.
let animTime = 0;
// Change of possession (UPDATE 5.3, the user's reference): on an interception / a fumble the defense recovers, a game with
// a human freezes ~1.8 s while the camera swings around behind the new ball carrier (the field he runs at in front of him,
// the stick turned to match), then play goes on from that frame.
let turnFreeze = null; // { sim, t }
// Y8: a human QB holding the ball feels the pocket close: the ring under him turns red with a free rusher within 3 yd, and a
// light pad rumble / phone buzz grows inside 2.5 (render / input side only; throttled so it pulses instead of buzzing).
let pocketT = 0;
function pocketWarn(dt) {
  pocketT -= dt;
  renderer.players.hot = false;
  const s = session?.sim;
  if (!s || session.state !== 'live' || session.watching || s.passThrown) return;
  const qb = s.players[s.controlledId];
  if (!qb || qb.pos !== 'QB' || s.ball.carrier !== qb.id || (qb.x - s.losX) * s.dir > 0) return;
  let near = 9;
  for (const o of s.players) if (o.team !== qb.team && o.state === 'active' && !o.engagement) near = Math.min(near, Math.hypot(o.x - qb.x, o.z - qb.z));
  renderer.players.hot = near <= 3;
  if (near > 2.5 || pocketT > 0) return;
  input.rumble(0.15 + 0.35 * (1 - near / 2.5), 70);
  if (input.touch && !input.connected) navigator.vibrate?.(20);
  pocketT = 0.25;
}
let halfWalk = 0; // AF10: seconds left of the jog to the tunnels before the halftime board
let hitSlow = null; // A12: { sim, t } a big hit's slow-motion beat
const HIT_SLOW = 0.6; // s of real time: drops to 0.3x at once, eases back to full speed
const slowK = () => (hitSlow ? 0.3 + 0.7 * Math.min(1, hitSlow.t / HIT_SLOW) ** 2 : 1) * (pickSix() ? 0.6 : 1);
// JI3: a defender running back a turnover, clear inside the last 10 yds: the run-in plays at 0.6x (human games, like the hit beat).
function pickSix() {
  const sim = session?.sim, c = sim?.state === 'live' && sim.ball.state === 'held' ? sim.players[sim.ball.carrier] : null;
  if (!c || c.team === sim.offIdx || sim.isKick || onlineFlow.link || session.fast || session.watching || speed > 1.5 || !(session.humanTeams?.length || session.humanTeam !== null)) return false;
  if (GOAL_X - c.x * sim.teamDir(c.team) > 10) return false;
  return !sim.players.some((p) => p.team !== c.team && p.state === 'active' && Math.hypot(p.x - c.x, p.z - c.z) < 5);
}
const TURN_FREEZE = 1.8;
let attract = 0;
const setCalled = new WeakSet(); // plays whose QB already called "Set!" (render-side bookkeeping, the sim stays untouched)
const bandCued = new WeakSet(); // plays the band has had its say on
let introTune = false;
let crowdLevel = null; // the stadium crowd this frame (audio): null = no crowd (menus, practice)
// ---------------------------------------------------------------------------------------------------------------
// Online games (UPDATE 6.0, ui/onlineGame.js + online/netplay.js): the same GameSession on both computers in lockstep.
const onlineFlow = new OnlineGameFlow({
  screens, teams, prefs, mirrorTeam,
  playNow: (onStart, onBack) => { screens._ts = null; screens.playNow(teams, prefs, { onStart, onBack, p2: () => false, online: true }); },
  back: () => afterOnline(),
  startWatch: (setup, w, name) => startWatch(setup, w, name),
  start: (setup, me, link, rematch = false) => whenBuilt(() => {
    if (rematch && session?.online) { keepLink = true; leaveGame(); keepLink = false; }
    link.onBye = () => {
      if (!session?.online || (app === 'over' && !link.wantRematch)) return; // (waiting on a rematch: say they're gone)
      notice(`${link.other} left the game.`, { title: 'Online game over' }).then(() => { if (session?.online) { leaveGame(); afterOnline(); } });
    };
    // An online league game (ui/onlineLeague.js) brings its own game options: injuries, weather, playoff rules.
    const lg = setup.league ? { ...(setup.opts || {}) } : {};
    startGame({ ...setup.p }, { ...lg, online: { me, other: link.other, teams: teamsFromWire(setup.teams), league: setup.league || null }, seed: setup.seed, noIntro: true });
    if (link.bye) link.onBye(); // they left while our stadium was still building
    hud.ticker(`Online vs ${link.other}: you're the ${me === 0 ? 'home' : 'away'} team${rematch ? ' (rematch: sides swapped)' : ''}`);
    // Friends see IN A GAME (and can watch it); the host tells you when someone starts watching.
    const tw = teamsFromWire(setup.teams);
    if (!link.challenge.link) setPlaying({ room: link.challenge.room, vs: `${tw[1].abbr} at ${tw[0].abbr}` });
    link.log = []; link.logSent = 0;
    link.onWatcher = (name) => hud.ticker(`${name} is watching this game`);
    link.onRematchAsk = () => {
      if (app !== 'over') return;
      link.asked = link.round + 1;
      confirmBox(`${link.other} wants a rematch (same teams, sides swapped).`, { yes: 'Rematch', no: 'Not Now', title: 'Rematch?' })
        .then((yes) => { if (yes) { onlineFlow.requestRematch(); screens.frame('mono-screen rx-screen', el('h1', { text: 'Rematch' }), el('div.rx-status', { text: 'Starting…' })); } });
    };
  }),
});
// Where an online game (or a failed try at one) drops you: the Online hub after Quick Match, else Friends.
const afterOnline = () => (onlineFlow.byLink ? toMenu() : onlineFlow.quick ? onlineUI.hub() : onlineUI.friends(0, toMenu));
// A play call on the wire: its id (flipped or not), or the whole play for a custom one the other computer doesn't have.
const wirePlay = (play, side) => {
  const flip = !!play.flipped, id = play.id.replace(/__flip$/, '');
  const base = side === 'offense' ? getOffPlay(id) : getDefPlay(id);
  return { id, flip, side, json: base && !base.custom ? null : JSON.parse(JSON.stringify(flip ? { ...play, id, flipped: false } : play)) };
};
const playFromWire = (w) => {
  let base = w.json || (w.side === 'offense' ? getOffPlay(w.id) : getDefPlay(w.id));
  if (!base) return null;
  if (w.json && w.flip) base = { ...base, formation: base.formation.replace(/__flip$/, '') };
  return w.flip ? mirrorOffPlay(base) : base;
};
function applyNetCmd(c) {
  if (c.c === 'call') { const play = playFromWire(c.play); if (play) session.humanChooseFor(c.team, play); }
  else if (c.c === 'timeout') session.callTimeout(c.team);
  else if (c.c === 'nohuddle' && c.team === session.offTeam) session.noHuddle();
}
// What this side is doing (play / paused / halftime / over), told to the other side when it changes, and every 5 s so a
// long pause never looks like a lost connection.
function netStatus(st) {
  const link = onlineFlow.link;
  if (!link) return;
  const now = performance.now();
  if (st === netSt && now - netStT < 5000) return;
  netSt = st; netStT = now;
  link.conn.send({ t: 'st', s: st });
}
// An online league game is over: post its result (score, player lines, injuries) for the league owner to fold in.
function postOnlineLeagueResult(s) {
  const lg = s.online.league;
  const r = resultFrom(matchToResult(s.match), s.injuries || []);
  postLeagueResult({ id: lg.id }, lg.key, r)
    .then((how) => hud.ticker(how === 'disputed' ? `The two computers sent different scores to ${lg.name}: it doesn't count, play it again or let the owner sim it` : `Result sent to ${lg.name}`))
    .catch((e) => notice(`The result couldn't be sent to ${lg.name}: ${e.message}. Your opponent's copy may still get there.`, { title: 'Online league' }));
}
// Head-to-head against each friend from online games (this browser), shown on the Friends screen.
function recordHeadToHead(other, score, me) { noteHeadToHead(other, score, me); } // ui/online.js (cloud-synced)
function netNote(on, text = 'WAITING FOR YOUR OPPONENT…') {
  let n = document.getElementById('netwait');
  if (!n) { n = el('div#netwait.hidden'); document.body.append(n); }
  n.textContent = text;
  n.classList.toggle('hidden', !on);
}
// Spectators: the host sends what's new in the input log to the room about twice a second (only while someone watches).
function streamToWatchers(link) {
  if (!link.host || !link.watchers?.size || link.log.length - link.logSent < 30) return;
  link.room.send({ t: 'specLog', r: link.round, e: packLog(link.log.slice(link.logSent)) });
  link.logSent = link.log.length;
}
// Watching a friend's online game: the same game from the host's input log (online/netplay.js frames + commands), a beat
// behind. Catches up at up to 4x after joining late; Menu / B leaves.
function startWatch(setup, w, name) {
  if (!built) return whenBuilt(() => startWatch(setup, w, name));
  const lg = setup.league ? { ...(setup.opts || {}) } : {};
  startGame({ ...setup.p }, { ...lg, online: { me: null, other: name, teams: teamsFromWire(setup.teams), watch: true }, seed: setup.seed, noIntro: true });
  w.tick = 0; w.prev = [null, null]; w.idle = 0;
  session.watchLink = w;
  hud.ticker(`Watching ${name}'s game (Menu to leave)`);
}
function watchGame(f, dt) {
  const w = session.watchLink;
  const leave = () => { w.room.close(); leaveGame(); afterOnline(); };
  if (modalOpen()) { modalUpdate(f, dt); return; }
  if (f.pressed.Menu || f.pressed.B) {
    input.consume();
    confirmBox(`Stop watching ${session.online.other}'s game?`, { yes: 'Stop Watching', no: 'Keep Watching' }).then((y) => { if (y && session?.online?.watch) leave(); });
    return;
  }
  input.consume();
  for (const e of session.events.splice(0)) onSessionEvent(e);
  let ahead = 0;
  for (let t = w.tick; w.log.has(t) && ahead < 400; t++) ahead++;
  const rate = ahead > 180 ? 4 : ahead > 60 ? 1.5 : 1; // join late → catch up, then a steady beat behind
  netAcc = Math.min(netAcc + dt * rate, STEP * 16);
  const blocked = (t) => session.needsCallFrom(t) || session.waitingForOffense(t);
  let steps = 0;
  while (netAcc >= STEP && w.log.has(w.tick) && app === 'game') {
    const [, a0, c0, a1, c1] = w.log.get(w.tick);
    w.log.delete(w.tick);
    const frames = [decodeFrame(a0, w.prev[0]), decodeFrame(a1, w.prev[1])];
    w.prev = frames;
    for (const c of [...(c0 || []).map((x) => ({ ...x, team: 0 })), ...(c1 || []).map((x) => ({ ...x, team: 1 }))]) applyNetCmd(c);
    for (const e of session.events.splice(0)) onSessionEvent(e);
    session.tick(STEP, { perTeam: true, 0: blocked(0) ? null : frames[0], 1: blocked(1) ? null : frames[1] });
    for (const e of session.events.splice(0)) onSessionEvent(e);
    w.tick++; netAcc -= STEP; steps++;
  }
  w.idle = steps ? 0 : w.idle + dt;
  netNote(w.idle > 1 && app === 'game', w.ended ? 'THE GAME ENDED · MENU TO LEAVE' : 'WATCHING · WAITING FOR THE GAME…');
}
function netGame(f, dt) {
  const link = onlineFlow.link;
  if (!link) { leaveGame(); toMenu(); return; }
  const ls = link.ls, me = link.me;
  turnFreeze = null; hitSlow = null; // no freeze frames / slow motion online (the game time must stay in step)
  // Paused (Menu): the game stops for both of us (no input goes out, so the other side waits and is told why).
  if (modalOpen()) { modalUpdate(f, dt); netStatus('paused'); netNote(true, 'PAUSED'); return; }
  else if (f.pressed.Menu) {
    input.consume();
    netStatus('paused');
    choose(`Paused. The game is stopped for ${link.other} too.`, [['Resume', 'resume'], ['Leave Game', 'leave']], { title: 'Online game' })
      .then(async (v) => {
        if (v === 'leave' && await confirmBox(`Leave the online game against ${link.other}? It ends for both of you.`, { yes: 'Leave Game', no: 'Keep Playing', danger: true })) {
          if (session?.online) { leaveGame(); afterOnline(); }
        }
      });
    return;
  } else {
    netStatus('play');
    // My play-call panel (full screen, my team only). Its picks, timeouts and no-huddles go out as commands that both
    // computers carry out on the same tick.
    const need = session.needsCallFrom(me), wait = session.waitingForOffense(me);
    if ((need || wait) && (!playcall.open || playcall.waiting !== wait)) {
      playcall.show(session, (play) => ls.command({ c: 'call', play: wirePlay(play, playcall.side) }), me, { waiting: wait, full: true });
      playcall.onTimeout = () => ls.command({ c: 'timeout' });
      playcall.onNoHuddle = () => ls.command({ c: 'nohuddle' });
    }
    if (playcall.open && !need && !wait) playcall.hide();
    if (playcall.open) { playcall.update(f, dt); input.consume(); ls.pump(emptyFrame()); }
    else ls.pump(f, () => input.consume());
  }
  for (const e of session.events.splice(0)) onSessionEvent(e);
  netAcc = Math.min(netAcc + dt, STEP * 8);
  let steps = 0;
  const blocked = (t) => session.needsCallFrom(t) || session.waitingForOffense(t);
  while (netAcc >= STEP && steps < 8) {
    if (!ls.ready()) break;
    const { tick, frames, cmds, raw } = ls.take();
    if (link.host) link.log.push(raw); // the spectator log (onlineGame.js addWatcher)
    for (const c of cmds) applyNetCmd(c);
    for (const e of session.events.splice(0)) onSessionEvent(e);
    session.tick(STEP, { perTeam: true, 0: blocked(0) ? null : frames[0], 1: blocked(1) ? null : frames[1] });
    for (const e of session.events.splice(0)) onSessionEvent(e);
    ls.check(tick, stateHash(session));
    netAcc -= STEP; steps++;
    ls.pump(playcall.open || modalOpen() ? emptyFrame() : input.frame, () => input.consume());
    if (app !== 'game') break;
  }
  // Stalled on the other side's input: say so after a moment; give up after a long silence.
  netWaitT = steps ? 0 : netWaitT + dt;
  const why = { paused: `${link.other.toUpperCase()} PAUSED THE GAME`, halftime: `${link.other.toUpperCase()} IS AT HALFTIME`, over: 'GAME OVER', replay: `${link.other.toUpperCase()} IS WATCHING A REPLAY` }[link.peer] || 'WAITING FOR YOUR OPPONENT…';
  streamToWatchers(link);
  // Silence (no messages at all, not even the 5 s status) = the connection dropped. Keep waiting: lost inputs are asked for
  // again when it comes back (netplay.js `need`) and the game carries on by itself; Menu → Leave Game ends it.
  const lostFor = ls.silence();
  const text = ls.desync != null ? 'OUT OF SYNC: RESTART THE GAME'
    : lostFor > 6 ? `CONNECTION TO ${link.other.toUpperCase()} LOST · RECONNECTING ${Math.floor(lostFor)} S · MENU TO LEAVE` : why;
  netNote((ls.desync != null || netWaitT > 0.6) && app === 'game', text);
  if (ls.desync != null && !link.toldDesync) { link.toldDesync = true; console.warn('online game out of sync at tick', ls.desync); }
  if (lostFor > 6 && !link.lostAt) link.lostAt = performance.now();
  if (lostFor < 2 && link.lostAt) { hud.ticker(`Reconnected to ${link.other}`); link.lostAt = null; }
}

/** The man this computer's player controls. */
const myMan = () => { const sim = session?.sim; return sim?.players[sim.controlled[session.online ? session.online.me : session.twoPlayer ? session.p1Team ?? 0 : session.humanTeam]]; };

/** Touch: 'run' / 'qb' while he carries the ball and isn't looking to throw (the move buttons), else null. */
function carrying() {
  const sim = session?.sim, m = myMan();
  if (app !== 'game' || sim?.state !== 'live' || !m || session.watching || session.online?.watch) return null;
  if (sim.ball.state !== 'held' || sim.ball.carrier !== m.id || canPass(sim, m) || (sim.kick && !sim.kick.launched) || /^(qb_handoff|kneel|spike)$/.test(m.task?.type)) return null;
  return m.slot === 'QB' ? 'qb' : 'run';
}

/** A celebration or a cut scene is up: the phone's controls get out of the picture (a tap anywhere still skips: it is A). */
function onShow() {
  if (app === 'intro' || app === 'toss') return true;
  const pr = renderer.presentation;
  return app === 'game' && session?.state !== 'live' && !!(pr.cel || pr.closeUp || renderer.boardT > 0 || (session?.state === 'post' && session.sim?.result?.touchdown != null));
}

/** Phone: NO HUDDLE / SPIKE / TIMEOUT, up from the whistle until the play screen (which has its own). */
function quickCalls() {
  const s = session;
  if (app !== 'game' || !s || s.online || s.watching || s.drill || s.practice || s.match.over || pcOpenNow() || onShow()) return [];
  if (s.state !== 'post' && s.state !== 'playcall') return [];
  const m = s.match, q = s.quick || {}, me = s.humanTeam, off = s.offTeam;
  const out = [];
  if (s.isHuman(off) && s.calls(off) && m.phase === 'scrimmage' && s.lastOffPlay && !m.justWarned && !q.kind) out.push('Y', 'B');
  if (me !== null && q.timeout == null && m.phase !== 'kickoff' && m.timeouts[me] > 0 && (s.lock === null || s.calls(off) || s.calls(s.defTeam))) out.push('View'); // one tap here spends it
  return out;
}

/** Phone: PRE-PLAY's list, what a controller's buttons do at the line (session.js presnapControls). */
function preCalls() {
  const s = session, sim = s.sim, off = s.humanSide === 'offense';
  const time = s.match.timeouts[s.humanTeam] > 0 && !s.online ? [['View', 'Timeout']] : [];
  const camera = [['Up', 'Zoom in'], ['Down', 'Zoom out'], ['Left', 'Coach view']];
  return off ? [['X', 'Audible'], ...(s.online ? [] : [['Y', 'Hot route'], ['motion', 'Motion']]), ...(sim.offPlay.type === 'pass' ? [['LT', 'Protection']] : []), ['LB', 'Flip play'], ['RB', 'Fake snap'],
    ['RS', 'Spike'], ...(s.online ? [] : [['Right', 'Subs']]), ['B', 'Next player'], ...time, ...camera]
    : [['Y', 'Coverage'], ['X', s.settings.bets ? 'Guess play' : 'Other plays'], ['A', 'Hot route'], ['LT', 'All coverage'], ['RB', 'Keys'], ['LB', 'Adjust'], ['shiftL', 'Shift left'], ['shiftR', 'Shift right'],
      ['RS', 'Reset'], ...(s.online ? [] : [['Right', 'Subs']]), ['B', 'Next player'], ...time, ...camera];
}

/** Phone: the calls with no button of their own, shown only while they work: throw it away, pitch (fair catch and the knee are chips, ui/hud.js). */
function ctxButton() {
  const sim = session?.sim, m = myMan();
  if (app !== 'game' || sim?.state !== 'live' || !m || session.watching || session.coach || session.online?.watch) return null;
  if (canPass(sim, m) && !sim.pendingThrow) return ['RS', 'THROW<br>AWAY'];
  if (canCallBall(sim, m)) return ['Y', 'CALL FOR<br>BALL'];
  if (carrying() === 'qb' && m.task?.option) return ['LB', 'PITCH'];
  // In the clear on the way in: show off, at the risk of dropping it (sim/human.js taunt).
  const d = sim.teamDir(m.team);
  return carrying() === 'run' && GOAL_X - m.x * d < 25 && (m.x - sim.losX) * d > 3 && !m.taunting && !sim.players.some((q) => q.team !== m.team && q.state === 'active' && Math.hypot(q.x - m.x, q.z - m.z) < 5) ? ['taunt', 'TAUNT'] : null;
}

/** Phone defense: what the one button says ('hit', 'pick' while the ball is in the air, 'rush' when blocked). */
function defending() {
  const sim = session?.sim, m = myMan();
  if (app !== 'game' || sim?.state !== 'live' || !m || session.watching || session.coach || session.online?.watch) return null;
  if (m.team === sim.possTeam) return null;
  if (sim.ball.state === 'air') return 'pick';
  if (sim.ball.state !== 'held' && sim.ball.state !== 'loose') return null;
  return m.engagement?.d === m ? 'rush' : 'hit';
}

/** Phone receiver buttons: sim button -> 0..4 from the offense's left, fixed at the snap, so a number is always the same place. */
let nums = null, numsFor = null;
function receiverNums() {
  const sim = session?.sim;
  // (the keyboard's number keys use the same numbers)
  if (!(mouseMode() || (input.touch && !input.connected && !prefs.dragThrow)) || !(app === 'game' || app === 'paused') || !sim || sim.humanTeam !== sim.offIdx || session.watching || session.online?.watch || !session.calls(session.offTeam)) return null;
  if (sim.state === 'presnap' || numsFor !== sim) {
    numsFor = sim;
    const order = Object.entries(sim.icons).sort(([, a], [, b]) => (sim.players[a].z - sim.players[b].z) * sim.camDir);
    nums = Object.fromEntries(order.map(([btn], i) => [btn, i]));
  }
  return nums;
}

/** Phone lessons: where the thumb goes right now, and a few words. Any game shows how to snap, for the first few snaps. */
let snapHinted = false;
function lessonHint() {
  const sim = session?.sim, m = myMan(), lesson = !!LESSONS[session?.drill?.id];
  if (app !== 'game' || !sim || !m || session.audible) return [null];
  if (snapHinted && sim.state === 'live') { snapHinted = false; prefs.snapHints = (prefs.snapHints || 0) + 1; savePrefs(prefs); }
  const firstCarry = first === 'drive' && sim.state === 'live' && carrying(); // the first drive also says how to run
  if (!lesson && !firstCarry && (session.state !== 'presnap' || session.coach || session.queued || session.humanSide !== 'offense' || (prefs.snapHints || 0) >= 4)) return [null];
  if (session.state === 'presnap') {
    snapHinted = !lesson && !sim.kickLook;
    if (sim.kickLook) return ['snap', sim.meter?.phase && sim.meter.phase !== 'idle' ? 'Tap KICK again to stop the needle' : TOUCH ? '' : 'Stick aims. Tap KICK']; // (on a phone the bar above already says the stick aims, and the words sat on the kicker)
    if (session.coach) return [null];
    const you = session.teams[session.humanTeam]?.abbr;
    return session.humanSide === 'defense' ? ['stick', 'Run at the ball carrier after the snap'] : ['snap', TOUCH ? '' : you ? `You're ${you}. Tap SNAP` : 'Tap SNAP'] // (the button says SNAP: on a phone just the dot, the words covered the players);
  }
  if (sim.state !== 'live') return [null];
  if (carrying()) {
    const close = sim.players.some((p) => p.team !== m.team && p.state === 'active' && Math.hypot(p.x - m.x, p.z - m.z) < 5);
    return close ? ['swipe', 'Swipe sideways to juke, or tap a move'] : ['stick', 'Slide your thumb to run. SPRINT goes faster'];
  }
  if (canPass(sim, m)) return prefs.dragThrow ? ['field', 'Hold, drag to where he will be, let go'] : ['recs', 'Tap the number of an open man. Hold it for a hard throw'];
  if (session.humanSide !== 'defense') return [null];
  const c = sim.carrier();
  return c && c.team !== m.team && Math.hypot(c.x - m.x, c.z - m.z) < 5 ? ['field', 'Tap HIT to tackle him'] : ['stick', 'Get to the ball'];
}

/** Keyboard + mouse: the player's quarterback while he can throw (or an RPO he can still pull), else null. */
function mousePasser() {
  const sim = session?.sim;
  if (!(mouseMode() || input.touch) || app !== 'game' || sim?.state !== 'live' || session.watching || session.online?.watch) return null;
  const qb = myMan();
  return qb && !sim.pendingThrow && (canPass(sim, qb) || (sim.offPlay.rpo && qb.task?.type === 'qb_handoff')) ? qb : null;
}

/** The man under a finger (on screen; the runner wins a pile), else the spot on the field. */
let touchTap = null;
/** Career: your own man on the field (null between your snaps and outside career). */
const careerMan = () => (TOUCH && session?.sim && session.lock !== null && !session.watching ? session.sim.players.find((p) => p.rid === session.lock && p.team === session.humanTeam) || null : null);
const ballToMe = (sim, me) => sim.ball.state === 'air' && sim.ball.intended === me.id && me.team === sim.offIdx;
/** The one line at the top of a career snap: your job, the ball coming, then how you did. */
function careerLine(sim, me) {
  if (!me || sim.isKick || session.state === 'playcall') return null;
  if (session.state === 'presnap') return `${jobLine(sim, me)}${session.waitingReady ? (TOUCH ? '. Tap READY' : '. Press A when ready') : ''}`;
  if (sim.state === 'live') {
    if (ballToMe(sim, me)) return 'The ball is coming to you!';
    if (sim.ballCall === me.id && !sim.passThrown) return 'You called for the ball';
    return jobLine(sim, me);
  }
  const r = sim.result, st = sim.stats, yds = `${Math.round(r?.yards || 0)} ${Math.abs(Math.round(r?.yards || 0)) === 1 ? 'yard' : 'yards'}`;
  if (!r) return null;
  const g = session.grade?.last, mark = g ? ` · ${g.why} · Grade ${letterFor(session.grade.score)}` : '';
  return (st.receiver === me.id ? `You caught it: ${yds}` : sim.ball.carrier === me.id && !sim.passThrown ? `You ran for ${yds}` : st.target === me.id ? (r.interception ? 'Picked off' : 'It came your way: no catch')
    : st.tackler === me.id ? 'You made the tackle' : st.passer === me.id ? (r.incomplete ? 'Your pass fell short' : `Your pass: ${yds}`) : me.team === sim.offIdx ? 'The ball went somewhere else' : r.incomplete ? 'Incomplete pass' : `They got ${yds}`) + mark;
}
let careerGuide = null; // your route as it was drawn before the snap, kept up while you run it
/** The top line on a computer: how to call for the ball while you can, then your mark for the snap. */
function deskLine() {
  const s = session, sim = s?.sim;
  if (TOUCH || !sim || s.lock === null || s.watching) return null;
  const me = sim.players[sim.lockId], g = s.grade?.last;
  if (s.state !== 'playcall' && sim.state === 'dead') return g ? `${g.why} · Grade ${letterFor(s.grade.score)}` : null;
  if (sim.state !== 'live' || !me) return null;
  if (sim.ballCall === me.id && !sim.passThrown) return 'You called for the ball';
  return canCallBall(sim, me) ? `${input.connected ? 'Y' : keysFor('Y')[0]} calls for the ball` : null;
}
/** The phone's controls before a play: [SNAP / KICK / null, AUDIBLE, field taps held back]. */
function prePlay() {
  const s = session, sim = s?.sim;
  if (app !== 'game' || !sim || s.watching || s.coach || s.online?.watch) return [null, false, false];
  const me = careerMan();
  if (me && sim.state === 'live' && ballToMe(sim, me)) return ['CATCH', false, true]; // one button, no catch types (the owner, Dec 26)
  const offense = s.humanSide === 'offense' && s.calls(s.offTeam); // a career receiver doesn't snap
  const meter = offense && !!sim.meter && sim.state === 'live' && !sim.kick?.launched;
  const before = s.state === 'presnap' && sim.state === 'presnap';
  if (!before && !meter) return [null, false, false];
  // On defense READY has the CPU snap at once; the field stays tappable there (a tap on a man switches to him).
  const defReady = before && s.humanSide === 'defense' && s.lock === null && !s.twoPlayer && !s.online && !s.audible && !sim.kickLook && s.cpuSnapAt > s.presnapT + 0.6;
  const snap = (s.waitingReady || defReady) && !s.audible ? 'READY' : offense && !s.audible && !s.queued ? (sim.kickLook || meter ? 'KICK' : 'SNAP') : null;
  const aud = before && !sim.kickLook && !s.drill && !s.audible && (s.match.phase === 'scrimmage' || (s.match.phase === 'try' && !sim.isKick)) && (s.lock === null || offense || s.calls(s.defTeam)); // a career player who calls no plays has no panel
  return [snap, aud, offense || !!s.audible, defReady];
}
const hotAllowed = () => session?.state === 'presnap' && session.humanSide === 'offense' && !session.drill && !session.online && !session.coach;
/** The id of the man tapped on or near, or null (session.openHot checks he can run a route). */
function tappedReceiver(sim, { x, y }) {
  let id = null, best = 90; // px
  for (const p of sim.players) {
    if (p.team !== sim.offIdx || p.slot === 'QB') continue;
    const s = renderer.project(p.x, 1, p.z), d = Math.hypot(s.x - x, s.y - y);
    if (s.visible && d < best) { best = d; id = p.id; }
  }
  return id;
}

function tappedSpot(sim, { x, y }) {
  const c = sim.carrier();
  let man = null, best = 70; // px
  for (const p of sim.players) {
    const s = renderer.project(p.x, 1, p.z), d = Math.hypot(s.x - x, s.y - y) * (p === c ? 0.6 : 1);
    if (s.visible && d < best) { best = d; man = p; }
  }
  return man ? { x: man.x, z: man.z } : renderer.toField(x, y);
}

function frameBody(now) {
  crowdLevel = null;
  if (session?.online && app !== 'game') { netStatus(app === 'halftime' ? 'halftime' : app === 'over' ? 'over' : 'paused'); netNote(false); }
  const frameMs = now - last;
  const dt = Math.min(0.1, frameMs / 1000);
  last = now;
  time += dt;
  // Resolution changes go BEFORE this frame's render: changing the canvas size clears it, and doing it after the render
  // showed one blank (black) frame. Only frames of 3D play count (menus run at 30 fps on purpose: not "slow").
  if (app === 'game' || app === 'intro' || app === 'toss' || app === 'replay') renderer.adapt(frameMs, session?.sim?.state === 'live'); else renderer.frameTimes.length = 0;
  // Button mapping applies in games only (menus keep the standard A select / B back).
  const remap = app === 'game' && prefs.remap && Object.keys(prefs.remap).length ? prefs.remap : null;
  input.state.remap = remap; input2.state.remap = remap;
  const thrower = mousePasser();
  input.keyboard.passing = !!thrower; input.keyboard.menu = app !== 'game' || modalOpen();
  const n = hud.nums = receiverNums();
  input.keyboard.nums = mouseMode() && (thrower || (session?.audible && session.audible.mode !== 'subs')) ? n : null; // subs use 1 / 2 as up / down
  if (input.touch) {
    input.touch.onPrePlay ||= () => input.touch.preList(preCalls());
    input.touch.onMotion ||= () => session.openAudible('motion', session.offTeam);
    input.touch.drag = prefs.dragThrow;
    input.touch.pass(!!thrower);
    input.touch.receivers(thrower ? n : null);
    const ts = session?.sim;
    input.touch.tapNow = app !== 'game' || ts?.state !== 'live' || !!(ts.meter && !ts.kick?.launched);
    input.touch.set(!input.connected && ['game', 'intro', 'toss', 'replay'].includes(app) && !modalOpen(), app === 'game' && (pcOpenNow() || !!document.querySelector('#penaltybox:not(.hidden), #injurybox:not(.hidden), #reviewbox:not(.hidden)')), carrying(), defending(), defending() === 'rush' ? phoneRush(session.sim, myMan(), input.frame) : null); // a box to answer: the thumbs' controls get out of its way
    const def = defending();
    input.touch.root.classList.toggle('lit', !!def && !!defTap(session.sim, myMan()));
    document.body.classList.toggle('coach', app === 'game' && !!session?.coach); // coach mode: nothing to steer
    input.touch.root.classList.toggle('show', onShow());
    input.touch.quick(quickCalls());
    // A first game shows only what it needs (style.css): no NO HUDDLE / SPIKE / TIMEOUT / PRE-PLAY, no offense keys on defense.
    document.body.classList.toggle('newbie', !!session?.settings.noDelay);
    document.body.classList.toggle('on-defense', app === 'game' && session?.humanSide === 'defense');
    input.touch.ctx(ctxButton());
    input.touch.prePlay(...prePlay());
    input.touch.root.classList.toggle('watching', app === 'replay'); // a replay: nothing to sprint
    input.touch.root.classList.toggle('solo', !!session && session.lock !== null); // career: nobody to switch to
    input.touch.root.classList.toggle('dead', app === 'game' && (session?.state === 'post' || session?.sim?.state === 'dead')); // nothing to steer once the whistle goes
    input.touch.hint(...lessonHint());
    const menuUp = ['menu', 'paused', 'halftime', 'over'].includes(app) && !screens.root.classList.contains('hidden') && !screens.root.matches('.mm2-screen, .cc-screen:not(.gs-screen)');
    input.touch.back(modalOpen() || menuUp); // (a replay has its own Exit on the bar)
  }
  input.poll(dt);
  input2.poll(dt);
  // Touch: there is no resting pointer, so a spot only while the finger is down (or just tapped).
  const aim = input.frame.aim = thrower && input.touch && Nav.mouse.x >= 0 && (input.touch.aiming || input.frame.down.ML || input.frame.pressed.ML || input.frame.released.ML) ? renderer.toField(Nav.mouse.x, Nav.mouse.y) : null; // (-1 = the mouse hasn't moved yet)
  // Touch: a tap that is not a throw carries its spot too (defense: tap a man to switch, the runner to tackle).
  const tap = input.touch?.tapAt;
  if (tap) {
    input.touch.tapAt = null;
    if (!input.touch.noTap) touchTap = session?.sim ? tappedSpot(session.sim, tap) : null;
    else if (hotAllowed() && !session.online) session.hotTap = tappedReceiver(session.sim, tap);
  }
  if (!input.frame.pressed.A && !input.frame.down.A) touchTap = null; // kept until the sim has read the press
  if (!aim && touchTap) input.frame.aim = touchTap;
  const byTouch = input.touch && !input.connected, ball = byTouch && input.touch.bullet ? 'bullet' : 'lob';
  const mark = aim && mouseTarget(session.sim, thrower, aim, ball);
  const far = mark && Math.hypot(mark.x - thrower.x, mark.z - thrower.z);
  // By finger the throw's arc shows too, and a ring under every man who can catch it (receivers are tiny on a phone).
  // Receiver buttons: there is nothing to aim, so the arc and landing spot show while your pass is in the air.
  const b = session?.sim?.ball, mine = !mark && byTouch && !prefs.dragThrow && app === 'game' && b?.state === 'air' && b.intended >= 0 && session.sim.humanTeam === session.sim.offIdx && /^(lob|bullet)$/.test(b.kind) && !b.tipped;
  renderer.aimMark.set(mine ? { x: b.target.x, z: b.target.z, rec: null, kind: b.kind, far: b.flew, from: { x: b.target.x - b.vx * b.T, z: b.target.z - b.vz * b.T }, hang: b.T, flown: b.t / b.T }
    : mark && { ...mark, far, kind: ball, from: byTouch ? thrower : null, hang: byTouch ? flightTime(far, ball, session.sim.R(thrower, 'throwPower')) : 0 });
  renderer.aimMark.eligible(byTouch && thrower ? Object.values(session.sim.icons).map((id) => session.sim.players[id]) : []);
  document.body.classList.toggle('aiming', !!aim);
  if (p2Wait && input2.connected) { const go = p2Wait; p2Wait = null; input2.consume(); go(); }
  const f = input.frame;
  let consumed = false;

  if (app === 'title') {
    if (Object.values(f.pressed).some(Boolean)) toMenu(); // press any button
    consumed = true;
  } else if (app === 'menu' || app === 'paused' || app === 'halftime' || (app === 'over' && !screens.root.classList.contains('hidden'))) {
    // An in-game dialog (ui/dialog.js: confirm / notice / on-screen keyboard) takes the input first.
    // Team Select reads every controller itself; elsewhere in 2-player games either controller drives the menus.
    if (modalOpen()) modalUpdate(session?.twoPlayer && input2.connected ? mergeFrames(f, input2.frame) : f, dt);
    else if (screens.custom) screens.custom([f, input2.connected ? input2.frame : null], dt);
    else {
      const mf = session?.twoPlayer && input2.connected ? mergeFrames(f, input2.frame) : f;
      screens.extraButtons?.(mf);
      nav.update(mf, dt);
    }
    consumed = true;
  } else if (app === 'intro' && intro) {
    updateIntro(f, dt);
    consumed = true;
  } else if (app === 'toss' && toss) {
    updateToss(f, dt);
    consumed = true;
  } else if (app === 'replay' && replay) {
    if (modalOpen()) modalUpdate(f, dt); else updateReplay(f, dt); // the clip's Save box takes the buttons
    consumed = true;
  } else if (app === 'game' && session && session.online?.watch) {
    watchGame(f, dt);
    consumed = true;
  } else if (app === 'game' && session && session.online) {
    netGame(f, dt);
    consumed = true;
  } else if (app === 'game' && session) {
    const two = session.twoPlayer;
    if (f.pressed.Menu || ((two || session.settings.coop) && input2.frame.pressed.Menu)) { pausedBy = two ? (f.pressed.Menu ? session.p1Team : 1 - session.p1Team) : null; pause(); input.consume(); input2.consume(); requestAnimationFrame(frame); return; }
    if (!session.skip && session.moments && session.humanTeams.length === 1 && momentOver(session)) beginSkip('moment');
    if (first === 'drive' && app === 'game' && session.state === 'playcall') {
      const m = session.match;
      if (m.possession === session.humanTeam && m.phase === 'scrimmage') firstHad = true;
      else if (firstHad && m.phase !== 'try') endFirstDrive();
    }
    if (session.skip) { runSkip(); acc = 0; input.consume(); input2.consume(); requestAnimationFrame(frame); return; }
    // Automatic replay of a big play once the play-call screen is up.
    if (first === 'drive') autoReplayPending = false; // a first-time player is waiting to play, not to watch it again
    if (autoReplayPending && session.state === 'playcall' && session.lastReplay) {
      const kind = autoReplayPending;
      autoReplayPending = false;
      startReplay(true, null, kind); input.consume(); requestAnimationFrame(frame); return;
    }
    // At the line (the owner's layout): D-pad ▲ / ▼ zoom the camera in / out, ◀ coach vision (the play art stays up).
    const atLine = session.state === 'presnap' && session.sim?.state === 'presnap' && !session.sim.kickLook && !pcOpenNow() && !session.audible;
    if (atLine && (f.pressed.Up || f.pressed.Down)) {
      prefs.camZoom = Math.round(Math.max(0.8, Math.min(1.3, (prefs.camZoom || 1) + (f.pressed.Up ? -0.1 : 0.1))) * 10) / 10;
      savePrefs(prefs); applyCamera();
      hud.ticker(`Camera zoom ${Math.round(100 / prefs.camZoom)}%`);
    }
    if (atLine && f.pressed.Left) coachVision = !coachVision;
    // RS click on the play-call screen: instant replay of the last play (at the line RS is the pre-play menu).
    if (f.pressed.RS && !TOUCH && session.lastReplay && // a phone's RS here is SPIKE (replay is in Pause)
         (pcOpenNow() || session.state === 'playcall')) {
      startReplay(); input.consume(); requestAnimationFrame(frame); return;
    }
    // Play-call screen.
    const p1 = session.p1Team ?? 0; // 2 players: the game team player 1 has (0 home, 1 away)
    // The huddle forms first, then the play-call screen opens (A opens it at once; Y no-huddle, B spike and View timeout work meanwhile).
    // A close-up or a sideline scene that is on (or about to be) also comes first; A skips it.
    const sideShot = renderer.boardT > 0 && (renderer.boardKind === 'scene' || renderer.boardKind === 'coach');
    const cutOn = !!sceneCut || renderer.presentation.closeUp || (sideShot && renderer.boardHold);
    let gathering = session.state === 'playcall' && !session.watching && huddleSkip !== session.sim && (cutOn || [0, 1].some((t) => session.isHuman(t) && renderer.presentation.gathering(t)));
    huddleHeld = gathering ? huddleHeld + dt : 0;
    if (huddleHeld > 10) gathering = false; // whatever stuck, the play menu still comes
    if (gathering) {
      const g = two ? { perTeam: true, [p1]: f, [1 - p1]: input2.frame } : f;
      if (f.pressed.A || (two && input2.frame.pressed.A)) {
        huddleSkip = session.sim; sceneCut = null; renderer.presentation.spot = null;
        if (sideShot) renderer.boardT = 0;
      }
      session.postQuick(g);
      if (session.quick?.kind || session.quick?.timeout != null) session.applyQuick();
    }
    if (two) {
      // Split screen: player 1's panel at the bottom, player 2's at the top, each on its own controller, at the same time.
      // UPDATE 5.8: the offense calls first; the defense's half shows a waiting card, then the offense's personnel and a
      // 15 s clock. On a no-huddle the defense's half stays up at the line (same personnel) until the snap.
      for (const [pc, team, fr] of [[playcall, p1, f], [playcall2, 1 - p1, input2.frame]]) {
        const need = session.needsCallFrom(team), wait = session.waitingForOffense(team);
        if (!gathering && (need || wait) && (!pc.open || pc.waiting !== wait)) pc.show(session, (play) => session.humanChooseFor(team, play), team, { waiting: wait });
        if (pc.open && !need && !wait) pc.hide();
        if (pc.open) pc.update(fr, dt);
      }
    } else {
      const opp = session.oppPhase === 1; // practice: now picking the opponent's play
      // A phone does not choose a kickoff: it just lines one up (the menu is for a late game you're losing, where an onside kick matters).
      const m = session.match, autoKick = TOUCH && !gathering && !opp && m.phase === 'kickoff' && session.needsHumanCall && session.calls(session.offTeam) && !(m.quarter >= 4 && m.score[session.offTeam] < m.score[1 - session.offTeam]);
      if (autoKick) session.humanChoose(getOffPlay('st_kickoff'));
      if (!gathering && session.needsHumanCall && (!playcall.open || playcall.opp !== opp)) { playcall.show(session, (play) => session.humanChoose(play), opp ? 1 - session.humanTeam : null, opp ? { full: true } : { onSkipDefense: TOUCH && canSkip(session) && m.phase === 'scrimmage' ? () => beginSkip('offense') : null }); playcall.opp = opp; }
      if (playcall.open && !session.needsHumanCall) playcall.hide();
      if (playcall.open) playcall.update(f, dt);
    }
    if (sideShot && renderer.boardHold && !two && playcall.open) playcall.hide(); // a timeout taken from the screen: the coach, then the screen again
    const pcOpen = playcall.open || playcall2.open;
    // 2 players: hold D-pad ▲ to see a pre-snap menu (only the pad of the player whose menu it is).
    hud.peek = !!(two && session.audible && (session.audible.team === p1 ? f : input2.frame).down?.Up);
    if (session.sim) session.sim.fakeLook = session.sim.state === 'presnap' && !!session.sim.offPlay?.fake; // a fake dresses like the kick
    // Co-op: player 2's frame rides along (PlaySim runs his man with it, sim.withCoop).
    const gameInput = two ? { perTeam: true, [p1]: f, [1 - p1]: input2.frame } : session.settings.coop && input2.connected ? { ...f, coop: input2.frame } : f;
    // Career: snaps your player sits out are simmed headless (session.fast) in a few seconds, up to the next snap he's
    // in, or to the final whistle if he never goes in (the owner's call); a card says so meanwhile.
    if (careerAhead()) {
      session.fast = true; skipping = true;
      const t0 = performance.now();
      while (careerAhead() && performance.now() - t0 < 60) {
        for (let k = 0; k < 120 && careerAhead(); k++) {
          session.tick(STEP, null);
          for (const e of session.events.splice(0)) { if (e.type === 'gameOver') onSessionEvent(e); else if (e.type === 'playcall') keepGame(); } // or Resume goes back to the kickoff
        }
      }
      if (!careerAhead()) { session.fast = false; skipping = false; }
      acc = 0;
      hud.skipCard(skipping ? session : null);
      if (skipping) input.consume();
    } else if (skipping) { skipping = false; session.fast = false; hud.skipCard(null); }
    if (turnFreeze && (turnFreeze.sim !== session.sim || (!(turnFreeze.wait > 0) && (turnFreeze.t -= dt) <= 0))) turnFreeze = null;
    const frozen = !!turnFreeze && !(turnFreeze.wait > 0);
    if (hitSlow && (hitSlow.sim !== session.sim || (hitSlow.t += dt) >= HIT_SLOW)) hitSlow = null;
    if (halfWalk > 0 && (halfWalk -= dt) <= 0) showHalftimeBoard();
    if (halfWalk <= 0 && renderer.presentation.walkT != null) renderer.presentation.walkT = null;
    const sp = frozen || halfWalk > 0 ? 0 : session.watching && session.state !== 'playcall' ? Math.max(speed, 4) : speed * slowK();
    acc += dt * sp;
    let steps = 0;
    // Events raised between ticks (a timeout from the play-call screen, audibles, the hard count) would otherwise be
    // wiped by the next tick before anyone saw them: handle them first. Each tick's own events are cleared once read.
    for (const e of session.events.splice(0)) onSessionEvent(e);
    // The owner: never snap while a cut-away (a face close-up, the huddle push-in, the crowd...) is on screen or the camera is
    // still swinging back from it: the session holds the snap; a human's A at the line ends the cut at once (the next A snaps).
    // Not online / watched games (the hold must be the same on every computer).
    if (session.state === 'presnap' && !session.online && !session.watching && !session.fast) {
      if (renderer.boardT > 0 && gameInput?.pressed?.A && !pcOpen) renderer.boardT = 0;
      camSettle = renderer.boardT > 0 || renderer.rig.flying ? 0 : camSettle + dt;
      session.holdSnap = camSettle < 0.45;
    } else { session.holdSnap = false; camSettle = 9; }
    // Everyone gets to the huddle before the next play is set (A skips the wait). Offline only, like the hold above.
    if (gameInput?.pressed?.A && session.state === 'playcall' && !pcOpen) huddleSkip = session.sim;
    session.holdHuddle = speed <= 1.5 && !session.online && !session.watching && !session.fast && !session.drill && renderer.presentation.forming(session); // A / a tap opens the play screen early, but never snaps without them
    // 2 players: only the pad whose panel is open is held back (a no-huddle defense picking at the line mustn't freeze the
    // offense's snap).
    const tickInput = two ? { perTeam: true, [p1]: playcall.open ? null : f, [1 - p1]: playcall2.open ? null : input2.frame } : pcOpen ? null : gameInput;
    while (acc >= STEP && steps < 6 * sp) {
      session.tick(STEP, tickInput);
      for (const e of session.events.splice(0)) onSessionEvent(e);
      if (two) { if (!playcall.open) input.consume(); if (!playcall2.open) input2.consume(); }
      else if (!pcOpen) { input.consume(); input2.consume(); }
      if (turnFreeze?.wait > 0) turnFreeze.wait -= STEP;
      if (turnFreeze && !(turnFreeze.wait > 0)) { acc = 0; break; } // the change-of-possession freeze starts on this frame
      acc -= STEP;
      steps++;
      if (app !== 'game') break;
    }
    if (steps >= 6 * sp) acc = 0;
    if (!two) pocketWarn(dt);
    // Quick-start card: hide after three plays. (Counted by plays: the sim's 'snap' event is cleared by its next tick
    // before the session copies it.)
    if (firstHelp && session.plays >= firstHelp) { firstHelp = 0; hud.quickstart(false); }
    if (celWheel) {
      const cf = two ? (celWheel.team === p1 ? f : input2.frame) : f;
      celWheel.t += dt;
      const tapped = input.touch?.celPick;
      if (tapped) input.touch.celPick = null;
      const pick = celWheel.picked ? null : tapped ? tapped : cf.ry < -0.6 ? 'dance' : cf.rx < -0.6 ? 'flex' : cf.rx > 0.6 ? 'spike' : cf.ry > 0.6 ? 'team' : null;
      if (pick) { renderer.presentation.pickCelebration(pick); celWheel.picked = pick; celWheel.t = Math.max(celWheel.t, (input.touch ? 4 : 2.4) - 0.6); } // lit for 0.6 s
      hud.celWheel(true, 1 - celWheel.t / (input.touch ? 4 : 2.4), celWheel.picked);
      if (celWheel.t > (input.touch ? 4 : 2.4) || !renderer.presentation.cel) { celWheel = null; hud.celWheel(false); }
    }
    consumed = pcOpen;
  }

  // ---- Render ----
  const animRate = app === 'replay' ? (replay?.playing ? (replay.speed ?? 1) * (1 - 0.55 * (replay.push || 0)) : 0) : app === 'game' && session ? (turnFreeze && !(turnFreeze.wait > 0) ? 0 : session.watching && session.state !== 'playcall' ? Math.max(speed, 4) : speed * slowK()) : app === 'paused' ? 0 : 1;
  // A replay's bodies follow its own clock, scrubbed too: held or wound back they used to keep their last shape (men lying down while the pass was in the air).
  const rt = app === 'replay' && replay ? replay.player.t : null, moved = rt === null || replay._at == null ? 0 : rt - replay._at;
  if (rt !== null) replay._at = rt;
  if (moved < 0) renderer.players.freshPoses();
  animTime += animRate || rt === null ? dt * animRate : Math.abs(moved);
  renderer.players.countDowns = app === 'game' && !!session && !session.practice && !session.watching; // dirt progression: falls this game
  const sim = session?.sim || null;
  const shown = session ? session.lineup() : null; // the play, or the lineup waiting for the first call
  if (app !== 'replay' && shown !== lastSim) {
    // Uniforms get dirty over the game: mud in rain / snow, grass stains otherwise (repainted once per play).
    const m = session.match, wt = session.settings.weather?.type;
    const prog = Math.min(1, ((Math.min(m.quarter, 4) - 1) + (1 - m.clock / Math.max(1, m.quarterLength || 300))) / 4);
    renderer.players.dirt = session.practice ? 0 : prog * (wt === 'rain' ? 0.9 : wt === 'snow' ? 0.6 : 0.45 * prog); // dry games: clean until late
    renderer.players.mud = wt === 'rain' || wt === 'snow';
    renderer.players.setSnow(wt === 'snow' && !session.practice ? 0.25 + 0.55 * prog : 0); // snow settling on the players
    renderer.stadium.setSnowDepth?.(wt === 'snow' ? 0.35 + 0.65 * (session.practice ? 0.5 : prog) : 0); // the field whitens as it keeps coming down
    // Sweat: skin gets glossier as the game wears on (and right away in the rain).
    renderer.players.setWet(wt === 'rain' ? 0.55 + 0.45 * prog : 0); // soaked uniforms in the rain
    renderer.players.setSweat(session.practice ? 0.2 : Math.min(1, prog * 0.9 + (wt === 'rain' ? 0.5 : 0)));
    if (shown) renderer.players.setColors(shown, session.teams);
    lastSim = shown;
  }
  const alpha = Math.min(1, acc / STEP);
  if (app === 'intro' && intro && session) {
    const m = session.match;
    if (shown) renderer.drawSim(shown, alpha, animTime, session); else renderer.hidePlayers();
    renderer.lines.set(null, null);
    renderer.setAim(null);
    renderer.presentation.introT = intro.t; renderer.lampsOn(intro.t);
    const coach = renderer.presentation.bench?.find((b) => b.coach && b.team === 0) || null;
    const sh = introShot(intro.t, shown ? shown.losX : m.xOf(m.possession, 35), m.dirOf(m.possession), coach);
    const shot = shotAt(intro.t);
    if (shot !== intro.shot) {
      intro.shot = shot;
      const h = session.teams[0];
      const cap = SHOTS[shot]?.caption;
      hud.introCaption(cap === 'runout' ? `Here come the ${h.name}` : cap === 'crowd' ? `${h.stadium?.name || `${h.city} Stadium`} is rocking` : null);
      if (cap === 'runout') hud.logoCard(h);
      if (shot === 0) hud.introCard('weather', h, weatherInfo(h, session));
      else hud.introCard(cap === 'coach' ? 'coach' : cap === 'kickoff' ? 'qb' : null, h, cap === 'coach' ? coachInfo(h) : qbInfo(h));
    }
    // X1: both teams' starting lineups, 3 s each, over the run-out and the coach shot (home first).
    { const lk = intro.t >= 3.2 && intro.t < 6.2 ? 0 : intro.t >= 6.4 && intro.t < 9.4 ? 1 : -1;
      if (lk !== intro.lu) { intro.lu = lk; if (lk < 0) hud.lineupCard(null); else { const t = session.teams[lk], L = lineupOf(t); hud.lineupCard(t, L.off, L.def); } } }
    renderer.renderShot(dt, sh.pos, sh.look, 0.6);
  } else if (app === 'toss' && toss && session) {
    const isim = shown;
    renderer.presentation.tossT = toss.t;
    renderer.drawSim(isim, alpha, animTime, session);
    renderer.lines.set(null, null);
    renderer.setAim(null);
    // The coin: held in the referee's right hand, flicked up at TOSS_UP, turning over and back into his hand at TOSS_LAND.
    const hand = renderer.players.hands[isim.players.length]?.[1];
    if (hand && toss.t > 0.9) {
      toss.hand ||= hand.clone();
      const live = hand.clone(); live.y += 0.05;
      if (toss.t < TOSS_UP) { toss.hand.copy(live); renderer.setCoin(live, 0); }
      else if (toss.t < TOSS_LAND) {
        const u = (toss.t - TOSS_UP) / (TOSS_LAND - TOSS_UP);
        const p = toss.hand.clone().lerp(live, u); p.y += 4 * 1.05 * u * (1 - u);
        renderer.setCoin(p, Math.round(7) * u);
      } else renderer.setCoin(live, 0);
    } else renderer.setCoin(null);
    if (!toss.caption && toss.t >= TOSS_LAND + 0.2) {
      toss.caption = true;
      const w = tossInfo?.winner, nm = w === undefined ? '' : `${session.teams[w].city} ${session.teams[w].name}`;
      hud.introCaption(nm && tossInfo.what ? `${nm} win the toss and ${tossInfo.what}` : nm ? `${nm} win the toss` : null);
    }
    const sh = tossShot(toss.t);
    renderer.renderShot(dt, sh.pos, sh.look, 0.4);
  } else if (app === 'replay' && replay) {
    renderer.drawSim(replay.player.ghost, replay.alpha ?? 0, animTime);
    renderer.lines.set(null, null);
    renderer.setAim(null);
    const tp = replay.path?.filter((q) => q.t <= replay.player.t); if (tp?.length) tp.push(replay.player.focus()); // ends at the ball
    renderer.playArt.update(tp?.length > 1 ? { lines: [{ pts: tp, color: '#ffd23a', head: true, width: 0.45 }], zones: [] } : null, tp?.length > 1 ? dt : 1);
    if (REPLAY_ANGLES[replay.angle].pylon) renderer.renderPylon(dt, replay.player.focus(), replay.pylon, replay.fresh);
    else {
      const at = replay.player.focus();
      if (replay.pan) { at.x += replay.pan.x; at.z += replay.pan.z; }
      renderer.renderReplay(dt, at, replay.yaw, replay.pitch, replay.dist * (1 - 0.3 * (replay.push || 0)), replay.fresh, replay.dof);
    }
    replay.fresh = false;
    hud.replayView({ t: replay.player.t, duration: replay.player.duration, playing: replay.playing, speed: replay.speed, auto: replay.auto, angle: REPLAY_ANGLES[replay.angle].name, hide: replay.hide, reel: !!replay.reel, dof: renderer.hasDof(), canClip: !replay.reel && canClip(), clipping: !!replay.clip });
    replay.clip?.frame(); // right after the draw: the WebGL picture is only there until the browser shows it
  } else if (session && app !== 'menu' && !(app === 'over' && finalCut)) { // the final cut draws in the branch below
    const m = session.match;
    if (shown) renderer.drawSim(shown, alpha, animTime, session); else renderer.hidePlayers();
    const scrim = m.phase === 'scrimmage';
    const losX = sim ? sim.losX : m.xOf(m.possession, m.yardLine);
    if (m.measuring) renderer.lines.set(null, null); else renderer.lines.set(scrim ? m.xOf(m.possession, m.yardLine) : null, scrim && m.firstYL < 100 ? m.xOf(m.possession, m.firstYL) : null, scrim ? m.down : null);
    renderer.setAim(session.state === 'playcall' ? null : sim);
    // One player: hold RT at the line to see your play drawn on the field. It takes a fresh press at the line: a
    // trigger still held from the last play (sprinting) or one that never reads as released doesn't pull the camera.
    const rtNow = input.frame.rt || 0;
    if (sim !== artSim) { // a re-line-up (hot route, audible) keeps the art up if it was showing; a new play needs a fresh press
      if (!(artView && sim?.state === 'presnap')) { artReleased = false; coachVision = false; }
      artSim = sim; renderer.playArt.t = 0;
    }
    if (rtNow < 0.25) artReleased = true;
    const showArt = sim && artReleased && !session.twoPlayer && !session.watching && !pcOpenNow() && session.state === 'presnap' && sim.state === 'presnap'
      && session.humanTeam !== null && session.humanTeam !== undefined && ((input.frame.rt || 0) > 0.5 || coachVision) && !SPECIAL_ART.has(sim.offPlay.type);
    // The ring under your defender turns gold when the button is worth pressing (keys, pad and phone).
    renderer.players.cue = !!sim && app === 'game' && !session.twoPlayer && !session.watching && !session.coach && !!defTap(sim, sim.players[sim.controlledId]);
    // Playing a defender: his own man / zone / rush stays drawn until the ball is out (no RT needed).
    // Two players on one screen: the defender's job shows only once the ball is snapped (nothing gives a call away at the line).
    // Career: your own man's job is drawn and said without asking (a new player didn't know what to do).
    const mine = sim && !pcOpenNow() ? careerMan() : null;
    hud.job(mine ? careerLine(sim, mine) : pcOpenNow() ? null : deskLine());
    if (mine && sim.state === 'presnap') careerGuide = userArt(sim, mine);
    else if (!mine || sim.passThrown || sim.state !== 'live') careerGuide = null;
    // A phone has no trigger to hold: your routes are drawn at the line, the camera stays where it is.
    const phoneArt = TOUCH && sim && !session.twoPlayer && !session.watching && session.lock === null && !pcOpenNow() && session.state === 'presnap' && sim.state === 'presnap' && session.humanSide === 'offense' && !SPECIAL_ART.has(sim.offPlay.type);
    const art = mine && careerGuide && mine.team === sim.offIdx ? careerGuide : showArt || phoneArt ? playArt(sim, session.humanTeam) : !sim || session.watching || pcOpenNow() ? null : session.twoPlayer ? (sim.state === 'live' ? userArt(sim, sim.players[sim.controlled[sim.defIdx]]) : null)
      : session.humanSide === 'defense' ? userArt(sim, sim.players[sim.controlledId]) : null;
    renderer.playArt.update(art, dt);
    hud.zoneLabels(TOUCH || session.settings.noDelay ? null : art?.zones, renderer); // each zone's name painted over it (DEEP THIRD, HOOK MIDDLE, CURL FLAT...); jargon on a phone
    hud.readout(showArt && session.humanSide === 'offense' && !LESSON_IDS.includes(session.drill?.id) ? coverageRead(sim) : null);
    artView = !!showArt;
    const b = renderer.ball.position;
    const live = sim && sim.state !== 'presnap';
    // Kicks get a wide camera: the whole field while the ball is in the air, pulled back during the return.
    const kickOn = live && sim.isKick && sim.offPlay.type !== 'fg';
    const phase = !live || session.state === 'playcall' ? 'presnap' : kickOn && sim.ball.state === 'kick' ? 'kick' : kickOn && sim.ballLiveRun && sim.state === 'live' ? 'return'
      : sim.ball.state === 'air' || sim.ball.state === 'kick' ? 'air' : sim.state === 'dead' ? 'dead' : 'live';
    let focus;
    if (session.state === 'playcall' || session.state === 'post' || !sim) focus = { x: m.xOf(m.possession, m.yardLine), z: m.phase === 'scrimmage' ? m.ballZ : 0 };
    // Receiving a kickoff: both walls line up 25-35 yards from the tee, so aim there or only the kicker is on screen.
    else if (!live) focus = { x: losX + (dynamicKickoff(sim) && session.humanTeam === sim.defIdx ? sim.dir * 22 : 0), z: sim.ballZ, count: session.state === 'presnap' && !sim.kickLook ? session.presnapT - session.lineupT : 0 };
    else focus = { x: b.x, z: b.z };
    // Career: keep your player in the shot until the ball comes to him (QBs already are).
    const me = live && sim.lockId >= 0 && !session.watching ? sim.players[sim.lockId] : null;
    // Career camera: behind your player during live snaps (Settings → Career camera), or the broadcast view kept
    // between him and the ball. QBs always get the broadcast view.
    // A defender's stick is flipped for this camera (session.lockOn), so he gets it before the snap too.
    // A phone gets a receiver's too: split wide he sat at the screen's edge, under the thumb on the stick.
    const lockedPre = sim && !session.watching && sim.lockId >= 0 && sim.state === 'presnap' && (TOUCH || sim.players[sim.lockId]?.team !== sim.offIdx) ? sim.players[sim.lockId] : null;
    const pc = me || lockedPre;
    const playerCam = pc && pc.slot !== 'QB' && (sim.state === 'live' || lockedPre) && prefs.careerCam !== 'broadcast';
    if (playerCam) focus = { x: pc.x, z: pc.z };
    else if (me && me.slot !== 'QB' && sim.ball.carrier !== me.id && sim.state === 'live') focus = { x: (focus.x + me.x) / 2, z: (focus.z + me.z) / 2 };
    renderer.rig.mode = artView ? 'art' : playerCam ? 'follow' : session.coach && prefs.coachCam !== 'normal' ? 'cable' : camMode();
    // A human returner sees the field from behind himself, facing the coverage coming at him.
    // From the line on (not once the return starts), and the stick follows the camera (sim.camDir) so up = upfield.
    // Two players (Dec 2026, the owner's call): both share one camera, so once a kickoff / punt is away it turns around for the
    // returner (camera and stick both), so he sees what's in front of him.
    const humanReturn = sim && sim.isKick && sim.offPlay.type !== 'fg' && !session.watching && !session.coach && !session.online
      && (session.humanSide === 'defense' || (session.twoPlayer && sim.kick?.launched));
    if (humanReturn && sim.camDir !== -sim.dir) sim.camDir = -sim.dir;
    // Your kick, the computer returns it: once it's away the shot and the stick turn behind the returner too (the owner, Dec 26).
    // Online stays behind the coverage: the stick there is in the shared sim, one player can't turn it.
    const covering = session.humanSide === 'offense' && !session.watching, stayBack = covering && (session.online || session.coach);
    const flipped = sim && sim.turnCam && sim.state !== 'presnap'; // after the whistle too: stays with the team that now has the ball (the owner, Dec 15)
    let camDir = flipped ? -sim.dir : playerCam ? (pc.team === sim.offIdx ? sim.dir : -sim.dir) : humanReturn ? -sim.dir : m.dirOf(m.possession);
    // While the kick is in the air, a human returner's camera stays on him (behind him, looking at the ball coming
    // down onto the marker), so he can choose to field it, back off or let it bounce.
    let camPhase = phase;
    if (humanReturn && phase === 'kick' && sim.ball.bounces === 0) {
      const r = sim.players[session.twoPlayer ? sim.controlled[sim.defIdx] ?? -1 : sim.controlledId];
      if (r) { focus = { x: r.x - sim.dir * 5, z: r.z * 0.8, fast: true, ball: sim.ball.state === 'kick' ? sim.ball : null }; camPhase = 'return'; }
    }
    // JG9: a human's return run: the shot leads him by his speed upfield (up to 4 yds), so he sees the lanes coming
    if (humanReturn && phase === 'return' && sim.ball.state === 'held') { const c = sim.players[sim.ball.carrier]; if (c) focus = { ...focus, lead: Math.max(0, Math.min(4, -c.vx * sim.dir * 0.4)) }; }
    // Kickoffs / punts (Dec 2026, E4 / E5): a high camera behind the kicking team that follows the ball, then drops behind the returner
    // (eased in camera.js). Not for a human returner (his own camera above), 2-player (one shared camera), watched snaps or replays.
    if (kickOn && sim.offPlay.kick !== 'onside' && !humanReturn && !session.twoPlayer && !session.watching && renderer.rig.mode === 'broadcast'
      && (phase === 'kick' || phase === 'air' || phase === 'return' || phase === 'dead' || sim.offPlay.type === 'punt') && (sim.state === 'live' || sim.state === 'dead')) {
      const rc = sim.ballLiveRun && sim.ball.carrier >= 0 ? sim.players[sim.ball.carrier] : null;
      const settle = sim.state !== 'live';
      if (rc || !settle || sim.ball.state === 'kick' || sim.ball.state === 'air' || sim.ball.state === 'held') {
        camPhase = 'kickcam';
        // The owner: the shot goes to the returner as soon as the ball is kicked (not after the catch): the deep man nearest the ball.
        let rr = rc;
        if (!rr && sim.kick?.launched && (sim.ball.state === 'kick' || sim.ball.state === 'loose') && !settle) {
          let bd = 1e9;
          for (const q of sim.players) if (q.team === sim.defIdx && q.task?.type === 'returner') { const d = Math.hypot(q.x - b.x, q.z - b.z); if (d < bd) { bd = d; rr = q; } }
        }
        if (covering && !stayBack && rr && sim.kick?.launched) camDir = sim.camDir = -sim.dir;
        focus = { x: b.x, z: b.z, y: b.y, kc: { kd: sim.dir, punt: sim.offPlay.type === 'punt', launched: !!sim.kick?.launched, run: !!rr && !stayBack, flying: !!sim.kick?.launched && sim.ball.state === 'kick' && !sim.ball.bounces,
          me: stayBack && rc ? sim.players[sim.controlledId]?.x : undefined,
          rx: rr ? rr.x : undefined, rz: rr ? rr.z : undefined, vx: rc && !settle ? rc.vx : 0, vz: rc && !settle ? rc.vz : 0, settle } };
      }
    }
    // Punts (the owner: the punter wasn't in the shot, real or fake): at the line and until the kick is away (a real punt), the kick
    // camera sits behind the PUNTER, not the ball, so he's in view; a fake goes back to the broadcast view at the snap.
    const puntLook = sim && (sim.offPlay?.type === 'punt' || (sim.kickLook && sim.offPlay?.fake === 'punt'));
    if (puntLook && session.state !== 'playcall' && !session.watching && !session.twoPlayer && renderer.rig.mode === 'broadcast'
      && !sim.kick?.launched && (sim.state === 'presnap' || (sim.offPlay.type === 'punt' && sim.state === 'live'))) {
      const pu = sim.players.find((q) => q.team === sim.offIdx && q.slot === 'P');
      if (pu) { camPhase = 'kickcam'; focus = { x: b.x, z: b.z, y: b.y, kc: { kd: sim.dir, punt: true, launched: false, run: false, px: pu.x, settle: false } }; }
    }
    // Field goals and PATs (not fakes): low behind the kicker with the uprights ahead, from the line-up through the kick, like
    // a TV game's kick shot. A block or a fumble (the ball comes loose) goes back to the broadcast view for the rest of the play.
    if (sim && sim.offPlay?.type === 'fg' && sim.ball.state === 'loose') fgBroke = sim;
    if (sim && (sim.offPlay?.type === 'fg' || (sim.fakeLook && sim.offPlay.fake === 'fg')) && fgBroke !== sim && session.state !== 'playcall' && sim.state !== 'finished' && !session.watching) {
      // Once the kick is away the camera follows the ball (camera.js `fg`).
      const kb = sim.kick?.launched && (sim.ball.state === 'kick' || sim.ball.state === 'air') ? sim.ball : null;
      focus = { x: losX, z: sim.ballZ, ball: kb ? { x: kb.x, y: kb.y, z: kb.z } : null, fast: !!kb }; camPhase = 'fg';
    }
    // Breakaway (Dec 2026, HANDOFF step 4: the 2004-era clips): once a ball carrier on a scrimmage play is 12+ yds past the line with
    // nobody within 6 yds in front of him, the broadcast camera drops into a low chase shot from the side, behind him with the
    // pursuit in frame, until the play is over. Stays put for a human runner's stick (sim.camDir is unchanged).
    if (sim && sim.state === 'live' && breakaway !== sim && !sim.isKick && camPhase === 'live' && renderer.rig.mode === 'broadcast'
      && sim.ball.state === 'held' && sim.ball.carrier >= 0 && !session.watching) {
      const c = sim.players[sim.ball.carrier];
      const past = (c.x - sim.losX) * sim.dir;
      if (past > 12 && c.state === 'active' && !sim.players.some((d) => d.team !== c.team && d.state === 'active'
        && (d.x - c.x) * sim.dir > -0.5 && Math.hypot(d.x - c.x, d.z - c.z) < 6)) { breakaway = sim; breakSide = (c.z >= 0 ? 1 : -1) * (Math.abs(c.z) > 13 ? -1 : 1); } // near a sideline: from the field side (not among the bench)
    }
    // N12: a punt / kickoff returner 10+ yds upfield of where the return began with nobody within 5 yds in front of him gets the
    // same side-on chase shot (CPU or human returner; the stick keeps following `camDir`).
    if (sim && sim.isKick && sim.offPlay.type !== 'fg' && sim.state === 'live' && sim.ballLiveRun && sim.ball.state === 'held' && sim.ball.carrier >= 0) {
      const c = sim.players[sim.ball.carrier];
      if (!retStart || retStart.sim !== sim) retStart = { sim, x: c.x };
      const up = -sim.dir; // the returner runs toward the kicking team's end
      if (breakaway !== sim && cutsOk() && !session.twoPlayer && !session.watching && !stayBack && renderer.rig.mode === 'broadcast' && c.team !== sim.offIdx && c.state === 'active'
        && (c.x - retStart.x) * up >= 10 && !sim.players.some((d) => d.team !== c.team && d.state === 'active' && (d.x - c.x) * up > -0.5 && Math.hypot(d.x - c.x, d.z - c.z) < 5)) {
        breakaway = sim; breakSide = (c.z >= 0 ? 1 : -1) * (Math.abs(c.z) > 13 ? -1 : 1);
      }
    }
    if (breakaway === sim && sim && (sim.state === 'live' || sim.state === 'dead') && renderer.rig.mode === 'broadcast' && camPhase !== 'fg') {
      camPhase = 'breakaway';
      focus = { x: b.x, z: b.z, side: breakSide };
      if (sim.isKick) focus.dir = -sim.dir; // a return runs the other way
    }
    // N8: goal-line snaps (ball inside the 3) in a human game: once the carrier is within 4 yds of the goal line the camera drops to
    // a low angle from the end zone, looking back out at the pile. Not when the human is carrying (his stick would turn around).
    if (sim && !sim.isKick && sim.state === 'live' && goalSim !== sim && cutsOk() && !session.twoPlayer && renderer.rig.mode === 'broadcast'
      && 50 - sim.losX * sim.dir <= 3 && sim.ball.state === 'held' && sim.ball.carrier >= 0) {
      const c = sim.players[sim.ball.carrier];
      if (c && 50 - c.x * sim.dir <= 4 && 50 - c.x * sim.dir > -2 && sim.controlledId !== c.id && !session.lock) goalSim = sim;
    }
    if (goalSim === sim && sim?.state === 'dead' && /* after the whistle: turning round to face the pile mid-run lost the play */ renderer.rig.mode === 'broadcast' && !sim.result?.touchdown
      && (camPhase === 'live' || camPhase === 'carry' || camPhase === 'dead')) {
      camPhase = 'goalline';
      focus = { x: b.x, z: b.z, dir: sim.dir };
    }
    // JI7: a safety: the same low end-zone shot, from the end zone the offense was backed up into
    if (sim?.state === 'dead' && sim.result?.safety && !sim.isKick && cutsOk() && !session.twoPlayer && renderer.rig.mode === 'broadcast' && (camPhase === 'carry' || camPhase === 'dead' || camPhase === 'live')) {
      camPhase = 'goalline';
      focus = { x: b.x, z: b.z, dir: -sim.dir };
    }
    // Carry shot (Dec 2026, the owner's reference clips): once a ball carrier is past the line (or any carrier who isn't the passer in
    // the pocket), the broadcast camera comes down behind him and swings with his path; after the whistle it holds on the pile.
    if (sim && renderer.rig.mode === 'broadcast' && camPhase === 'live' && sim.state === 'live' && sim.ball.state === 'held' && sim.ball.carrier >= 0) {
      const c = sim.players[sim.ball.carrier];
      if (c && c.task?.type !== 'qb_pass' && !sim.isKick && (c.x - sim.losX) * sim.dir > 0.5) carrySim = sim;
    }
    // E1: a sack or a tackle behind / at the line never got the carry shot; after the whistle the camera still comes down and pushes
    // in on the pile (settle framing), turned with the play.
    if (sim && carrySim !== sim && renderer.rig.mode === 'broadcast' && camPhase === 'dead' && !sim.isKick && sim.result && sim.result.reason === 'tackle' && !sim.result.touchdown && !sim.result.turnover) carrySim = sim;
    if (carrySim === sim && sim && renderer.rig.mode === 'broadcast' && (camPhase === 'live' || camPhase === 'dead' || camPhase === 'return')) {
      const c = sim.ball.carrier >= 0 ? sim.players[sim.ball.carrier] : null;
      const settle = sim.state !== 'live' || !c;
      camPhase = 'carry';
      focus = { x: b.x, z: b.z, vx: settle ? 0 : c.vx, vz: settle ? 0 : c.vz, settle };
    }
    if (sim && sim.offPlay?.kick === 'onside' && sim.state !== 'presnap' && session.state !== 'playcall' && breakaway !== sim && renderer.rig.mode === 'broadcast') {
      camPhase = 'onside';
      focus = { x: b.x, z: b.z, dir: sim.camDir };
    }
    if (focus && sim?.result?.touchdown != null && (camPhase === 'carry' || camPhase === 'breakaway' || camPhase === 'kickcam')) focus.td = true; // camera.js holds the follow a beat before the celebration shot
    if (camPhase === 'air' && sim?.ball.target && sim.ball.T > 0 && !sim.isKick) {
      const qb = sim.players.find((p) => p.slot === 'QB' && p.team === sim.offIdx), bt = sim.ball.target, ox = qb ? qb.x : sim.losX, oz = qb ? qb.z : sim.ballZ;
      focus.air = { k: Math.min(1, sim.ball.t / sim.ball.T), ang: Math.atan2(bt.z - oz, (bt.x - ox) * camDir), deep: Math.hypot(bt.x - ox, bt.z - oz) > 25, side: Math.abs(bt.z) > 17 && Math.hypot(bt.x - ox, bt.z - oz) <= 25 };
      if (Math.abs(bt.z) > 21) sideCatch = sim;
    }
    if (camPhase === 'carry' && sideCatch === sim && Math.abs(sim.ball.z) > 21) focus.tight = true;
    // A sneak ends under a pile: look down into it, or the passer is gone behind the men on top.
    if (focus && sim?.offPlay?.push && sim.state !== 'presnap' && session.state !== 'playcall') focus.over = 3.5;
    // The home crowd gets on its feet when the visitors are at the line on a big down (penalties.js crowdNoise).
    const noise = !live && !session.practice ? crowdNoise(m) : 0;
    // Live: the crowd builds as a runner gets into the open (yards past the line), on top of the ball being in the air.
    let gainX = 0;
    if (sim && sim.state === 'live' && sim.ball.state === 'held' && sim.ball.carrier >= 0 && !sim.isKick) gainX = (sim.players[sim.ball.carrier].x - sim.losX) * sim.dir;
    else if (sim && sim.state === 'live' && sim.isKick && sim.ballLiveRun && sim.ball.carrier >= 0) gainX = 12; // a return under way
    const excite = sim && sim.state === 'live' ? Math.min(1, 0.35 + (sim.ball.state === 'air' ? 0.3 : 0) + Math.max(0, gainX - 6) / 28) : hud.bannerT > 0 || hud.tdUp || renderer.boardKind === 'crowd' && renderer.boardT > 0 ? 1 : 0.15 + noise * 0.7;
    if (tdCut && (session.state !== 'post' || app !== 'game')) tdCut = null; // skipped / moved on
    else if (tdCut && (tdCut.t -= dt) <= 0 && !renderer.presentation.cel) { /* never in the middle of the celebration (the owner: janky) */ if (ledger.take(['crowd'])) renderer.crowdShot(tdCut.side, 1.3); walkCut = cutsOk() && !session.twoPlayer && ledger.take(['walkOff']) ? { t: 0, team: m.possession } : null; tdCut = null; }
    // AP8: after the crowd cut, a sideline shot of the scorers walking back (camera only: the session's own timing is unchanged).
    if (walkCut && (!cutsOk() || session.state === 'presnap' || session.state === 'live')) walkCut = null;
    else if (walkCut && !(renderer.boardT > 0) && (walkCut.t -= dt) <= 0) { renderer.walkShot(walkCut.team, 1.5); walkCut = null; }
    if (renderer.boardKind === 'walk' && renderer.boardT > 0 && (session.state === 'presnap' || session.state === 'live')) renderer.boardT = 0;
    if (renderer.boardKind === 'crowd' && renderer.boardT > 0 && session.state !== 'post') renderer.boardT = 0;
    if (breakCut) {
      if (!cutsOk() || session.state === 'live') breakCut = null; // the next snap came first
      else if ((breakCut.t -= dt) <= 0) {
        const b = breakCut;
        breakCut = null;
        if (renderer.boardT > 0 || tdCut) { /* another cut-away is up */ }
        else if (b.coach) renderer.coachShot(m.possession, 2.2, 'hc');
        else renderer.craneShot(breakN % 2 ? -1 : 1, breakN++ % 3 === 1 ? -1 : 1, 2.5);
      }
    }
    if (waterCut && (!cutsOk() || session.state !== 'playcall')) waterCut = null;
    else if (waterCut && (waterCut.t -= dt) <= 0 && !(renderer.boardT > 0)) { renderer.waterShot(waterCut.team); waterCut = null; }
    // A sideline scene, once the celebration's close-up is over (never over another cut-away).
    if (sceneCut && (!cutsOk() || session.state === 'live' || session.state === 'presnap')) sceneCut = null;
    else if (sceneCut && (sceneCut.t -= dt) <= 0 && !renderer.presentation.closeUp) {
      const s = sceneCut, pr = renderer.presentation;
      sceneCut = null;
      if (!(renderer.boardT > 0) && !tdCut && !breakCut) {
        // The least seen scene that fits and hasn't been on this game; none left = no cut.
        const oc = m.possession === s.team, t = session.teams[s.team], c = t.coaches?.[oc ? 'oc' : 'dc'];
        const name = c && (c.name || [c.first, c.last].filter(Boolean).join(' '));
        const id = ledger.take([...(s.coach ? ['coachUpset'] : []), ...byMood(s.mood), ...(s.mood === 'calm' && name && !pr.closeUp ? ['coord'] : [])], s.mood === 'score'); // the scorer's mob doesn't wait its turn
        if (!id) { /* seen it all */ }
        else if (id === 'coachUpset') { pr.penReact = { team: s.team, t: 0 }; renderer.coachShot(s.team, 2.2, 'hc', true); } // hands up
        else if (id === 'coord') { renderer.coachShot(s.team, 1.6, oc ? 'oc' : 'dc', true); hud.coordCard(t, name, oc ? 'OFFENSIVE COORDINATOR' : 'DEFENSIVE COORDINATOR', 1.6); }
        else { if (s.blame != null) (pr.blame ||= {})[s.team] = s.blame; renderer.sceneShot(s.team, id, sceneN++, s.secs); }
      }
    }
    if ((renderer.boardKind === 'scene' || (renderer.boardKind === 'coach' && renderer.boardHold)) && renderer.boardT > 0 && (session.state === 'presnap' || session.state === 'live')) renderer.boardT = 0;
    // N9 / N10: the first kickoff of each half: a weather establishing shot in rain / snow (first half), a blimp aerial at night.
    if (cutsOk() && !session.twoPlayer && m.phase === 'kickoff' && (m.quarter === 1 || m.quarter === 3) && (session.state === 'playcall' || session.state === 'presnap') && !(renderer.boardT > 0)) {
      const w = session.settings.weather || {};
      if (aerialKey?.s !== session || aerialKey.q !== m.quarter) {
        aerialKey = { s: session, q: m.quarter };
        const wet = m.quarter === 1 && (w.type === 'rain' || w.type === 'snow');
        if ((wet || w.time === 'night') && ledger.take(['aerial'])) renderer.aerialShot(wet || m.quarter === 1 ? 1 : -1, wet, 2.2);
      }
    }
    // X3: third down, a beat after the line sets: that offense's third-down record today (and RED ZONE inside the 20) over its end of the bug.
    if (sim && session.state === 'presnap' && sim.state === 'presnap' && !sim.kickLook && m.phase === 'scrimmage' && m.down === 3 && thirdFor !== session.plays && session.presnapT > 0.5 && gfxOk()) {
      thirdFor = session.plays;
      const T = m.stats?.team?.[m.possession];
      if (T && T.thirdAtt >= 2) hud.stripNote(m.possession, `${m.yardLine >= 80 ? 'RED ZONE · ' : ''}3RD & ${m.toGoText.toUpperCase()}`, `${T.thirdConv} OF ${T.thirdAtt} ON 3RD DOWN TODAY`, 4.5);
    }
    if (!(renderer.boardT > 0 && renderer.boardKind === 'coach' && !renderer.coachHead)) hud.coordCard(null); // the card goes with its shot
    // The play just ended: does it call for a sideline scene? Right after the whistle (or the close-up), never in a hurry.
    if (sim && session.state === 'post' && sceneFor !== sim) {
      sceneFor = sim;
      const pr = renderer.presentation;
      const calm = cutsOk() && !session.twoPlayer && !m.over && !pr.measure && !(crunch(m) && m.clockRunning);
      // Once the try is over: the man who scored, mobbed on the sideline (longer for a late score that decides it).
      const dap = cutsOk() && !session.twoPlayer && !m.over && m.phase === 'kickoff' && pr.scorer?.fresh;
      if (dap) pr.scorer.fresh = false;
      const s = dap ? { mood: 'score', team: pr.scorer.team, secs: m.quarter >= 4 && m.clock < 300 && m.score[pr.scorer.team] > m.score[1 - pr.scorer.team] ? 5.5 : 3.6 }
        : calm && !pr.rushed(session) ? momentScene(sim, m.possession, fumbled?.sim === sim ? fumbled.p : null) : null;
      sceneCut = s && { t: 0.15, ...s };
      // Nothing else to show: every sixth quiet play, a look along your sideline.
      if (!s && calm && session.humanTeam !== null && m.phase === 'scrimmage' && !pr.rushed(session) && !pr.closeUp && !sim.fouls?.length && !sim.injuries?.length && ++quiet >= 6) {
        quiet = 0; sceneCut = { t: 0.15, mood: 'calm', team: session.humanTeam };
      }
    }
    boardFrame(m, dt);
    // Pressure moments: a very small tremble on a crucial kick at the meter, and at the line when the road crowd is really loud.
    if (prefs.pressure !== false && sim && session.state === 'presnap' && !session.fast && !session.watching && !session.practice
      && (sim.kickLook ? session.isHuman(sim.offIdx) && sim.meter?.phase !== 'idle' && sim.cfg.nerve > 1 : sim.offIdx === 1 && session.isHuman(1) && crowdNoise(m) >= LOUD)) renderer.rig.shake = Math.max(renderer.rig.shake, 0.07);
    const played = (Math.min(m.quarter, 4) - 1 + (1 - m.clock / Math.max(1, m.periodLength()))) / 4;
    ledger.at = played;
    renderer.updateLighting(dt, played);
    // Wide view for a human on either side, kicks included (the kicker and the rush / coverage in frame).
    renderer.rig.hurry = Math.max(speed, session.watching && session.state !== 'playcall' ? 4 : 1, sim?.state === 'live' ? 1.4 : 1); // quicker while the play is on
    renderer.rig.wideView = !playerCam && (session.humanSide === 'defense' || session.humanSide === 'offense');
    // Rally towels (Dec 2026): the home crowd twirls them on the visitors' big downs and for ~9 s after a home score.
    if (m.score[0] > (towelScore ?? m.score[0])) towelT = 9;
    if (towelScore != null && m.score[0] + m.score[1] > towelScore + (towelScoreAway ?? 0) && !session.fast && !session.practice) renderer.stadium.crowdWave(Math.sign(sim?.ball?.x || 0) * 55, 0); // the wave starts at the scoring end
    towelScoreAway = m.score[1];
    towelScore = m.score[0];
    towelT = Math.max(0, towelT - dt);
    renderer.stadium.setTowels(session.practice || session.settings.neutral || session.fast ? 0 : towelT > 0 || noise > 0.3 ? 1 : 0);
    { // O9: a blowout late (Q4, a 21+ point margin, under 8:00): the upper deck thins out as the clock runs down and the margin grows
      const mg = Math.abs(m.score[0] - m.score[1]);
      renderer.stadium.setBlowout?.(session.practice || m.quarter !== 4 || mg < 21 || m.clock >= 480 ? 0 : Math.min(1, 0.3 + 0.7 * (1 - m.clock / 480) + (mg - 21) / 40));
    }
    if (!skipping) renderer.render(dt, focus, camDir, camPhase, snapCam, excite); // career sim-ahead: the card covers a still frame
    // The QB's "Set!" once the line-up is done (then "hut" at the snap), once per play, scrimmage snaps only.
    if (sim && sim.state === 'presnap' && session.state === 'presnap' && !sim.kickLook && !setCalled.has(sim) && session.presnapT > 1.8
      && !session.fast && !session.watching && speed <= 2 && session.match.phase === 'scrimmage') { setCalled.add(sim); SFX.setCall(sim.offIdx ? 1.08 : 0.95); }
    // The band between plays: drums on the visitors' third down, now and then a loop otherwise.
    if (sim && session.state === 'presnap' && !bandCued.has(sim)) {
      bandCued.add(sim);
      const m2 = session.match;
      if (!session.practice && !session.settings.neutral && !session.fast && !session.watching && speed <= 2) {
        if (m2.phase === 'scrimmage' && m2.down === 3 && m2.possession === 1) bandCue('third', false);
        else if (Math.random() < 0.3) bandCue('between', false);
      }
    }
    // The home crowd chants on the visitors' big downs at the line (crowdNoise: 3rd / 4th down, red zone, late and close).
    SFX.setChant(!live && session.state === 'presnap' && crowdLevel !== undefined && !session.practice && !session.fast && speed <= 2 ? Math.max(0, noise - 0.25) * 1.3 : 0);
    crowdLevel = session.practice || session.settings.neutral || session.watching || speed > 2 ? (session.settings.neutral && !session.practice ? excite * 0.6 : null) : excite;
    snapCam = false;
    hud.artOn = artView;
    hud.update(session, renderer, dt, frameMs, pcOpenNow());
  } else {
    // Menus: slow orbit over the empty stadium.
    renderer.hidePlayers();
    renderer.playArt.update(null, 1);
    renderer.lines.set(null, null);
    attract += dt * 0.05;
    if (finalCut && app !== 'over') finalCut = null;
    // Main menu: the dark orbit over the featured player's home field (his team's end zones and midfield logo).
    const ft = app === 'menu' && screens.featured?.team;
    if (ft && ft !== menuFieldTeam) { menuFieldTeam = ft; renderer.setTeams(ft, ft); }
    if (finalCut) {
      finalCut.t += dt;
      const pg = finalCut.t > FINAL_CUT && finalCut.potg;
      if (pg) { // slow push-in on his face from in front of him
        const { p } = pg, k = Math.min(1, (finalCut.t - FINAL_CUT) / POTG_CUT), d = 3.4 - 1.2 * k;
        renderer.drawSim(pg.sim, 1, animTime, session);
        renderer.renderShot(dt, [p.x + Math.cos(p.facing) * d, 2.35 - 0.4 * k, p.z + Math.sin(p.facing) * d], [p.x, 1.55, p.z], finalCut.excite);
      } else renderer.renderFinal(dt, finalCut.excite);
      crowdLevel = finalCut.excite;
    } else renderer.renderOrbit(dt, attract);
  }
  if (app !== 'game') SFX.setChant(0);
  if (app === 'intro') crowdLevel = 0.75;
  else if (app === 'toss') crowdLevel = 0.45;
  else if (app === 'replay') crowdLevel = 0.25;
  if (Object.values(f.pressed).some(Boolean)) SFX.unlockAudio(); // pad buttons (browsers that count them as a gesture)
  SFX.updateAudio(dt, crowdLevel, app === 'paused' || app === 'halftime' || app === 'over');
  if (app === 'intro' && !introTune) bandCue('intro');
  introTune = app === 'intro';
  updateMusic(dt, { menus: app === 'menu' || app === 'title', live: app === 'game' && session?.sim?.state === 'live', paused: app === 'paused' });
  if (consumed) { input.consume(); input2.consume(); }
  requestAnimationFrame(frame);
}

// A crash inside the loop used to stop the game silently ("frozen"). Keep running and show what broke so it
// can be reported: the box lists the error and where the game was.
let crashShown = new Set();
function reportCrash(err) {
  console.error(err);
  const msg = `${err?.message || err}`;
  if (crashShown.has(msg)) return;
  crashShown.add(msg);
  let box = document.getElementById('crashbox');
  if (!box) {
    box = document.createElement('pre');
    box.id = 'crashbox';
    box.style.cssText = 'position:fixed;left:12px;bottom:12px;max-width:70vw;max-height:40vh;overflow:auto;z-index:99;background:#300;color:#fdd;border:2px solid #f55;border-radius:6px;padding:10px;font:12px/1.4 monospace;white-space:pre-wrap;user-select:text;';
    document.body.appendChild(box);
  }
  const where = session ? `app=${app} state=${session.state} phase=${session.match.phase} q=${session.match.quarter} clock=${Math.round(session.match.clock)} plays=${session.plays} sim=${session.sim?.state}` : `app=${app}`;
  box.textContent += `Gridiron 27 error (please send a screenshot): ${msg}\n${where}\n${(err?.stack || '').split('\n').slice(0, 6).join('\n')}\n\n`;
}
window.addEventListener('error', (e) => reportCrash(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => reportCrash(e.reason));

// Frame cap: 120 Hz screens (MacBook Pro, iPad) ran the whole game twice as often as needed: twice the GPU work, a hot,
// sluggish computer. Games run at 60 fps, menus / pause / post-game (a slow orbit behind panels) at 30.
// Scheduled, not "skip if under N ms", so a 75 / 90 / 144 Hz screen still averages ~60 instead of halving.
let nextRun = 0;
const picture = pictureWatch(() => renderer.renderer.getContext().isContextLost());
const PICTURE_KEY = 'g27.pictureLost'; // when we last reloaded for it, then: 'resume' the game on the way back in
function reloadForPicture() {
  // A quick game resumes from its last play call, practice and drills start over (nothing to lose). Not twice in half a
  // minute (a loop), and never silently lose another game.
  const again = session?.practice || session?.drill ? lastStart : null;
  const back = app !== 'menu' && (!!again || (!!session?.resumeStart && !!keptGame()));
  const [when] = (sessionStorage.getItem(PICTURE_KEY) || '0').split(' ');
  const reload = () => { if (back) sessionStorage.setItem('g27.pictureStart', JSON.stringify(again)); sessionStorage.setItem(PICTURE_KEY, `${Date.now()}${back ? ' resume' : ''}`); location.reload(); };
  if (Date.now() - when > 30000 && (back || app !== 'game')) return reload();
  const box = document.createElement('button');
  box.id = 'picture-lost';
  box.textContent = 'The picture stopped. Tap to reload.';
  box.onclick = reload;
  document.body.append(box);
}
const upright = matchMedia('(orientation: portrait)');
function frame(now) {
  const seen = picture(now);
  if (seen !== 'ok') { // the play must not go on where nobody can see it
    last = now;
    if (seen === 'reload' && !document.getElementById('picture-lost')) reloadForPicture();
    if (seen === 'wait' || !document.getElementById('picture-lost')) requestAnimationFrame(frame);
    return;
  }
  renderer.tick(now);
  const menuish = app === 'menu' || app === 'paused' || (app === 'over' && !finalCut) || app === 'title' || app === 'halftime';
  const step = menuish || prefs.autoSpeed === 'battery' ? 1000 / 30 : 1000 / 60; // the sim keeps its own 60 Hz step either way
  if (now < nextRun - 2) { requestAnimationFrame(frame); return; }
  nextRun = Math.max(nextRun + step, now - step); // never builds a backlog after a stall
  try {
    frameBody(now);
    // Held upright nobody can see the play; a replay only closes on the turn, so pause once it is back in the game.
    if (TOUCH && app === 'game' && session && !session.online && upright.matches && !modalOpen()) pause();
  } catch (err) {
    reportCrash(err);
    last = now;
    requestAnimationFrame(frame);
  }
}

// The 3D side, built once the title is on screen. The waits between the steps let a tap through and the notice paint.
const painted = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
(async function buildStadium3d() {
  await painted();
  // The screen's own frame time, read while nothing draws: measured later, a machine stuck at 30 looks like a 30 Hz screen.
  const gaps = [], raf = () => new Promise((done) => requestAnimationFrame(done));
  for (let t = await raf(), i = 0; i < 10; i++) { const n = await raf(); gaps.push(n - t); t = n; }
  const r = new GameRenderer();
  r.refresh = gaps.sort((a, b) => a - b)[2];
  await r.build(document.getElementById('game'), teams[prefs.home], teams[prefs.away], prefs.graphics === 'low', painted);
  await painted();
  renderer = r; // only whole: applyCamera and the menus leave a missing one alone
  await renderer.players.loadHuman(); // the player body (src/assets/human_b.json, from the CC0 MakeHuman mesh)
  applyCamera();
  renderer.warmUp();
  await painted();
  built = true;
  window.__g27 = Object.assign(hooks, { renderer }); // test tools wait for this
  // Tackle physics is 1.6 MB: fetched last, not alongside what the title and the stadium wait for. A phone waits for the first play.
  if (!window.g27Phone) loadRagdolls();
  requestAnimationFrame(frame);
  const go = waiting; waiting = null;
  document.getElementById('building')?.remove();
  go?.();
})();
