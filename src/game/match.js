import { HASH_Z } from '../core/constants.js';
import { clamp } from '../core/math.js';
import { winProb } from './winprob.js';
import { kickNerve } from './penalties.js';

// Full-game rules engine (pure logic). Field position is tracked as `yardLine`: yards from the
// possessing team's own goal line (0..100). PlaySim works in absolute x; dirOf() converts.

export const DEFAULT_SETTINGS = {
  quarterMinutes: 5,
  accelClock: 20, // play clock value the clock runs down to before each snap (0 = off)
  difficulty: 'pro',
};

const TOUCHBACK_KICKOFF = 35; // dynamic kickoff: a touchback comes out to the 35 (20 if it landed in the landing zone first)
const TOUCHBACK_PUNT = 20;
const KICKOFF_YL = 35;
const PAT_YL = 85; // 15-yard line: 33-yard kick
const TWO_PT_YL = 98;

export class Match {
  constructor({ teams, settings = {}, rng, humanTeam = null }) {
    this.teams = teams; // [home, away]
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.rng = rng;
    this.humanTeam = humanTeam;
    this.score = [0, 0];
    this.quarter = 1;
    this.clock = this.periodLength();
    this.clockRunning = false;
    this.playClock = 40;
    this.timeouts = [3, 3];
    this.challenges = [2, 2]; // coach's challenges (review.js)
    this.down = 1;
    this.toGo = 10;
    this.firstYL = 35;
    this.yardLine = 35;
    this.ballZ = 0;
    this.phase = 'kickoff';
    this.twoMinWarned = {};
    this.log = [];
    this.stats = newStats(teams);
    this.ot = null;
    this.over = false;
    this.endReason = null;
    this.pendingPeriodEnd = false;
    this.messages = [];
    // Coin toss: the winner receives, defers (kicks now, receives the second half) or kicks (the other team gets the
    // second-half choice and receives again). A human's pre-game choice (Team Select) applies when he wins it; the CPU
    // defers, like most coaches.
    const winner = rng.chance(0.5) ? 0 : 1;
    const human = this.settings.coinTeam === 'any' || this.settings.coinTeam === winner;
    const choice = human && this.settings.coin ? this.settings.coin : 'defer';
    const receiver = choice === 'receive' ? winner : 1 - winner;
    this.openingReceiver = receiver;
    this.secondHalfReceiver = choice === 'defer' ? winner : 1 - winner;
    this.possession = receiver; // receiving team
    this.kicker = 1 - receiver;
    this.say(`${this.teams[winner].name} win the toss and ${choice === 'receive' ? 'will receive' : choice === 'defer' ? 'defer to the second half' : 'choose to kick'}.`, 'toss');
    this.setupKickoff(1 - receiver, KICKOFF_YL);
    this.driveStart = null;
  }

  // Overtime (current NFL rules): 10 minutes in the regular season, full 15-minute periods in the playoffs.
  periodLength() { return this.settings.quarterMinutes * 60 * (this.quarter > 4 && !this.settings.noTies ? 10 / 15 : 1); }
  say(text, kind = 'info', extra = null) { this.messages.push({ text, kind, quarter: this.quarter, clock: this.clock, ...(extra || {}) }); }
  takeMessages() { const m = this.messages; this.messages = []; return m; }

  // ---- geometry ----
  /** Direction team t attacks this quarter: home attacks +x in Q1/Q3/OT, -x in Q2/Q4. */
  dirOf(t) {
    const flip = this.quarter === 2 || this.quarter === 4;
    return (t === 0 ? 1 : -1) * (flip ? -1 : 1);
  }
  xOf(team, yl) { return this.dirOf(team) * (yl - 50); }
  ylOf(team, x) { return 50 + x * this.dirOf(team); }

  get inTwoMinutes() { return (this.quarter === 2 || this.quarter >= 4) && this.clock <= 120; }
  get defense() { return 1 - this.possession; }

  situation() {
    return {
      phase: this.phase, possession: this.possession, quarter: this.quarter, clock: this.clock,
      down: this.down, toGo: this.toGo, yardLine: this.yardLine, score: [...this.score],
      timeouts: [...this.timeouts], clockRunning: this.clockRunning, ot: !!this.ot,
      goalToGo: this.firstYL >= 100, lead: this.score[this.possession] - this.score[1 - this.possession],
    };
  }

  // ---- play setup ----
  /** Kickoff out of bounds or short of the landing zone: 25 yds from the kick (30 on a safety kick, from the 20 or a re-kick behind it), or where an onside kick went out if that's better. */
  badKickoffYL(r) {
    const yl = 100 - this.yardLine - (this.yardLine <= 20 ? 30 : 25);
    return r.onsideKick ? Math.max(yl, Math.round(this.ylOf(1 - r.offTeam, r.spotX))) : yl;
  }

  setupKickoff(kickingTeam, yl) {
    this.phase = 'kickoff';
    this.kicker = kickingTeam;
    this.possession = kickingTeam; // the kicking team "has" the ball for the kick
    this.yardLine = yl;
    this.ballZ = 0;
    this.clockRunning = false;
    this.playClock = 25;
  }

  setupTry(team) {
    if (this.over) return; // an overtime touchdown that won it has no try
    this.phase = 'try';
    this.possession = team;
    this.yardLine = PAT_YL;
    this.ballZ = 0;
    this.down = 1;
    this.toGo = 15;
    this.firstYL = 100;
    this.clockRunning = false;
    this.playClock = 25;
  }

  newPossession(team, yl, z = 0) {
    this.possession = team;
    this.phase = 'scrimmage';
    this.yardLine = clamp(yl, 1, 99);
    this.ballZ = clamp(z, -HASH_Z, HASH_Z);
    this.down = 1;
    this.setFirstDown();
    this.driveStart = { team, yl: this.yardLine, quarter: this.quarter, clock: this.clock, plays: 0 };
    if (this.ot) this.ot.poss[team]++;
  }

