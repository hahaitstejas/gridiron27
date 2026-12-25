import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { getOffPlay, listDefPlays } from '../src/data/playbook.js';
import { PlaySim } from '../src/sim/play.js';

const teams = generateLeagueRosters(defaultTeams(), 2027), defs = listDefPlays();
// the groups the audit measured, play by play
const SPEED = [
  'gun-twins-left-slot-off__speed-option-right', 'gun-twins-slot-off-split__speed-option-left',
  'gun-doubles-back-right-slot-off-5__speed-option-right', 'gun-twins-slot-off-stacked__speed-option-right',
  'gun-twins-slot-off-split-4__speed-option-left', 'gun-twins-left-wing__speed-option-left',
  'gun-doubles-back-right-slot-off__speed-option-right', 'gun-doubles-tight-back-right__speed-option-right',
  'gun-trips-back-left-slot-off-3__speed-option-left', 'gun-trips-left-wing-back-left__speed-option-left',
  'gun-trips-back-right__speed-option-right', 'gun-trips-back-right-slots-off__speed-option-right',
  'gun-trips-left-back-right__speed-option-right', 'gun-trips-left-back-right-te-right-slots-off__speed-option-right',
  'gun-trips-wing-2-te__speed-option-right', 'gun-doubles-wing-2-te-back-left-te-right__speed-option-left',
  'gun-trips-back-right-te-right__speed-option-right', 'pistol-doubles-tight-wing-heavy__speed-option-right',
  'pistol-trips-left-bunch__speed-option-right', 'pistol-doubles__speed-option-right',
  'pistol-doubles-tight-wing-2-te__speed-option-right', 'gun-trips-bunch-wing-2-te-back-right__speed-option-left',
  'pistol-trips__speed-option-left',
];
const WIDE_WEAK = [
  'pistol-doubles-tight-wing-heavy__inside-zone-left', 'pistol-doubles__inside-zone-left',
  'pistol-trips__inside-zone-left', 'singleback-trips-bunch-tight__inside-zone-left-3',
  'singleback-doubles-2-te-te-left__inside-zone-left-2', 'singleback-trips-slots-off__inside-zone-left',
  'singleback-trips-bunch__inside-zone-left-2', 'singleback-trips-wing-heavy__inside-zone-left-3',
];
const BUBBLE = [
  'gun-empty-trips-slots-off__w-screen-right', 'gun-empty-trips-slots-off-3__w-screen-right',
  'gun-trips-back-right__s-screen-right-x-quick-out', 'gun-trips-back-left-slots-off__s-screen-right',
  'pistol-trips-left-wing__s-screen-left', 'singleback-doubles-te-right-slot-off__h-screen-left',
  'singleback-doubles-slot-off__h-screen-left', 'singleback-trips-left-te-right__s-screen-left',
  'singleback-trips-left__s-screen-left', 'singleback-trips-slots-off__s-screen-right',
  'singleback-doubles-wing-2-te-te-right__h-screen-left', 'strong-twins-left__h-screen-left',
  'weak-twins-left-te-right__h-screen-left', 'weak-i-twins-left__x-screen-left',
];
const WR_SCREEN = [
  'gun-empty-trips-left__x-screen-left', 'gun-empty-trips__z-screen-right-x-screen',
  'gun-empty-trips-te-right__x-screen-left', 'gun-empty-quads__s-screen-right',
  'gun-empty-trips-te-right-slots-off__z-screen-right', 'gun-twins__z-screen-right',
  'gun-doubles-back-right-slot-off-2__z-screen-right', 'gun-trips-back-left-slot-off-3__z-screen-right-x-go',
  'gun-trips-left-back-right-te-right-flex-slot-off__x-screen-left', 'gun-trips-left-back-right__x-screen-left',
  'gun-trips-wing-back-left-te-right-off-slot-off-5__z-screen-right', 'gun-trips-wing-back-left-te-right-off-slot-off__z-screen-right-2',
  'pistol-trips-left-2-te__x-screen-left', 'pistol-trips-wing-te-right__z-screen-right',
  'singleback-trips-wing-te-right__z-screen-right', 'singleback-trips-te-right__z-screen-right',
  'singleback-trips-close__z-screen-right', 'singleback-trips-te-right-slot-off__z-screen-right',
  'pistol-trips-left-bunch__x-screen-left',
];
const HITCH = [
  'gun-doubles__hitch-s-hitch', 'gun-empty-trips__hitch-z-quick-out',
  'gun-empty-trips-te-right__hitch-h-quick-out', 'gun-empty-trips-slots-off__hitch-h-hitch',
  'gun-doubles-back-right-slot-off-2__hitch-s-hitch',
];
/** Average yards of those plays over n snaps against random defenses. */
function average(ids, n = 240) {
  const rng = new RNG(5), plays = ids.map(getOffPlay);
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
  it('the defense has a man for the pitch on a speed option (was 10 yds a play)', () => expect(average(SPEED)).toBeLessThan(8.5));
  it('the play-side tackle takes the end on a wide zone to the weak side (was 0.6)', () => expect(average(WIDE_WEAK)).toBeGreaterThan(2));
  it('men over the blockers come up on a bubble screen (was 10)', () => expect(average(BUBBLE)).toBeLessThan(9.5));
  it('a screen to a receiver is out at once with the others blocking for him (was 0.9)', () => expect(average(WR_SCREEN)).toBeGreaterThan(2));
  it('all-hitch plays come out on time once every man has sat down (was 1.9, sacked 29%)', () => expect(average(HITCH)).toBeGreaterThan(2.4));
});
