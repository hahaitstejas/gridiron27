// What tools/touchcheck.mjs presses, one scene per situation: [name, async (T) => {}].
const scenes = [];
export default scenes;
const scene = (name, fn) => scenes.push([name, fn]);

const g = (T, fn, arg) => T.ev(fn, arg);
const live = async (T, opts) => { await T.start(opts); const why = await T.tap('.t-snap'); if (why) throw new Error(`SNAP ${why}`); await T.until(() => window.__g27.session.sim.state === 'live'); };
const moved = (T, type, ms = 2500) => T.until((t) => window.__ev.some((e) => e.type === 'move' && e.kind === t), type, ms);
/** Press `sel`, then expect `test` (run in the page) to come true. */
async function press(T, name, sel, test, { ms = 60, wait = 2500, arg } = {}) {
  await T.clear();
  const why = await T.tap(sel, ms);
  T.check(name, !why && await T.until(test, arg, wait), why || '');
}

// ---- before the snap ----
const panel = async (T, b) => { let why = await T.tap('.t-aud'); await T.sleep(120); why ||= await T.tap(`.t-pre [data-pre="${b}"]`); await T.sleep(300); return why; };
const mode = () => window.__g27.session.audible?.mode;
scene('pre-play offense', async (T) => {
  await T.start();
  for (const [b, want] of [['X', 'menu'], ['Y', 'hot'], ['motion', 'motion'], ['LT', 'protect'], ['LB', 'preplay'], ['RS', 'preplay'], ['Right', 'subs']]) {
    const why = await panel(T, b);
    T.check(`PRE-PLAY ${b} opens`, !why && await g(T, mode) === want, why || '');
    await T.tap(b === 'Right' ? '#audible .au-row[data-b="B"]' : '#audible .au-foot'); await T.sleep(250);
    T.check(`PRE-PLAY ${b} cancels`, !(await g(T, mode)));
  }
  for (const [b, name] of [['X', 'audible'], ['LT', 'protection'], ['LB', 'flip']]) {
    await T.start(); await panel(T, b);
    await press(T, `pick ${name} from the list`, '#audible .au-row', () => window.__ev.some((e) => e.type === 'audible'));
  }
  for (const [b, what] of [['Up', 'zoom in'], ['Left', 'coach view'], ['B', 'next player']]) {
    await T.start();
    const read = () => { const s = window.__g27.session; return JSON.stringify([window.__g27.renderer.rig.zoom, window.__g27.renderer.rig.coach, s.sim.controlledId, window.__in]); };
    const was = await g(T, read); const why = await panel(T, b);
    T.check(`PRE-PLAY ${what}`, !why && was !== await g(T, read), why || '');
  }
});

const man = (T, i) => g(T, (i) => { const sim = window.__g27.session.sim, m = sim.motionCandidates()[i], p = window.__g27.renderer.project(m.x, 1, m.z); return { x: p.x, y: p.y }; }, i);
const poke = async (T, p, id = 9) => { await T.down(id, p.x, p.y); await T.sleep(60); await T.up(id); await T.sleep(350); };
scene('hot route and motion', async (T) => {
  await T.start(); await T.clear();
  await poke(T, await man(T, 0));
  T.check('tap a receiver for a new route', await g(T, mode) === 'hot');
  await press(T, 'tap a route', '#audible .au-route', () => window.__ev.some((e) => e.type === 'hotRoute'));
  await T.start(); await panel(T, 'motion'); await poke(T, await man(T, 0));
  await T.clear();
  const why = await T.tap('#audible .au-row, #audible .au-route');
  T.check('send a man in motion', !why && await T.until(() => window.__ev.some((e) => e.type === 'motion')), why || '');
});

