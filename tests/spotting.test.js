import { describe, it, expect } from 'vitest';
import { Match, ydLine, downText } from '../src/game/match.js';
import { enforce } from '../src/game/penalties.js';
import { GameSession, SPIKE_T } from '../src/game/session.js';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import { STEP, HALF_WIDTH } from '../src/core/constants.js';
import { listOffPlays, getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const match = (yl, z = 0) => { const m = new Match({ teams, settings: { quarterMinutes: 15 }, rng: new RNG(1) }); m.newPossession(0, yl, z); return m; };
const run = (m, yl, o = {}) => ({ offTeam: 0, possTeam: 0, dir: m.dirOf(0), losX: m.xOf(0, m.yardLine), spotX: m.xOf(0, yl), spotZ: 2, yards: yl - m.yardLine, touchdown: null, safety: false, playType: 'run', reason: 'tackle', duration: 5, ...o });

describe('ball spotting', () => {
  it('the yards gained, the yard line and the yards to go always add up as shown', () => {
    for (let a = 20; a < 21; a += 0.13) for (let g = -3; g < 9.5; g += 0.37) {
      const m = match(a), y0 = ydLine(m.yardLine), r = run(m, a + g);
      m.applyResult(r, null);
      expect(ydLine(m.yardLine) - y0).toBe(r.yards);
      if (m.toGo >= 0.5) expect(downText(m)).toBe(`2nd & ${Math.max(1, 10 - r.yards)}`);
    }
  });
  it('the teams change ends after the 1st quarter: the ball stays on the same hash for the offense', () => {
    const m = match(40);
    m.clock = 0;
    m.applyResult(run(m, 44, { spotZ: 3 }), null);
    expect(m.quarter).toBe(2);
    expect(m.ballZ).toBe(-3);
  });
  it('a personal foul on the runner goes on the end of the run, holding downfield is walked off from the hold', () => {
    const m = match(30), r = run(m, 42);
    const mask = enforce(m, { type: 'facemask_def', team: 1, spotX: r.spotX }, r);
    expect(mask).toMatchObject({ accepted: true, tackOn: true, newYL: 57, yards: 15 });
    expect(enforce(m, { type: 'holding_off', team: 0, run: true, spotX: m.xOf(0, 38) }, r).newYL).toBe(28);
    expect(enforce(m, { type: 'holding_off', team: 0, run: true, spotX: m.xOf(0, 28) }, r).newYL).toBe(20);
    m.applyResult(r, null, mask);
    expect([m.yardLine, m.down, m.ballZ]).toEqual([57, 1, 2]);
  });
  it('fair catch interference: the receivers get the ball 15 yards on, no second punt', () => {
    const m = match(30); m.down = 4;
    const r = { offTeam: 0, possTeam: 1, kickType: 'punt', spotX: m.xOf(1, 25), spotZ: 0, touchdown: null };
    m.applyResult(r, null, enforce(m, { type: 'fc_interference', team: 0, spotX: r.spotX, spotZ: 0 }, r));
    expect([m.possession, m.yardLine, m.down]).toEqual([1, 40, 1]);
  });
});

describe('no huddle and spike', () => {
  it('a hurry-up call only counts for its own play', () => {
    const s = new GameSession({ teams, settings: { quarterMinutes: 15, penalties: false }, humanTeam: 0, seed: 5 });
    s.match.newPossession(0, 30, 0); s.lastOffPlay = getOffPlay('gun-doubles-back-right-te-right__mesh-z-out');
    s.quick = { kind: 'spike' }; s.enterPlaycall();
    expect([s.hurry, s.choice.off.id]).toEqual(['spike', 'st_spike']);
    s.enterPlaycall();
    expect(s.hurry).toBe(false);
  });
  it('two players: a spike called after the whistle waits for nobody', () => {
    const s = new GameSession({ teams, settings: { quarterMinutes: 15, penalties: false }, humanTeams: [0, 1], seed: 5 });
    expect(s.twoPlayer).toBe(true);
    s.match.newPossession(0, 30, 0);
    s.quick = { kind: 'spike' }; s.enterPlaycall();
    expect(s.choice.def).toBeTruthy();
    expect(s.runoffBudget()).toBe(SPIKE_T); // the spike's own time, no huddle on top
  });
});

const sim = (play, i = 0, ballZ = 0) => new PlaySim({ rng: new RNG(i), teams, offIdx: 0, dir: i % 2 ? 1 : -1, losX: -15, ballZ, offPlay: play, defPlay: getDefPlay('4-3-over__cover-3-sky-right'), humanTeam: null });
describe('receivers', () => {
  it('a man sent in motion ends set in his stance, facing the defense', () => {
    const plays = listOffPlays().filter((p) => p.motion && p.type === 'pass').filter((_, i) => i % 40 === 0);
    for (const [i, play] of plays.entries()) {
      const s = sim(play, i), p = s.offense().find((q) => q.slot === play.motion.slot);
      s.startMotion(p.id, play.motion.across !== false, { depth: play.motion.depth ?? null, speed: play.motion.speed ?? null, to: play.motion.to ?? null });
      for (let t = 0; t < 8 && !s.motion.done; t += STEP) s.tick(STEP, null);
      expect(s.motion.done, play.id).toBe(true);
      expect(Math.cos(p.facing) * s.dir, play.id).toBeGreaterThan(0.99);
      expect(p.anim).toBe('stance2');
    }
  });
  it('men on routes stay on the field until the throw', () => {
    const plays = listOffPlays().filter((p) => p.type === 'pass' && !p.motion).filter((_, i) => i % 200 === 0);
    for (const [i, play] of plays.entries()) for (const z of [-3, 3]) {
      const s = sim(play, i, z); s.snap();
      while (s.state === 'live' && !s.passThrown && s.t < 6) {
        s.tick(STEP, null);
        for (const p of s.offense()) if (p.task?.type === 'route' && p.id !== s.ball.carrier) expect(Math.abs(p.z), `${play.id} ${p.slot}`).toBeLessThan(HALF_WIDTH);
      }
    }
  });
});
