// The gold ring / lit button: only when a defender's press is worth it.
import { describe, it, expect } from 'vitest';
import { defTap } from '../src/sim/human.js';

const p = { id: 1, team: 1, state: 'active', x: 1.5, z: 0, facing: Math.PI };
const sim = (o) => ({ state: 'live', offIdx: 0, possTeam: 0, passThrown: false, ball: { state: 'held' }, carrier: () => ({ team: 0, x: 0, z: 0, task: { type: 'carrier' } }), ...o });

describe('defTap', () => {
  it('hit: runner in diving range and in front', () => {
    expect(defTap(sim(), p)).toBe('hit');
    expect(defTap(sim(), { ...p, x: 5 })).toBe(null);
    expect(defTap(sim(), { ...p, facing: 0 })).toBe(null);
  });
  it('not on offense', () => expect(defTap(sim(), { ...p, team: 0 })).toBe(null));
  it('rush: only just after the block starts', () => {
    const e = { d: null, t: 0.4 }, q = { ...p, engagement: e };
    e.d = q;
    expect(defTap(sim(), q)).toBe('rush');
    e.t = 1.2;
    expect(defTap(sim(), q)).toBe(null);
  });
  it('pick: ball nearly here and near him', () => {
    const ball = { state: 'air', target: { x: 2, z: 0 }, T: 1, t: 0.7, pickT: new Map() };
    expect(defTap(sim({ ball }), p)).toBe('pick');
    expect(defTap(sim({ ball: { ...ball, t: 0.2 } }), p)).toBe(null);
  });
});
