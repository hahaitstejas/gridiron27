// Kickoff rules (Dec 24): what is dead, what can be returned and where the ball is spotted; and punt cover men stay in front of a returner under the ball.
import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { launchKick } from '../src/sim/kicking.js';
import { Match } from '../src/game/match.js';
import { emptyFrame } from '../src/input/actions.js';
import { gunnerRun } from '../tools/gunners.mjs';

const teams = generateLeagueRosters(defaultTeams(), 2027);
/** A kickoff put on a spot `yl` yds from the receiving goal line (negative = in the end zone); a person returns it with `stick`. */
function kickTo(yl, { at = null, press = null, stick = [0, 0], losX = -15, seed = 5 } = {}) {
  const sim = new PlaySim({ rng: new RNG(seed), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX, ballZ: 0, offPlay: getOffPlay('st_kickoff'), defPlay: getDefPlay('st_kick_return'), humanTeam: 1, camDir: -1 });
  sim.snap();
  sim.t = 1;
  launchKick(sim, sim.players[sim.kick.kickerId], { type: 'deep', power: 1, accuracy: 0, aim: 0, to: { x: 50 - yl, z: 0 } });
  const f = emptyFrame(), kr = sim.players.find((p) => p.slot === 'KR'), kr2 = sim.players.find((p) => p.slot === 'KR2');
  for (let k = 0; k < 3000 && !sim.finished && !sim.result; k++) {
    if (sim.ball.state === 'kick' && !sim.ball.bounces) { kr2.x = 58; kr2.z = 25; if (at != null) { kr.x = 50 - at; kr.z = sim.ball.target.z; } else { kr.x = 58; kr.z = -25; } kr.vx = kr.vz = 0; }
    [f.lx, f.ly] = stick; f.pressed = { ...f.pressed, X: press === 'X' && sim.ball.state === 'kick' };
    sim.tick(STEP, f);
  }
  return sim;
}

describe('kickoff rules', () => {
  it('a returner who catches it short of the landing zone: dead, no return', () => {
    const r = kickTo(26, { at: 26 }).result;
    expect(r.kickShort).toBe(true);
  });
  it('caught in the landing zone: a return', () => {
    const s = kickTo(10, { at: 10, stick: [0, -1] });
    expect(s.kick.caughtAt).toBeTruthy();
    expect(s.result.kickShort).toBeFalsy();
  });
  it('one that comes down in the end zone is live: he can run it out, or take the 35', () => {
    const out = kickTo(-4, { at: -4, stick: [0, -1] });
    expect(out.kick.landYL).toBeUndefined(); // caught on the fly, never touched the turf
    expect(out.kick.caughtAt).toBeTruthy();
    const knee = kickTo(-4, { at: -4, press: 'X' }).result;
    expect(knee.touchback).toBe(true);
    expect(knee.touchbackYL).toBe(35);
  });
  it('after a safety only the kicker moves back: their 40 and 30-35 stay put', () => {
    const s = new PlaySim({ rng: new RNG(5), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -30, ballZ: 0, offPlay: getOffPlay('st_kickoff'), defPlay: getDefPlay('st_kick_return') });
    for (const p of s.offense()) if (p.slot !== 'K') expect(p.x).toBeCloseTo(9.5, 0);
    for (const p of s.defense()) if (!/^KR/.test(p.slot)) { expect(p.x).toBeGreaterThan(14.9); expect(p.x).toBeLessThan(20.1); }
  });
  it('the spot after a bad kick is counted from where it was kicked', () => {
    const m = new Match({ teams: [teams[0], teams[1]], rng: new RNG(3) });
    const bad = (yl, r = {}) => { m.setupKickoff(0, yl); return m.badKickoffYL({ offTeam: 0, spotX: 0, ...r }); };
    expect([bad(35), bad(30), bad(20)]).toEqual([40, 45, 50]);
    expect(bad(35, { onsideKick: true, spotX: m.xOf(1, 53) })).toBe(53);
  });
  it('the kicking team cannot run with a kick it recovers', () => {
    let n = 0;
    for (let s = 1; s <= 60 && n < 3; s++) {
      const sim = new PlaySim({ rng: new RNG(s), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: -15, ballZ: 0, offPlay: getOffPlay('st_onside'), defPlay: getDefPlay('st_onside_return') });
      sim.snap();
      let at = null;
      for (let k = 0; k < 2000 && !sim.finished; k++) { sim.tick(STEP, null); if (sim.events.some((e) => e.type === 'onsideRecovered')) at = sim.ball.x; }
      if (at === null) continue;
      n++;
      expect(sim.result.onside).toBe(true);
      expect(Math.abs(sim.result.spotX - at)).toBeLessThan(1);
    }
    expect(n).toBeGreaterThan(0);
  });
});

it('punt gunners do not run by a returner who is under the ball', () => {
  let behind = 0;
  for (let i = 0; i < 20; i++) behind += gunnerRun('up', i, -5)?.behind || 0;
  expect(behind).toBeLessThan(2); // was about one every other punt
});