  /**
   * Yards to go as shown: between the yard lines as shown, so the ball on the 37 with the marker at the 45 always reads 8 (each
   * number used to be rounded by itself, a yard off about one play in three).
   */
  get toGoShown() { return Math.max(1, ydLine(this.firstYL) - ydLine(this.yardLine)); }
  /** The distance as every screen says it. Lines that nearly touch are inches, not "1". */
  get toGoText() { return this.firstYL >= 100 ? 'Goal' : this.toGo < 0.75 ? 'Inches' : String(this.toGoShown); }

  setFirstDown() {
    this.firstYL = Math.min(100, this.yardLine + 10);
    this.toGo = this.firstYL - this.yardLine;
  }

  /** PlaySim configuration for the next snap. `choice` = { offPlay, defPlay } chosen by the teams. */
  playConfig(choice) {
    const off = this.possession;
    const kick = choice.offPlay.type === 'kickoff';
    const fgTry = this.phase === 'try' && choice.offPlay.type === 'fg';
    let yl = this.yardLine;
    if (this.phase === 'try' && !fgTry) yl = TWO_PT_YL;
    return {
      offIdx: off,
      dir: this.dirOf(off),
      losX: this.xOf(off, yl),
      ballZ: kick || this.phase === 'try' ? 0 : this.ballZ,
      offPlay: choice.offPlay,
      defPlay: choice.defPlay,
      firstDownX: this.phase === 'scrimmage' && this.firstYL < 100 ? this.xOf(off, this.firstYL) : null,
      down: this.phase === 'scrimmage' ? this.down : 0,
      nerve: kickNerve(this),
    };
  }

  // ---- clock ----
  /** Advance the game clock while it is running (live play or runoff). Returns events. */
  tickClock(dt) {
    if (this.over) return;
    const before = this.clock;
    this.clock = Math.max(0, this.clock - dt);
    this.stats.team[this.possession].top += before - this.clock; // every second of game clock, not just the live plays
    // Two-minute warning (2nd and 4th quarters).
    if ((this.quarter === 2 || this.quarter >= 4) && before > 120 && this.clock <= 120 && !this.twoMinWarned[this.quarter]) {
      this.twoMinWarned[this.quarter] = true;
      this.twoMinPending = true;
    }
  }

  /** Run the clock between plays (if it is running). Stops at exactly 2:00 for the two-minute warning. */
  presnapRunoff(sec) {
    if (!this.clockRunning || this.over || sec <= 0) return 0;
    const before = this.clock;
    const twoMinLine = (this.quarter === 2 || this.quarter >= 4) && before > 120 && !this.twoMinWarned[this.quarter];
    this.tickClock(sec);
    if (twoMinLine && this.clock <= 120) {
      this.stats.team[this.possession].top -= 120 - this.clock;
      this.clock = 120;
      this.clockRunning = false;
      this.twoMinPending = false;
      // Like a timeout (UPDATE 5.6): the play clock resets and both teams go back to the play call (session.js).
      this.playClock = 25; this.warnedNow = true;
      this.say('Two-minute warning', 'twoMinute'); this.justWarned = true;
    }
    return before - this.clock;
  }

  callTimeout(team) {
    if (this.timeouts[team] <= 0 || this.over || this.phase === 'kickoff') return false;
    // NFL rule: no back-to-back timeouts by the same team in one dead-ball period (applyResult clears it).
    if ((this.toBreak ||= [false, false])[team]) return false;
    this.toBreak[team] = true;
    this.timeouts[team]--;
    this.clockRunning = false;
    this.playClock = 25;
    this.say(`Timeout, ${this.teams[team].city} ${this.teams[team].name} (${this.timeouts[team]} left)`, 'timeout', { team, left: this.timeouts[team] });
    return true;
  }

  // ---- results ----
  /**
   * Apply a finished play. `r` is PlaySim.result, `sim` the PlaySim (for stats/roster ids).
   * `penalty` (optional) is an enforced penalty outcome from penalties.js.
   */
  applyResult(r, sim, penalty = null) {
    this.justWarned = false;
    this.toBreak = [false, false];
    if (this.over) return;
    // Snapshot for the play-by-play line and the drive summary (see afterResult).
    const before = { phase: this.phase, down: this.down, toGo: this.toGo, firstYL: this.firstYL, yardLine: this.yardLine, poss: this.possession,
      score: [...this.score], quarter: this.quarter, clock: this.clock, drive: this.driveStart, sit: this.phase === 'scrimmage' ? `${downText(this)} at ${yardLineText(this)}` : '' };
    const out = this.applyResultInner(r, sim, penalty);
    this.afterResult(r, sim, penalty, before);
    return out;
  }

