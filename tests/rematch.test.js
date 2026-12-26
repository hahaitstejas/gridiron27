import { describe, it, expect, vi, afterEach } from 'vitest';
import { OnlineGameFlow } from '../src/ui/onlineGame.js';

// Two sides of one game whose messages are lost while `net.down`.
function pair() {
  const net = { down: false };
  const sides = [0, 1].map((me) => {
    const flow = new OnlineGameFlow({ start: () => {} });
    const link = flow.link = { round: 0, me, ls: null, asks: 0, setup: { p: { home: 0, away: 1 }, teams: [{}, {}], seed: 1, hostTeam: 0 } };
    link.onRematchAsk = () => { link.asks++; link.asked = link.round + 1; };
    return { flow, link };
  });
  sides.forEach((s, i) => { const o = sides[1 - i]; s.link.conn = { send: (m) => { if (!net.down && m.t === 'rematch') o.flow.onRematch(o.link, m); } }; });
  return { net, sides };
}

describe('rematch over a bad connection', () => {
  afterEach(() => vi.useRealTimers());

  it('an ask sent while the other side is offline still arrives, and is shown once', () => {
    vi.useFakeTimers();
    const { net, sides: [a, b] } = pair();
    net.down = true; a.flow.requestRematch(); net.down = false;
    vi.advanceTimersByTime(10000);
    expect(b.link.asks).toBe(1);
    b.flow.requestRematch();
    expect([a.link.round, b.link.round]).toEqual([1, 1]);
  });

  it('both ask but one ask is lost: both still start', () => {
    vi.useFakeTimers();
    const { net, sides: [a, b] } = pair();
    net.down = true; a.flow.requestRematch(); net.down = false;
    b.flow.requestRematch(); // only this one arrives: A starts, B is still waiting
    vi.advanceTimersByTime(10000);
    expect([a.link.round, b.link.round]).toEqual([1, 1]);
    expect(a.link.me + b.link.me).toBe(1);
  });
});
