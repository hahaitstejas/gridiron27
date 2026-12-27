// Career: your own man's grade, snap by snap (pure logic). It starts where your last games left it, each snap moves it,
// and it decides how much the CPU quarterback looks your way (ai/qb.js, sim.cfg.favor).
export const START_GRADE = 65;

const LETTERS = [[90, 'A+'], [84, 'A'], [79, 'A-'], [74, 'B+'], [69, 'B'], [64, 'B-'], [58, 'C+'], [50, 'C'], [40, 'D']];
export const letterFor = (score) => LETTERS.find(([min]) => score >= min)?.[1] || 'F';

/** Yards of extra (or less) "open" the quarterback sees in you. */
export const favorBonus = (score) => Math.max(-1.2, Math.min(1.4, (score - START_GRADE) / 18));

/** Every tick of a live snap: who you blocked, and where you were as the ball left. */
export function watchSnap(sim, me, w) {
  if (me.engagement?.b === me) (w.blocked ||= new Set()).add(me.engagement.d.id);
  if (w.threw || !sim.passThrown || me.team !== sim.offIdx) return;
  w.threw = true;
  w.open = Math.min(...sim.players.filter((q) => q.team !== me.team && q.state !== 'down').map((q) => Math.hypot(q.x - me.x, q.z - me.z)));
  const k = me.task, path = k?.pts;
  if (!path?.length || sim.manual !== me.id) return; // the computer ran it: nothing to mark
  // Did you run the drawn line? Distance off it, and how far along it you got.
  let from = w.start || { x: me.x, z: me.z }, along = 0, len = 0, off = Infinity;
  for (const to of path) {
    const dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz);
    const u = l ? Math.max(0, Math.min(1, ((me.x - from.x) * dx + (me.z - from.z) * dz) / (l * l))) : 0;
    const d = Math.hypot(me.x - from.x - dx * u, me.z - from.z - dz * u);
    if (d < off) { off = d; along = len + l * u; }
    len += l; from = to;
  }
  w.ran = off <= 3 && along >= Math.min(len, 4.5 * sim.t) * 0.6;
}

/** The snap is over: what it did to your grade, and why. Null when nothing you did is worth marking. */
export function gradeSnap(sim, me, w) {
  const st = sim.stats, r = sim.result;
  if (!r || sim.isKick) return null;
  const marks = [];
  const add = (delta, why) => marks.push({ delta, why });
  const carried = st.receiver === me.id || r.carrierId === me.id;
  if (me.team !== sim.offIdx) {
    if (st.intBy === me.id) add(14, 'Interception');
    else if (r.sack && st.tackler === me.id) add(10, 'Sack');
    else if (st.tackler === me.id) add(r.yards <= 3 ? 6 : 3, 'Tackle');
    else if (st.pdBy === me.id) add(7, 'Pass broken up');
    else if (w.threw && st.target != null && r.complete && w.covering === st.receiver) add(-5, 'Your man caught it');
  } else if (me.slot === 'QB') {
    if (r.interception) add(-12, 'Intercepted');
    else if (r.sack) add(-4, 'Sacked');
    else if (r.touchdown === sim.offIdx) add(10, 'Touchdown');
    else if (r.complete) add(r.yards >= 15 ? 6 : 3, 'Completion');
    else if (r.incomplete) add(-2, 'Incomplete');
    else if (r.carrierId === me.id) add(r.yards >= 5 ? 4 : 0, 'Run');
  } else {
    if (carried && st.fumbleBy === me.id) add(-15, 'Fumble');
    else if (carried && !r.interception) add(r.touchdown === sim.offIdx ? 12 : r.yards >= 12 ? 8 : r.yards >= 4 ? 5 : r.yards > 0 ? 2 : -2, st.receiver === me.id ? 'Catch' : 'Run');
    else if (st.target === me.id && r.incomplete && st.pdBy == null) add(-4, 'No catch');
    const route = sim.offPlay.type !== 'run' && (w.route || w.ran !== undefined);
    if (route && w.threw) {
      if (w.ran === false) add(-5, 'Left your route');
      else {
        if (w.ran) add(3, 'Good route');
        if (w.open >= 3) add(3, 'Got open');
        else if (w.open < 1.2 && st.target !== me.id) add(-2, 'Covered up');
      }
    } else if (!route && !carried && me.slot !== 'QB') {
      if (st.pancakes?.includes(me.id)) add(9, 'Pancake block');
      else if (w.blocked?.has(st.tackler)) add(-6, 'Your man made the tackle');
      else if (w.blocked) add(4, 'Good block');
      else add(-3, 'Missed your block');
    }
  }
  if (!marks.length) return null;
  return { delta: marks.reduce((a, m) => a + m.delta, 0), why: marks.map((m) => m.why).join(', ') };
}

/** A new score after a snap. */
export const nextGrade = (score, delta) => Math.max(0, Math.min(100, score + delta));
