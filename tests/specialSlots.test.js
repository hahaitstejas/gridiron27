import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { defaultTeams } from '../src/data/teams.js';
import { buildDepthChart } from '../src/data/depthChart.js';
import { exportDepthCSV, importDepthRows, parseCSV } from '../src/data/csv.js';
import { getOffFormation } from '../src/data/playbook.js';

// Situational depth spots (the owner's list): 3DRB / PWHB / SLWR / NB / SUBLB / KOS / kick-block rushers.
describe('situational depth chart spots', () => {
  const lg = generateLeagueRosters(defaultTeams(), 7);
  const [a, b] = lg;
  const offRun = listOffPlays().find((p) => p.type === 'run' && getOffFormation(p.formation).players.some((q) => q.p === 'WR' && q.d === 2));
  const nickel = listDefPlays().find((p) => p.formation === 'nickel-4-2-wide');
  const sim = (cfg) => new PlaySim({ rng: new RNG(1), teams: [a, b], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay: offRun, defPlay: nickel, ...cfg });
  const at = (s, team, slot) => s.players.find((p) => p.team === team && p.slot === slot)?.rid;
  const slotOf = (s, team, p, d) => getOffFormation(s.offPlay.formation).players.find((q) => q.p === p && q.d === d).s;

  it('builds every new spot and puts the picked men on the field', () => {
    for (const k of ['3DRB', 'PWHB', 'SLWR', 'NB', 'SUBLB', 'KOS', 'RLE', 'RRE', 'RDT']) expect(a.depth[k]?.length ?? buildDepthChart(a.roster)[k].length).toBeGreaterThan(0);
    a.depth.SLWR = [a.depth.WR[0]];
    a.depth.PWHB = [a.depth.HB[1]];
    a.depth['3DRB'] = [a.depth.HB[2] ?? a.depth.HB[1]];
    b.depth.NB = [b.depth.CB[3]];
    // 3rd & 1: the power back; WR1 plays the slot and WR2 his outside spot.
    let s = sim({ down: 3, firstDownX: 1 });
    expect(at(s, 0, slotOf(s, 0, 'HB', 0))).toBe(a.depth.PWHB[0]);
    expect(at(s, 0, slotOf(s, 0, 'WR', 2))).toBe(a.depth.WR[0]);
    expect(at(s, 0, slotOf(s, 0, 'WR', 0))).toBe(a.depth.WR[1]);
    expect(at(s, 1, 'NB')).toBe(b.depth.NB[0]);
    // 3rd & 8: the 3rd down back; 1st & 10: the starter.
    s = sim({ down: 3, firstDownX: 8 });
    expect(at(s, 0, slotOf(s, 0, 'HB', 0))).toBe(a.depth['3DRB'][0]);
    s = sim({ down: 1, firstDownX: 10 });
    expect(at(s, 0, slotOf(s, 0, 'HB', 0))).toBe(a.depth.HB[0]);
  });

  it('the depth CSV carries the new spots', () => {
    const csv = exportDepthCSV([a]);
    expect(csv).toMatch(/\nATL?\w*,NB,|,NB,/);
    const t = { ...a, depth: { ...a.depth, NB: [] } };
    importDepthRows([t], parseCSV(csv));
    expect(t.depth.NB).toEqual(a.depth.NB);
  });
});
