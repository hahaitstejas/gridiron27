import { describe, it, expect } from 'vitest';
import { CLIPS, PICKS, SACKS, SOLO_CELS, TEAM_CELS, poseClip } from '../src/render/celebrations.js';

const blank = () => ({ arms: [{}, {}], legs: [{}, {}] });
const nums = (p) => [p.rootY, p.rootPitch, p.rootRoll, p.rootYaw, p.flip, p.crouch, p.lean, p.twist, p.head, p.headYaw, ...[...p.arms, ...p.legs].flatMap(Object.values)];

describe('celebrations', () => {
  it('every clip gives a finite pose the whole way, for both hands, with no jump between ticks', () => {
    for (const name of Object.keys(CLIPS)) for (const lefty of [false, true]) {
      let was = null;
      for (let t = -0.5; t < (CLIPS[name].dur || 4) + 1; t += 1 / 60) {
        const p = blank(); poseClip(p, name, t, lefty);
        const v = nums(p);
        expect(v.every(Number.isFinite), `${name} ${t.toFixed(2)}`).toBe(true);
        if (was) expect(Math.max(...v.map((x, i) => Math.abs(x - was[i]))), `${name} ${t.toFixed(2)} snaps`).toBeLessThan(0.9);
        was = v;
      }
    }
  });
  it('the ball leaves during the clip, and every part in a team one exists', () => {
    expect([SACKS, PICKS, TEAM_CELS, SOLO_CELS].map((l) => l.length >= 4)).toEqual([true, true, true, true]);
    for (const [name, c] of Object.entries(CLIPS)) {
      if (!c.part) expect(c.dur, name).toBeGreaterThan(2);
      if (c.ball) expect(c.ball[0], name).toBeLessThan(c.dur);
      for (const [, , anim] of c.team || []) expect(anim === 'celebrate' || !!CLIPS[anim], `${name}: ${anim}`).toBe(true);
    }
  });
});
