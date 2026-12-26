import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { Presentation } from '../src/render/presentation.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { STEP } from '../src/core/constants.js';

describe('the huddle before the next play', () => {
  it('nearly every man of both sides gets there in a CPU game, unless it is a hurry', () => {
    const t = generateLeagueRosters(defaultTeams(), 2027);
    const s = new GameSession({ teams: [t[0], t[1]], settings: { quarterMinutes: 15, style: 'sim' }, humanTeam: null, seed: 7 });
    const pr = new Presentation();
    let mode = null, snaps = 0, out = 0;
    for (let k = 0; k < 60 * 600 && snaps < 8 && s.state !== 'over'; k++) {
      s.tick(STEP, null);
      for (const e of s.events.splice(0)) pr.onEvent(e, s);
      if (!s.sim) continue;
      const was = pr.out && pr.out[0] + pr.out[1];
      pr.frame(s, s.sim, STEP);
      s.holdHuddle = pr.forming(s);
      if (mode === 'huddle' && pr.mode !== 'huddle' && s.state === 'presnap' && !pr.hurry) { snaps++; out += was; }
      mode = pr.mode;
    }
    expect(snaps).toBe(8);
    expect(out / snaps).toBeLessThan(2); // of 22; before the hold it was about 20
  });

  it('waits when a person calls the offense (no CPU tempo)', () => {
    const pr = Object.assign(new Presentation(), { mode: 'huddle', modeT: 1, out: [3, 0] });
    expect(pr.forming({ tempoTarget: null })).toBe(true);
    expect(pr.forming({ tempoTarget: 8 })).toBe(false); // a CPU hurry-up
  });
});

it('a game left mid-huddle holds nothing in the next one', () => {
  const pr = new Presentation();
  Object.assign(pr, { mode: 'huddle', modeT: 0.4, out: [3, 0], spot: { idx: 0, t: 0, dur: 2.6 } });
  expect(pr.gathering(0)).toBe(true);
  expect(pr.closeUp).toBe(true);
  pr.reset();
  expect(pr.gathering(0)).toBe(false);
  expect(pr.closeUp).toBe(false);
});