// ---- the quarterback ----
const threw = (kind) => window.__ev.some((e) => e.type === 'userThrow' && e.kind === kind);
const qb = () => { const sim = window.__g27.session.sim, q = sim.players[sim.controlledId]; return { x: q.x, z: q.z, slot: q.slot }; };
/** Nobody rushes: the pocket stays open while we press things. */
const noRush = (T) => g(T, () => { const sim = window.__g27.session.sim; for (const d of sim.defense()) { d.x = sim.losX + sim.dir * 25; d.speedCap = 0.01; } });
const pocket = async (T, opts) => { await live(T, opts); await noRush(T); await T.sleep(700); };
const stickAt = async (T, dx, dy, id = 1) => { const p = await T.spot('.t-stick'); if (p.why) throw new Error(`stick ${p.why}`); await T.down(id, p.x, p.y); await T.slide(id, p.x + dx, p.y + dy); };
scene('throwing', async (T) => {
  for (let i = 0; i < 5; i++) { await pocket(T); await press(T, `lob to ${i + 1}`, `.t-rec:nth-of-type(${await g(T, (i) => [...document.querySelector('#touch').children].indexOf(document.querySelectorAll('.t-rec')[i]) + 1, i)})`, threw, { arg: 'lob' }); }
  await pocket(T); await press(T, 'hold a number for a bullet', '.t-rec', threw, { ms: 500, arg: 'bullet' });
  await pocket(T); await T.clear(); await T.tap('.t-rec', 40); await T.sleep(60); await T.tap('.t-rec', 40);
  T.check('a hurried double tap still throws', await T.until(threw, 'lob'));
  await pocket(T); await press(T, 'PUMP FAKE', '.t-PUMP', () => { const sim = window.__g27.session.sim; return sim._pumpT > 0 && !sim.passThrown; });
  await pocket(T); await press(T, 'THROW AWAY', '.t-ctx', () => window.__ev.some((e) => e.type === 'throw' && e.kind === 'throwaway'));
  await pocket(T);
  let a = await g(T, qb); await stickAt(T, 70, 0); await T.sleep(700); await T.up(1);
  let b = await g(T, qb);
  T.check('stick moves the quarterback', Math.hypot(b.x - a.x, b.z - a.z) > 0.8);
  await pocket(T); await stickAt(T, 0, -70); await T.clear();
  const why = await T.tap('.t-rec');
  T.check('throw with the other thumb still on the stick', !why && await T.until(threw, 'lob'), why || await g(T, () => JSON.stringify([window.__in, window.__ev.map((e) => e.type), window.__g27.session.sim.state, document.querySelector('#touch').className])));
  await T.up(1);
  await pocket(T); await stickAt(T, 70, 0); const s = await T.spot('.t-RT'); await T.down(2, s.x, s.y); await T.sleep(1500);
  T.check('scramble: stick and SPRINT together', !s.why && await g(T, () => { const sim = window.__g27.session.sim, q = sim.players[sim.controlledId]; return Math.hypot(q.vx, q.vz) > 4; }), s.why || '');
  await T.up(2); await T.up(1);
  await pocket(T); a = await g(T, qb); await T.clear();
  await poke(T, { x: 700, y: 250 });
  T.check('a stray tap on the field does nothing', await g(T, () => !window.__g27.session.sim.passThrown && !window.__ev.some((e) => e.type === 'move')));
  for (const ms of [40, 500]) { // drag to aim (Settings)
    await pocket(T, { settings: { dragThrow: true } }); await T.clear();
    if (ms > 100) { const why = await T.tap('.t-kind'); T.check('LOB / BULLET switch', !why && await g(T, () => document.querySelector('.t-kind').textContent === 'BULLET'), why || ''); }
    await T.down(3, 700, 300); await T.sleep(250); await T.slide(3, 780, 260); await T.sleep(60); await T.up(3);
    T.check(`drag to aim throws a ${ms > 100 ? 'bullet' : 'lob'}`, await T.until((k) => window.__ev.some((e) => e.type === 'throw' && e.kind === k), ms > 100 ? 'bullet' : 'lob'));
  }
});

