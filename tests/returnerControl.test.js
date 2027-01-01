// On a kick to your team the man you control is the returner, before and after the snap (the owner, Jan 1: on a phone
// control jumped to a lineman on punts).
import { describe, it, expect } from 'vitest';
import { PlaySim } from '../src/sim/play.js';
import { RNG } from '../src/core/rng.js';
import { STEP } from '../src/core/constants.js';
import { getOffPlay } from '../src/data/playbook.js';
import { defenseForSpecial } from '../src/ai/playcaller.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { emptyFrame } from '../src/input/actions.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);
const kicks = ['st_punt', 'st_kickoff', 'st_squib', 'st_onside', 'st_fg'].map(getOffPlay);

describe('returner control', () => {
  for (const play of kicks) {
    for (const [name, auto, hit] of [['phone', true, false], ['phone, HIT pressed', true, true], ['keys', false, false]]) {
      it(`${play.id}, ${name}`, () => {
        const sim = new PlaySim({ rng: new RNG(3), teams, offIdx: 0, dir: 1, losX: -20, ballZ: 0, offPlay: play, defPlay: defenseForSpecial(play), humanTeam: 1, camDir: 1 });
        const me = sim.players[sim.controlledId];
        expect(me.slot).toMatch(play.type === 'fg' ? /./ : /^(KR|PR)/);
        sim.snap();
        for (let i = 0; i < 900 && sim.state === 'live' && !(sim.ball.state === 'held' && sim.players[sim.ball.carrier]?.team === 1); i++) {
          const f = emptyFrame();
          if (auto) f.down.AUTO = true;
          if (hit && i % 20 === 5) f.pressed.GO = true;
          sim.tick(STEP, f);
          if (!(sim.ball.state === 'held' && sim.players[sim.ball.carrier]?.team === 1)) expect(sim.controlledId).toBe(me.id);
        }
      });
    }
  }
});