  /** Play-by-play line for the last play, and the drive summary when a drive just ended. */
  afterResult(r, sim, penalty, b) {
    const off = r.offTeam;
    let line = describePlay(this, r, sim, true);
    if (r.kickType === 'fg' && b.phase === 'scrimmage') line = line.replace(/ is (GOOD|NO GOOD)$/, ` ${Math.ceil(100 - b.yardLine + 17 - 1e-6)}-yd try is $1`);
    if (penalty && penalty.accepted) line = penalty.tackOn ? `${line} · ${penalty.text}` : `${penalty.text}${penalty.kickSpot ? '' : ' (play nullified)'}`;
    else if (b.phase === 'scrimmage' && this.phase === 'scrimmage' && this.possession === off && this.down === 1 && !r.kickType && (r.yards || 0) > 0 && r.touchdown === null) line += ' · FIRST DOWN';
    this.lastPlayText = b.sit ? `${b.sit}: ${line}` : line;
    this.logWinProb(this.lastPlayText);
    // The video board draws this on a mini field (O4): where the play started and ended, along the field (world x).
    if (!r.kickType && r.spotX != null) this.lastPlayPath = { x0: (r.dir ?? this.dirOf(off)) * (b.yardLine - 50), x1: r.spotX, z: r.spotZ || 0, pass: r.passer != null, off };
    else this.lastPlayPath = null;
    // Play history (pause menu): every play with when it started and who had the ball; scores and turnovers flagged.
    const log = (this.playLog ||= []);
    const pts = this.score[off] - b.score[off], other = this.score[1 - off] - b.score[1 - off];
    log.push({ q: b.quarter, clock: b.clock, team: off, text: line, sit: b.sit, mark: pts > 0 || other > 0 ? 'score' : r.turnover || r.interception || r.fumbleLost ? 'turnover' : penalty?.accepted ? 'flag' : '' });
    if (log.length > 400) log.shift();
    // Drives end on the first play that changes possession, scores, or runs out the half.
    const d = b.drive; // a punt or turnover has already started the other team's drive
    if (!d || d.done || b.phase !== 'scrimmage' || d.team !== off) return;
    const halfOver = this.over || (b.quarter === 2 && this.quarter === 3) || (b.quarter <= 4 && this.quarter > 4);
    const end = pts >= 6 ? 'Touchdown' : pts === 3 ? 'Field goal' : r.kickType === 'fg' ? 'Missed field goal' : r.interception ? 'Interception'
      : r.fumbleLost || (r.turnover && !r.interception) ? 'Fumble' : r.kickType === 'punt' ? 'Punt' : r.safety ? 'Safety'
        : this.possession !== off || this.phase !== 'scrimmage' ? 'Turnover on downs' : halfOver ? (this.over ? 'End of game' : 'End of half') : null;
    if (!end) return;
    d.done = true;
    const endYL = pts >= 6 ? 100 : r.kickType || this.possession !== off ? b.yardLine : this.yardLine;
    const qs = (this.settings.quarterMinutes || 15) * 60;
    const secs = Math.max(0, (Math.min(this.quarter, 5) - d.quarter) * qs + d.clock - this.clock);
    const drive = { team: off, plays: d.plays, yards: Math.round(endYL - d.yl), secs: Math.round(secs), result: end, start: d.yl };
    (this.drives ||= []).push(drive);
    this.say(`${this.teams[off].abbr} drive: ${drive.plays} play${drive.plays === 1 ? '' : 's'}, ${drive.yards} yds, ${clockText(drive.secs)} · ${end}`, 'drive', { drive });
  }

  /**
   * The home team's chance to win after this play (post-game Win % chart and the key plays). Cheap: a small drive
   * simulation (winprob.js) from the current state; skipped in practice.
   */
  logWinProb(text) {
    if (this.settings.practice) return;
    const log = (this.wpLog ||= [{ wp: 0.5, q: 1, clock: this.clock, text: 'Kickoff' }]);
    let wp;
    if (this.over) wp = this.score[0] > this.score[1] ? 1 : this.score[0] < this.score[1] ? 0 : 0.5;
    else {
      const qm = this.settings.quarterMinutes || 15;
      let left = this.quarter >= 5 ? this.clock : Math.max(0, 4 - this.quarter) * qm * 60 + this.clock;
      if (left > 120) left = 120 + (left - 120) * 15 / qm;
      // Who has the ball and where (a kickoff about to happen: the receiver at his 30; a try: count it as scored + PAT).
      const hasBall = this.phase === 'kickoff' ? 1 - this.kicker : this.possession;
      let lead = this.score[0] - this.score[1];
      if (this.phase === 'try') lead += (this.possession === 0 ? 1 : -1) * 0.95;
      const yl = this.phase === 'scrimmage' ? this.yardLine : 30;
      const s = { lead: hasBall === 0 ? lead : -lead, secs: left, ball: 'A', yl: Math.max(1, Math.min(99, Math.round(yl))), toA: this.timeouts[hasBall], toB: this.timeouts[1 - hasBall], ot: !!this.ot };
      const p = winProb(s, 70);
      wp = hasBall === 0 ? p : 1 - p;
    }
    log.push({ wp, q: this.quarter, clock: this.clock, text });
  }