// ---- the ball carrier ----
/** Give the ball to a back in open field and make him yours. `near` puts one tackler that far ahead. */
const carry = async (T, { yardLine = 30 } = {}) => {
  await live(T, { play: 'run', yardLine });
  await T.sleep(300);
  await g(T, () => {
    const sim = window.__g27.session.sim, hb = sim.bySlot(sim.offIdx, 'RB') || sim.bySlot(sim.offIdx, 'FB');
    for (const d of sim.defense()) { d.x = sim.losX + sim.dir * 60; d.speedCap = 0.01; }
    for (const q of sim.offense()) if (q !== hb) q.speedCap = 0.01;
    hb.x = sim.losX - sim.dir * 3; hb.z = 0; hb.facing = sim.dir > 0 ? 0 : Math.PI; hb.engagement = null; hb.move = null; hb.moveCd = 0;
    sim.setRunner(hb, 'scramble'); sim.controlledId = hb.id;
  });
  await T.sleep(500);
};
const me = () => { const sim = window.__g27.session.sim; return sim.players[sim.controlledId]; };
const sawMove = (t) => window.__ev.some((e) => e.type === 'move' && e.kind === t);
const rest = (T) => g(T, () => { const sim = window.__g27.session.sim, p = sim.players[sim.controlledId]; p.move = null; p.moveCd = 0; p.queued = null; });
scene('ball carrier buttons', async (T) => {
  await carry(T);
  T.check('no overlaps running', !(await T.overlaps()).length, (await T.overlaps()).join('; '));
  for (const [sel, name, type, ms] of [['.t-A', 'STIFF ARM', 'stiffarm'], ['.t-B', 'SPIN', 'spin'], ['.t-Y', 'HURDLE', 'hurdle'], ['.t-X', 'DIVE tap', 'dive'], ['.t-X', 'DIVE held', 'dive', 600]]) {
    await carry(T);
    await press(T, name, sel, sawMove, { arg: type, ms });
  }
  await carry(T);
  const p = await T.spot('.t-RB'); await T.down(1, p.x, p.y); await T.sleep(300);
  T.check('COVER BALL held', !p.why && await g(T, () => { const s = window.__g27.session.sim; return s.players[s.controlledId].protect; }), p.why || '');
  await T.up(1); await T.sleep(200);
  T.check('COVER BALL let go', await g(T, () => { const s = window.__g27.session.sim; return !s.players[s.controlledId].protect; }));
  for (const [name, slideFar] of [['SPRINT', false], ['thumb pushed past the stick sprints', true]]) {
    await carry(T); await stickAt(T, 0, slideFar ? -220 : -70);
    let s = null; if (!slideFar) { s = await T.spot('.t-RT'); await T.down(2, s.x, s.y); }
    await T.sleep(900);
    T.check(name, await g(T, () => window.__g27.input.frame.rt > 0.5));
    if (s) await T.up(2);
    await T.up(1);
  }
  await carry(T); await stickAt(T, 0, -70); await T.clear();
  const why = await T.tap('.t-B');
  T.check('a move with the other thumb on the stick', !why && await moved(T, 'spin'), why || '');
  await T.up(1);
  await carry(T); await T.tap('.t-B'); await T.sleep(850); await press(T, 'a tap during the last move is held, not lost (hurdle)', '.t-Y', sawMove, { arg: 'hurdle' });
  await carry(T); await T.tap('.t-B'); await T.sleep(850); await press(T, 'a tap during the last move is held, not lost (dive)', '.t-X', sawMove, { arg: 'dive' });
});
const circle = async (T, x, y) => { await T.down(9, x, y); for (let k = 0; k <= 10; k++) { const a = -Math.PI / 2 + k * Math.PI * 1.5 / 10; await T.sleep(20); await T.slide(9, x + 140 * Math.cos(a), y + 140 * Math.sin(a)); } await T.sleep(60); await T.up(9); };
scene('ball carrier swipes', async (T) => {
  for (const [name, dx, dy, type] of [['swipe right to juke', 160, 0, 'juke'], ['swipe left to juke', -160, 0, 'juke'], ['swipe up to truck', 0, -160, 'truck'], ['swipe down for a dead leg', 0, 160, 'stopgo']]) {
    for (const ms of [90, 300]) {
      await carry(T); await T.clear();
      await T.swipe(700, 300, dx, dy, ms);
      T.check(`${name} (${ms} ms)`, await moved(T, type));
    }
  }
  await carry(T); await T.clear(); await circle(T, 700, 300);
  T.check('circle swipe to spin', await moved(T, 'spin'));
  await carry(T); await T.clear(); await stickAt(T, 0, -70); await T.swipe(900, 300, 160, 0); 
  T.check('swipe with the other thumb on the stick', await moved(T, 'juke'));
  await T.up(1);
  for (const [name, dx, dy] of [['a wobbly tap is no move', 12, 8], ['a short drag is no move', 40, 0]]) {
    await carry(T); await T.clear(); await T.swipe(700, 300, dx, dy, 90); await T.sleep(500);
    T.check(name, await g(T, () => !window.__ev.some((e) => e.type === 'move')));
  }
});
scene('taunt', async (T) => {
  await carry(T, { yardLine: 85 });
  await g(T, () => { const s = window.__g27.session.sim, p = s.players[s.controlledId]; p.x = s.dir * 35; s.losX = s.dir * 20; });
  await T.sleep(200);
  await press(T, 'TAUNT', '.t-ctx', () => { const s = window.__g27.session.sim; return !!s.players[s.controlledId].taunting; });
});

