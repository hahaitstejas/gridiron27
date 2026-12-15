import { describe, it, expect } from 'vitest';
import { shouldKneel, drainForFG, cpuTimeout, kneelKill } from '../src/ai/playcaller.js';

const m = (o) => ({ score: [17, 14], timeouts: [3, 0], down: 1, quarter: 4, clock: 100, yardLine: 30, ...o });

describe('victory formation (UPDATE 5.4 clock management)', () => {
  it('kneels out the clock from 1st down when the defense has no timeouts', () => {
    expect(shouldKneel(m({ clock: 110 }), 0)).toBe(true);
    expect(shouldKneel(m({ clock: 125 }), 0)).toBe(false);
  });
  it('never kneels on 4th down with time left (it hands the ball over)', () => {
    expect(shouldKneel(m({ down: 4, clock: 30 }), 0)).toBe(false);
    expect(shouldKneel(m({ down: 4, clock: 2 }), 0)).toBe(true);
  });
  it('each defensive timeout costs one play-clock runoff', () => {
    expect(shouldKneel(m({ clock: 80, timeouts: [3, 1] }), 0)).toBe(true);
    expect(shouldKneel(m({ clock: 80, timeouts: [3, 2] }), 0)).toBe(false);
  });
  it('does not kneel when trailing or tied', () => {
    expect(shouldKneel(m({ score: [14, 14], clock: 20 }), 0)).toBe(false);
  });
});

const team = { roster: [], depth: {} };
const g = (o) => ({ teams: [team, team], phase: 'scrimmage', possession: 0, clockRunning: true, twoMinWarned: { 2: true, 4: true }, ...m(o) });

describe('end of halves (Dec 2026 clock audit)', () => {
  it('kneels before the half deep in its own end at any score', () => {
    expect(shouldKneel(m({ quarter: 2, score: [7, 10], clock: 35, yardLine: 15 }), 0)).toBe(true);
    expect(shouldKneel(m({ quarter: 2, score: [7, 10], clock: 35, yardLine: 40 }), 0)).toBe(false);
    expect(shouldKneel(m({ quarter: 2, score: [7, 10], clock: 60, yardLine: 15 }), 0)).toBe(false);
  });
  it('tied with a chip shot: kneels the clock down, then the walk-off field goal', () => {
    expect(drainForFG(g({ score: [14, 14], yardLine: 90, clock: 70, timeouts: [2, 1] }), 0)).toBe('kneel');
    expect(drainForFG(g({ score: [14, 14], yardLine: 90, clock: 30, down: 3 }), 0)).toBe('fg');
    expect(drainForFG(g({ score: [14, 14], yardLine: 90, clock: 160, timeouts: [2, 3] }), 0)).toBe(null); // too much time
    expect(drainForFG(g({ score: [14, 17], yardLine: 90, clock: 30 }), 0)).toBe(null); // trailing: not this plan
    expect(drainForFG(g({ score: [14, 14], yardLine: 60, clock: 30 }), 0)).toBe(null); // no chip shot
  });
  it('a team that is ahead never calls a timeout on defense before the half', () => {
    const d = (score) => g({ quarter: 2, possession: 1, score, yardLine: 20, down: 2, clock: 55, timeouts: [3, 3] });
    expect(cpuTimeout(d([10, 7]), 0)).toBe(false);
    expect(cpuTimeout(d([7, 7]), 0)).toBe(true);
  });
  it('kneelKill matches the victory-formation math', () => {
    expect(kneelKill(1, 0)).toBe(8 + 3 * 38);
    expect(kneelKill(4, 3)).toBe(2);
  });
});
