import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { buildDepthChart, defScheme, frontLists, isEdgeOLB } from '../src/data/depthChart.js';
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
    const fl = frontLists(t, formations.defense['4_3_over']);
    expect(isEdgeOLB(by(fl.LE[0]))).toBe(true);
    expect(isEdgeOLB(by(fl.RE[0]))).toBe(true);
    expect(fl.LE[0]).not.toBe(fl.RE[0]);
    for (const s of ['LOLB', 'ROLB', 'MLB']) expect(isEdgeOLB(by(fl[s][0]))).toBe(false);
    expect(fl.LOLB[0]).not.toBe(fl.ROLB[0]);
    expect(isEdgeOLB(by(frontLists(t, formations.defense['3_4_odd']).LE[0]))).toBe(true); // the 3-4 pictures draw the edge OLBs on the line
  });
  it('leaves 4-3 teams alone', () => {
    expect(frontLists(teams[0], formations.defense['4_3_over'])).toBe(null);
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
    expect(frontLists(t, formations.defense['4_3_over']).LE[0]).toBe(star.id);
    expect(frontLists(t, formations.defense.quarter_normal).LE[0]).toBe(star.id);
  });
});
