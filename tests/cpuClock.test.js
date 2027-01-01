// The owner's situations (Dec 25): CPU clock management late in a half.
import { describe, it, expect } from 'vitest';
import { chooseOffense, cpuTimeout, cpuTempo, fourthDecision, shouldKneel } from '../src/ai/playcaller.js';
import { RNG } from '../src/core/rng.js';

const at = (o) => ({
  phase: 'scrimmage', quarter: 4, clock: 40, score: [0, 0], timeouts: [3, 3], possession: 0, down: 1, toGo: 10, yardLine: 75,
  clockRunning: true, over: false, twoMinWarned: { 2: true, 4: true }, settings: {}, teams: [{ roster: [], depth: {} }, { roster: [], depth: {} }],
  get inTwoMinutes() { return (this.quarter === 2 || this.quarter >= 4) && this.clock <= 120; },
  situation() { return { lead: this.score[this.possession] - this.score[1 - this.possession] }; }, ...o,
});

describe('CPU clock', () => {
  it('does not kneel at its own 30 with 40 s and three timeouts before the half', () => {
    expect(shouldKneel(at({ quarter: 2, yardLine: 30 }), 0)).toBe(false);
    expect(shouldKneel(at({ quarter: 2, yardLine: 15, timeouts: [0, 3] }), 0)).toBe(true);
    expect(shouldKneel(at({ quarter: 2, clock: 20, yardLine: 48, score: [4, 0] }), 0)).toBe(false);
  });
  it('goes for points down 15 with 21 s and three timeouts from its own 35', () => {
    const m = at({ quarter: 2, clock: 21, yardLine: 34.6, score: [6, 21] });
    expect(shouldKneel(m, 0)).toBe(false);
    expect(chooseOffense(m, 0, new RNG(1)).type).not.toBe('kneel');
    expect(cpuTempo(m, 0, new RNG(1))).toBeLessThan(20);
    expect(cpuTimeout(m, 0)).toBe(true);
    expect(shouldKneel(at({ quarter: 2, clock: 5, yardLine: 34.6, score: [6, 21], timeouts: [0, 3] }), 0)).toBe(true);
  });
  it('keeps its timeouts at 1:55 before the half', () => {
    expect(cpuTimeout(at({ quarter: 2, clock: 115, yardLine: 60 }), 0)).toBe(false);
    expect(cpuTimeout(at({ quarter: 2, clock: 50, yardLine: 60 }), 0)).toBe(true);
  });
  it('plays it out down 6 at its own 23 with 21 s and two timeouts before the half', () => {
    const m = at({ quarter: 2, clock: 21, yardLine: 23, score: [0, 6], timeouts: [2, 3] });
    expect(chooseOffense(m, 0, new RNG(1)).type).not.toBe('kneel');
    expect(cpuTempo(m, 0, new RNG(1))).toBeLessThan(20);
    expect(cpuTimeout(m, 0)).toBe(true);
    for (let yardLine = 20; yardLine < 65; yardLine++) for (let to = 0; to <= 3; to++) {
      expect(shouldKneel(at({ quarter: 2, clock: 21, yardLine, score: [0, 6], timeouts: [to, 3] }), 0)).toBe(false);
    }
    expect(shouldKneel(at({ quarter: 2, clock: 12, yardLine: 8, score: [0, 6], timeouts: [2, 3] }), 0)).toBe(true);
  });
  it('kicks on 4th and 9 when the field goal changes what it needs, late', () => {
    for (const lead of [-11, -10, -9, -3, -1]) for (const clock of [420, 222, 60]) {
      expect(fourthDecision(at({ down: 4, toGo: 9, yardLine: 85, clock, score: [24 + lead, 24] }), 0).choice).toBe('fg');
    }
    expect(fourthDecision(at({ down: 4, toGo: 9, yardLine: 85, clock: 100, score: [17, 24] }), 0).choice).toBe('go');
    for (const clock of [300, 150]) expect(fourthDecision(at({ down: 4, toGo: 9, yardLine: 85, clock, score: [16, 24] }), 0).choice).toBe('go');
  });
  it('punts 4th and 6 at its own 40, tied with 40 s', () => {
    expect(fourthDecision(at({ down: 4, toGo: 6, yardLine: 40 }), 0).choice).toBe('punt');
  });
  it('tied and in range: no timeout, no pass, the kick is the last play', () => {
    expect(cpuTimeout(at({ clock: 30, yardLine: 91, timeouts: [1, 3] }), 0)).toBe(false);
    expect(chooseOffense(at({ clock: 35 }), 0, new RNG(1)).id).toBe('st_fg');
    expect(cpuTempo(at({ clock: 35 }), 0, new RNG(1))).toBeCloseTo(32);
    expect(chooseOffense(at({ clock: 35, clockRunning: false }), 0, new RNG(1)).id).toBe('st_kneel');
    for (let i = 1; i < 20; i++) expect(chooseOffense(at({ clock: 100 }), 0, new RNG(i)).type).toBe('run');
  });
  it('each safe play costs the defense a timeout, then the clock runs to the kick', () => {
    for (let to = 0; to <= 3; to++) {
      const m = at({ clock: 30, yardLine: 95, timeouts: [1, to] });
      let kneels = 0;
      for (;;) {
        if (cpuTimeout(m, 1)) { m.timeouts[1]--; m.clockRunning = false; }
        if (chooseOffense(m, 0, new RNG(1)).id !== 'st_kneel') break;
        kneels++; m.down++; m.yardLine -= 1; m.clock -= 2; m.clockRunning = true;
      }
      expect([to, kneels, m.timeouts[1]]).toEqual([to, to, 0]);
      expect(chooseOffense(m, 0, new RNG(1)).id).toBe('st_fg');
    }
  });
  it('down one score with three timeouts and 1:40, kicks deep', () => {
    const ko = at({ phase: 'kickoff', clock: 100, score: [0, 3] });
    for (let i = 1; i < 20; i++) expect(chooseOffense(ko, 0, new RNG(i)).id).not.toBe('st_onside');
  });
});