  applyResultInner(r, sim, penalty = null) {
    const off = r.offTeam;
    const def = 1 - off;
    // The official gain: from yard line to yard line, so the yards, the spot and the distance left agree.
    if (this.phase === 'scrimmage' && !r.kickType && r.possTeam === off && !r.incomplete && !r.safety) r.yards = (r.touchdown === off ? 100 : ydLine(this.ylOf(off, r.spotX))) - ydLine(this.yardLine);
    const desc = describePlay(this, r, sim);
    if (!(penalty && penalty.accepted && !penalty.tackOn)) recordStats(this, r, sim); // an accepted flag wipes out the play's stats (not a foul added on at the end)
    if (this.driveStart) this.driveStart.plays++;
    this.lastResult = r;
    let stop = false;
    const wasTry = this.phase === 'try';

    if (penalty && penalty.accepted) {
      stop = true;
      this.applyPenalty(penalty, r);
      if (this.over) return; // NH8: an end-zone holding safety can end overtime
      this.log.push({ q: this.quarter, clock: this.clock, team: off, text: `${desc} — ${penalty.text}` });
      // A half can't end on the defense's foul (or offsetting ones): one more snap at 0:00.
      return this.afterPlay(stop, penalty.team !== off && (this.quarter === 2 || this.quarter >= 4));
    }
    this.log.push({ q: this.quarter, clock: this.clock, team: off, text: desc });

    // ----- Tries (PAT / 2-point) -----
    if (wasTry) {
      if (r.kickType === 'fg') {
        if (r.fgGood) { this.addScore(off, 1, 'PAT'); } else if (r.touchdown === def) this.addScore(def, 2, 'Blocked extra point returned'); else this.say(r.blocked ? 'Extra point is blocked!' : 'Extra point is no good', 'miss');
      } else if (r.touchdown === off) this.addScore(off, 2, '2-point conversion');
      else if (r.touchdown === def) this.addScore(def, 2, 'Defensive 2-point return');
      else this.say('2-point try fails', 'miss');
      this.phase = 'kickoff'; // the try is over: overtime can be decided on it (checkOT waits while one is pending)
      this.afterScore(off);
      return this.afterPlay(true);
    }

    // ----- Field goals -----
    if (r.kickType === 'fg') {
      const dist = Math.ceil(100 - this.yardLine + 17 - 1e-6);
      // Blocked: a live ball. Scooped and scored, or the defense's ball where it ended up.
      if (r.blocked && !r.fgGood) {
        if (r.touchdown === def) {
          this.addScore(def, 6, 'Blocked field goal returned for a touchdown');
          this.setupTry(def);
          this.possessionChangedForOT(def);
          return this.afterPlay(true);
        }
        this.say(`${dist}-yard field goal is BLOCKED`, 'miss');
        const yl = r.possTeam === def || r.reason === 'blockedDead' ? this.ylOf(def, r.spotX) : Math.max(20, 100 - (this.yardLine - 7));
        this.changePossession(def, Math.max(1, Math.min(99, yl)), r.spotZ ?? 0);
        return this.afterPlay(true);
      }
      if (r.fgGood) {
        this.addScore(off, 3, `${dist}-yard field goal`);
        this.afterScore(off);
      } else {
        this.say(`${dist}-yard field goal is no good`, 'miss');
        const spotOfKick = this.yardLine - 7;
        const recvYL = Math.max(20, 100 - spotOfKick);
        this.changePossession(def, recvYL, this.ballZ);
      }
      return this.afterPlay(true);
    }

    // ----- Kickoffs and punts -----
    if (r.kickType === 'kickoff' || r.kickType === 'punt') {
      const recv = def;
      if (r.touchdown !== null) {
        this.addScore(r.touchdown, 6, r.touchdown === recv ? (r.blocked ? 'Blocked punt returned for a touchdown' : `${r.kickType === 'punt' ? 'Punt' : 'Kickoff'} return touchdown`) : 'Touchdown');
        this.setupTry(r.touchdown);
        this.possessionChangedForOT(r.touchdown);
        return this.afterPlay(true);
      }
      if (r.safety) {
        this.addScore(off, 2, 'Safety');
        this.setupKickoff(recv, 20);
        return this.afterPlay(true);
      }
      if (r.touchdown === null && r.blocked && r.kickType === 'punt' && r.possTeam === off) {
        // Blocked punt recovered by the punting team behind the line on 4th down: the other team's ball.
        this.changePossession(recv, Math.max(1, Math.min(99, this.ylOf(recv, r.spotX))), r.spotZ ?? 0);
        return this.afterPlay(true);
      }
      if (r.possTeam === off) {
        // Onside kick or muffed punt recovered by the kicking team.
        this.newPossession(off, this.ylOf(off, r.spotX), r.spotZ);
        if (r.onside) this.say('Onside kick recovered!', 'big');
        return this.afterPlay(true);
      }
      let yl;
      if (r.touchback) yl = r.kickType === 'kickoff' ? r.touchbackYL ?? TOUCHBACK_KICKOFF : TOUCHBACK_PUNT;
      else if (r.kickOOB || r.kickShort) yl = r.kickType === 'kickoff' ? this.badKickoffYL(r) : this.ylOf(recv, r.spotX);
      else yl = this.ylOf(recv, r.spotX);
      if (r.touchback) this.say('Touchback', 'info');
      if (r.kickShort) this.say(`Kick short of the landing zone: ball at the ${yl}`, 'info');
      this.changePossession(recv, yl, r.touchback || r.kickOOB || r.kickShort ? 0 : r.spotZ, true);
      return this.afterPlay(true);
    }

    // ----- Scrimmage plays -----
    const pt = r.possTeam;
    if (r.touchdown !== null) {
      if (r.touchdown === off && this.down === 3 && this.phase === 'scrimmage') this.stats.team[off].thirdConv++; // a TD on 3rd down converts it
      this.addScore(r.touchdown, 6, r.touchdown === off ? 'Touchdown' : (r.interception ? 'Pick six' : 'Fumble return touchdown'));
      if (this.ot && this.ot.suddenDeath && !this.over) return this.endGame('OT');
      this.setupTry(r.touchdown);
      if (r.touchdown !== off) this.possessionChangedForOT(r.touchdown);
      return this.afterPlay(true);
    }
    if (r.safety) {
      // Ball carrier downed in his own end zone: 2 points for the other team, free kick from the 20.
      const scoredOn = r.possTeam;
      this.addScore(1 - scoredOn, 2, 'Safety');
      if (this.ot && (this.ot.suddenDeath || this.ot.poss[1 - scoredOn] === 0)) return this.endGame('OT');
      this.setupKickoff(scoredOn, 20);
      return this.afterPlay(true);
    }
    if (pt !== off) {
      // Interception or fumble recovered by the defense.
      const yl = r.touchback ? 20 : this.ylOf(pt, r.spotX);
      this.say(r.interception ? `Intercepted by ${nameOf(sim, r.intBy)}!` : 'Fumble recovered by the defense!', 'turnover');
      this.changePossession(pt, yl, r.spotZ, true);
      return this.afterPlay(true);
    }
    if (r.fumble && r.touchback) {
      // Offense fumbled through the opponent's end zone.
      this.changePossession(def, 20, 0, true);
      return this.afterPlay(true);
    }

    // Normal scrimmage result for the offense.
    const newYL = r.incomplete ? this.yardLine : clamp(this.ylOf(off, r.spotX), 0.5, 99.5);
    if (!r.incomplete) this.yardLine = newYL;
    if (!r.incomplete) this.ballZ = clamp(r.spotZ, -HASH_Z, HASH_Z);
    stop = r.incomplete || r.outOfBounds && (this.inTwoMinutes || (this.quarter === 4 && this.clock <= 300));
    if (this.yardLine >= this.firstYL && this.firstYL < 100 || this.yardLine >= 100) {
      if (this.down === 3) this.stats.team[off].thirdConv++;
      this.down = 1;
      this.setFirstDown();
      this.stats.team[off].firstDowns++;
      this.firstDownFlag = true;
    } else {
      this.down++;
      this.toGo = Math.max(0.5, this.firstYL - this.yardLine);
      if (this.down > 4) {
        this.say('Turnover on downs', 'turnover');
        this.changePossession(def, 100 - this.yardLine, this.ballZ, true);
        return this.afterPlay(true);
      }
    }
    return this.afterPlay(stop);
  }