// ---- defense ----
const runner = (T, gap) => g(T, (gap) => {
  const sim = window.__g27.session.sim, hb = sim.bySlot(sim.offIdx, 'RB') || sim.bySlot(sim.offIdx, 'QB');
  const d = sim.players[sim.controlledId];
  for (const p of sim.players) if (p !== d && p !== hb) { p.speedCap = 0.01; p.x += p.team === sim.offIdx ? 0 : sim.dir * 30; }
  hb.x = sim.losX + sim.dir * 2; hb.z = 0; hb.speedCap = 0.01; sim.setRunner(hb, 'scramble'); if (sim.ball.state !== 'held') return false;
  d.x = hb.x + sim.dir * gap; d.z = 0; d.vx = d.vz = 0; d.engagement = null; d.move = null; d.moveCd = 0; d.facing = sim.dir > 0 ? Math.PI : 0;
  return true;
}, gap);
// With the runner on top of him the game runs slow: at full speed he could be tackling before a swipe was finished.
const defend = async (T, gap) => { await liveD(T); await T.sleep(400); await g(T, (v) => { window.__g27.speed = v; }, gap < 3 ? 0.25 : 1); await runner(T, gap); await T.sleep(150); };
const liveD = async (T) => { await T.start({ side: 'defense', play: 'run' }); await T.until(() => window.__g27.session.sim.state === 'live', null, 20000); };
const who = () => window.__g27.session.sim.controlledId;
const screenOf = (T, fn) => g(T, fn);
scene('defense before the snap', async (T) => {
  await T.start({ side: 'defense' });
  const p = await g(T, () => { const sim = window.__g27.session.sim, m = sim.defense().find((q) => q.id !== sim.controlledId && /CB|S$/.test(q.slot)), s = window.__g27.renderer.project(m.x, 1, m.z); return { x: s.x, y: s.y, id: m.id }; });
  await poke(T, p);
  T.check('tap a defender to be him', await g(T, who) === p.id);
  let was = await g(T, who); const why = await panel(T, 'B');
  T.check('PRE-PLAY next player (defense)', !why && was !== await g(T, who), why || '');
  for (const [b, want] of [['Y', 'menu'], ['X', 'menu'], ['A', 'dhot'], ['LT', 'adjust'], ['RB', 'adjust'], ['LB', 'adjust'], ['RS', 'adjust'], ['Right', 'subs']]) {
    await T.start({ side: 'defense' });
    const why = await panel(T, b);
    T.check(`PRE-PLAY ${b} opens (defense)`, !why && await g(T, mode) === want, why || '');
  }
  for (const [b, name] of [['Y', 'coverage'], ['A', 'hot route'], ['LT', 'all coverage']]) {
    await T.start({ side: 'defense' }); await panel(T, b);
    await press(T, `pick ${name} from the list (defense)`, '#audible .au-row', () => window.__ev.some((e) => e.type === 'audible'));
  }
  for (const b of ['shiftL', 'shiftR']) {
    await T.start({ side: 'defense' });
    await g(T, () => { const s = window.__g27.session.sim; s.controlledId = s.defense().find((q) => /LB/.test(q.slot)).id; });
    await T.clear(); const why = await panel(T, b);
    T.check(`PRE-PLAY ${b === 'shiftL' ? 'shift left' : 'shift right'}`, !why && await T.until(() => window.__ev.some((e) => e.type === 'audible' && e.play === 'Shift')), why || '');
  }
});
scene('defense live', async (T) => {
  await defend(T, 1.5); await press(T, 'HIT next to the runner dives', '.t-tackle', sawMove, { arg: 'tackle_dive' });
  await defend(T, 12);
  let a = await g(T, () => { const s = window.__g27.session.sim, p = s.players[s.controlledId]; return [p.x, p.z]; });
  await T.tap('.t-tackle'); await T.sleep(700);
  T.check('HIT from far off runs him at the runner', await g(T, (a) => { const s = window.__g27.session.sim, p = s.players[s.controlledId]; return Math.hypot(p.x - a[0], p.z - a[1]) > 1; }, a));
  await defend(T, 8); let was = await g(T, who); await T.clear(); const why = await T.tap('.t-sw'); await T.sleep(400);
  T.check('SWITCH', !why && was !== await g(T, who), why || '');
  await defend(T, 10); a = await g(T, () => { const s = window.__g27.session.sim, p = s.players[s.controlledId]; return [p.x, p.z]; });
  await stickAt(T, 70, 0); await T.sleep(800); await T.up(1);
  T.check('stick moves your defender', await g(T, (a) => { const s = window.__g27.session.sim, p = s.players[s.controlledId]; return Math.hypot(p.x - a[0], p.z - a[1]) > 1; }, a));
  await T.sleep(600);
  T.check('thumb off, he stops', await g(T, () => { const s = window.__g27.session.sim, p = s.players[s.controlledId]; return Math.hypot(p.vx, p.vz) < 0.5; }));
  await defend(T, 10); await stickAt(T, 70, 0); const s = await T.spot('.t-RT'); await T.down(2, s.x, s.y); await T.sleep(900);
  T.check('SPRINT on defense', !s.why && await g(T, () => window.__g27.input.frame.rt > 0.5), s.why || ''); await T.up(2); await T.up(1);
  for (const [name, dy, type] of [['swipe up to hit stick', -160, 'hitstick']]) { await defend(T, 1.6); await T.clear(); await T.swipe(700, 300, 0, dy); T.check(name, await moved(T, type)); }
  await defend(T, 1.6); await T.clear(); await T.swipe(700, 300, 0, 160);
  T.check('swipe down to cut the legs', await T.until(() => window.__in.includes('down') && window.__ev.some((e) => e.type === 'move')));
  await defend(T, 2); await T.clear();
  let p = await g(T, () => { const c = window.__g27.session.sim.carrier(), q = window.__g27.renderer.project(c.x, 1, c.z); return { x: q.x, y: q.y }; });
  await poke(T, p);
  T.check('tap the runner to dive at him', await moved(T, 'tackle_dive'));
  await defend(T, 12); was = await g(T, who);
  p = await g(T, () => { const sim = window.__g27.session.sim, m = sim.defense().find((q) => q.id !== sim.controlledId); m.x = sim.losX + sim.dir * 8; m.z = 8; return m.id; });
  await T.sleep(150);
  const at = await g(T, (id) => { const m = window.__g27.session.sim.players[id], q = window.__g27.renderer.project(m.x, 1, m.z); return { x: q.x, y: q.y }; }, p);
  await poke(T, at);
  T.check('tap a teammate to be him', await g(T, who) === p);
});
scene('defense: ball in the air and blocked', async (T) => {
  await T.start({ side: 'defense', play: 'pass' });
  await T.until(() => window.__g27.session.sim.state === 'live', null, 20000);
  const air = await T.until(() => window.__g27.session.sim.ball.state === 'air' && window.__g27.session.sim.ball.T > 0.6, null, 20000);
  if (!air) throw new Error('the CPU never threw');
  await T.clear(); let why = await T.tap('.t-tackle');
  T.check('PICK while the ball is in the air', !why && await T.until(() => { const s = window.__g27.session.sim; return s.ball.pickT?.has(s.controlledId) || s.players[s.controlledId].chaseT > s.t; }), why || '');
  await T.start({ side: 'defense', play: 'pass' });
  await g(T, () => { const s = window.__g27.session.sim; s.controlledId = s.defense().find((q) => /E$|DT/.test(q.slot)).id; });
  await T.until(() => window.__g27.session.sim.state === 'live', null, 20000);
  await stickAt(T, 0, 45); // lean into the man in front
  const blocked = await T.until(() => { const s = window.__g27.session.sim, p = s.players[s.controlledId]; return p.engagement?.d === p; }, null, 6000);
  await T.up(1);
  if (blocked) { await T.clear(); why = await T.tap('.t-rush'); T.check('RUSH off a blocker', !why && await T.until(() => window.__in.includes('GO')), why || ''); }
  else T.check('RUSH off a blocker', false, 'never got blocked');
});

