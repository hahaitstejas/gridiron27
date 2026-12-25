import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { Match } from '../src/game/match.js';
import { shouldKneel } from '../src/ai/playcaller.js';
import { applyReturnFoul } from '../src/sim/fouls.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const newMatch = () => new Match({ teams, settings: { quarterMinutes: 15 }, rng: new RNG(1) });

function late(o) {
  const m = newMatch();
  m.newPossession(0, 40, 0);
  Object.assign(m, { quarter: 4, clock: 45, clockRunning: true, score: [10, 17], timeouts: [0, 3], ...o });
  return m;
}
const foul = (m) => ({ type: 'false_start', team: m.possession, accepted: true, newYL: m.yardLine - 5, replay: true, dead: true, text: 'False start' });

describe('10-second runoff (G14)', () => {
  it('a trailing offense with no timeouts loses 10 seconds on a foul inside the last minute', () => {
    const m = late();
    m.applyPenalty(foul(m), { offTeam: 0 });
    expect(m.clock).toBe(35);
  });
  it('a timeout saves the clock', () => {
    const m = late({ timeouts: [1, 3] });
    m.applyPenalty(foul(m), { offTeam: 0 });
    expect(m.clock).toBe(45);
    expect(m.timeouts[0]).toBe(0);
  });
  it('no runoff when the defense trails, with the clock stopped, or before the last minute', () => {
    for (const o of [{ score: [17, 10] }, { clockRunning: false }, { clock: 90 }, { quarter: 3 }]) {
      const m = late(o);
      m.applyPenalty(foul(m), { offTeam: 0 });
      expect(m.clock).toBe(o.clock ?? 45);
    }
  });
});

describe('kneel near the goal line', () => {
  it('does not kneel from inside the 4', () => {
    const m = { score: [17, 14], timeouts: [3, 0], down: 1, quarter: 4, clock: 100, yardLine: 30 };
    expect(shouldKneel(m, 0)).toBe(true);
    expect(shouldKneel({ ...m, yardLine: 2 }, 0)).toBe(false);
  });
});

describe('illegal block in the back on a return (G8)', () => {
  const sim = (dir, over = {}) => ({ dir, offIdx: 0, kick: {}, fouls: [{ type: 'ibb', team: 1, spotX: 10 * dir }], ...over });
  const r = (dir, o = {}) => ({ possTeam: 1, touchdown: null, losX: -35 * dir, spotX: 20 * dir, yards: 55, ...o });
  it('moves the ball 10 yards back from the foul', () => {
    const res = r(1, { spotX: 15 });
    expect(applyReturnFoul(sim(1), res)).toBe(true);
    expect(res.spotX).toBe(20);
    expect(res.ibb.yards).toBe(10);
    const res2 = r(1, { spotX: 0 });
    expect(applyReturnFoul(sim(1), res2)).toBe(true);
    expect(res2.spotX).toBe(20);
  });
  it('wipes out a return touchdown, mirrored for the other direction', () => {
    const res = r(-1, { touchdown: 1, spotX: 50 });
    expect(applyReturnFoul(sim(-1), res)).toBe(true);
    expect(res.touchdown).toBeNull();
    expect(res.spotX).toBe(-20);
  });
  it('is declined when the return ended farther back', () => {
    const res = r(1, { spotX: 40 });
    expect(applyReturnFoul(sim(1), res)).toBe(false);
    expect(res.spotX).toBe(40);
  });
});

describe('CPU offense calls (G9, G13)', () => {
  it('goes for two with about 60% passes', async () => {
    const { chooseOffense } = await import('../src/ai/playcaller.js');
    const m = newMatch();
    m.quarter = 4; m.score = [22, 24]; m.setupTry(0);
    const rng = new RNG(5);
    let pass = 0;
    for (let i = 0; i < 300; i++) if (chooseOffense(m, 0, rng).type === 'pass') pass++;
    expect(pass / 300).toBeGreaterThan(0.45);
    expect(pass / 300).toBeLessThan(0.75);
  });

  it('a CPU quarterback checks a deep pass to the quick game vs a shown blitz', async () => {
    const { GameSession } = await import('../src/game/session.js');
    const { getOffPlay, getDefPlay, listOffPlays } = await import('../src/data/playbook.js');
    const { playTags } = await import('../src/ai/playcaller.js');
    const { STEP } = await import('../src/core/constants.js');
    const slow = listOffPlays().find((p) => p.type === 'pass' && !playTags(p).quick && !p.custom && !/^st_/.test(p.id));
    let changed = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = new GameSession({ teams, settings: { quarterMinutes: 15 }, humanTeam: null, seed, fast: true });
      s.match.newPossession(0, 40, 0);
      s.choice = { off: slow, def: getDefPlay('4-3-over__cover-3-sky-right') };
      s.defAdj = { show: 'blitz' };
      s.state = 'playcall';
      s.tick(STEP, null);
      s.cpuAudible();
      if (s.sim.offPlay.id !== slow.id) changed++;
    }
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThan(40);
  });
});