  applyPenalty(p, r) {
    // p: { team (offending), yards (+ = against offense means toward offense goal), spotYL, replayDown,
    //      autoFirst, lossOfDown, text, newYL }
    const off = r.offTeam;
    const wasRunning = this.clockRunning;
    // Any enforced foul resets the play clock (otherwise a delay of game would repeat forever at 0:00).
    this.playClock = 25;
    if (this.phase === 'try' && p.replay) { this.yardLine = clamp(p.newYL, 1, 99); this.say(p.text, 'penalty', { team: p.team }); return; }
    if (p.kickoffRekick) { this.say(p.text, 'penalty', { team: p.team }); this.setupKickoff(this.kicker, p.newYL); return; }
    if (p.safety) { // NH8
      this.say(p.text, 'penalty', { team: p.team });
      this.addScore(1 - off, 2, 'Safety');
      if (this.ot && (this.ot.suddenDeath || this.ot.poss[1 - off] === 0)) return this.endGame('OT');
      return this.setupKickoff(off, 20);
    }
    if (p.kickSpot) { this.say(p.text, 'penalty', { team: p.team }); this.changePossession(1 - off, p.kickSpot, p.z, true); return; }
    if (p.tackOn && this.ylOf(off, r.spotX) >= this.firstYL) { this.stats.team[off].firstDowns++; if (this.down === 3) this.stats.team[off].thirdConv++; } // the play counts
    this.yardLine = clamp(p.newYL, 1, 99);
    if (p.z != null) this.ballZ = clamp(p.z, -HASH_Z, HASH_Z);
    this.say(p.text, 'penalty', { team: p.team });
    if (p.team === off) {
      if (p.lossOfDown) this.down++;
      this.toGo = this.firstYL - this.yardLine;
      if (this.yardLine >= this.firstYL && this.firstYL < 100) { this.down = 1; this.stats.team[off].firstDowns++; this.setFirstDown(); }
      if (this.down > 4) { this.say('Turnover on downs', 'turnover'); this.changePossession(1 - off, 100 - this.yardLine, this.ballZ, true); }
    } else {
      if (p.autoFirst || this.yardLine >= this.firstYL) { this.down = 1; if (this.phase === 'scrimmage') this.stats.team[off].firstDowns++; this.setFirstDown(); }
      else this.toGo = this.firstYL - this.yardLine;
    }
    if (this.firstYL >= 100) this.toGo = 100 - this.yardLine;
    this.penaltyRunoff(p, off, wasRunning);
  }

  /**
   * NFL 10-second runoff (G14): an offensive foul inside the last minute of a half, with the clock running, lets a
   * defense that is ahead take 10 seconds off, unless the trailing offense spends a timeout to save them.
   */
  penaltyRunoff(p, off, wasRunning) {
    if (!wasRunning || p.team !== off || this.phase !== 'scrimmage' || this.over) return;
    if (!(this.quarter === 2 || this.quarter === 4) || this.clock > 60 || this.clock <= 0) return;
    if (this.score[1 - off] <= this.score[off]) return; // only a defense that leads wants the clock to run
    if (this.timeouts[off] > 0) {
      this.timeouts[off]--;
      this.say(`Timeout, ${this.teams[off].city} ${this.teams[off].name} (${this.timeouts[off]} left), to save the clock`, 'timeout', { team: off, left: this.timeouts[off] });
      return;
    }
    this.tickClock(10);
    this.say('10-second runoff', 'info');
  }