// ---- kicks and returns ----
const meter = () => window.__g27.session.sim.meter?.phase;
scene('kicks', async (T) => {
  for (const [special, name] of [['st_fg', 'field goal'], ['st_punt', 'punt']]) {
    await T.start({ down: 4, special, yardLine: special === 'st_fg' ? 75 : 30 });
    await T.shot(`${name}-line`);
    const aim = await g(T, () => JSON.stringify(window.__g27.session.sim.kickAim ?? null));
    await stickAt(T, 60, 0); await T.sleep(500); await T.up(1);
    T.check(`stick aims the ${name}`, aim !== await g(T, () => JSON.stringify(window.__g27.session.sim.kickAim ?? null)));
    const press1 = await T.tap('.t-snap');
    T.check(`KICK starts the ${name} meter`, !press1 && await T.until(() => window.__g27.session.sim.meter?.phase === 'power'), press1 || '');
    await T.sleep(300); await T.tap('.t-snap'); await T.sleep(250); await T.tap('.t-snap');
    T.check(`three taps kick the ${name}`, await T.until(() => window.__g27.session.sim.state === 'live'));
  }
});
const hint = (T, b) => T.tap(`#hud .tap-opt:has(b.btn.${b})`); // the chips up top
scene('punt return', async (T) => {
  await T.start({ side: 'defense', down: 4, yardLine: 25 });
  const punting = await T.until(() => window.__g27.session.sim.ball.state === 'kick', null, 20000);
  if (!punting) throw new Error('the CPU did not punt');
  await T.sleep(300); await T.shot('punt-return');
  await T.clear(); const why = await hint(T, 'Y');
  T.check('FAIR CATCH', !why && await T.until(() => window.__ev.some((e) => e.type === 'fairCatchSignal')), why || '');
});

