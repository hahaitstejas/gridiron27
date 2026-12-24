import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';

const teams = generateLeagueRosters(defaultTeams(), 2027), defs = listDefPlays();
/** Average yards of the plays `re` matches over n snaps against random defenses. */
function average(re, type, n = 240) {
  const rng = new RNG(5), plays = listOffPlays().filter((p) => p.type === type && !p.motion && re.test(p.name));
  let y = 0;
  for (let i = 0; i < n; i++) {
    const dir = i % 2 ? 1 : -1;
    const sim = new PlaySim({ rng, teams: [teams[(i * 5) % 32], teams[(i * 11 + 3) % 32]], offIdx: 0, dir, losX: rng.range(-30, 20) * dir, ballZ: rng.range(-3, 3), offPlay: rng.pick(plays), defPlay: rng.pick(defs), humanTeam: null });
    sim.snap();
    for (let t = 0; t < 1200 && sim.state !== 'finished'; t++) sim.tick(STEP);
    y += sim.result?.yards || 0;
  }
  return y / n;
}

describe('whole groups of plays gain what football plays gain (Dec 24 audit)', () => {
  it('the defense has a man for the pitch on a speed option (was 10 yds a play)', () => expect(average(/^SPEED OPTION/, 'run')).toBeLessThan(8.5));
  it('the play-side tackle takes the end on a wide zone to the weak side (was 0.6)', () => expect(average(/^WIDE ZONE WK$/, 'run')).toBeGreaterThan(2));
  it('men over the blockers come up on a bubble screen (was 10)', () => expect(average(/^BUBBLE SCREEN$/, 'pass')).toBeLessThan(9.5));
  it('a screen to a receiver is out at once with the others blocking for him (was 0.9)', () => expect(average(/^WR SCREEN$/, 'pass')).toBeGreaterThan(2));
  it('all-hitch plays come out on time once every man has sat down (was 1.9, sacked 29%)', () => expect(average(/ALL HITCH$/, 'pass')).toBeGreaterThan(2.4));
});