  addScore(team, pts, what) {
    this.score[team] += pts;
    this.stats.team[team].points += pts;
    // Scoring summary and the score by quarter (post-game screen).
    const q = Math.min(this.quarter, 5);
    ((this.byQuarter ||= [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]])[team])[q - 1] += pts;
    (this.scoring ||= []).push({ q: this.quarter, clock: this.clock, team, pts, what, score: [...this.score] });
    this.say(`${what}, ${this.teams[team].name}! ${this.teams[0].abbr} ${this.score[0]} – ${this.teams[1].abbr} ${this.score[1]}`, 'score');
    this.lastScore = { team, pts, what };
    if (this.ot && this.ot.suddenDeath && pts !== 6) this.endGame('OT');
    // A touchdown that leads once the other side has had the ball wins on the spot: no try.
    else if (this.ot && pts === 6 && this.ot.poss[1 - team] && this.score[team] > this.score[1 - team]) this.endGame('OT');
  }

  /** After a touchdown try or field goal, the scoring team kicks off (or OT resolution). */
  afterScore(scoringTeam) {
    if (this.over) return;
    if (this.ot && this.checkOT()) return;
    this.setupKickoff(scoringTeam, KICKOFF_YL);
  }

  changePossession(team, yl, z = 0, countsOT = false) {
    this.newPossession(team, yl, z);
    this.clockRunning = false;
    if (this.ot && countsOT !== null) this.checkOT(team);
  }

  possessionChangedForOT(team) {
    if (this.ot) this.ot.poss[team]++;
  }

  /** `starting`: the team that has just been handed the ball. Behind on its first possession, it still gets to play it. */
  checkOT(starting) {
    if (!this.ot || this.over) return false;
    const [a, b] = this.ot.poss;
    if (starting !== undefined && this.ot.poss[starting] === 1 && this.score[starting] < this.score[1 - starting]) return false;
    if (a >= 1 && b >= 1 && this.phase !== 'try') {
      if (this.score[0] !== this.score[1]) { this.endGame('OT'); return true; }
      this.ot.suddenDeath = true;
    }
    return false;
  }

  afterPlay(stopClock, untimed = false) {
    if (stopClock) this.clockRunning = false;
    else this.clockRunning = true;
    this.playClock = stopClock ? 25 : 40;
    if (this.twoMinPending) {
      this.twoMinPending = false;
      this.clockRunning = false;
      this.playClock = 25;
      this.say('Two-minute warning', 'twoMinute'); this.justWarned = true;
    }
    if (this.clock <= 0 && !this.over && this.phase !== 'try' && !untimed) this.endPeriod();
  }

  endPeriod() {
    const q = this.quarter;
    if (q === 2) {
      this.say('Halftime', 'half');
      this.quarter = 3;
      this.clock = this.periodLength();
      this.timeouts = [3, 3];
      this.twoMinWarned = {};
      this.halftime = true;
      // Second half: usually the team that kicked off to start the game receives (see the coin toss).
      const recv2 = this.secondHalfReceiver ?? 1 - this.openingReceiver;
      this.setupKickoff(1 - recv2, KICKOFF_YL);
      return;
    }
    // Playoffs: a first drive that eats the whole period carries on into the next, so the other side still gets the ball.
    const unanswered = q >= 5 && this.settings.noTies && this.ot && !(this.ot.poss[0] && this.ot.poss[1]);
    if ((q === 4 || q >= 5) && !unanswered) {
      if (this.score[0] !== this.score[1]) return this.endGame('regulation');
      if (q >= 5 && !this.settings.noTies) return this.endGame('tie');
      if (q >= 5) {
        // Playoffs and tournaments can't end tied: another sudden-death period.
        this.quarter++;
        this.clock = this.periodLength();
        // Playoffs: a fresh set of three timeouts every two overtime periods (like a half).
        if (this.quarter % 2 === 1) this.timeouts = [3, 3];
        this.ot.suddenDeath = true;
        const recv = this.rng.chance(0.5) ? 0 : 1;
        this.say(`Still tied: another overtime period. ${this.teams[recv].name} will receive.`, 'half');
        this.setupKickoff(1 - recv, KICKOFF_YL);
        return;
      }
      // Overtime: new coin toss, 10-minute period (scaled; 15 in the playoffs), 2 timeouts each (3 in the playoffs).
      // Both teams get a possession (2024+ rules, regular season and playoffs), then it's sudden death.
      this.quarter = 5;
      this.clock = this.periodLength();
      this.timeouts = this.settings.noTies ? [3, 3] : [2, 2];
      this.ot = { poss: [0, 0], suddenDeath: false };
      const recv = this.rng.chance(0.5) ? 0 : 1;
      this.say(`Overtime! ${this.teams[recv].name} will receive.`, 'half');
      this.setupKickoff(1 - recv, KICKOFF_YL);
      return;
    }
    // End of Q1/Q3: teams switch ends; the drive continues.
    this.say(q >= 5 ? 'End of the overtime period' : `End of the ${['1st', '2nd', '3rd'][q - 1]} quarter`, 'quarter');
    this.quarter++;
    this.ballZ = -this.ballZ; // the field turns round: the same hash as the offense sees it
    this.clock = this.periodLength();
  }

  endGame(reason) {
    this.over = true;
    this.endReason = reason;
    this.clockRunning = false;
    const [h, a] = this.score;
    const w = h === a ? null : h > a ? 0 : 1;
    this.winner = w;
    this.say(w === null ? `Final: tie game, ${h}–${a}` : `Final: ${this.teams[w].city} ${this.teams[w].name} win ${Math.max(h, a)}–${Math.min(h, a)}`, 'final');
  }

  /** Called when a kickoff/punt play is about to start, so the receiving team's drive bookkeeping works. */
  get receivingTeam() { return 1 - this.kicker; }
}

// ---------- stats ----------
function newStats(teams) {
  const team = teams.map(() => ({ points: 0, firstDowns: 0, plays: 0, yards: 0, passYds: 0, rushYds: 0, rushAtt: 0, passAtt: 0, passCmp: 0, sacks: 0, turnovers: 0, penalties: 0, penYds: 0, thirdAtt: 0, thirdConv: 0, top: 0 }));
  return { team, players: {} };
}

function pstat(m, team, rid) {
  const key = `${team}:${rid}`;
  return (m.stats.players[key] ||= { team, rid, snaps: 0, passAtt: 0, passCmp: 0, passYds: 0, passTD: 0, int: 0, rushAtt: 0, rushYds: 0, rushTD: 0, rec: 0, tgt: 0, recYds: 0, recTD: 0, tackles: 0, ast: 0, tfl: 0, sacks: 0, defInt: 0, ff: 0, fr: 0, fum: 0, fumLost: 0, fgAtt: 0, fgMade: 0, xpAtt: 0, xpMade: 0, punts: 0, puntYds: 0, krYds: 0, prYds: 0, pd: 0, pan: 0 });
}

