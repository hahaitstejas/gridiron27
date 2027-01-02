import { meterPress, updateMeter } from '../sim/kicking.js';
import { manAt } from '../sim/human.js';
import { RNG } from '../core/rng.js';

/** Seconds after a play is set for the players to break the huddle and line up (the renderer animates it). */
// Game seconds from the whistle to the snap with a running clock. Real late-half averages, snap to snap: no-huddle 19 s, spike 16 s,
// less ~5 s of play. In full quarters a human never burns less (longer at the line counts too).
export const NO_HUDDLE_T = 12, SPIKE_T = 11, HUDDLE_2MIN_T = 22; // HUDDLE_2MIN_T: a huddle in the two-minute drill (accelerated clock suspended)
export const LINEUP_T = 3.2; // the huddle break (render/presentation.js lineup): a clap, then everyone jogs out to his spot
export const INJURY_T = 6.5; // trainers out to a hurt player and back off with him (presentation.js startInjury)
export const MEASURE_T = 5.4; // a measurement (render/presentation.js measure): chains out, the referee looks, the signal, chains back
const CALL_T = 3.1; // s into it: the referee's signal, the answer is out
export const MEASURE_YDS = 0.18; // how close to the line to gain a spot must be for a measurement (~2 a game)
/** Both triggers held (one of them just pressed): the timeout shortcut. Bumpers page the play-call screen, so not them. */
export const bothTriggers = (f) => f.down?.LT && f.down?.RT && (f.pressed.LT || f.pressed.RT);
import { addFoul } from '../sim/fouls.js';
import { STEP, HALF_WIDTH } from '../core/constants.js';
import { clamp } from '../core/math.js';
import { PlaySim } from '../sim/play.js';
import { Match, playStatLines, yardLineText } from './match.js';
import { careerStarts } from '../franchise/career.js';
import { START_GRADE, favorBonus, watchSnap, gradeSnap, nextGrade } from './playGrade.js';
import { newEnergy, applyPlayFatigue, restAll, energyOf } from './fatigue.js';
import { applyScenario, scenarioById, scenarioCheck } from './scenarios.js';
import { newDrill, drillSpot, drillPlays, drillControl, drillWatch, drillScore, drillDef } from './drills.js';
import { closeCall, boothReviews, canChallenge, cpuChallenges, settleReview, CHALLENGE_T, REVIEW_T } from './review.js';
import { offenseAudibles, defenseAudibles, defenseBets, hotRoute, HOT_ROUTES, COVERAGE_CALLS, cpuCoverageCall, keyOn, DEF_HOT, defHotRoute, PROTECTION_CALLS, protectCall, FRONT_CALLS, GLOBAL_CALLS, KEY_CALLS, CUSTOM_CALLS, DEF_PREPLAY, defenseFormationAudibles } from './audibles.js';
import { ReplayRecorder } from '../replay/replay.js';
import { reinjuryRisk, RISK_CHANCE } from '../franchise/health.js';
import { enforce, rollPresnapFoul, describeChoice, KICK_FOULS, crowdNoise, LOUD } from './penalties.js';
import { chooseOffense, chooseDefense, defenseForSpecial, cpuTempo, cpuTimeout, wantsIce, playTags, kneelKill, drainForFG, bleedForFG } from '../ai/playcaller.js';
import { difficultyConfig, tierFor, dynamicLevel } from '../ai/difficulty.js';
import { getOffPlay, getDefPlay, getOffFormation, mirrorDefPlay, isScrimmagePlay } from '../data/playbook.js';
import { traitsOf, goalProgress } from '../data/traits.js';

/**
 * Drives a full game: play calling, pre-snap, the live play, results, clock, timeouts, penalties.
 * Pure logic (no DOM). humanTeam: 0 (home), 1 (away) or null (CPU vs CPU).
 *
 * States: 'playcall' (waiting for calls) -> 'presnap' (at the line) -> 'live' -> 'post' -> ...
 */
/** 2 players: how long the defense gets to call its play once the offense has picked (UPDATE 5.8). */
export const DEF_CALL_T = 15;
const DEF_HURRY_T = 9; // ...and against a hurry-up
/** The offense's personnel as the defense sees it: backs / tight ends / receivers on the field ("11" = 1 RB, 1 TE). */
export function personnelOf(play) {
  if (!play) return null;
  if (/^st_/.test(play.id) && !play.fake) return { code: '', text: play.name.toUpperCase() };
  const f = getOffFormation(play.formation);
  let rb = 0, te = 0, wr = 0;
  for (const p of f?.players || []) { if (p.p === 'HB' || p.p === 'FB') rb++; else if (p.p === 'TE') te++; else if (p.p === 'WR') wr++; }
  return { code: `${rb}${te}`, text: `${rb}${te} PERSONNEL · ${rb} RB · ${te} TE · ${wr} WR` };
}

export class GameSession {
  constructor({ teams, settings = {}, humanTeam = null, humanTeams = null, seed = 1, fast = false }) {
    this.teams = teams;
    this.rng = new RNG(seed);
    // Human-controlled teams: [] (CPU vs CPU), [0] or [1], or [0, 1] for local 2-player.
    this.humanTeams = humanTeams || (humanTeam !== null ? [humanTeam] : []);
    humanTeam = this.humanTeams.length === 1 ? this.humanTeams[0] : null;
    this.fast = fast; // headless autosim: no waiting for animations or UI
    this.match = new Match({ teams, settings, rng: this.rng, humanTeam });
    this.settings = this.match.settings;
    // Difficulty only applies against the CPU (none in 2-player).
    this.level = this.settings.dynLevel ?? 1; // Dynamic difficulty: 0 Rookie ... 3 Legend
    this.drivesSeen = 0; this.lastMargin = 0;
    this.diff = difficultyConfig(this.settings.difficulty, humanTeam, this.level);
    this.energy = newEnergy(); // player fatigue for substitutions (game/fatigue.js)
    // Franchise game day (settings.gameDay = { short: [team], prime }): a team on a short week (Thursday after
    // Sunday) starts a step down and tires faster; prime time makes the home crowd louder (penalties.js crowdNoise).
    this.fatigueMult = [0, 1].map((t) => (this.settings.gameDay?.short?.includes(t) ? 1.15 : 1));
    for (const t of this.settings.gameDay?.short || []) for (const p of this.teams[t]?.roster || []) this.energy[t].set(p.id, 0.92);
    this.recorder = new ReplayRecorder(); // last play, for instant replay (not in fast/headless mode)
    this.lastReplay = null;
    this.smart = humanTeam === null ? 0.9 : this.tier.smart;
    this.pendingPenalty = null;
    // Injuries this game ({ team, rid, name, pos, type, weeks }); those players sit out the rest of the game.
    // settings.unavailable = [[ids], [ids]] lists players already hurt (franchise).
    this.injuries = [];
    this.tricksRun = {}; // trick plays and fakes run this game, by "team:playId"
    this.state = 'playcall';
    this.sim = null;
    this.events = [];
    this.choice = { off: null, def: null };
    this.defClock = null; this.ndDef = false;
    this.wait = 0;
    this.pendingPenalty = null;
    this.plays = 0;
    // Practice: { side: 'offense'|'defense', yardLine, down, toGo, after: 'reset'|'continue' }.
    // No clock, no penalties, no fatigue; the situation resets after each play (or when a drive ends).
    this.practice = settings.practice || null;
    // Skills drill (drills.js): practice with fixed reps, the drill's plays and a score.
    this.drill = settings.drill ? newDrill(settings.drill.id, settings.drill.pick) : null;
    // Drills where you call your own plays: only that kind of play (runs in the rushing drill, passes in the passing one).
    this.playFilter = this.drill?.pick ? ((k) => (p) => p.type === k && !/^st_/.test(p.id))(drillDef(this.drill.id).pickable) : null;
    if (this.drill) this.practice = { side: drillDef(this.drill.id).side, after: 'reset', ...drillSpot(this.drill) };
    // The drill's human team (settings.drillAuto: the CPU runs the drill, for tools/tests).
    this.drillHuman = this.humanTeams[0] ?? 0;
    if (this.drill && settings.drillAuto) this.humanTeams = [];
    if (this.practice) this.practiceReset();
    // Career mode: settings.lockPlayer = roster id. The human plays only as him: he calls plays only as a QB
    // (offense) or MLB (defense), and snaps he isn't on the field for run CPU vs CPU (`watching`).
    this.lock = settings.lockPlayer ?? null;
    this.baseHumans = [...this.humanTeams];
    this.watching = false;
    if (this.lock !== null) {
      const t = teams[this.baseHumans[0]];
      this.lockPos = t?.roster.find((p) => p.id === this.lock)?.pos || null;
      this.grade = { score: settings.careerGrade ?? START_GRADE, snaps: 0, last: null }; // playGrade.js
    }
    // Coach mode: the human calls plays, timeouts and flags; the CPU plays every snap (his team included).
    this.coach = !!settings.coach && this.humanTeams.length === 1 && this.lock === null && !this.practice;
    // Ability goals (data/traits.js GOALS): stars' traits come on once they meet a goal in this game. Off in practice
    // (drills / lessons keep every trait on) and when settings.abilityGoals is false.
    this.abilityGoals = !this.practice && settings.abilityGoals !== false;
    this.stars = this.abilityGoals ? [0, 1].flatMap((team) => (teams[team]?.roster || []).map((p) => ({ team, p, ids: traitsOf(p) })).filter((x) => x.ids.length)) : [];
    this.goalsMet = new Set(); // `${team}:${rid}:${trait}`
    // Scenario (scenarios.js): the game starts in a late situation with a goal; the human is the home team.
    this.scenario = settings.scenario ? applyScenario(this.match, scenarioById(settings.scenario.id)) : null;
    // Quick start: no toss, no kickoff. The human gets the ball, 1st and 10 at his own `openAt`.
    if (settings.openAt && humanTeam !== null) {
      Object.assign(this.match, { openingReceiver: humanTeam, secondHalfReceiver: 1 - humanTeam });
      this.match.newPossession(humanTeam, settings.openAt, 0);
      this.match.takeMessages();
    }
    this.enterPlaycall();
  }

  /** Ability goals: progress on one player's trait goal this game ({ have, n, done, label }). */
  goalFor(team, rid, id) {
    if (!this.abilityGoals) return { have: 0, n: 0, done: true, label: '' };
    return goalProgress(id, this.match.stats.players[`${team}:${rid}`]);
  }

  /** After a play: traits whose goal was just met come on (event `abilityOn` for the HUD). */
  checkGoals() {
    for (const { team, p, ids } of this.stars) for (const id of ids) {
      const key = `${team}:${p.id}:${id}`;
      if (this.goalsMet.has(key) || !this.goalFor(team, p.id, id).done) continue;
      this.goalsMet.add(key);
      this.emit('abilityOn', { team, rid: p.id, name: `${p.first[0]}. ${p.last}`, trait: id });
    }
  }

  /** Does the human call this team's plays? (Career: only his own side, and only as QB / MLB.) */
  calls(team) {
    if (!this.isHuman(team)) return false;
    if (this.lock === null) return true;
    const pos = team === this.offTeam ? 'QB' : 'MLB';
    return this.lockPos === pos && (this.lockStarts(team, pos) || this.spell()?.[team] === this.lock);
  }

  /** Does the human play this team on the field (controls, snap, kicks)? Never in coach mode. */
  on(team) { return !this.coach && this.calls(team); }

  /** Career backup: every other drive of his side, from the second on, he goes in with the starters. `{ team: rid }` for that drive, else null. */
  spell() {
    if (this.lock === null || !this.lockPos) return null;
    const m = this.match, team = this.teams.findIndex((t) => t.roster.some((p) => p.id === this.lock));
    const p = this.teams[team]?.roster.find((q) => q.id === this.lock);
    if (!p || (m.possession === team) !== ['QB', 'HB', 'WR', 'TE'].includes(p.pos) || careerStarts(this.teams[team], p, this.outOf(team))) return null;
    return (m.drives || []).filter((d) => d.team === m.possession).length % 2 === 1 ? { [team]: p.id } : null;
  }

  /** Career: is the player the first healthy man at his spot on the depth chart (a backup QB doesn't call plays)? */
  lockStarts(team, pos) {
    const t = this.teams[team];
    const out = this.outOf(team);
    const first = (t.depth?.[pos] || []).find((id) => !out.has(id));
    return first === undefined || first === this.lock;
  }

  /** Roster ids a team can't use this game (hurt before it or in it). */
  outOf(team) {
    return new Set([...(this.settings.unavailable?.[team] || []), ...this.injuries.filter((i) => i.team === team && i.status !== 'returned').map((i) => i.rid)]);
  }

  practiceReset() {
    if (this.drill) Object.assign(this.practice, drillSpot(this.drill));
    const pr = this.practice;
    const m = this.match;
    const me = this.drill ? this.drillHuman : this.humanTeam;
    const off = pr.side === 'offense' ? me : 1 - me;
    m.over = false;
    m.quarter = 1;
    m.clock = m.settings.quarterMinutes * 60;
    m.newPossession(off, pr.yardLine, 0);
    m.down = pr.down;
    m.toGo = Math.min(pr.toGo, 100 - pr.yardLine);
    m.firstYL = Math.min(100, pr.yardLine + pr.toGo);
    m.clockRunning = false;
    m.timeouts = [3, 3];
    m.takeMessages(); // no coin toss / drive chatter in practice
  }

  get twoPlayer() { return this.humanTeams.length === 2; }