// ---- around the game ----
scene('pause', async (T) => {
  await T.start();
  await press(T, 'pause button', '.t-Menu', () => window.__g27.app === 'paused');
  await T.sleep(400);
  const why = await T.tap('#back-btn');
  T.check('BACK leaves the pause menu', !why && await T.until(() => window.__g27.app === 'game'), why || '');
});
scene('quick calls', async (T) => {
  for (const [b, name, kind] of [['Y', 'NO HUDDLE', 'nohuddle'], ['B', 'SPIKE', 'spike'], ['View', 'TIMEOUT', 'timeout']]) {
    await g(T, () => { const s = window.__g27; s.speed = 1; s.startGame({ ...s.prefs, side: 'home' }, { seed: 5, noIntro: true }); window.__ev = []; });
    let mine = false;
    for (let i = 0; i < 90 && !mine; i++) {
      mine = await g(T, () => { const s = window.__g27.session; if (!s) return false;
        if (s.needsHumanCall) s.humanChoose((s.offTeam === 0 ? window.__pb.listOffPlays().find((p) => p.type === 'run') : window.__pb.listDefPlays()[0]));
        return s.offTeam === 0 && s.state === 'presnap' && s.match.phase === 'scrimmage'; });
      if (!mine) { if (await g(T, () => !!document.querySelector('#touch.snap'))) await T.tap('.t-snap'); await g(T, () => { window.__g27.speed = 6; }); await T.sleep(700); }
    }
    await g(T, () => { window.__g27.speed = 1; });
    if (!mine) throw new Error('never got the ball');
    await T.sleep(2500); await T.tap('.t-snap');
    const up = await T.until(() => window.__g27.session.state === 'post', null, 30000);
    await T.sleep(700);
    // A close-up of the tackle hides the buttons until it ends, and its clock only runs while the field is drawn: end it.
    await g(T, () => { const sp = window.__g27.renderer.presentation.spot; if (sp) sp.t = sp.dur; });
    await T.sleep(200); await T.shot(`quick-${name}`);
    const why = await T.tap(`.t-quick [data-b="${b}"]`);
    T.check(name, up && !why && await T.until((k) => { const q = window.__g27.session.quick; const s = window.__g27.session; return k === 'timeout' ? q?.timeout != null || s.match.timeouts[0] < 3 : k === 'nohuddle' ? q?.kind === k || (s.state === 'presnap' && !s.needsHumanCall) : q?.kind === k || s.hurry === k; }, kind), why || '');
  }
});
scene('kneel the kickoff', async (T) => {
  let kicked = false;
  for (let i = 0; i < 90 && !kicked; i++) {
    if (i % 30 === 0) await g(T, ([side, seed]) => { const s = window.__g27; s.speed = 1; s.startGame({ ...s.prefs, side }, { seed, noIntro: true }); window.__ev = []; }, [i === 30 ? 'home' : 'away', 5 + i]); // whoever the toss gives the ball to
    kicked = await g(T, () => { const s = window.__g27.session; if (!s) return false;
      if (s.needsHumanCall) s.humanChoose(window.__pb.listDefPlays()[0]);
      return s.sim?.state === 'live' && s.sim.kick?.type === 'kickoff' && s.sim.ball.state === 'kick' && s.humanSide === 'defense'; });
    if (!kicked) { if (await g(T, () => !!document.querySelector('#touch.snap'))) await T.tap('.t-snap'); await T.sleep(300); }
  }
  if (!kicked) throw new Error('never received a kickoff');
  await T.sleep(200);
  const why = await hint(T, 'X');
  T.check('KNEEL in the end zone', !why && await T.until(() => { const s = window.__g27.session.sim; return s.players.some((p) => p.kneel); }), why || '');
});

