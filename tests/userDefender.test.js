import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { userArt, ART_COLORS } from '../src/game/playArt.js';
import { getOffPlay, getDefPlay } from '../src/data/playbook.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
const IDLE = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0, down: {}, pressed: {}, released: {}, held: {}, flick: {} };

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
function snapped(def, slot) {
  const s = new GameSession({ teams, settings: { quarterMinutes: 5, penalties: false }, humanTeam: 0, seed: 4 });
  s.match.newPossession(1, 40, 0); s.enterPlaycall();
  s.choice.off = getOffPlay('gun-doubles-back-right-te-right__mesh-z-out'); s.choice.def = getDefPlay(def);
  for (let i = 0; i < 2000 && s.state !== 'live'; i++) { s.tick(1 / 60, null); if (slot && s.state === 'presnap') s.sim.controlledId = s.sim.bySlot(0, slot).id; }
  return s;
}

describe('the defender you play', () => {
  it('nothing moves him but the stick', () => {
    for (const def of ['nickel-4-2__cover-1-left-lb-spy', '4-3-over__cover-3-sky-right']) {
      const s = snapped(def), p = s.sim.players[s.sim.controlledId], from = { x: p.x, z: p.z };
      for (let i = 0; i < 90 && s.state === 'live' && !p.engagement; i++) s.tick(1 / 60, IDLE);
      expect(p.team).toBe(0); expect(p.id).toBe(s.sim.controlledId);
      expect(Math.hypot(p.x - from.x, p.z - from.z)).toBeLessThan(0.8);
    }
  });
  it('man coverage draws a line to his man until the ball is out', () => {
    const s = snapped('nickel-4-2__cover-1-left-lb-spy'), sim = s.sim;
    const man = sim.defense().find((d) => d.task?.type === 'man');
    const art = userArt(sim, man), r = sim.players[man.task.target];
    expect(art.lines[0].color).toBe(ART_COLORS.man); expect(art.lines[0].pts[1]).toEqual({ x: r.x, z: r.z });
    sim.passThrown = true; expect(userArt(sim, man)).toBe(null);
  });
});
