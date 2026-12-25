import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { STEP } from '../src/core/constants.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const A = { pressed: { A: true }, down: {}, released: {}, lx: 0, ly: 0, rx: 0, ry: 0 };

// The owner (Dec 16): a fake punt / FG runs the same kick meter at the line, ring on the kicker; the meter only times the snap.
describe('fake kicks look like the kick until the snap', () => {
  for (const [id, slot] of [['st_fake_fg', 'K'], ['st_fake_punt', 'P']]) it(id, () => {
    const s = new GameSession({ teams, settings: { quarterMinutes: 15, penalties: false }, humanTeam: 0, seed: 7 });
    s.match.newPossession(0, 62, 0); s.match.down = 4; s.match.toGo = 2;
    s.enterPlaycall();
    s.humanChoose(getOffPlay(id)); s.choice.def = s.choice.def || getDefPlay('4-3-over__cover-3-sky-right');
    for (let i = 0; i < 400 && s.state !== 'presnap'; i++) s.tick(STEP, null);
    const sim = s.sim;
    expect(sim.kickLook).toBe(true);
    expect(sim.meter).toBeTruthy();
    expect(sim.players[sim.controlledId].slot).toBe(slot);
    for (let i = 0; i < 2000 && s.state === 'presnap'; i++) s.tick(STEP, i % 20 === 0 ? A : null);
    expect(s.state).toBe('live');
    expect(sim.meter).toBe(null);
    expect(sim.kickLook).toBe(false);
    expect(sim.players[sim.controlledId].slot).toBe('QB');
  });
});