// ---- thumbs that miss or come early ----
const stickXY = (T) => g(T, () => { const r = document.querySelector('.t-stick').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }; });
scene('stick thumbs', async (T) => {
  await carry(T); const s = await stickXY(T); await T.clear();
  await T.down(1, s.x + s.r + 50, s.y); await T.slide(1, s.x + s.r + 90, s.y); await T.sleep(500);
  T.check('a thumb just off the stick steers, no juke', await g(T, () => window.__g27.input.frame.lx > 0.5 && !window.__ev.some((e) => e.type === 'move')));
  await T.up(1);
  await T.start();
  await T.down(1, s.x, s.y); await T.sleep(700); // resting where the stick will be
  T.check('a resting thumb picks no receiver', !(await g(T, mode)));
  await T.tap('.t-snap'); await T.until(() => window.__g27.session.sim.state === 'live'); await noRush(T);
  await T.slide(1, s.x + 70, s.y); await T.sleep(500);
  T.check('a thumb down before the snap steers once it is live', await g(T, () => window.__g27.input.frame.lx > 0.5));
  await T.up(1); await T.sleep(100);
  T.check('and lets go', await g(T, () => window.__g27.input.frame.lx === 0));
});

// ---- the screens round a play ----
scene('option pitch', async (T) => {
  await T.start({ play: 'run' });
  const id = await g(T, () => window.__pb.listOffPlays().find((p) => p.run?.style === 'speed_option')?.id);
  await T.start({ special: id }); await T.tap('.t-snap');
  const up = await T.until(() => document.querySelector('.t-ctx.on-now')?.dataset.b === 'LB', null, 8000);
  await T.clear(); const why = await T.tap('.t-ctx');
  T.check('PITCH on the option', up && !why && await T.until(() => window.__ev.some((e) => e.type === 'pitch' || e.type === 'lateral')), why || (up ? '' : 'never offered'));
});
scene('touchdown celebration list', async (T) => {
  await carry(T, { yardLine: 95 });
  await g(T, () => { const s = window.__g27.session.sim, p = s.players[s.controlledId]; p.x = s.dir * 48; });
  await stickAt(T, 0, -70);
  const up = await T.until(() => !!document.querySelector('#celwheel:not(.hidden) .cl-row'), null, 15000);
  await T.up(1);
  const why = await T.tap('#celwheel .cl-row[data-pick="spike"]');
  T.check('pick a celebration', up && !why && await T.until(() => !!document.querySelector('#celwheel .cl-row.on[data-pick="spike"]')), why || (up ? '' : 'no list'));
});
const clockAt = () => window.__g27.replay.player.t;
scene('replay bar', async (T) => {
  await live(T);
  await T.sleep(5000); // a play to look at
  await g(T, () => window.__g27.startReplay());
  if (!await T.until(() => window.__g27.app === 'replay')) throw new Error('no replay');
  await T.sleep(600); await T.shot('replay');
  const cell = (b) => `#replay .rp-cell:has(b[data-b="${b}"])`;
  const playing = () => window.__g27.replay.playing;
  let was = await g(T, playing); let why = await T.tap(cell('A')); await T.sleep(300);
  T.check('replay play / pause', !why && was !== await g(T, playing), why || '');
  await g(T, () => { const r = window.__g27.replay; r.playing = false; r.t = r.duration / 2; });
  for (const [b, name, dir] of [['LT', 'rewind', -1], ['RT', 'fast forward', 1]]) {
    const a = await g(T, clockAt); const p = await T.spot(cell(b));
    if (!p.why) { await T.down(1, p.x, p.y); await T.sleep(1200); await T.up(1); }
    const moved1 = (await g(T, clockAt) - a) * dir;
    T.check(`replay ${name}, held`, !p.why && moved1 > 0.4, p.why || `moved ${moved1.toFixed(2)}s in 1.2s`);
  }
  why = await T.tap(cell('B'));
  T.check('replay Exit', !why && await T.until(() => window.__g27.app !== 'replay'), why || '');
});
scene('left handed', async (T) => {
  await g(T, () => document.body.classList.add('lefty'));
  try {
    await T.start();
    T.check('left handed: no overlaps before the snap', !(await T.overlaps()).length, (await T.overlaps()).join('; '));
    await T.tap('.t-snap'); await T.until(() => window.__g27.session.sim.state === 'live'); await noRush(T); await T.sleep(500);
    T.check('left handed: no overlaps with the QB', !(await T.overlaps()).length, (await T.overlaps()).join('; '));
    await press(T, 'left handed: throw', '.t-rec', threw, { arg: 'lob' });
    await carry(T);
    T.check('left handed: no overlaps running', !(await T.overlaps()).length, (await T.overlaps()).join('; '));
    await stickAt(T, 0, -70);
    await press(T, 'left handed: move with the stick held', '.t-B', sawMove, { arg: 'spin' });
    await T.up(1);
    await defend(T, 6);
    T.check('left handed: no overlaps on defense', !(await T.overlaps()).length, (await T.overlaps()).join('; '));
  } finally { await g(T, () => document.body.classList.remove('lefty')); }
});