function recordStats(m, r, sim) {
  if (!sim) return;
  const T = m.stats.team;
  const off = r.offTeam;
  const rid = (id) => (id !== null && id !== undefined && sim.players[id] ? sim.players[id].rid : null);
  const team = (id) => sim.players[id]?.team;
  if (r.kickType) {
    const k = rid(r.kicker);
    if (r.kickType === 'fg' && k !== null) {
      const s = pstat(m, off, k);
      if (m.phase === 'try') { s.xpAtt++; if (r.fgGood) s.xpMade++; } else { s.fgAtt++; if (r.fgGood) s.fgMade++; }
    }
    if (r.kickType === 'punt' && k !== null) { const s = pstat(m, off, k); s.punts++; s.puntYds += r.kickDistance || 0; }
    return;
  }
  if (m.phase === 'try') return;
  T[off].plays++;
  for (const p of sim.players) pstat(m, p.team, p.rid).snaps++;
  if (m.down === 3) { T[off].thirdAtt++; }
  const yds = r.incomplete ? 0 : r.yards;
  if (r.playType === 'pass' && (r.passAttempt || r.sack)) {
    const qb = rid(r.passer ?? r.carrierId);
    if (r.sack) {
      T[off].sacks++;
      T[off].passYds += yds; T[off].yards += yds;
      const t = rid(r.tackler ?? r.forcedBy); // a strip-sack has no tackle, only the man who knocked it out
      if (t !== null) { const ds = pstat(m, 1 - off, t); ds.sacks++; ds.tfl++; }
    } else if (qb !== null) {
      const s = pstat(m, off, qb);
      s.passAtt++; T[off].passAtt++;
      const tg = rid(r.target);
      if (tg !== null && team(r.target) === off) pstat(m, off, tg).tgt++;
      if (r.complete) {
        s.passCmp++; T[off].passCmp++;
        s.passYds += yds; T[off].passYds += yds; T[off].yards += yds;
        const rr = rid(r.receiver);
        if (rr !== null) { const rs = pstat(m, off, rr); rs.rec++; rs.recYds += yds; if (r.touchdown === off) rs.recTD++; }
        if (r.touchdown === off) s.passTD++;
      }
      if (r.interception) { s.int++; T[off].turnovers++; const d = rid(r.intBy); if (d !== null) { const ds = pstat(m, 1 - off, d); ds.defInt++; ds.pd++; } }
      else if (!r.complete && r.pdBy !== undefined) { const d = rid(r.pdBy); if (d !== null) pstat(m, 1 - off, d).pd++; }
    }
  } else if (r.carrierId !== undefined && !r.interception) {
    const c = rid(r.carrierId);
    if (c !== null && team(r.carrierId) === off && r.reason !== 'incomplete' && !r.stats?.spike) {
      const s = pstat(m, off, c);
      s.rushAtt++; s.rushYds += yds; T[off].rushAtt++; T[off].rushYds += yds; T[off].yards += yds;
      if (r.touchdown === off) s.rushTD++;
    }
  }
  for (const id of r.pancakes || []) { const b = rid(id); if (b !== null && team(id) === off) pstat(m, off, b).pan++; }
  if (r.fumbleLost) T[off].turnovers++;
  if (r.fumble && r.forcedBy !== null && r.forcedBy !== undefined) { const f = rid(r.forcedBy); if (f !== null) pstat(m, 1 - off, f).ff++; }
  const tk = rid(r.tackler);
  if (tk !== null && team(r.tackler) !== undefined) { // a sack is a tackle too
    const ts = pstat(m, team(r.tackler), tk);
    ts.tackles++;
    const ak = rid(r.assist); // GA7
    if (ak !== null && ak !== tk && team(r.assist) === team(r.tackler)) { const as = pstat(m, team(r.assist), ak); as.ast = (as.ast || 0) + 1; }
    // Tackle for loss: the defense stops the offense's runner / receiver behind the line.
    if (!r.sack && team(r.tackler) !== off && !r.incomplete && !r.interception && !r.fumbleLost && yds < 0 && team(r.carrierId) === off) ts.tfl++;
  }
  // Fumbles go on the player who put the ball on the ground (lost = the other team recovered).
  const fb = sim.stats?.fumbleBy;
  if (r.fumble && fb !== undefined && team(fb) === off) { const fs = pstat(m, off, rid(fb)); fs.fum++; if (r.fumbleLost) fs.fumLost++; }
}

/**
 * Season-to-date (this game) stat lines for the players who made the play, for the post-play card.
 * Call after applyResult so the play is included. Returns [{ team, name, number, pos, line }].
 */
/** Why a pass that fell fell, in the words a player reads. */
export const MISS_WHY = { knocked: 'knocked away by the defense', hit: 'hit as it got there', drop: 'dropped', fingers: 'off his fingertips', missed: 'the throw missed him', oob: 'caught out of bounds' };
export const MISS_TAG = { knocked: 'KNOCKED AWAY', hit: 'HIT', drop: 'DROPPED', fingers: 'FINGERTIPS', missed: 'MISSED HIM', oob: 'OUT' }; // the scorebug's down box is small
const why = (r) => `: ${MISS_WHY[r.stats?.missWhy || 'missed']}`;