  /**
   * Controller Select (pause menu): change which side the human plays mid-game ([0] home, [1] away, [] watch the
   * CPU). Takes effect at the line (the play is re-lined up) or on the next play call.
   */
  setHumans(list) {
    this.humanTeams = [...list];
    this.baseHumans = [...list];
    this.coach = !!this.settings.coach && list.length === 1 && this.lock === null && !this.practice;
    const h = list.length === 1 ? list[0] : null;
    this.diff = difficultyConfig(this.settings.difficulty, h, this.level);
    this.smart = h === null ? 0.9 : this.tier.smart;
    this.match.humanTeam = h;
    if (this.state === 'presnap' && this.sim?.state === 'presnap') this.rebuildPresnap();
    else if (this.state === 'playcall') this.enterPlaycall();
  }
  get tier() { return tierFor(this.settings.difficulty, this.level); }

  /** Dynamic difficulty: after each finished drive, ease off or push a little. */
  adaptDifficulty() {
    const n = this.match.drives?.length || 0, me = this.humanTeam;
    if (this.settings.difficulty !== 'dynamic' || me === null || this.practice || n <= this.drivesSeen) return;
    this.drivesSeen = n;
    const margin = this.match.score[me] - this.match.score[1 - me];
    this.level = dynamicLevel(this.level, margin, margin - this.lastMargin);
    this.lastMargin = margin;
    this.diff = difficultyConfig('dynamic', me, this.level);
    this.smart = this.tier.smart;
  }

  /** Gameplay sliders for a team: the user set for human teams, the CPU set otherwise. */
  slidersFor(team) {
    const s = this.settings.sliders;
    if (!s) return null;
    return this.isHuman(team) ? s.user : s.cpu;
  }
  /** Penalty frequency (Penalties off = 0; the slider scales it, 50 = normal). */
  penaltyRate() {
    if (this.settings.penalties === false) return 0;
    return (this.settings.sliders?.penalties ?? 50) / 50 * 1.3; // testers: flags felt rare (4 a team a game)
  }
  isHuman(team) { return this.humanTeams.includes(team); }
  /**
   * The human the UI is serving right now. One player: that team. Two players: whoever is calling a play,
   * then whoever decides a pending penalty, otherwise the offense.
   */
  get humanTeam() {
    if (!this.humanTeams.length) return null;
    if (!this.twoPlayer) return this.humanTeams[0];
    if (this.state === 'playcall' && this.choice) {
      if (!this.choice.off) return this.offTeam;
      if (!this.choice.def) return this.defTeam;
    }
    if (this.state === 'penalty' && this.pendingPenalty) return 1 - this.pendingPenalty.outcome.team;
    if (this.state === 'injury' && this.pendingInjury) return this.pendingInjury.team;
    return this.offTeam;
  }
  /** One human's controller frame from `input` (a frame for one player, { perTeam, 0, 1 } for two). */
  inputFor(input, team) {
    if (!input || !this.isHuman(team)) return null;
    if (input.perTeam) return input[team] || null;
    return input;
  }

