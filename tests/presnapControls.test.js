import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { GameSession, LINEUP_T } from '../src/game/session.js';
import { STEP } from '../src/core/constants.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { emptyFrame } from '../src/input/actions.js';

// The owner's controller layout at the line (Dec 2026).
const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
function atLine(humanTeam, possession) {
  const s = new GameSession({ teams, settings: { quarterMinutes: 15 }, humanTeam, seed: 5 });
  s.match.newPossession(possession, 30, 0);
  s.enterPlaycall();
  s.humanChoose(humanTeam === possession ? getOffPlay('gun-doubles-back-right-te-right__mesh-z-out') : getDefPlay('4-3-over__cover-3-sky-right'));
  for (let i = 0; i < 5 && s.state !== 'presnap'; i++) s.tick(STEP, null);
  return s;
}
const press = (b, o = {}) => { const f = emptyFrame(); f.pressed[b] = true; f.down[b] = true; return Object.assign(f, o); };

describe('pre-snap controls', () => {
  it('offense: B picks a man, holding the stick sends him in motion, LT protection, RS pre-play menu, RB fake snap', () => {
    const s = atLine(0, 0), sim = s.sim;
    expect(s.state).toBe('presnap');
    s.tick(STEP, press('B'));
    const me = sim.players[sim.controlledId];
    expect(me.slot).not.toBe('QB');
    const f = emptyFrame(); f.lx = 1;
    for (let i = 0; i < 20; i++) s.tick(STEP, f);
    expect(sim.motion?.id).toBe(me.id);
    s.tick(STEP, press('LT')); expect(s.audible?.mode).toBe('protect');
    s.tick(STEP, press('LB')); expect(s.audible).toBe(null); // LB cancels a menu
    s.tick(STEP, press('RS')); expect(s.audible?.title).toBe('Pre-play');
  });
  it('defense: A hot route, Y coverage audibles, LT global coverage, RB keys, LB custom adjustments', () => {
    for (const [b, check] of [['A', (a) => a.mode === 'dhot'], ['Y', (a) => a.title === 'Coverage audible'], ['LT', (a) => a.title === 'Global coverage'],
      ['RB', (a) => a.title === 'Defensive keys'], ['LB', (a) => a.title === 'Custom adjustments'], ['X', (a) => a.mode === 'menu']]) {
      const s = atLine(1, 0);
      s.tick(STEP, press(b));
      expect(s.audible && check(s.audible), b).toBe(true);
    }
    const s = atLine(1, 0);
    s.tick(STEP, press('LB')); s.tick(STEP, press('A')); // custom → coverage
    expect(s.audible.title).toBe('Coverage');
    s.tick(STEP, press('A')); // press
    expect(s.defAdj?.cover).toBe('press');
  });
  it('the man picked with B hands control back to the QB at the snap', () => {
    const s = atLine(0, 0);
    s.tick(STEP, press('B'));
    for (let t = 0; t < LINEUP_T + 0.2; t += STEP) s.tick(STEP, emptyFrame());
    s.tick(STEP, press('A'));
    expect(s.sim.players[s.sim.controlledId].slot).toBe('QB');
  });
});