export function playStatLines(m, r, sim) {
  if (!sim || !r || r.kickType) return [];
  const out = [];
  const add = (id, fmt) => {
    const p = sim.players[id];
    if (!p || out.some((o) => o.id === id)) return;
    const s = m.stats.players[`${p.team}:${p.rid}`];
    if (!s) return;
    const line = fmt(s).filter(Boolean).join(' · ');
    if (line) out.push({ id, rid: p.rid, team: p.team, name: p.name, number: p.number, pos: p.pos, line });
  };
  const td = (n) => (n ? `${n} TD` : '');
  const passLine = (s) => [`${s.passCmp}/${s.passAtt}`, `${Math.round(s.passYds)} YDS`, td(s.passTD), s.int ? `${s.int} INT` : ''];
  const recLine = (s) => [`${s.rec} REC`, `${Math.round(s.recYds)} YDS`, td(s.recTD)];
  const rushLine = (s) => [`${s.rushAtt} CAR`, `${Math.round(s.rushYds)} YDS`, s.rushAtt ? `${(Math.round(s.rushYds) / s.rushAtt).toFixed(1)} AVG` : '', td(s.rushTD)];
  const defLine = (s) => [s.tackles ? `${s.tackles} TKL` : '', s.sacks ? `${s.sacks} SACK${s.sacks > 1 ? 'S' : ''}` : '', s.defInt ? `${s.defInt} INT` : '', s.ff ? `${s.ff} FF` : ''];
  if (r.sack) {
    add(r.tackler, defLine);
    add(r.passer ?? r.carrierId, passLine);
  } else if (r.interception) {
    add(r.intBy, defLine);
    add(r.passer, passLine);
    add(r.tackler, defLine);
  } else if (r.passAttempt || r.complete || r.incomplete) {
    if (r.complete) add(r.receiver, recLine);
    add(r.passer, passLine);
    if (r.complete) add(r.tackler, defLine);
  } else if (r.carrierId !== undefined && r.carrierId !== null && !r.stats?.spike) {
    add(r.carrierId, rushLine);
    add(r.tackler, defLine);
  }
  if (r.fumble) add(r.forcedBy, defLine);
  return out;
}

// ---------- text ----------
function nameOf(sim, id) {
  const p = sim?.players[id];
  return p ? `${p.name}` : '';
}

const ORD = ['', '1st', '2nd', '3rd', '4th'];
/** The yard line a spot is called at (1-99; the ball inside a goal line's last half yard is still on the 1). */
export const ydLine = (yl) => (yl >= 100 ? 100 : clamp(Math.round(yl), 1, 99));
export function downText(m) {
  if (m.measuring) return 'Measuring';
  if (m.phase === 'kickoff') return 'Kickoff';
  if (m.phase === 'try') return m.twoPt ? '2-Pt Try' : 'PAT';
  const togo = m.toGoText;
  return `${ORD[Math.min(4, m.down)]} & ${togo}`;
}

export function yardLineText(m, team = m.possession, yl = m.yardLine) {
  const y = ydLine(yl);
  if (y === 50) return '50';
  const own = y < 50;
  return `${(own ? m.teams[team] : m.teams[1 - team]).abbr} ${own ? y : 100 - y}`;
}

export function clockText(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function describePlay(m, r, sim, rich = false) {
  const n = (id) => nameOf(sim, id);
  if (r.reason === 'recovered') return n(r.carrierId) ? `${n(r.carrierId)} recovers the kick` : 'Kick recovered';
  if (rich) {
    const y = Math.round(r.yards || 0), yds = `${y} yd${Math.abs(y) === 1 ? '' : 's'}`;
    const tk = r.tackler !== null && r.tackler !== undefined && n(r.tackler) ? ` (${n(r.tackler)})` : '';
    const td = r.touchdown !== null && r.touchdown !== undefined ? ' · TOUCHDOWN' : '';
    if (r.kickType === 'kickoff') return r.touchback ? 'Kickoff into the end zone, touchback' : r.kickOOB ? 'Kickoff out of bounds' : `Kickoff returned by ${n(r.carrierId)}${tk}${td}`;
    if (r.kickType === 'punt') return r.fairCatch ? `Punt, fair catch by ${n(r.returner)}` : r.touchback ? 'Punt into the end zone, touchback' : r.downed ? 'Punt downed' : r.kickOOB ? 'Punt out of bounds' : `Punt returned by ${n(r.carrierId)}${tk}${td}`;
    if (r.kickType === 'fg') return `${n(r.kicker) || 'The kick'} is ${r.fgGood ? 'GOOD' : 'NO GOOD'}`; // afterResult adds the distance
    if (r.stats?.spike || (r.reason === 'incomplete' && r.passer === null)) return 'Spiked to stop the clock';
    if (r.sack) return `${n(r.carrierId)} sacked by ${n(r.tackler) || 'the defense'} for ${yds}`;
    if (r.interception) return `${n(r.passer)} pass INTERCEPTED by ${n(r.intBy)}${td}`;
    if (r.incomplete) return `${n(r.passer)} pass incomplete${r.target !== null && r.target !== undefined ? `, intended for ${n(r.target)}${why(r)}` : ''}`;
    if (r.fumbleLost) return `${n(r.carrierId) || n(r.fumbleBy)} FUMBLES, recovered by ${n(r.recoveredBy) || 'the defense'}${td}`;
    if (r.complete) return `${n(r.passer)} pass complete to ${n(r.receiver)} for ${yds}${tk}${td}`;
    if (r.outOfBounds) return `${n(r.carrierId)} runs for ${yds}, out of bounds${td}`;
    return `${n(r.carrierId)} runs for ${yds}${tk}${td}`;
  }
  if (r.kickType === 'kickoff') return r.touchback ? 'Kickoff, touchback' : r.kickOOB ? 'Kickoff out of bounds' : `Kickoff returned by ${n(r.carrierId)}`;
  if (r.kickType === 'punt') return r.fairCatch ? 'Punt, fair catch' : r.touchback ? 'Punt, touchback' : r.downed ? 'Punt, downed' : `Punt returned by ${n(r.carrierId)}`;
  if (r.kickType === 'fg') return r.fgGood ? 'Kick is good' : 'Kick is no good';
  const y = Math.round(r.yards);
  if (r.stats?.spike || r.reason === 'incomplete' && r.passer === null) return 'Spike';
  if (r.sack) return `${n(r.carrierId)} sacked for ${y}`;
  if (r.interception) return `Pass intercepted by ${n(r.intBy)}`;
  if (r.incomplete) return r.target !== null && r.target !== undefined ? `Pass incomplete to ${n(r.target)}${why(r)}` : 'Pass incomplete';
  if (r.complete) return `${n(r.passer)} pass to ${n(r.receiver)} for ${y}`;
  return `${n(r.carrierId)} run for ${y}`;
}