// ---- career: one man, not the quarterback ----
scene('career receiver', async (T) => {
  await g(T, () => {
    const a = window.__g27, team = a.teams[a.prefs.home], wr = team.roster.filter((p) => p.pos === 'WR').sort((x, y) => y.ovr - x.ovr)[0];
    a.speed = 1; a.startGame({ ...a.prefs, side: 'home' }, { practice: { side: 'offense', yardLine: 30, down: 1, toGo: 10, after: 'reset' }, lockPlayer: wr.id, seed: 5, noIntro: true }); window.__ev = [];
    const s = a.session, t = s.tick.bind(s);
    s.tick = (dt, inp) => { t(dt, inp); window.__ev.push(...(s.sim?.events || []).map((e) => ({ ...e }))); };
  });
  const ready = await T.until(() => { const s = window.__g27.session; if (s.needsHumanCall) s.humanChoose(window.__pb.listOffPlays().find((p) => p.type === 'pass')); return s.state === 'presnap' && s.presnapT > 2.5; });
  if (await g(T, () => !!document.querySelector('#touch.snap'))) await T.tap('.t-snap'); // READY
  if (!ready || !await T.until(() => window.__g27.session.sim.state === 'live')) throw new Error('no career snap');
  const asked = await T.until(() => document.querySelector('.t-ctx.on-now')?.dataset.b === 'Y', null, 8000);
  await T.clear(); let why = await T.tap('.t-ctx');
  T.check('CALL FOR BALL', asked && !why && await T.until(() => window.__ev.some((e) => e.type === 'ballCall')), why || (asked ? '' : 'never offered'));
  // CATCH takes SNAP's place while the ball is coming to him.
  const coming = await T.until(() => { const s = window.__g27.session.sim; return document.querySelector('#touch.snap .t-snap')?.textContent === 'CATCH' || s.state === 'dead'; }, null, 12000);
  const shown = coming && await g(T, () => window.__g27.session.sim.state === 'live');
  if (shown) { await T.clear(); why = await T.tap('.t-snap'); }
  T.check('CATCH', shown && !why, why || (shown ? '' : 'the ball never came to him'));
});