  get offTeam() { return this.match.possession; }
  get defTeam() { return 1 - this.match.possession; }
  /** 'offense' | 'defense' | null — which side the human is on for the coming play. */
  get humanSide() {
    if (this.humanTeam === null) return null;
    return this.humanTeam === this.offTeam ? 'offense' : 'defense';
  }
  /** True when the play-call screen should be open for the human. */
  get needsHumanCall() {
    if (this.state !== 'playcall' || !this.humanTeams.length) return false;
    return this.oppPhase === 1 || (this.calls(this.offTeam) && !this.choice.off) || (this.calls(this.defTeam) && !this.choice.def);
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  /**
   * A minor injury: a human picks right away (state 'injury': A keep him in at a raised re-injury risk, X send in his backup); a man
   * who went to the sideline comes back by himself after a few plays. The CPU always rests him first, then sends him back when the
   * risk is low (or medium for a starter).
   */
  injuryCheck() {
    if (this.fast || this.practice) return false;
    for (const inj of this.injuries) {
      const human = this.isHuman(inj.team) && this.lock === null, ask = human && inj.ask;
      if (inj.status !== 'questionable' || (!ask && this.plays < inj.returnAfter)) continue;
      inj.risk = reinjuryRisk({ weeks: inj.weeks, part: inj.part });
      if (ask) {
        inj.risk = inj.risk === 'low' ? 'medium' : 'high'; // straight back in, no rest
        const t = this.teams[inj.team], out = this.outOf(inj.team);
        inj.backup = (t.depth[inj.pos] || []).filter((id) => id !== inj.rid && !out.has(id)).map((id) => t.roster.find((p) => p.id === id)).find(Boolean) || null;
        this.pendingInjury = inj; this.state = 'injury'; this.emit('injuryChoice', { team: inj.team }); return true;
      }
      if (human) { this.resolveInjury(inj, true); continue; }
      const starter = this.teams[inj.team].depth[inj.pos === 'HB' ? 'HB' : inj.pos]?.[0] === inj.rid;
      this.resolveInjury(inj, inj.risk === 'low' || (inj.risk === 'medium' && starter));
    }
    return false;
  }

  resolveInjury(inj, back) {
    inj.status = back ? 'returned' : 'out';
    // Coming back carries the risk of a setback (decided now, revealed after the game).
    if (back && this.rng.next() < RISK_CHANCE[inj.risk || 'low']) { inj.setback = true; inj.weeks = Math.max(inj.weeks, 0) + this.rng.int(1, 3); }
    this.match.say(`${this.teams[inj.team].abbr} ${inj.pos} ${inj.name} ${back ? 'returns to the game' : 'will not return'}`, 'injury', { team: inj.team });
    this.flushMessages();
  }

  enterPlaycall() {
    this.jump = null;
    this.match.measuring = false;
    this.adaptDifficulty();
    this.subs = null; // substitutions at the line last one snap
    this.audibled = false;
    const m = this.match;
    if (!m.over && this.state !== 'injury' && this.injuryCheck()) return;
    this.audible = null;
    this.state = m.over ? 'over' : 'playcall';
    if (m.over) { this.flushMessages(); this.emit('gameOver', { winner: m.winner }); return; }
    this.choice = { off: null, def: null };
    this.hurry = false; // only this play's own no-huddle / spike call sets it (it used to carry over, so the next play got no huddle)
    this.defClock = null; // 2 players: the defense's call clock, from the offense's pick
    this.ndDef = false; // 2 players, no-huddle: the defense may still change its play (same personnel) until the snap
    this.defAdj = null;
    this.cpuMotionAt = 0;
    if (this.lock !== null) { this.humanTeams = [...this.baseHumans]; this.watching = false; }
    this.presnapUsed = 0;
    this.tempoTarget = null; // CPU offense: game seconds it lets run between the whistle and the snap
    this.cpuSnapAt = null; // CPU offense with a human watching: real seconds at the line before it snaps
    // CPU timeouts (stopping the clock between plays).
    for (const t of [0, 1]) if (!this.isHuman(t) && cpuTimeout(m, t) && m.callTimeout(t)) restAll(this.energy, 0.06);
    const off = this.offTeam, def = this.defTeam;
    this.oppPhase = this.practice?.pickOpp && !this.drill && m.phase === 'scrimmage' && this.humanTeam !== null ? 0 : 2;
    if (this.drill) { const d = drillPlays(this.drill); this.choice = { off: this.drill.pick ? null : d.off, def: d.def }; this.flushMessages(); this.emit('playcall', { human: this.humanSide }); return; }
    if (!this.calls(off)) {
      this.choice.off = chooseOffense(m, off, this.rng, this.smart, this.callStats?.[`${off}:offense`]);
      this.tempoTarget = this.choice.off?.id === 'st_spike' ? Math.min(SPIKE_T - 1 + this.rng.next() * 2, Math.max(0, m.clock - 2)) : cpuTempo(m, off, this.rng); // frantic when time is nearly gone
      // A human on defense gets time to look at the formation, switch players and audible (hurry-up: a quick snap).
      const hurry = this.tempoTarget < 20;
      this.cpuSnapAt = hurry ? 2.6 + this.rng.next() * 0.8 : this.settings.noDelay ? 3.5 : 5 + this.rng.next() * 2.5; // a first game: a new player only waits here
    }
    if (!this.calls(def)) {
      this.choice.def = this.cpuDefenseFor(this.choice.off);
      this.defAdj = cpuCoverageCall(this.choice.def, this.rng, m);
      // The CPU adjusts to a quarterback who keeps taking off: a spy on most snaps once he's done it a few times.
      const qbRid = this.teams[off]?.depth?.QB?.[0], qbYds = m.stats.players[`${off}:${qbRid}`]?.rushYds || 0; // OH5: or has run for 30+
      const runs = (this.qbScrambles?.[off] || 0) + (qbYds >= 30 ? 2 : 0);
      if (runs >= 2 && this.rng.next() < Math.min(0.85, 0.3 + runs * 0.12)) this.defAdj = { ...(this.defAdj || {}), spy: true };
      // GE8: corners beaten at the line twice this game play off instead of pressing.
      if ((this.pressBeat?.[def] || 0) >= 2 && this.defAdj?.cover === 'press') this.defAdj = { ...this.defAdj, cover: 'off' };
      // Vs a human offense the CPU now and then walks everyone up and bails at the snap (a bluffed sim look, defense.js).
      if (this.calls(off) && m.phase === 'scrimmage' && !this.defAdj?.show && this.rng.next() < 0.07) this.defAdj = { ...(this.defAdj || {}), show: 'sim', bluff: true };
      // A person who keeps calling the same play (3 of his last 8): the CPU plays for it. Only past calls, never this one. Not on Rookie.
      const past = this.called?.[off] || [], habit = past.find((p) => past.filter((q) => q.name === p.name).length >= 3);
      if (habit && this.calls(off) && m.phase === 'scrimmage' && this.tier.smart > 0.7) this.defAdj = { ...this.defAdj, ...keyOn(habit), keyed: habit.name };
    }
    // CPU offense: sometimes motion a receiver before the snap (only when someone's watching).
    if (!this.isHuman(off) && this.humanTeam !== null && !this.fast && m.phase === 'scrimmage' && this.rng.next() < 0.3) this.cpuMotionAt = 0.35;
    // The human's special-teams unit comes on automatically (kick return, punt return, FG block). (This used to be an
    // `else` of the motion roll above, so ~30% of the time a human returner got the defensive play-call screen.)
    if (m.phase === 'kickoff' || (this.choice.off && defenseForSpecial(this.choice.off))) this.choice.def = this.cpuDefenseFor(this.choice.off);
    this.applyQuick();
    this.flushMessages();
    this.emit('playcall', { human: this.humanSide });
  }

  /**
   * The owner (Dec 15): no-huddle (Y), spike (B) and timeout (View) can be called as soon as the play is dead, not only once
   * the play-call screen is up (where Y picks a play). Pressed in 'post', queued in `this.quick` and applied by `applyQuick`
   * when the play call opens; a queued no-huddle / spike never shows the play-call screen.
   */
  postQuick(input) {
    if (this.fast || this.drill || this.match.over) return;
    const q = (this.quick ||= {});
    for (const t of [0, 1]) {
      if (!this.isHuman(t)) continue;
      const f = this.inputFor(input, t);
      if (f?.pressed.View && q.timeout == null && this.match.timeouts[t] > 0) { q.timeout = t; this.emit('quick', { kind: 'timeout', team: t }); }
    }
    const m = this.match, off = this.offTeam, f = this.isHuman(off) && this.calls(off) ? this.inputFor(input, off) : null;
    if (!f || m.phase !== 'scrimmage' || this.practice || !this.lastOffPlay || m.justWarned) return;
    if (f.pressed.Y && q.kind !== 'nohuddle') { q.kind = 'nohuddle'; this.emit('quick', { kind: 'nohuddle', team: off }); }
    else if (f.pressed.B && q.kind !== 'spike') { q.kind = 'spike'; this.emit('quick', { kind: 'spike', team: off }); }
  }

  applyQuick() {
    const q = this.quick; this.quick = null;
    this.quickSpike = false;
    if (!q || this.state !== 'playcall') return;
    if (q.timeout != null) this.callTimeout(q.timeout);
    if (q.kind === 'nohuddle') this.noHuddle();
    else if (q.kind === 'spike' && this.humanSide === 'offense' && this.match.phase === 'scrimmage' && !this.match.justWarned) {
      this.choice.off = getOffPlay('st_spike');
      this.hurry = 'spike'; // no extra runoff (runoffBudget)
      if (this.twoPlayer && !this.choice.def) this.choice.def = this.lastDef?.[this.defTeam] || this.cpuDefenseFor(this.choice.off); // no time to call a defense
      this.quickSpike = true; // snapped as soon as the line is set (presnap)
    }
  }

  cpuDefenseFor(offPlay) {
    const m = this.match;
    if (m.phase === 'kickoff') return offPlay ? defenseForSpecial(offPlay) || getDefPlay('st_kick_return') : getDefPlay('st_kick_return');
    if (offPlay) { const st = defenseForSpecial(offPlay); if (st) return st; }
    let blitz = Math.max(0.03, this.tier.blitz + (this.teams[this.defTeam].coach?.blitz || 0) * 0.08);
    // JH3: 3rd & long vs a young quarterback (24 or under): bring more pressure
    const ot = this.teams[this.offTeam], qbId = ot.depth?.QB?.[0];
    if (m.down === 3 && m.toGo >= 7 && (ot.roster.find((p) => p.id === qbId)?.age ?? 30) <= 24) blitz *= 1.4;
    if (m.lastSack && m.down === 2 && m.toGo >= 8) blitz *= 1.3; // LH9: after a sack, smell blood on 2nd & long
    if ((m.blitzBurn?.[this.defTeam] ?? 0) >= 2) blitz *= 0.6; // KH7: burned twice by its blitzes, it sits back more
    return chooseDefense(m, this.defTeam, this.rng, blitz, offPlay, this.callStats?.[`${this.defTeam}:defense`]);
  }

  /** The human picked a play on the play-call screen. */
  humanChoose(play) {
    // Practice "pick both sides": after your own call, the same screen asks for the opponent's (oppPhase 1 -> 2).
    if (this.oppPhase === 1) { if (this.humanTeam === this.offTeam) this.choice.def = play; else this.choice.off = play; this.oppPhase = 2; return; }
    this.humanChooseFor(this.humanTeam, play);
    if (this.oppPhase === 0) this.oppPhase = 1;
  }

  /** True while `team` (a human) still has to call this play (2 players: both play-call panels are open at once). */
  needsCallFrom(team) {
    // No-huddle (2 players): the defense keeps its last play and may switch to another from the same personnel until the snap.
    if (this.ndDef && team === this.defTeam && this.state === 'presnap' && this.sim?.state === 'presnap') return true;
    if (this.state !== 'playcall' || !this.isHuman(team) || !this.calls(team)) return false;
    if (team === this.offTeam) return !this.choice.off;
    // 2 players: the offense calls first; the defense sees its personnel, then has DEF_CALL_T seconds.
    if (this.waitingForOffense(team)) return false;
    return !this.choice.def;
  }

  /** 2 players: the defense's panel waits until the offense has called its play. */
  waitingForOffense(team) {
    return this.twoPlayer && this.state === 'playcall' && team === this.defTeam && this.isHuman(this.offTeam) && !this.choice.off && !this.choice.def;
  }

  humanChooseFor(team, play) {
    if (this.ndDef && team === this.defTeam && this.state === 'presnap' && this.sim?.state === 'presnap') {
      // No-huddle change at the line: the new defense lines up without restarting the offense's count.
      this.choice.def = play; (this.lastDef ||= {})[team] = play; this.rebuildPresnap();
      return;
    }
    if (this.state !== 'playcall') return;
    if (team === this.offTeam) {
      this.choice.off = play;
      this.hurry = false;
      if (!/^st_/.test(play.id)) {
        this.lastOffPlay = play;
        const r = (this.recentOff ||= {})[team] ||= [];
        const i = r.indexOf(play); if (i >= 0) r.splice(i, 1);
        r.unshift(play); r.length = Math.min(r.length, 9);
      }
      // 2-player: a special-teams call brings the other human's matching unit on automatically.
      if (this.isHuman(this.defTeam) && !this.choice.def && (this.match.phase === 'kickoff' || defenseForSpecial(play))) this.choice.def = this.cpuDefenseFor(play);
      if (this.twoPlayer && this.isHuman(this.defTeam) && !this.choice.def) this.defClock = DEF_CALL_T;
    } else {
      this.choice.def = play; this.defClock = null; (this.lastDef ||= {})[team] = play;
      if (!/^st_/.test(play.id)) { const r = (this.recentDef ||= {})[team] ||= []; const i = r.indexOf(play); if (i >= 0) r.splice(i, 1); r.unshift(play); r.length = Math.min(r.length, 9); }
    }
  }

  /** No-huddle: rerun the last offensive play straight away (no extra accelerated-clock runoff). */
  noHuddle() {
    if (this.state !== 'playcall' || this.humanSide !== 'offense' || !this.lastOffPlay || this.match.phase !== 'scrimmage') return false;
    if (this.match.justWarned) return false; // coming out of the two-minute warning everyone huddles
    this.choice.off = this.lastOffPlay;
    this.hurry = true;
    // 2 players: the defense can't sub (same personnel); it lines up in its last call and may change the play at the line.
    if (this.twoPlayer && this.isHuman(this.defTeam) && !this.choice.def) {
      this.choice.def = this.lastDef?.[this.defTeam] || this.cpuDefenseFor(this.choice.off);
      this.defClock = null;
      this.ndDef = true;
    }
    return true;
  }

  /** Spike the ball: at the line, switch to a spike and snap right away (stops the clock, uses a down). */
  spike() {
    if (this.state !== 'presnap' || this.humanSide !== 'offense' || this.match.phase !== 'scrimmage' || this.sim?.isKick) return false;
    this.choice.off = getOffPlay('st_spike');
    this.rebuildPresnap();
    this.hurry = 'spike'; // truthy like a no-huddle: no extra runoff
    this.quickSpike = true; // snapped the moment everyone is set
    return true;
  }

  callTimeout(team = this.humanTeam) {
    if (this.jump || this.practice) return false;
    if (this.state !== 'playcall' && !(this.state === 'presnap' && this.sim?.state === 'presnap')) return false;
    const ok = this.match.callTimeout(team);
    if (ok) restAll(this.energy, 0.06);
    this.flushMessages();
    // After a timeout both teams go back to the sideline: everyone picks a new play.
    if (ok && this.state === 'presnap' && !this.drill) { this.audible = null; this.enterPlaycall(); }
    return ok;
  }

  flushMessages() {
    for (const msg of this.match.takeMessages()) this.emit('message', msg);
  }

  /** Who to draw: the play, or before the first one is called a display-only lineup (else the field is empty at the start). */
  lineup() {
    if (this.sim) return this.sim;
    if (this.preview !== undefined) return this.preview;
    try {
      const m = this.match, rng = new RNG(5); // its own rng: nothing about the game changes
      const off = chooseOffense(m, m.possession, rng), def = chooseDefense(m, 1 - m.possession, rng, 0.2, off);
      this.preview = new PlaySim({ ...m.playConfig({ offPlay: off, defPlay: def }), rng, teams: this.teams, humanTeam: null, humanTeams: [], camDir: m.dirOf(m.possession) });
    } catch (e) { console.warn('[Gridiron 27] no lineup to show', e); this.preview = null; }
    return this.preview;
  }

  /** Build the PlaySim once both sides have a call. */
  startPresnap() {
    const m = this.match, last = this.sim;
    let off = this.choice.off;
    let def = this.choice.def;
    // A special-teams call on offense brings the matching unit on defense.
    const st = defenseForSpecial(off);
    if (st) def = st;
    if (m.phase === 'kickoff') def = defenseForSpecial(off) || getDefPlay('st_kick_return');
    const cfg = m.playConfig({ offPlay: off, defPlay: def });
    const human = this.humanTeam;
    this.sim = new PlaySim({
      ...cfg,
      rng: this.rng,
      teams: this.teams,
      humanTeam: this.coach ? null : human,
      humanTeams: this.coach ? [] : this.humanTeams,
      camDir: m.dirOf(m.possession),
      boost: this.diff.boost,
      energy: this.energy,
      spell: this.spell(),
      // Starters stay in for the big moments: late in a close game, two-minute drill, goal line.
      subRelax: (m.quarter >= 4 && Math.abs(m.score[0] - m.score[1]) <= 8) || m.inTwoMinutes || m.yardLine >= 92 ? 0.15 : 0,
      difficulty: this.diff.difficulty,
      penaltyRate: m.phase === 'scrimmage' ? this.penaltyRate() : 0,
      sliders: [0, 1].map((t) => this.slidersFor(t)),
      injuryRate: this.practice ? 0 : (this.settings.sliders?.injuries ?? 50) / 50,
      unavailable: [0, 1].map((t) => [...(this.settings.unavailable?.[t] || []), ...this.injuries.filter((i) => i.team === t && i.status !== 'returned').map((i) => i.rid)]),
      defAdj: this.defAdj,
      // LE5: the wind gusts and eases over the game (about a 4-minute cycle of game time, +-30%)
      weather: this.settings.weather ? { ...this.settings.weather, wind: ((w, k) => ({ x: w.x * k, z: w.z * k }))(this.settings.weather.wind || { x: 0, z: 0 }, 1 + 0.3 * Math.sin(((m.quarter - 1) * 900 - m.clock) / 38)) } : null,
      coop: !!this.settings.coop,
      surface: /turf|artificial|synthetic/i.test(this.teams[0]?.stadium?.surface || '') ? 'turf' : 'grass',
      iced: !!this.iced,
      catchTiming: !!this.settings.catchTiming, throwHelp: !!this.settings.throwHelp,
      traitOn: this.abilityGoals ? (t, rid, id) => this.goalsMet.has(`${t}:${rid}:${id}`) : null,
      // No-huddle keeps the same eleven; substitutions made at the line (subs menu, D-pad ▼) put a player on a spot for this snap.
      keep: (() => {
        const base = this.hurry && this.lastLineup?.poss === m.possession ? this.lastLineup.slots : null;
        if (!base && !this.subs) return null;
        return [0, 1].map((t) => ({ ...(base?.[t] || {}), ...(this.subs?.[t] || {}) }));
      })(),
      // Trick plays and fakes work once: a defense that has seen this one today reads it.
      trickSeen: (off.trick || off.fake) ? (this.tricksRun[`${m.possession}:${off.id}`] || 0) : 0,
      // The last play of a half (or a game you're losing by one score): laterals until somebody's down.
      // Clock management: a ball carrier whose team needs to stop the clock gets out of bounds (trailing or tied late in
      // the 4th, or driving before the half).
      clockOut: m.phase === 'scrimmage' && !bleedForFG(m, m.possession) && ((m.quarter >= 4 && m.score[m.possession] <= m.score[1 - m.possession] && m.clock <= 150)
        || (m.quarter === 2 && m.clock <= 70 && m.yardLine >= 30)),
      // With the clock against it and no timeouts to stop it, the CPU QB looks to the sideline (qb.js evaluateTarget).
      sidelinePass: m.phase === 'scrimmage' && m.timeouts[m.possession] === 0 && ((m.quarter >= 4 && m.score[m.possession] <= m.score[1 - m.possession] && m.clock <= 150)
        || (m.quarter === 2 && m.clock <= 70 && m.yardLine >= 30)),
      // ...and the team protecting a lead late stays in bounds (keep the clock running).
      clockIn: m.phase === 'scrimmage' && (bleedForFG(m, m.possession) || (m.score[m.possession] > m.score[1 - m.possession] && ((m.quarter >= 4 && m.clock <= 300)
        || (m.quarter === 2 && m.inTwoMinutes && m.yardLine < 20)))),
      downShort: this.downShort(),
      lastGasp: m.phase === 'scrimmage' && (m.quarter === 2 || (m.quarter >= 4 && m.score[m.possession] < m.score[1 - m.possession] && m.score[1 - m.possession] - m.score[m.possession] <= 8)) && m.clock <= 6,
    });
    if (this.lock !== null && this.baseHumans.length) this.lockOn(this.sim);
    else if (this.userLock) { // LS twice at the line: stay on that player every snap he's on the field
      const me = this.sim.players.find((p) => p.rid === this.userLock.rid && p.team === this.userLock.team);
      if (me && !this.sim.isKick && me.slot !== 'QB') { this.sim.lockId = me.id; this.sim.withHuman(me.team, () => { this.sim.controlledId = me.id; }); }
    }
    if (this.drill) drillControl(this.sim, this.drill);
    // Return schemes (kickoffs: wall left / middle / right; punts: block / return / safe). The CPU picks by situation;
    // a human receiving team changes it at the line (X / Y / B).
    if (this.sim.isKick && this.sim.offPlay.type !== 'fg') {
      const kt = this.sim.offPlay.type, recv = this.defTeam;
      if (this.isHuman(recv) && !this.coach) Object.assign(this.sim, this.returnCall || {});
      else if (kt === 'kickoff') this.sim.returnSide = [-1, 0, 0, 1][Math.floor(this.rng.next() * 4)];
      else {
        const late = m.quarter >= 4 && m.clock < 300 && m.score[recv] < m.score[1 - recv];
        this.sim.returnScheme = m.toGo <= 3 && m.yardLine >= 35 && m.yardLine <= 70 && this.rng.next() < 0.45 ? 'safe' : late && this.rng.next() < 0.5 ? 'block' : 'return';
        // DG1: a punt return sets its wall to one side (kicking.js kr_block reads returnSide) half the time.
        if (this.sim.returnScheme === 'return') this.sim.returnSide = [-1, 0, 0, 1][Math.floor(this.rng.next() * 4)];
      }
    }
    this.state = 'presnap';
    this.ready = false;
    m.twoPt = m.phase === 'try' && this.sim.offPlay.type !== 'fg'; // BF1: the scorebug says 2-PT TRY
    this.presnapT = 0;
    this.queued = false;
    this.lineupT = this.hurry && !this.sim.isKick ? noHuddleSet(last, this.sim) : LINEUP_T;
    this.jetWait = false;
    this.hardCounted = false;
    this.emit('presnap', { sim: this.sim });
  }

  /** Career, playing anyone who doesn't snap it: the CPU holds the ball until you say you're ready (settings.readyUp). */
  get waitingReady() {
    return !!this.settings.readyUp && this.lock !== null && !this.watching && !this.fast && !this.ready && this.state === 'presnap' && !this.sim.isKick && !this.on(this.offTeam);
  }

  /** Career: control locks to the player when he's on the field; otherwise this snap is CPU vs CPU. */
  lockOn(sim) {
    const me = sim.players.find((p) => p.rid === this.lock);
    const team = this.baseHumans[0];
    // On kicks he's only involved as the kicker / returner the sim gave the human.
    const onField = me && (!sim.isKick || sim.withHuman(team, () => sim.controlledId) === me.id);
    if (!onField) {
      this.watching = true;
      this.humanTeams = [];
      sim.humanTeam = null; sim.humanTeams = []; sim.controlled = {};
      this.emit('watching', {});
      return;
    }
    sim.lockId = me.id;
    sim.cfg.favor = { id: me.id, bonus: favorBonus(this.grade.score) }; // a good grade gets you the ball more
    this.gradeWatch = { route: me.task?.type === 'route' };
    if (this.grade) this.grade.last = null;
    sim.manual = this.settings.readyUp ? me.id : -1; // you run your own route: it's drawn, not run for you
    sim.withHuman(team, () => { sim.controlledId = me.id; });
    // The behind-the-player camera looks the other way for a defender: the stick follows the camera.
    if (this.settings.playerCam && me.team !== sim.offIdx) sim.camDir = -sim.dir;
  }

  /** Simulation: the punt and field goal units walk out (render/presentation.js). Not with a half running out. */
  get walkKick() {
    const m = this.match, sim = this.sim;
    return !!sim?.isKick && sim.offPlay.type !== 'kickoff' && this.settings.style !== 'arcade' && !this.fast && !this.hurry
      && !(m.clock < 120 && (m.quarter === 2 || m.quarter >= 4));
  }

  /** Snap (human pressed A, or the CPU's tempo ran out). Applies pre-snap clock runoff and fouls. */
  snap() {
    const m = this.match;
    const sim = this.sim;
    if (this.jump) return;
    // Offense: a man picked with B before the snap hands control back to the QB (unless he's player-locked).
    if (!sim.isKick && sim.lockId < 0 && !this.coach) for (const t of this.humanTeams) if (t === this.offTeam) sim.withHuman(t, () => { const qb = sim.offense().find((p) => p.slot === 'QB'); if (qb) sim.controlledId = qb.id; });
    this.ndDef = false; // the no-huddle defense's last chance to change has passed
    if (sim.offPlay.trick || sim.offPlay.fake) { const k = `${m.possession}:${sim.offPlay.id}`; this.tricksRun[k] = (this.tricksRun[k] || 0) + 1; }
    // JH4: each defense's blitz rate this game (the CPU offense answers a blitz-heavy one with screens)
    if (!sim.isKick && sim.defPlay?.assign) { const d = m.possession ^ 1, t = (m.defCalls ||= [[0, 0], [0, 0]])[d]; t[0]++; if (Object.values(sim.defPlay.assign).includes('blitz')) t[1]++; }
    // Jet motion plays: the snap call starts the motion; the ball is snapped as he reaches the QB (see tick).
    const mo = sim.offPlay.motion;
    if (mo && !sim.isKick && !this.jetGo) {
      const p = sim.offense().find((q) => q.slot === mo.slot);
      if (p && !sim.motion) sim.startMotion(p.id, mo.across !== false, { depth: mo.depth ?? null, speed: mo.speed ?? null, to: mo.to ?? null });
      if (sim.motion) { this.jetWait = true; this.jetWaitT = 0; return; }
    }
    const cpuOff = !this.calls(this.offTeam);
    // Clock between plays.
    if (m.clockRunning && m.phase === 'scrimmage') {
      // Whatever of the between-plays runoff hasn't already ticked off visibly (realtimePresnap) goes now.
      m.presnapRunoff(Math.max(0, this.runoffBudget() - this.presnapUsed));
      if (m.clock <= 0) { m.afterPlay(true); this.flushMessages(); this.enterPlaycall(); return; }
      if (!m.clockRunning) { this.flushMessages(); } // two-minute warning stopped it
      if (m.warnedNow && !this.drill) { m.warnedNow = false; this.audible = null; this.enterPlaycall(); return; } // back to the huddle
    }
    // Icing the kicker: a CPU defense calls timeout as the kick is about to go (once per kick).
    if (sim.offPlay.type === 'fg' && !this.iced && !this.isHuman(this.defTeam) && wantsIce(m, this.defTeam, this.offTeam)) {
      this.iced = true;
      if (m.callTimeout(this.defTeam)) {
        m.say(`${this.teams[this.defTeam].name} call timeout to ice the kicker`, 'info');
        this.emit('iced', { team: this.defTeam });
        this.flushMessages();
        this.startPresnap();
        return;
      }
    }
    // Pre-snap fouls: a false start kills the play; a defender jumping offsides gets flagged and the
    // offense has a free play (enforced after it, take the better of the play or the 5 yards).
    const forced = this.forceFoul; this.forceFoul = null;
    const foul = forced || rollPresnapFoul(m, sim, this.rng, this.penaltyRate());
    if (foul) { this.jumpEarly(foul, foul.type === 'offsides'); return; }
    this.audible = null;
    const motion = !!sim.motion;
    if (this.calls(sim.offIdx) && m.phase === 'scrimmage' && !sim.isKick) { const r = (this.called ||= {})[sim.offIdx] ||= []; r.push(sim.offPlay); if (r.length > 8) r.shift(); }
    sim.snap();
    this.emit('snap'); // the sim's own 'snap' event is cleared by its next tick before 'live' copies events
    // Illegal formation / illegal motion: flagged at the snap, the play goes on (a live-ball foul).
    if (m.phase === 'scrimmage' && !sim.isKick && this.rng.next() < 0.002 * this.penaltyRate()) {
      const skill = sim.offense().filter((p) => ['WR', 'TE', 'HB', 'FB'].includes(p.pos));
      const who = motion && sim.motion ? sim.players[sim.motion.id] : this.rng.pick(skill.length ? skill : sim.offense());
      this.flagAtSnap(motion ? 'illegal_motion' : 'illegal_formation', sim.offIdx, who);
    }
    if (!this.fast) { this.recorder.reset(); this.recorder.capture(sim); }
    this.state = 'live';
    this.plays++;
  }

  /**
   * A lineman who flinches or a defender who jumps is seen doing it: he moves for a moment with the flag already out, then
   * the play is killed (or, `free`, snapped with him across the line). Headless games and delay of game skip the wait.
   */
  jumpEarly(foul, free = false) {
    this.audible = null;
    this.jump = { foul, free, t: 0, moved: 0 };
    if (this.fast || !foul.player) { this.endJump(); return; }
    this.emit('flag', { live: true, foulType: foul.type, team: foul.team, player: foul.player.id });
  }

  tickJump(dt) {
    const j = this.jump, sim = this.sim;
    sim.tick(dt, null);
    j.t += dt;
    const p = j.foul.player, l = sim.toLocal(p.x, p.z);
    // A false start is a flinch out of the stance; a jumper runs across the line.
    const jumper = p.team !== sim.offIdx, speed = jumper ? 5 : 3;
    const go = Math.max(0, Math.min(speed * dt, (jumper ? l.down + 0.6 : 0.7 - j.moved)));
    const w = sim.toWorld(l.down + (jumper ? -go : go), l.lat);
    p.vx = (w.x - p.x) / dt; p.vz = (w.z - p.z) / dt; p.px = p.x; p.pz = p.z; p.x = w.x; p.z = w.z;
    j.moved += go;
    if (j.t >= (j.free ? 0.45 : 0.9)) this.endJump();
  }

  endJump() {
    const { foul, free } = this.jump, sim = this.sim;
    this.jump = null;
    if (!free) { this.presnapFlag(foul); return; }
    sim.snap();
    this.emit('snap'); // the sim's own 'snap' event is cleared by its next tick before 'live' copies events
    if (foul.player) {
      jumpOffsides(sim, foul.player);
      if (this.fast) this.flagAtSnap('offsides_live', foul.team, foul.player); // otherwise the flag is already out
      else addFoul(sim, 'offsides_live', foul.team, foul.player, { spotX: sim.losX });
    }
    if (!this.fast) { this.recorder.reset(); this.recorder.capture(sim); }
    this.state = 'live';
    this.plays++;
  }

  /** A live foul called at the snap: the sim's 'flag' event would be cleared before anyone saw it, so say it again. */
  flagAtSnap(type, team, player) {
    addFoul(this.sim, type, team, player, { spotX: this.sim.losX });
    this.emit('flag', { live: true, foulType: type, team, player: player ? player.id : -1 });
  }

  /** A dead-ball foul before the snap: enforce it and go back to the play call (no play). */
  presnapFlag(foul) {
    const m = this.match;
    this.audible = null;
    const out = enforce(m, foul, null);
    const before = m.clock;
    m.stats.team[foul.team].penalties++;
    m.stats.team[foul.team].penYds += Math.round(Math.abs(out.newYL - m.yardLine));
    m.applyPenalty(out, { offTeam: m.possession });
    m.clockRunning = false;
    this.emit('flag', { foul, outcome: out, presnap: true });
    this.flushMessages();
    if (before > 0 && m.clock <= 0) { m.afterPlay(true); this.flushMessages(); } // the runoff ended the half (not an untimed down)
    this.enterPlaycall();
  }

  /**
   * Hard count (LT at the line, once per play): an eager defender may jump = a dead-ball offsides (5 yards, the offense
   * calls again); otherwise nothing happens. It never starts the play (the owner's rule, Dec 2026: only A snaps).
   * Disciplined (high awareness) defensive lines bite less.
   */
  hardCount() {
    const sim = this.sim, m = this.match;
    if (this.state !== 'presnap' || sim.isKick || m.phase !== 'scrimmage' || this.hardCounted || this.isHuman(this.defTeam)) return false;
    this.hardCounted = true;
    const dl = sim.defense().filter((p) => /E$|DT/.test(p.slot));
    const awr = dl.reduce((a, p) => a + p.r.awareness, 0) / Math.max(1, dl.length);
    const pJump = Math.max(0.02, Math.min(0.12, 0.05 + (70 - awr) / 300)) * (this.settings.penalties === false ? 0 : 1);
    const r = this.rng.next();
    // The owner's rule: a hard count never starts the play. Either nothing happens or a defender jumps: a dead-ball
    // offsides flag, 5 yards, and the offense calls again. The snap only ever comes from A.
    if (r < pJump) {
      const foul = { type: 'offsides', team: this.defTeam, player: this.rng.pick(dl.length ? dl : sim.defense()) };
      this.emit('hardCount', { result: 'jump' });
      this.jumpEarly(foul);
    } else this.emit('hardCount', { result: 'none' });
    return true;
  }

  // ---------- audibles & hot routes ----------
  openAudible(mode, team = this.humanTeam) {
    if (this.drill) return; // drills: no audibles / hot routes (the rep is the play the drill or you called)
    const humanOff = this.offTeam === team;
    if (mode === 'menu' || mode === 'dmenu') {
      // Offense X: audibles. Defense Y (menu): coverage audibles; defense X (dmenu): the other plays in this formation.
      const bets = !humanOff && mode === 'dmenu' && this.settings.bets;
      const options = humanOff ? offenseAudibles(this.sim.offPlay) : bets ? defenseBets(this.sim.defPlay) : mode === 'dmenu' ? defenseFormationAudibles(this.sim.defPlay) : defenseAudibles(this.sim.defPlay);
      if (options.length) this.audible = { mode: 'menu', options, team, title: bets ? 'Guess their play' : !humanOff && mode === 'menu' ? 'Coverage audible' : null };
    } else if (mode === 'adjust') {
      this.audible = { mode, options: COVERAGE_CALLS, team };
    } else if (mode === 'global') {
      this.audible = { mode: 'adjust', options: GLOBAL_CALLS, team, title: 'Global coverage' };
    } else if (mode === 'keys') {
      this.audible = { mode: 'adjust', options: KEY_CALLS, team, title: 'Defensive keys' };
    } else if (mode === 'custom') {
      this.audible = humanOff ? { mode: 'preplay', options: [{ btn: 'A', key: 'flip', label: 'Flip the play' }], team, title: 'Custom adjustments' }
        : { mode: 'adjust', options: CUSTOM_CALLS, team, title: 'Custom adjustments' };
    } else if (mode === 'preplay') {
      this.audible = humanOff ? { mode, options: [{ btn: 'A', key: 'spike', label: 'Spike the ball' }], team, title: 'Pre-play' }
        : { mode: 'adjust', options: DEF_PREPLAY, team, title: 'Pre-play' };
    } else if (mode === 'front') {
      this.audible = { mode: 'adjust', options: FRONT_CALLS, team, title: 'Front' };
    } else if (mode === 'protect') {
      if (this.sim.offPlay.type === 'pass' || this.twoPlayer) this.audible = { mode, options: PROTECTION_CALLS, team }; // 2P: on runs too (no tell)
    } else if (mode === 'subs') {
      // Substitutions at the line: pick a man on the field (D-pad ▲▼, A), then who comes in for him.
      const rows = this.sim.players.filter((p) => p.team === team && p.rid !== undefined).map((p) => ({ id: p.id, rid: p.rid, slot: p.slot, pos: p.pos, name: p.name, energy: energyOf(this.energy, team, p.rid) }));
      if (rows.length) this.audible = { mode, team, step: 'pick', idx: 0, rows };
    } else if (mode === 'dhot') {
      const me = this.sim.withHuman(team, () => this.sim.players[this.sim.controlledId]);
      if (me) this.audible = { mode, options: DEF_HOT, team, slot: me.slot, name: me.name };
    } else {
      this.sim.computeIcons(true); // every eligible receiver gets a button
      this.audible = { mode, slot: null, team };
    }
  }

  /** A down run from the line, two-point tries included. */
  fromScrimmage() { return this.match.phase === 'scrimmage' || (this.match.phase === 'try' && !this.sim.isKick); }

  /** A phone's hot route: tap a receiver (`hotTap` = his id), then a route (`hotPick`). Both are read in tick. */
  openHot(id) {
    const team = this.offTeam;
    if (!this.fromScrimmage() || this.sim.kickLook || !this.isHuman(team)) return;
    if (this.audible) this.closeAudible();
    this.openAudible('hot', team);
    if (this.audible && Object.values(this.sim.icons).includes(id)) Object.assign(this.audible, { id, slot: this.sim.players[id].slot, name: this.sim.players[id].name });
    else this.closeAudible();
  }

  closeAudible() {
    this.audible = null;
    this.sim?.computeIcons();
  }

  /** The offense flipped its play at the line: the defense sets to the new strength (coverage, blitz sides and alignment follow). */
  flipDefense() {
    const d = this.choice.def;
    if (!d || !isScrimmagePlay(d)) return false;
    this.choice.def = mirrorDefPlay(d);
    return this.choice.def !== d;
  }

  audibleInput(input) {
    const a = this.audible;
    const humanOff = this.offTeam === a.team;
    if (input.pressed.LB || input.pressed.View) { this.closeAudible(); return; }
    if (a.mode === 'subs') { this.subsInput(a, input); return; }
    if (a.mode === 'preplay') { // offense: spike / flip the play
      const opt = a.options.find((o) => input.pressed[o.btn]);
      if (!opt) return;
      this.audible = null;
      if (opt.key === 'spike') { this.spike(); return; }
      const flip = offenseAudibles(this.sim.offPlay).find((o) => o.label === 'Flip play');
      if (flip) { this.choice.off = flip.play; const defFlip = this.flipDefense(); this.rebuildPresnap(); this.emit('audible', { label: 'Flip play', play: flip.play.name, side: 'offense', defFlip }); }
      return;
    }
    if (a.mode === 'adjust') {
      const opt = a.options.find((o) => input.pressed[o.btn]);
      if (!opt) return;
      if (opt.sub) { this.audible = { mode: 'adjust', options: opt.sub, team: a.team, title: opt.title }; return; }
      this.defAdj = opt.set === null ? null : { ...this.defAdj, ...opt.set };
      this.audible = null;
      this.rebuildPresnap();
      this.emit('audible', { label: opt.label.replace(/ \(.*\)$/, ''), play: a.title || 'Coverage', side: 'defense' });
      return;
    }
    if (a.mode === 'protect') {
      const opt = a.options.find((o) => input.pressed[o.btn]);
      if (!opt) return;
      this.choice.off = protectCall(this.sim.offPlay, opt.key);
      this.audible = null;
      this.rebuildPresnap();
      this.emit('audible', { label: opt.label.replace(/ \(.*\)$/, ''), play: 'Protection', side: 'offense' });
      return;
    }
    if (a.mode === 'dhot') {
      const opt = a.options.find((o) => input.pressed[o.btn]);
      if (!opt) return;
      const sim = this.sim, me = sim.players.find((p) => p.team === a.team && p.slot === a.slot);
      this.choice.def = defHotRoute(sim.defPlay, a.slot, opt.key, me ? sim.toLocal(me.x, me.z).lat : 0);
      this.audible = null;
      this.rebuildPresnap();
      // Stay on the same defender after the re-line-up.
      const again = this.sim.players.find((p) => p.team === a.team && p.slot === a.slot);
      if (again) this.sim.withHuman(a.team, () => { this.sim.controlledId = again.id; });
      this.emit('audible', { label: `${a.name}: ${opt.label}`, play: 'Hot route', side: 'defense' });
      return;
    }
    if (a.mode === 'motion') {
      // Pick a receiver, then the stick: toward the ball = across the formation, away = wider.
      if (!a.slot) {
        for (const [btn, id] of Object.entries(this.sim.icons)) {
          if (input.pressed[btn] && this.sim.motionCandidates().some((p) => p.id === id)) { a.slot = this.sim.players[id].slot; a.id = id; return; }
        }
        return;
      }
      const lx = input.pressed.Left ? -1 : input.pressed.Right ? 1 : input.lx;
      if (Math.abs(lx) < 0.6) return;
      const rec = this.sim.players[a.id];
      const side = rec.z - this.sim.ballZ;
      const across = Math.abs(side) < 1 || Math.sign(lx * this.sim.camDir) !== Math.sign(side);
      this.closeAudible();
      if (this.sim.startMotion(a.id, across)) this.emit('motion', { slot: a.slot, player: rec.name });
      return;
    }
    if (a.mode === 'menu') {
      const opt = a.options.find((o) => input.pressed[o.btn]);
      if (!opt) return;
      if (humanOff) this.choice.off = opt.play; else this.choice.def = opt.play;
      const defFlip = humanOff && opt.label === 'Flip play' && this.flipDefense();
      this.audible = null;
      this.rebuildPresnap();
      this.emit('audible', { label: opt.label, play: opt.play.name, side: humanOff ? 'offense' : 'defense', defFlip });
      return;
    }
    // Hot route: pick a receiver, then a direction (or A to keep him in to block).
    if (!a.slot) {
      for (const [btn, id] of Object.entries(this.sim.icons)) {
        if (input.pressed[btn]) { const p = this.sim.players[id]; a.slot = p.slot; a.id = id; a.name = p.name || p.slot; return; }
      }
      return;
    }
    let route = this.hotPick || null;
    this.hotPick = null;
    if (route) { /* tapped on the phone's panel */ }
    else if (input.pressed.A) route = HOT_ROUTES.block;
    else if (input.ly < -0.6) route = HOT_ROUTES.up;
    else if (input.ly > 0.6) route = HOT_ROUTES.down;
    else if (Math.abs(input.lx) > 0.6) {
      const rec = this.sim.players[a.id];
      const dz = input.lx * this.sim.camDir; // stick right = screen right = +z * camDir
      const side = rec.z - this.sim.ballZ;
      route = Math.abs(side) < 1 || Math.sign(dz) !== Math.sign(side) ? HOT_ROUTES.in : HOT_ROUTES.out;
    }
    if (!route) return;
    // A really loud crowd: now and then the visitors' receiver can't hear the call and runs what he had.
    if (this.offTeam === 1 && this.settings.pressure !== false && crowdNoise(this.match) >= LOUD && this.rng.chance(0.2)) {
      this.audible = null;
      this.emit('audible', { label: 'Too loud, he did not hear you', play: 'Hot route', side: 'offense' });
      return;
    }
    this.choice.off = hotRoute(this.sim.offPlay, a.slot, route);
    this.audible = null;
    this.rebuildPresnap();
    this.emit('hotRoute', { slot: a.slot, route, player: this.sim.players.find((p) => p.team === this.offTeam && p.slot === a.slot)?.name });
  }

  /**
   * A CPU quarterback reads the front at the line (G9): vs a shown blitz he checks a deep / slow pass to the quick game or
   * slides the protection; vs a crowded box a run becomes a quick pass. Smarter QBs (awareness) check more often.
   */
  cpuAudible() {
    const sim = this.sim, adj = this.defAdj, m = this.match;
    const show = adj?.show;
    if (!sim || sim.kickLook || m.phase !== 'scrimmage' || this.audibled) return;
    // JH2: a pass call on an early down vs a light box (6 or fewer within 4.5 yds of the ball, 7 deep) checks to a run sometimes.
    // KH8: and a run into 8 or more in the box checks to a quick pass (not in short yardage)
    const run = sim.offPlay.type === 'run' && m.toGo > 2;
    const po = m.possession, hurry = (m.quarter === 2 || m.quarter >= 4) && m.clock < 150 && m.score[po] <= m.score[1 - po]; // never check into a run with the clock against him
    if (!show && (run || (sim.offPlay.type === 'pass' && m.down < 3 && m.toGo <= 10 && !hurry))) {
      this.audibled = true;
      const box = sim.players.filter((p) => p.team !== sim.offIdx && Math.abs(sim.toLocal(p.x, p.z).lat) < 4.5 && sim.toLocal(p.x, p.z).down < 7).length;
      if ((run ? box < 8 : box > 6) || this.rng.next() >= 0.2) return;
      const next = offenseAudibles(sim.offPlay).find((o) => o.btn === (run ? 'A' : this.rng.next() < 0.5 ? 'X' : 'Y'))?.play;
      if (!next || next === sim.offPlay) return;
      this.choice.off = next;
      this.rebuildPresnap();
      this.emit('audible', { label: run ? 'Pass vs a loaded box' : 'Run vs a light box', play: next.name, side: 'offense' });
      return;
    }
    if (show !== 'blitz' && show !== 'sim' && show !== 'crowd') return;
    this.audibled = true; // once per snap (enterPlaycall clears it)
    const qb = sim.offense().find((p) => p.slot === 'QB');
    const play = sim.offPlay;
    if (!qb || (play.type !== 'pass' && show !== 'crowd') || this.rng.next() >= 0.1 + Math.max(0, qb.r.awareness - 55) * 0.007) return;
    let next = null, label = 'Quick pass';
    if (play.type === 'run' || !playTags(play).quick) next = offenseAudibles(play).find((o) => o.btn === 'A')?.play || null;
    else if (show !== 'crowd') { next = protectCall(play, 'max'); label = 'Max protect'; if (Object.keys(next.routes).every((k) => next.routes[k] === play.routes[k])) next = null; }
    if (!next || next === play) return;
    this.choice.off = next;
    this.rebuildPresnap();
    this.emit('audible', { label, play: next.name, side: 'offense' });
  }

  /** Seconds until a CPU offense snaps (read by the renderer for the QB's cadence gestures); null if a human snaps it. */
  cpuSnapIn() {
    if (this.state !== 'presnap' || !this.sim || this.sim.kickLook || this.on(this.offTeam)) return null;
    const at = this.fast ? 0 : this.humanTeam !== null ? Math.max(LINEUP_T + 0.3, this.cpuSnapAt ?? 1.6) : LINEUP_T + 0.2;
    return at - this.presnapT;
  }

  /**
   * The rest of the owner's pre-snap layout (one team's frame): offense B picks the man to control (the QB, then each
   * receiver / back), holding the left stick sideways sends that man in motion; LS clicked twice locks the camera and
   * control on your man (again to unlock); defense RS left / right shifts your man's group (the line or the backers) a yard.
   */
  presnapControls(team, f, dt) {
    const sim = this.sim, off = team === this.offTeam, scrim = this.fromScrimmage();
    const me = () => sim.withHuman(team, () => sim.players[sim.controlledId]);
    if (off && scrim && f.pressed.B && this.lock === null) {
      const list = [sim.offense().find((p) => p.slot === 'QB'), ...sim.motionCandidates()].filter(Boolean);
      const i = list.indexOf(me());
      if (list.length) sim.withHuman(team, () => { sim.controlledId = list[(i + 1) % list.length].id; });
    }
    const p = me();
    const mh = (this._mHold ||= [0, 0]);
    if (off && scrim && p && p.slot !== 'QB' && !sim.motion && Math.abs(f.lx) > 0.6 && sim.motionCandidates().includes(p)) {
      if ((mh[team] += dt) >= 0.25) {
        mh[team] = 0;
        const side = p.z - sim.ballZ;
        const across = Math.abs(side) < 1 || Math.sign(f.lx * sim.camDir) !== Math.sign(side);
        if (sim.startMotion(p.id, across)) this.emit('motion', { slot: p.slot, player: p.name });
      }
    } else mh[team] = 0;
    if (f.pressed.LS && this.lock === null && !this.twoPlayer) {
      const lc = (this._lsClick ||= [-9, -9]);
      if (this.presnapT - lc[team] < 0.45 && p && (p.slot !== 'QB' || this.userLock)) { // never lock the QB: a handoff would leave you on him
        lc[team] = -9;
        this.userLock = this.userLock?.rid === p.rid ? null : { team, rid: p.rid };
        sim.lockId = this.userLock ? p.id : -1;
        this.emit('playerLock', { on: !!this.userLock, player: p.name });
      } else lc[team] = this.presnapT;
    }
    if (!off && scrim && p && (f.flick.left || f.flick.right)) {
      const dl = /E$|DT|NT/.test(p.slot) && !/LB/.test(p.slot);
      const group = sim.defense().filter((q) => (dl ? /E$|DT|NT/.test(q.slot) && !/LB/.test(q.slot) : /LB/.test(q.slot)));
      const want = (f.flick.right ? 1 : -1) * sim.camDir, g = dl ? 'dl' : 'lb', was = (sim.shifted ||= { dl: 0, lb: 0 })[g];
      const dz = (sim.shifted[g] = clamp(was + want, -2, 2)) - was; // two yards each way at most
      if (!dz) return;
      for (const q of group) { q.z = q.pz = q.alignZ = clamp(q.z + dz, -HALF_WIDTH + 1, HALF_WIDTH - 1); q.alignX = q.x; }
      this.emit('audible', { label: `${dl ? 'Line' : 'Linebackers'} shift ${f.flick.right ? 'right' : 'left'}`, play: 'Shift', side: 'defense' });
    }
  }

  /** The bench for a man on the field: healthy players at his position not on the field, best first (by depth chart, then overall). */
  subsFor(team, row) {
    const t = this.teams[team];
    const onField = new Set(this.sim.players.filter((p) => p.team === team).map((p) => p.rid));
    const out = this.outOf(team);
    const depth = t.depth?.[row.pos] || [];
    const rank = (p) => { const i = depth.indexOf(p.id); return i >= 0 ? i : 50 + (99 - p.ovr); };
    return t.roster.filter((p) => p.pos === row.pos && !onField.has(p.id) && !out.has(p.id) && !p.injury?.weeks)
      .sort((a, b) => rank(a) - rank(b)).slice(0, 5)
      .map((p) => ({ rid: p.id, name: `${p.first[0]}. ${p.last}`, ovr: p.ovr, number: p.number, energy: energyOf(this.energy, team, p.id) }));
  }

  subsInput(a, f) {
    const list = a.step === 'pick' ? a.rows : a.bench;
    if (f.pressed.Up) a.idx = (a.idx - 1 + list.length) % list.length;
    else if (f.pressed.Down) a.idx = (a.idx + 1) % list.length;
    else if (f.pressed.B) { if (a.step === 'bench') { a.step = 'pick'; a.idx = a.pick; } else this.closeAudible(); }
    else if (f.pressed.A && a.step === 'pick') {
      const bench = this.subsFor(a.team, a.rows[a.idx]);
      if (bench.length) { a.pick = a.idx; a.bench = bench; a.step = 'bench'; a.idx = 0; }
    } else if (f.pressed.A && a.step === 'bench') {
      const row = a.rows[a.pick], inn = a.bench[a.idx];
      ((this.subs ||= [{}, {}])[a.team])[row.slot] = inn.rid;
      this.audible = null;
      this.rebuildPresnap();
      this.emit('audible', { label: `${inn.name} in for ${row.name}`, play: 'Substitution', side: a.team === this.offTeam ? 'offense' : 'defense' });
      return;
    }
    a.rev = (a.rev || 0) + 1; // the HUD redraws the menu
  }

  rebuildPresnap() {
    const t = this.presnapT, l = this.lineupT, was = this.sim;
    this.startPresnap();
    this.presnapT = t; this.lineupT = l;
    // A defender a human walked somewhere stays there, and stays his man, when either side changes its play (the CPU checking at the line used to
    // send him back to his spot at the snap). A flipped or different formation lines up fresh.
    const now = this.sim;
    if (!was || was.kickLook || now.kickLook || was.defPlay?.formation !== now.defPlay?.formation || !!was.defPlay.flipped !== !!now.defPlay.flipped) return;
    for (const p of now.defense()) {
      const o = was.players.find((q) => q.team === p.team && q.slot === p.slot);
      if (o?.userMoved && o.rid === p.rid) Object.assign(p, { x: o.x, z: o.z, px: o.x, pz: o.z, alignX: o.alignX, alignZ: o.alignZ, userMoved: true });
    }
    const t0 = was.defIdx, me = was.players[was.controlled[t0]];
    if (this.isHuman(t0) && me?.team === t0) { const p = now.players.find((q) => q.team === t0 && q.rid === me.rid); if (p) now.controlled[t0] = p.id; }
  }

  /** Advance the game by dt seconds. `input` is the human's controller frame (or null). */
  tick(dt, input) {
    this.events.length = 0;
    const m = this.match;
    if (this.state === 'over') return;
    const humanInvolved = this.humanTeam !== null;

    if (this.state === 'playcall') {
      // The dead-ball buttons stay up while the teams huddle, before the play screen opens: a press then counts too.
      // Not once the call is made: the press that picked a card on the screen is still in this frame's input.
      if (input && this.needsHumanCall && !this.twoPlayer) { this.postQuick(input); if (this.quick?.kind || this.quick?.timeout != null) this.applyQuick(); else this.quick = null; if (this.state !== 'playcall') return; }
      // The play clock (and a running game clock) tick while the human picks a play.
      if (humanInvolved && !this.fast) this.realtimePresnap(dt);
      // 2 players: out of time to call the defense = the staff's suggestion (so a slow pick can't burn the offense's clock).
      if (this.defClock === null && !this.twoPlayer && !this.practice && !this.drill && m.phase === 'scrimmage' && this.isHuman(this.defTeam) && this.calls(this.defTeam) && !this.calls(this.offTeam) && !this.choice.def) this.defClock = this.tempoTarget < 20 ? DEF_HURRY_T : DEF_CALL_T + 5; // a CPU offense doesn't wait for you either
      if (this.defClock !== null && this.choice.off && !this.choice.def && (this.defClock -= dt) <= 0) {
        this.choice.def = this.cpuDefenseFor(this.choice.off);
        this.defClock = null;
        this.emit('defAuto', { team: this.defTeam });
      }
      if (this.choice.off && this.choice.def && this.oppPhase !== 1 && !this.holdHuddle) this.startPresnap(); // holdHuddle (main.js): men still jogging in
      return;
    }

    if (this.state === 'presnap') {
      const sim = this.sim;
      if (this.jump) { this.tickJump(dt); if (this.state === 'live') this.sim.tick(dt, null); return; }
      if (this.waitingReady && input?.pressed?.A) this.ready = true;
      if (humanInvolved && !this.fast) this.realtimePresnap(dt);
      if (this.state !== 'presnap') return;
      this.presnapT += dt;
      if (this.jetWait) {
        const p = sim.players[sim.motion.id];
        const lat = sim.toLocal(p.x, p.z).lat - (sim.offPlay.motion?.to ?? sim.offPlay.run?.mesh?.[1] ?? 0);
        this.jetWaitT += dt;
        if ((Math.abs(lat) < 1.3 && sim.motionEarly()) || sim.motion.done || this.jetWaitT > Math.max(2.6, sim.motion.cap || 0)) { // a long motion across the field: snap with him still moving
          this.jetWait = false;
          this.jetGo = true;
          this.snap();
          this.jetGo = false;
          if (this.sim && this.state === 'live') this.sim.tick(dt, null);
        } else sim.tick(dt, input);
        return;
      }
      const off = this.offTeam, def = this.defTeam;
      const offIn = this.inputFor(input, off), defIn = this.inputFor(input, def);
      if (this.hotTap != null) {
        const a = this.audible; // a phone's tap on a man: motion picks him, otherwise it's his new route
        if (a?.mode === 'motion' && !a.slot && this.sim.motionCandidates().some((p) => p.id === this.hotTap)) Object.assign(a, { id: this.hotTap, slot: this.sim.players[this.hotTap].slot });
        else this.openHot(this.hotTap);
        this.hotTap = null;
      }
      // A CPU offense doesn't wait on the defender's open menu forever: it closes late in the play clock and the CPU snaps.
      if (this.audible && !this.on(off) && this.match.playClock <= 5) this.audible = null;
      const lone = (this._lone ||= [0, 0]), both = [false, false];
      for (const [team, f] of [[off, offIn], [def, defIn]]) {
        if (!f) continue;
        both[team] = !!bothTriggers(f) && lone[team] < 0.2;
        if (f.down?.LT !== f.down?.RT && (f.down?.LT || f.down?.RT)) lone[team] += dt; else if (!f.down?.LT && !f.down?.RT) lone[team] = 0;
      }
      if (this.audible) {
        // Audible / hot-route menus are modal: the play waits (the play clock doesn't).
        const f = this.inputFor(input, this.audible.team);
        if (f && both[this.audible.team]) { const t = this.audible.team; this.audible = null; if (this.callTimeout(t)) return; }
        else if (f) this.audibleInput(f);
        if (this.state === 'presnap') this.sim.tick(dt, null);
        return;
      }
      // Hold both triggers = timeout (same as View).
      for (const [team, f] of [[off, offIn], [def, defIn]]) if (f && both[team] && this.calls(team) && this.callTimeout(team)) return;
      for (const [team, f] of [[off, offIn], [def, defIn]]) {
        if (!f || sim.kickLook || !this.on(team)) continue;
        const scrim = this.fromScrimmage();
        // The owner's layout. Offense: X audible, Y hot route, LT protection, LB custom adjustments, RS click pre-play menu.
        // Defense: X audible, Y coverage audibles, A hot route, LT global coverage, RB keys, LB custom adjustments, RS pre-play.
        // Both: D-pad ▶ substitutions.
        const o = team === off;
        const mode = f.pressed.X ? (o ? 'menu' : 'dmenu')
          : o && scrim && f.pressed.Y ? 'hot'
            : o && scrim && f.pressed.LT && !both[team] ? 'protect'
              : !o && f.pressed.Y ? 'menu'
                : !o && scrim && f.pressed.A && !f.aim ? 'dhot'
                  : !o && f.pressed.LT && !both[team] ? 'global'
                    : !o && scrim && f.pressed.RB ? 'keys'
                      : f.pressed.LB ? 'custom'
                        : f.pressed.RS ? 'preplay'
                          : scrim && f.pressed.Right ? 'subs' : null;
        if (mode) {
          this.openAudible(mode, team);
          this.sim.tick(dt, null);
          return;
        }
      }
      for (const [team, f] of [[off, offIn], [def, defIn]]) if (f?.pressed.View && this.callTimeout(team)) return; // back to the play call: there is no play at the line any more
      // Receiving a kick: pick the return.
      if (sim.kickLook && sim.offPlay.type !== 'fg' && sim.offPlay.fake !== 'fg' && defIn && this.on(def)) {
        const kt = sim.offPlay.fake ? 'punt' : sim.offPlay.type, cam = sim.camDir;
        let call = null;
        if (kt === 'kickoff' && sim.offPlay.kick !== 'onside') call = defIn.pressed.X ? { returnSide: -cam, label: 'Return left' } : defIn.pressed.B ? { returnSide: cam, label: 'Return right' } : defIn.pressed.Y ? { returnSide: 0, label: 'Return middle' } : null;
        else if (kt === 'punt') call = defIn.pressed.X ? { returnScheme: 'block', label: 'Punt block' } : defIn.pressed.B ? { returnScheme: 'safe', label: 'Safe (stop the fake)' } : defIn.pressed.Y ? { returnScheme: 'return', label: 'Punt return' } : null;
        if (call) {
          const { label, ...set } = call;
          this.returnCall = { ...(this.returnCall || {}), ...set };
          Object.assign(this.sim, set); // assignments are handed out at the snap (kicking.js setupSpecialSnap)
          this.emit('audible', { label, play: 'Return', side: 'defense' });
        }
      }
      for (const [team, f] of [[off, offIn], [def, defIn]]) if (f && this.on(team) && !sim.kickLook) this.presnapControls(team, f, dt);
      // holdSnap (main.js): a camera cut-away is still on screen (a face close-up, the huddle push-in...): nobody snaps into it.
      const hold = !!this.holdSnap && !this.fast;
      const lineup = hold ? Infinity : this.fast || (sim.kickLook && !this.walkKick) ? 0 : this.lineupT; // players still running to the line: wait for them
      if (this.quickSpike && this.presnapT >= lineup && (this.coach || this.calls(off))) { this.quickSpike = false; this.snap(); if (this.sim && this.state === 'live') this.sim.tick(dt, null); return; }
      if (offIn?.pressed.RB && this.presnapT >= lineup && this.on(off) && !this.audible) { this.hardCount(); /* RB: fake snap */ if (this.state !== 'presnap') { if (this.sim && this.state === 'live') this.sim.tick(dt, null); return; } }
      // A phone tap during the line-up is kept, and the ball goes as soon as the line is set.
      // (not a kick: its meter takes the taps itself, and a queued one only took the KICK button away for good)
      if (this.settings.queueSnap && offIn?.pressed.A && this.presnapT < lineup && this.on(off) && !this.audible && !(sim.kickLook && sim.meter)) this.queued = true;
      const snapNow = (offIn?.pressed.A || this.queued) && this.presnapT >= lineup;
      // Tush push (the user's reference video): the needle sweeps at the line; the snap press is the timing.
      if (sim.offPlay.push && !sim.isKick && this.on(off)) {
        sim.pushPre = (sim.pushPre || 0) + dt;
        if (snapNow) { sim.pushAtSnap(); this.snap(); if (this.sim && this.state === 'live') this.sim.tick(dt, null); return; }
      }
      // A human kick (the user's reference video): the meter runs at the line: A starts the needle up, A sets the power, A sets
      // the accuracy on the way back down, and that last press (or the needle running out) snaps the ball; the kick follows.
      if (sim.kickLook && sim.meter && this.on(off)) {
        const m = sim.meter;
        if (offIn?.pressed.A && !(hold && m.phase === 'idle')) { if (m.phase === 'idle') { m.phase = 'power'; m.t = 0; m.value = 0; } else meterPress(m); }
        if (m.phase === 'power' || m.phase === 'accuracy') updateMeter(m, dt);
        if (m.phase === 'done') { this.snap(); if (this.sim && this.state === 'live') this.sim.tick(dt, null); return; }
      } else if (snapNow && this.on(off)) { this.snap(); if (this.sim && this.state === 'live') this.sim.tick(dt, null); return; }
      if (defIn?.pressed.B && !sim.kickLook && this.lock === null && !this.coach) sim.withHuman(def, () => cyclePresnapDefender(sim));
      const tapped = defIn?.pressed.A && defIn.aim && !sim.kickLook && this.lock === null && !this.coach && manAt(sim, sim.defIdx, defIn.aim); // touch
      if (tapped) sim.withHuman(def, () => { sim.controlledId = tapped.id; });
      // READY (phone defense): don't stand through the CPU's wait. The game clock still runs off the same.
      if (defIn?.pressed.GO && !this.twoPlayer && !this.on(off) && !sim.kickLook && this.cpuSnapAt) this.cpuSnapAt = Math.min(this.cpuSnapAt, this.presnapT + 0.4);
      const humanOff = this.on(off); // coach / career: a non-QB doesn't snap the ball, the CPU keeps the tempo
      if (this.cpuMotionAt && this.presnapT >= this.cpuMotionAt && !sim.kickLook) {
        this.cpuMotionAt = 0;
        const c = sim.motionCandidates().filter((p) => p.task?.type !== 'run_path' && p.pos !== 'HB' && p.pos !== 'FB');
        if (c.length) sim.startMotion(this.rng.pick(c).id, this.rng.next() < 0.7);
      }
      // Timed blitz vs a human offense: an aware blitzer reads the cadence (a quicker first step at the snap, defense.js
      // assignDefense); a careless one sometimes gives it away early (creeps from the start, a tell: play.js updateCreep).
      if (humanOff && !this.isHuman(def) && !sim.isKick && !sim.timingRolled && this.presnapT > this.lineupT) {
        sim.timingRolled = true;
        for (const d of sim.defense()) if (sim.defPlay.assign?.[d.slot] === 'blitz') {
          const awr = sim.R(d, 'awareness');
          if (this.rng.next() < clamp((awr - 65) / 30, 0, 0.8)) d.timedBlitz = true;
          else if (this.rng.next() < clamp((72 - awr) / 40, 0, 0.5)) d.earlyCreep = true;
        }
      }
      // A human offense holding the ball at the line: the CPU's blitzers creep up (most of the time; sometimes they wait).
      if (humanOff && !this.isHuman(def) && !sim.isKick && !sim.creepRolled && this.presnapT > this.lineupT + 2.2) {
        sim.creepRolled = true;
        if (this.rng.next() < 0.7) sim.creep = true;
      }
      // CPU offense snaps after a short beat at the line (instantly in fast mode).
      // A phone player reading the three bets gets a few more seconds before the CPU snaps.
      const reading = this.audible?.title === 'Guess their play' && this.presnapT < (this.cpuSnapAt ?? 5) + 6;
      if (!humanOff && !hold && !reading && !this.waitingReady && this.presnapT >= (this.fast ? 0 : humanInvolved ? Math.max(LINEUP_T + 0.3, this.cpuSnapAt ?? 1.6) : LINEUP_T + 0.2)) { if (!this.coach || !this.isHuman(off)) this.cpuAudible(); this.snap(); return; } // a coach's call is run as called
      sim.tick(dt, input);
      return;
    }

    if (this.state === 'live') {
      const sim = this.sim;
      sim.tick(dt, humanInvolved ? input : null);
      if (this.drill) drillWatch(sim, this.drill, sim.events);
      if (this.gradeWatch && sim.lockId >= 0 && sim.state === 'live') {
        const me = sim.players[sim.lockId], w = this.gradeWatch;
        w.route ||= me.task?.type === 'route';
        w.start ||= { x: me.x, z: me.z };
        if (me.task?.man != null) w.covering = me.task.man;
        watchSnap(sim, me, w);
      }
      if (!this.fast) this.recorder.capture(sim);
      for (const e of sim.events) {
        this.events.push(e);
        if (e.type === 'scramble' && this.isHuman(sim.offIdx)) (this.qbScrambles ||= {})[sim.offIdx] = (this.qbScrambles[sim.offIdx] || 0) + 1;
      }
      // Game clock runs during live plays (not during tries). NFL timing: on a kickoff (free kick) it starts only when the ball is
      // touched; on field goals and punts (scrimmage kicks) it runs from the snap through the kick until the ball is dead.
      const kickInAir = sim.isKick && sim.offPlay.type === 'kickoff' && (sim.ball.state === 'kick' || sim.ball.state === 'tee');
      if (!this.practice && m.phase !== 'try' && sim.state === 'live' && !kickInAir) {
        if (sim.offPlay.type === 'fg' && sim.fgClock0 == null) sim.fgClock0 = m.clock;
        m.tickClock(dt);
      }
      if (sim.state === 'dead' && (this.fast || sim.finished)) this.finishPlay();
      return;
    }

    if (this.state === 'penalty') {
      // Waiting for the fouled human: A accepts, X declines (after the referee's announcement shot: penaltyHold, set by the UI).
      if (this.penaltyHold > 0) { this.penaltyHold -= dt; return; }
      const f = this.inputFor(input, 1 - this.pendingPenalty.outcome.team);
      if (f?.pressed.A) this.choosePenalty(true);
      else if (f?.pressed.X) this.choosePenalty(false);
      return;
    }

    if (this.state === 'review') { this.updateReview(dt, input); return; }

    if (this.state === 'injury') {
      const inj = this.pendingInjury;
      const f = this.inputFor(input, inj.team);
      if ((inj.shown = (inj.shown || 0) + dt) < 0.6) return; // the press that skipped the last screen isn't an answer
      if (f?.pressed.A || f?.pressed.X) {
        this.pendingInjury = null; inj.ask = false;
        if (f.pressed.A) this.resolveInjury(inj, true); else this.emit('audible', { label: `${inj.backup?.last || 'Backup'} in for ${inj.name}`, play: 'Substitution', side: inj.team === this.offTeam ? 'offense' : 'defense' });
        this.state = 'post'; this.enterPlaycall();
      }
      return;
    }

    if (this.state === 'post') {
      this.postQuick(input);
      this.wait -= dt;
      if (this.wait <= MEASURE_T - CALL_T) this.match.measuring = false;
      if (this.celT != null && (this.celT += dt) > 1.2 && [0, 1].some((t) => this.isHuman(t) && this.inputFor(input, t)?.pressed.A)) this.wait = 0; // seen it
      if (this.wait <= 0) this.enterPlaycall();
    }
  }

  /**
   * Late in the 4th, ahead or tied near the goal line: going down short of it still wins (a kneel-out, or kneels and a
   * walk-off field goal) while a touchdown would give the ball back with time left. `fresh` = true if he goes down with a
   * new set of downs (past the sticks), `keep` = going down short of them. Checked with the clock at the snap (the play's
   * own seconds only make it safer). Tied: only with 40+ s left (with less, scoring the touchdown is the safer win).
   */
  downShort() {
    const m = this.match, off = m.possession, lead = m.score[off] - m.score[1 - off];
    if (m.phase !== 'scrimmage' || m.quarter !== 4 || lead < 0 || m.yardLine < 80 || (lead === 0 && m.clock < 40)) return null;
    const ok = (down) => down <= 4 && (lead > 0 ? m.clock <= kneelKill(down, m.timeouts[1 - off]) : !!drainForFG(m, off, { down, yl: 98, running: true }));
    const r = { fresh: ok(1), keep: ok(m.down + 1) };
    return r.fresh || r.keep ? r : null;
  }

  /**
   * Game seconds that run between the whistle and the snap while the clock is running: the CPU offense's tempo, or
   * for a human offense the accelerated-clock runoff, at least NO_HUDDLE_T (a no-huddle NO_HUDDLE_T, a spike SPIKE_T; a huddle in the
   * two-minute drill HUDDLE_2MIN_T); real time past it counts too. Short quarters: nothing is added for you.
   */
  runoffBudget() {
    const m = this.match;
    // Short quarters: the clock never skips ahead for you, and the CPU's ordinary pace costs only a line-up. A few
    // plays is all a short game has; a 20-second jump each time took about half of them. (Milking a lead still counts.)
    const short = m.settings.quarterMinutes <= 5;
    const accel = m.settings.accelClock > 0 && !(m.inTwoMinutes && m.score[m.possession] <= m.score[1 - m.possession]);
    if (!this.calls(this.offTeam)) {
      const t = this.tempoTarget ?? cpuTempo(m, this.offTeam, this.rng);
      if (short && t < 37) return Math.min(t, NO_HUDDLE_T);
      return accel && t >= 25 ? Math.max(t, 40 - m.settings.accelClock) : t; // a CPU offense at its normal pace keeps to the accelerated clock too
    }
    if (short) return 0; // only the time it really takes to get to the line and snap it (noHuddleSet)
    // Never more than is left less 2 s (clock + presnapUsed = the clock at the whistle): a late spike still gets off.
    if (this.hurry) return Math.min(this.hurry === 'spike' ? SPIKE_T : NO_HUDDLE_T, m.clock + this.presnapUsed - 2);
    // A huddle never takes less than hustling to the line; in the two-minute drill (accelerated clock suspended) it costs a real huddle.
    return Math.max(NO_HUDDLE_T, accel ? 40 - m.settings.accelClock : m.settings.accelClock > 0 ? HUDDLE_2MIN_T : 0);
  }

  realtimePresnap(dt) {
    const m = this.match;
    if (this.practice) { this.presnapUsed += dt; return; } // no clocks in practice
    // The clock keeps moving where you can see it: the between-plays runoff is spread over the play call and the
    // time at the line (fast-forwarded), instead of jumping 12 seconds at the snap.
    if (this.state === 'presnap' && this.waitingReady && this.presnapT > (this.cpuSnapAt ?? 0)) return; // no clock runs while you read your job
    let gdt = dt;
    const running = m.clockRunning && m.phase === 'scrimmage';
    if (running) {
      const left = this.runoffBudget() - this.presnapUsed;
      const cpuOff = !this.calls(this.offTeam);
      if (left > 0) {
        if (cpuOff && this.state === 'presnap' && this.cpuSnapAt) gdt = Math.max(dt, left * dt / Math.max(dt, this.cpuSnapAt - this.presnapT));
        // The owner (Dec 15): "run to 20s" should read :20 on the play clock at the line. A human offense's play call runs in real
        // time; reaching the line takes the rest of the runoff at once (less the line-up), then the clock counts down 1:1 to the snap (it used to
        // run 4x / 2.5x and dump the leftover ~15-20 s at the snap, so the play clock still read ~:28 when he snapped).
        else if (!cpuOff) gdt = this.state === 'presnap' ? Math.max(dt, left - Math.max(0, this.lineupT - this.presnapT)) : dt; // the line-up's own seconds count 1:1, so it reads :20 when they're set
        else if (this.defClock > 0) gdt = left * dt / Math.max(dt, this.defClock); // your call on defense: the clock runs the whole time, to where the CPU's huddle ends
        else gdt = dt * (this.state === 'playcall' ? 4 : 2.5);
        gdt = Math.min(gdt, Math.max(dt, left));
      } else if (cpuOff) gdt = this.state === 'presnap' ? dt : 0; // the CPU is set: it snaps on its count
      m.presnapRunoff(gdt);
    }
    this.presnapUsed += gdt;
    m.playClock = Math.max(0, m.playClock - gdt);
    this.flushMessages();
    if (m.clock <= 0 && m.clockRunning) { m.afterPlay(true); this.flushMessages(); this.enterPlaycall(); return; }
    // The two-minute warning works like a timeout (UPDATE 5.6): new play call for both teams, fresh play clock.
    if (m.warnedNow) { m.warnedNow = false; if (this.state === 'presnap' && !this.drill) { this.audible = null; this.enterPlaycall(); return; } }
    // Delay of game on the human offense.
    if (m.playClock <= 0 && this.calls(this.offTeam) && m.phase === 'scrimmage' && !this.settings.noDelay) { // noDelay: a new player's first game, while he reads the cards
      const foul = { type: 'delay_of_game', team: this.offTeam };
      const out = enforce(m, foul, null);
      const ran = m.clockRunning;
      m.applyPenalty(out, { offTeam: m.possession });
      // OH9: the clock restarts on the ready signal, except late in a half (2:00 / Q4 5:00), where it waits for the snap
      m.clockRunning = ran && !(m.inTwoMinutes || (m.quarter === 4 && m.clock <= 300));
      this.emit('flag', { foul, outcome: out, presnap: true });
      this.flushMessages();
      this.enterPlaycall();
    }
  }

  finishPlay() {
    const m = this.match;
    const sim = this.sim;
    // Who was on the field, by formation slot (a no-huddle snap keeps the same players).
    if (!sim.isKick) {
      const slots = [{}, {}];
      for (const p of sim.players) if (p.rid !== undefined) slots[p.team][p.slot] = p.rid;
      this.lastLineup = { poss: m.possession, slots };
    }
    const r = sim.result;
    // A field goal's play ends as the ball reaches the posts, but the clock runs until it is dead past them: NFL field goals take
    // ~4-5 s off the clock. Top up to 4.0-4.8 s from the snap (never past the end of the quarter's clock).
    if (sim.fgClock0 != null && m.phase === 'scrimmage' && !this.practice) {
      const used = sim.fgClock0 - m.clock, want = 4 + this.rng.next() * 0.8;
      if (used < want) m.tickClock(Math.min(m.clock, want - used));
    }
    // A spike takes about a second off (the sim's is over in 0.3).
    if (r.stats?.spike && !this.practice) m.tickClock(Math.min(0.7, Math.max(0, m.clock - 0.1)));
    let outcome = null;
    const fouls = (sim.fouls || []).filter((f) => (!sim.isKick || KICK_FOULS.has(f.type)) && m.phase === 'scrimmage');
    if (fouls.length) {
      const offF = fouls.filter((f) => f.team === r.offTeam);
      const defF = fouls.filter((f) => f.team !== r.offTeam);
      if (offF.length && defF.length) {
        outcome = { accepted: true, text: 'Offsetting penalties, replay the down', newYL: m.yardLine, team: -1, offsetting: true };
      } else {
        // The most damaging foul for the offending team.
        outcome = enforce(m, fouls[0], r);
        // A foul against the human's opponent: the human accepts or declines (the play waits).
        if (!this.fast && this.isHuman(1 - outcome.team) && this.lock === null && !outcome.dead) { // career: the coach decides
          const choice = describeChoice(m, outcome, r, (yl) => yardLineText(m, m.possession, yl));
          this.pendingPenalty = { outcome, choice, foul: fouls[0], recommend: outcome.accepted };
          this.state = 'penalty';
          this.emit('flag', { foul: fouls[0], outcome, pending: true });
          return;
        }
      }
      this.emit('flag', { foul: fouls[0], outcome });
    }
    // Kickoff out of bounds: the receiving team takes the ball (the 40 after a kick from the 35) or makes them re-kick from 5 yards back.
    if (!fouls.length && r.kickType === 'kickoff' && r.kickOOB && !r.onside && m.phase === 'kickoff') {
      const kicking = r.offTeam, recv = 1 - kicking, at = m.badKickoffYL(r), spot = at > 50 ? `their ${100 - at}` : `the ${at}`;
      const out = { type: 'kickoff_oob', team: kicking, accepted: false, kickoffRekick: true, newYL: Math.max(1, m.yardLine - 5),
        text: `Kickoff out of bounds: ball at ${spot}`, acceptText: `Kickoff out of bounds: re-kick from the ${Math.max(1, m.yardLine - 5)}` };
      if (!this.fast && this.isHuman(recv) && this.lock === null) {
        this.pendingPenalty = { outcome: out, recommend: false, foul: { type: 'kickoff_oob', team: kicking },
          choice: { name: 'Kickoff out of bounds', yards: 5, accept: `Re-kick from their ${out.newYL}`, decline: `Your ball at ${spot}` } };
        this.state = 'penalty';
        this.emit('flag', { foul: { type: 'kickoff_oob', team: kicking }, outcome: out, pending: true });
        return;
      }
      // The CPU nearly always takes the 40.
      out.accepted = this.rng.next() < 0.1;
      if (out.accepted) out.text = out.acceptText;
      this.completePlay(out.accepted ? out : null);
      return;
    }
    // A close call (sideline catch, spot at the line to gain, short of the goal line): the ruling on the field may
    // be wrong. The booth reviews late in halves / scores; otherwise the team it went against may challenge.
    if (!fouls.length && !this.fast && !this.practice && m.phase === 'scrimmage') {
      const cc = closeCall(r, sim, this.rng);
      if (cc && this.startReview(cc)) return;
    }
    this.completePlay(outcome);
  }

  /** Returns true when the play waits for a challenge decision or a review. */
  startReview(cc) {
    const m = this.match, sim = this.sim;
    sim.result = cc.call; // the ruling on the field
    const rv = { ...cc, t: 0, by: null, booth: false, phase: null };
    if (boothReviews(m, cc)) { rv.phase = 'review'; rv.booth = true; }
    else if (canChallenge(m, cc.hurt)) {
      if (this.isHuman(cc.hurt)) rv.phase = 'call';
      else if (cpuChallenges(cc, this.rng)) { rv.phase = 'review'; rv.by = cc.hurt; }
    }
    if (!rv.phase) return false;
    this.review = rv;
    this.state = 'review';
    this.emit('review', { phase: rv.phase, booth: rv.booth, by: rv.by, text: cc.text });
    return true;
  }

  /** The human coach throws the challenge flag (Y during the window). */
  challenge() {
    const rv = this.review;
    if (this.state !== 'review' || !rv || rv.phase !== 'call') return;
    rv.phase = 'review'; rv.by = rv.hurt; rv.t = 0;
    this.emit('review', { phase: 'review', booth: false, by: rv.by, text: rv.text });
  }

  updateReview(dt, input) {
    const rv = this.review;
    rv.t += dt;
    if (rv.phase === 'call') {
      const f = this.inputFor(input, rv.hurt);
      if (f?.pressed.Y) { this.challenge(); return; }
      if (rv.t < CHALLENGE_T && !(f?.pressed.A && rv.t > 0.6)) return;
    } else if (rv.t < REVIEW_T) return;
    const reviewed = rv.phase === 'review';
    this.review = null;
    if (reviewed) {
      const s = settleReview(this.match, rv, rv.by);
      this.sim.result = s.result;
      this.match.say(s.text, 'review');
      this.emit('reviewDone', { reversed: s.reversed, text: s.text, by: rv.by });
    }
    this.completePlay(null);
  }

  /** The human's accept/decline answer for a pending penalty. */
  choosePenalty(accept) {
    const p = this.pendingPenalty;
    if (this.state !== 'penalty' || !p) return;
    p.outcome.accepted = accept;
    p.outcome.text = accept ? p.outcome.acceptText || p.outcome.text : `${p.choice.name} — declined`;
    this.pendingPenalty = null;
    this.completePlay(p.outcome);
  }

  /** Apply the play (and any penalty decision) to the game and move on. */
  completePlay(outcome) {
    const m = this.match;
    this.iced = false;
    const sim = this.sim;
    const r = sim.result;
    for (const inj of sim.injuries) {
      // Game-day ruling only (the diagnosis comes after the game): minor ones are questionable to return.
      const quest = inj.weeks <= 0 || (inj.weeks === 1 && this.rng.next() < 0.4);
      this.injuries.push({ team: inj.team, rid: inj.rid, name: inj.name, pos: inj.pos, number: inj.number, type: inj.type, weeks: inj.weeks, part: inj.part, severe: inj.severe,
        status: quest ? 'questionable' : 'out', ask: quest, returnAfter: this.plays + 6 });
      m.say(`Injury: ${this.teams[inj.team].abbr} ${inj.pos} #${inj.number} ${inj.name} (${inj.part || 'injury'}) is ${quest ? 'questionable to return' : 'out for the game'}`, 'injury', { team: inj.team });
    }
    if (outcome && outcome.accepted && !outcome.offsetting) {
      m.stats.team[outcome.team].penalties++;
      m.stats.team[outcome.team].penYds += outcome.yards ?? Math.round(Math.abs(outcome.newYL - m.yardLine));
    }
    if (r.ibb) { // return foul already applied to the result (sim/fouls.js)
      m.stats.team[r.ibb.team].penalties++;
      m.stats.team[r.ibb.team].penYds += r.ibb.yards;
      m.say(`Illegal block in the back, ${this.teams[r.ibb.team].abbr}. 10 yard penalty from the spot of the foul`, 'penalty', { team: r.ibb.team });
    }
    const scrimmage = m.phase === 'scrimmage';
    const isTry = m.phase === 'try';
    const quarter = m.quarter;
    if (!this.fast) {
      this.lastReplay = this.recorder.take();
      // Highlights for the post-game reel: scores, takeaways, big gains, sacks, blocked kicks.
      const big = r.touchdown !== null && r.touchdown !== undefined ? 'Touchdown' : r.interception ? 'Interception' : r.fumbleLost ? 'Fumble'
        : sim.kick?.blocked ? 'Blocked kick' : r.sack ? 'Sack' : !sim.isKick && r.yards >= 20 ? `${Math.round(r.yards)}-yard gain` : null;
      if (big && this.lastReplay && m.phase !== 'try') {
        (this.highlights ||= []).push({ replay: this.lastReplay, label: big, q: m.quarter, clock: m.clock, team: r.touchdown ?? r.offTeam });
        if (this.highlights.length > 14) this.highlights.splice(this.highlights.findIndex((h) => !/Touchdown|Interception/.test(h.label)) >>> 0, 1);
      }
    }
    applyPlayFatigue(this.energy, sim, (r.duration || 5) * ((this.settings.sliders?.fatigue ?? 50) / 50), this.fatigueMult);
    if (sim.pressBeat) { this.pressBeat ||= [0, 0]; this.pressBeat[sim.defIdx] += sim.pressBeat; }
    // KH9: runs of 4+ in a row by this offense (the CPU play caller sells play action off them)
    if (!sim.isKick && m.phase === 'scrimmage') { const rs = (m.runStreak ||= [0, 0]); rs[sim.offIdx] = sim.offPlay.type === 'run' && r.yards >= 4 ? rs[sim.offIdx] + 1 : 0; }
    // KH1 / KH7: big plays each defense gave up (20+), and 15+ yd plays against its blitzes
    if (!sim.isKick && m.phase === 'scrimmage' && r.yards >= 15) {
      const d = sim.defIdx;
      if (r.yards >= 20) (m.bigAllowed ||= [0, 0])[d]++;
      if (Object.values(sim.defPlay?.assign || {}).includes('blitz')) (m.blitzBurn ||= [0, 0])[d]++;
    }
    m.lastSack = !!r.sack; // LH9
    m.applyResult(r, sim, outcome && outcome.accepted ? outcome : null);
    if (m.quarter !== quarter) restAll(this.energy, m.quarter === 3 ? 1 : 0.2); // halftime / quarter break
    if (this.abilityGoals) this.checkGoals();
    let drillRep = null;
    if (this.drill) drillRep = drillScore(this.drill, r, sim);
    if (this.practice) {
      // Fresh legs every rep; back to the chosen spot after each play, or when the drive is over.
      restAll(this.energy, 1);
      const me = this.drill ? this.drillHuman : this.humanTeam;
      const off = this.practice.side === 'offense' ? me : 1 - me;
      if (this.practice.after !== 'continue' || m.over || m.phase !== 'scrimmage' || m.possession !== off) this.practiceReset();
      m.clockRunning = false;
    }
    if (this.scenario && !this.scenario.result) {
      const v = scenarioCheck(m, this.scenario, r);
      if (v) { this.scenario.result = v; m.over = true; this.emit('scenarioDone', v); }
    }
    if (drillRep) {
      this.emit('drillRep', { ...drillRep, rep: this.drill.rep, reps: drillDef(this.drill.id).reps, score: this.drill.score });
      if (this.drill.done) m.over = true; // enterPlaycall ends it (gameOver); main.js shows the drill results
    }
    if (outcome && !outcome.accepted) m.say(outcome.text, 'penalty', { team: outcome.team });
    this.flushMessages();
    // Who made the play and their game totals (skipped on tries and plays wiped out by a flag).
    const statLines = scrimmage && !(outcome && outcome.accepted) ? playStatLines(m, r, sim) : [];
    // Career: mark your man's snap (a play wiped out by a flag doesn't count).
    if (this.gradeWatch && sim.lockId >= 0 && !this.practice && !(outcome && outcome.accepted)) {
      const g = gradeSnap(sim, sim.players[sim.lockId], this.gradeWatch);
      if (g) {
        this.grade.score = nextGrade(this.grade.score, g.delta);
        this.grade.snaps++;
        this.grade.last = g;
        m.careerGrade = { rid: this.lock, score: this.grade.score }; // franchise.js matchToResult carries it home
      }
    }
    this.gradeWatch = null;
    // Per-game call counts and yards by team and side (`callStats["0:offense"][play id]`) for the play-call screen ("3 CALLS | 5.3 AVG YDS").
    if (this.sim && !this.sim.isKick) {
      this.callStats ||= {};
      for (const [who, play] of [[`${this.sim.offIdx}:offense`, this.sim.offPlay], [`${this.sim.defIdx}:defense`, this.sim.defPlay]]) {
        const id = play.id.replace(/__flip$/, '');
        const cs = ((this.callStats[who] ||= {})[id] ||= { n: 0, yds: 0 });
        cs.n++; cs.yds += r.yards || 0;
      }
    }
    // A measurement (Dec 2026, render cut-scene): a spot within MEASURE_YDS of the line to gain on a play that kept the ball
    // brings the chains out (presentation.js measure); the play call waits for it. Never in fast / practice games.
    const close = !this.fast && !this.practice && !m.inTwoMinutes && !m.ot && scrimmage && !sim.isKick && !(outcome && outcome.accepted) && r.touchdown == null && !r.turnover
      && r.offTeam === m.possession && m.phase === 'scrimmage' && !r.incomplete && sim.firstDownX !== null && Math.abs(r.spotX - sim.firstDownX) < MEASURE_YDS;
    // Until the referee signals, nothing may give the answer away (no line to gain, no new down, no FIRST DOWN).
    r.close = m.measuring = !!close;
    this.lastPlay = r; // the play call's beginner line says what just happened
    this.emit('result', { result: r, outcome, statLines, isTry });
    // in the play's own world frame (sim.dir): after a quarter break the match's xOf already faces the other way
    if (close) this.emit('measure', { x: sim.firstDownX, spot: r.spotX, z: m.ballZ, made: m.down === 1, dir: sim.dir });
    this.state = 'post';
    // A touchdown gets a few seconds for the celebration (render/presentation.js) and the crowd cut-away after it
    // (main.js tdCut, renderer.crowdShot); the clock is stopped anyway.
    this.wait = this.fast ? 0 : r.touchdown !== null && r.touchdown !== undefined && !this.practice ? 8.2 : 0.7; // the celebration (render/celebrations.js: up to ~7 s with a team one) then the crowd cut
    // A sack or a pick gets its celebration too, in a game somebody plays and when there's no rush. A skips any of them.
    if (!this.fast && !this.practice && !this.watching && r.touchdown == null && (r.sack || r.interception) && [0, 1].some((t) => this.isHuman(t)) && !(m.clock < 120 && (m.quarter === 2 || m.quarter >= 4))) this.wait = 3.9;
    this.celT = this.wait > 3 ? 0 : null;
    if (close) { this.wait = MEASURE_T; this.celT = null; }
    // An injury: the trainers jog out and help him off (render/presentation.js startInjury); the clock is stopped for it.
    else if (!this.fast && !this.practice && sim.injuries?.length) { this.wait = Math.max(this.wait, INJURY_T); this.celT = null; }
  }
}

function cyclePresnapDefender(sim) {
  const defs = sim.players.filter((p) => p.team === sim.defIdx).sort((a, b) => sim.toLocal(a.x, a.z).lat - sim.toLocal(b.x, b.z).lat);
  const i = defs.findIndex((p) => p.id === sim.controlledId);
  sim.controlledId = defs[(i + 1) % defs.length].id;
}

/**
 * Seconds a no-huddle offense needs from the whistle's end until all eleven are set: every man runs from where the last play left him
 * (a man on the ground gets up first) at a pace from his speed and how tired he is, then gets into his stance. Never quicker than
 * the officials can spot the ball.
 */
export function noHuddleSet(last, sim) {
  let t = 4.5;
  if (!last || last.dir !== sim.dir) return t;
  for (const p of sim.offense()) {
    const q = last.players.find((o) => o.rid !== undefined && o.rid === p.rid && o.team === p.team);
    if (!q) continue;
    const pace = (4.4 + (sim.R(p, 'speed') - 55) * 0.035) * (0.7 + 0.3 * (p.energy ?? 1));
    t = Math.max(t, (q.state === 'down' ? 0.9 : 0) + Math.hypot(p.x - q.x, p.z - q.z) / pace + 0.9);
  }
  return Math.min(t, 11);
}

export { STEP };

/** The offsides defender is caught across the line at the snap; the flag flies right away. */
function jumpOffsides(sim, p) {
  if (!p) return;
  const l = sim.toLocal(p.x, p.z);
  const w = sim.toWorld(Math.min(l.down, -0.6), l.lat);
  p.x = p.px = w.x; p.z = p.pz = w.z;
}
