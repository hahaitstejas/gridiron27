import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays, getDefPlay } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';
import { matchMan, overTop } from '../src/ai/defense.js';
import { setAudiblePackages, audiblePackages } from '../src/game/audibles.js';
import { playArt, ART_COLORS } from '../src/game/playArt.js';

const teams = generateLeagueRosters(defaultTeams(), 5);
const passes = listOffPlays().filter((p) => p.type === 'pass' && !p.trick);
const mk = (offPlay, defPlay) => new PlaySim({ rng: new RNG(4), teams: [teams[0], teams[1]], offIdx: 0, dir: 1, losX: 0, ballZ: 0, offPlay, defPlay });

describe('double coverage', () => {
  const doubles = listDefPlays().filter((p) => { const m = Object.values(p.assign).filter((a) => a.startsWith('man:')); return new Set(m).size < m.length; });
  const forms = [...new Map(passes.map((p) => [p.formation, p])).values()].filter((_, i) => i % 8 === 0);
  it('two men on one receiver, one over the top, and nobody left open for it', () => {
    let doubled = 0;
    for (const def of doubles) for (const off of forms) {
      const sim = mk(off, def), man = matchMan(sim), over = sim.defense().filter((d) => overTop(man, d));
      if (!over.length) continue;
      doubled++;
      const covered = new Set([...man.values()].map((r) => r.id));
      expect(sim.receiverSets().elig.every((r) => covered.has(r.id)), `${def.id} vs ${off.formation}`).toBe(true);
      sim.snap();
      for (const d of over) expect(d.task).toMatchObject({ type: 'bracket', target: man.get(d.id).id, over: true });
    }
    expect(doubled).toBeGreaterThan(doubles.length * forms.length * 0.4);
  });
});

describe('defense play data', () => {
  it('a removed copy still finds the play that stayed', () => {
    const old = '3_3_5_over_flex__cover_i_lb_blitz', kept = getDefPlay('3_3_5_over_flex__cover_1_lb_blitz');
    expect(getDefPlay(old)).toBe(kept);
    setAudiblePackages({ def: { x: { A: old } } });
    expect(audiblePackages().def.x.A).toBe(kept.id);
    setAudiblePackages({});
  });
  it('draws a contain rusher', () => {
    const def = listDefPlays().find((p) => Object.values(p.assign).includes('contain'));
    expect(playArt(mk(passes[0], def), 1).lines.some((l) => l.color === ART_COLORS.contain && l.pts.length === 3)).toBe(true);
  });
});
