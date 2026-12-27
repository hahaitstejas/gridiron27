import { describe, it, expect } from 'vitest';
import { GameSession } from '../src/game/session.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { emptyFrame } from '../src/input/actions.js';
import { STEP } from '../src/core/constants.js';

const teams = generateLeagueRosters(defaultTeams(), 2027).slice(0, 2);

describe('career receiver', () => {
  it('waits for READY, then runs only where the stick says', () => {
    const wr = teams[0].depth.WR[0];
    const s = new GameSession({ teams, humanTeam: 0, seed: 4, settings: { lockPlayer: wr, readyUp: true } });
    const idle = () => emptyFrame();
    let me = null;
    for (let i = 0; i < 60 * 900 && !me; i++) {
      const f = idle(); if (!me && s.waitingReady && s.sim.offPlay.type !== 'pass') f.pressed.A = true; // runs: just get on with it
      s.tick(STEP, f);
      if (s.state === 'playcall' && s.needsHumanCall) s.humanChoose(null);
      if (s.waitingReady && s.offTeam === 0 && s.sim.offPlay.type === 'pass') me = s.sim.players.find((p) => p.rid === wr);
    }
    expect(me).toBeTruthy();
    for (let i = 0; i < 60 * 30; i++) s.tick(STEP, idle());
    expect(s.state).toBe('presnap'); // half a minute later the ball still hasn't moved
    const press = emptyFrame(); press.pressed.A = true;
    s.tick(STEP, press);
    for (let i = 0; i < 600 && s.state === 'presnap'; i++) s.tick(STEP, idle());
    expect(s.state).toBe('live');
    const x = me.x, z = me.z;
    for (let i = 0; i < 60; i++) s.tick(STEP, idle());
    expect(Math.hypot(me.x - x, me.z - z)).toBeLessThan(2); // nobody runs it for you
    for (let i = 0; i < 600 && s.sim.ball.state !== 'air'; i++) s.tick(STEP, idle());
    s.sim.ball.intended = me.id;
    const grab = emptyFrame(); grab.pressed.A = true; // the phone's CATCH button
    s.tick(STEP, grab);
    expect(s.sim.ball.catchType).toBe('possession');
  });
});
