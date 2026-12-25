import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { buildDepthChart, defScheme, frontLists, isEdgeOLB } from '../src/data/depthChart.js';
import { listOffPlays, listDefPlays, getDefFormation } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import formations from '../src/data/playbooks/formations.json';

// 3-4 rosters list their edge rushers as OLB; in four-man fronts they play end (the owner's report).
describe('3-4 teams in four-man fronts', () => {
  const teams = generateLeagueRosters(defaultTeams(), 1);
  const t = teams[3];
  for (const p of t.roster.filter((q) => q.pos === 'OLB').slice(0, 2)) { p.ratings.passRush = 88; p.ratings.coverage = 50; }
  t.depth = buildDepthChart(t.roster);
  const by = (id) => t.roster.find((p) => p.id === id);
  it('reads the scheme from the roster or the coordinator', () => {
    expect(defScheme(t)).toBe('3-4');
    expect(defScheme({ ...t, scheme: '4-3' })).toBe('4-3');
  });
  it('puts the edges at end and coverage backers at linebacker', () => {
    const fl = frontLists(t, formations.defense['4-3-over']);
    expect(isEdgeOLB(by(fl.LE[0]))).toBe(true);
    expect(isEdgeOLB(by(fl.RE[0]))).toBe(true);
    expect(fl.LE[0]).not.toBe(fl.RE[0]);
    for (const s of ['LOLB', 'ROLB', 'MLB']) expect(isEdgeOLB(by(fl[s][0]))).toBe(false);
    expect(fl.LOLB[0]).not.toBe(fl.ROLB[0]);
    expect(isEdgeOLB(by(frontLists(t, formations.defense['3-4-wide-2-high-7']).LE[0]))).toBe(true); // the 3-4 pictures draw the edge OLBs on the line
  });
  it('leaves 4-3 teams alone', () => {
    expect(frontLists(teams[0], formations.defense['4-3-over'])).toBe(null);
  });
});

// One edge OLB beside a coverage OLB (the owner's team): still a 3-4 team, the edge plays end in four-man fronts and dime looks.
describe('one edge rusher at outside backer', () => {
  const teams = generateLeagueRosters(defaultTeams(), 2);
  const t = teams[6];
  for (const p of t.roster.filter((q) => q.pos === 'OLB')) { p.ratings.passRush = 55; p.ratings.coverage = 70; }
  t.depth = buildDepthChart(t.roster);
  const star = t.roster.find((p) => p.id === t.depth.LOLB[0]);
  star.ratings.passRush = 92; star.ratings.coverage = 62;
  it('counts as a 3-4 team and plays him at end', () => {
    expect(defScheme(t)).toBe('3-4');
    expect(frontLists(t, formations.defense['4-3-over']).LE[0]).toBe(star.id);
    expect(frontLists(t, formations.defense['quarter']).LE[0]).toBe(star.id);
  });
});

// Dec 24, the owner: a 3-4 edge rusher kept dropping into zone. The 3-4 pictures draw him at LE / RE, which the swap skipped.
it('an edge OLB rushes from whatever spot he lines up at', () => {
  const teams = generateLeagueRosters(defaultTeams(), 1), t = teams[3];
  for (const p of t.roster.filter((q) => q.pos === 'OLB').slice(0, 2)) { p.ratings.passRush = 88; p.ratings.coverage = 50; }
  t.depth = buildDepthChart(t.roster);
  const off = listOffPlays().find((p) => p.type === 'pass' && !p.screen);
  let n = 0, rush = 0;
  for (const defPlay of listDefPlays().filter((d) => getDefFormation(d.formation).family === '3-4')) {
    const sim = new PlaySim({ rng: new RNG(++n), teams: [teams[0], t], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay: off, defPlay, humanTeam: null });
    sim.snap();
    const edges = sim.defense().filter((d) => d.pos === 'OLB' && d.r.passRush >= d.r.coverage + 12);
    rush += edges.filter((d) => d.task.type === 'rush').length / (edges.length || 1);
  }
  expect(n).toBeGreaterThan(10);
  expect(rush / n).toBeGreaterThan(0.8);
});
