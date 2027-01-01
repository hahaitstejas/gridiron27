// Skills drills (pure logic): a short practice session with fixed reps, plays the drill picks, a score per rep and
// bronze / silver / gold medals. The session runs them as practice (`settings.drill = { id }`): `drillPlays()`
// supplies both play calls, `drillControl()` hands the human the right player, `drillScore()` scores each rep.
// Medal lines come from the CPU doing the drill (tools: settings.drillAuto): a CPU-level rep is about silver.
import { listOffPlays, listDefPlays, getOffPlay, getDefPlay } from '../data/playbook.js';

const passPlays = () => listOffPlays().filter((p) => p.type === 'pass' && !p.custom && !/screen/.test(p.id));
const runPlays = () => listOffPlays().filter((p) => p.type === 'run' && !p.custom && (p.run?.carrier || 'RB') !== 'QB');
const zoneDefs = () => listDefPlays().filter((p) => !p.custom && p.coverage === 'zone' && !p.blitz);
const manDefs = () => listDefPlays().filter((p) => !p.custom && p.coverage === 'man');
const baseDefs = () => listDefPlays().filter((p) => !p.custom && !/goal|gl_/i.test(p.id));
const pick = (list, i) => list[(i * 7 + 3) % list.length];

export const DRILLS = {
  passing: {
    name: 'Passing Targets', side: 'offense', reps: 10, yardLine: 30, pickable: 'pass',
    desc: 'Ten dropbacks against zone coverage. Completions score by yards; touchdowns and big plays score big, picks cost you.',
    medals: [800, 1300, 1700],
    plays: (i) => ({ off: pick(passPlays(), i), def: pick(zoneDefs(), i + 2) }),
  },
  rushing: {
    name: 'Rushing Gauntlet', side: 'offense', reps: 10, yardLine: 30, pickable: 'run',
    desc: 'Ten carries into a loaded box. Yards, broken tackles and touchdowns score; lost yards count against you.',
    medals: [500, 900, 1400],
    plays: (i) => ({ off: pick(runPlays(), i), def: pick(baseDefs(), i + 5) }),
  },
  kicking: {
    name: 'Kicking Challenge', side: 'offense', reps: 8,
    distances: [25, 30, 35, 40, 45, 48, 51, 55],
    desc: 'Eight field goals from 25 to 55 yards. Every make scores, the long ones score more.',
    medals: [700, 1100, 1350],
    plays: () => ({ off: getOffPlay('st_fg'), def: getDefPlay('st_fg_block') }),
  },
  passRush: {
    name: 'Pass Rush', side: 'defense', reps: 8, yardLine: 35, control: ['RE', 'LE', 'ROLB', 'LOLB'],
    desc: 'You are the edge rusher on eight passing downs. Sacks score big, pressure and hurried throws score too.',
    medals: [250, 550, 900],
    plays: (i) => ({ off: pick(passPlays(), i + 1), def: pick(zoneDefs(), i) }),
  },
  coverage: {
    name: 'Lockdown Coverage', side: 'defense', reps: 8, yardLine: 35, control: ['LCB', 'RCB', 'CB'],
    desc: 'You are the corner in man coverage. Incompletions and interceptions score; every yard allowed costs you.',
    medals: [300, 650, 1000],
    plays: (i) => ({ off: pick(passPlays(), i + 4), def: pick(manDefs(), i) }),
  },
  tackling: {
    name: 'Open-Field Tackling', side: 'defense', reps: 8, yardLine: 35, control: ['MLB'],
    desc: 'You are the middle linebacker. A back gets the ball in space: make the tackle and hold the gain down. Yards allowed cost you.',
    medals: [300, 600, 900],
    plays: (i) => ({ off: pick(runPlays(), i + 2), def: pick(baseDefs(), i + 1) }),
  },
};

export const DRILL_IDS = Object.keys(DRILLS);

// How to Play (UPDATE 6.1, the user's tutorial): four short lessons on the same machinery. Each one repeats (up to `reps`
// tries) until its goal is done once; `tips` show in the drill bar while you play (keyboard keys in brackets).
const firstOf = (ids, all) => ids.map((id) => all.find((p) => p.id === id)).find(Boolean) || all[0];
export const LESSONS = {
  t_run: {
    name: 'Run the Ball', lesson: 1, side: 'offense', reps: 5, yardLine: 30, tutorial: true, medals: [1, 1, 1],
    desc: 'Snap the ball, take the handoff and run behind your blockers.',
    touchTips: ['Tap SNAP to start the play', 'Move with the stick and hold SPRINT. Swipe sideways to juke', 'Goal: gain 4 yards on a carry'],
    tips: ['A (Space) at the line snaps the ball', 'Steer the runner with the left stick (WASD), hold RT (Shift) to sprint', 'Goal: gain 4 yards on a carry'],
    plays: () => ({ off: firstOf(['singleback-doubles-2-te__duo-right', 'gun-doubles-back-right-te-right__inside-zone-left'], runPlays()), def: firstOf(['4-3-over__cover-2'], baseDefs()) }),
    goal: (r) => (r.yards || 0) >= 4 && !r.fumbleLost,
    miss: (r) => (r.fumbleLost ? 'Fumble: keep the ball tucked' : `${Math.round(r.yards || 0)} yds: follow your blockers, then cut up the field`),
  },
  t_pass: {
    name: 'Throw a Pass', lesson: 2, side: 'offense', reps: 5, yardLine: 30, tutorial: true, medals: [1, 1, 1],
    desc: 'Drop back, find an open receiver and hit him.',
    touchTips: ['Tap SNAP to start the play', 'Tap the number of an open man. Hold it for a hard throw', 'He catches it by himself. There is no catch button', 'Goal: complete a pass to an open man'],
    tips: ['Snap with A (Space). Every receiver has a button over him', 'Press his button to throw: a tap lobs it, holding it fires a bullet', 'He catches it by himself. While it is in the air, A, X or Y can pick how (your choice)', 'Goal: complete a pass (an open man, not one with a defender on him)'],
    mouseTips: ['Snap with A (Space). Every receiver has a number over him', 'Press his number, or click it: a tap lobs it, holding it fires a bullet', 'He catches it by himself. There is no catch key', 'Goal: complete a pass (an open man, not one with a defender on him)'],
    plays: () => ({ off: firstOf(['singleback-doubles-2-te__curls-z-curl', 'gun-doubles-back-right-te-right__mesh-z-out'], passPlays()), def: firstOf(['4-3-over__cover-3-sky-right'], zoneDefs()) }),
    goal: (r) => !!r.complete && !r.interception,
    miss: (r) => (r.interception ? 'Intercepted: throw to the man with space around him' : r.sack ? 'Sacked: throw sooner' : 'Incomplete: throw to a man with nobody near him'),
  },
  t_tackle: {
    name: 'Make a Tackle', lesson: 3, side: 'defense', reps: 5, yardLine: 35, tutorial: true, control: ['MLB'], medals: [1, 1, 1],
    desc: 'Play middle linebacker: read the run and bring the ball carrier down.',
    touchTips: ['You are the linebacker with the ring under him', 'Tap HIT to go get him', 'Goal: make the tackle yourself'],
    tips: ['You are the linebacker with the ring under him', 'Left stick to move, RT (Shift) to sprint at the ball carrier', 'Run through him to tackle; A (Space) breaks down under control, X (C) dives. Goal: make the tackle yourself'],
    plays: () => ({ off: firstOf(['singleback-doubles-2-te__duo-right', 'gun-doubles-back-right-te-right__inside-zone-left'], runPlays()), def: firstOf(['4-3-over__cover-2'], baseDefs()) }),
    goal: (r, drill) => r.tackler === drill.me, // your own tackle: it passed with the thumbs off the screen (tester, Dec 27)
    miss: (r) => `${Math.round(r.yards || 0)} yds: sprint to where the runner is going, not where he is`,
  },
  t_kick: {
    name: 'Kick a Field Goal', lesson: 4, side: 'offense', reps: 5, tutorial: true, distances: [30, 30, 30, 30, 30], medals: [1, 1, 1],
    desc: 'The three-press kick meter, from 30 yards.',
    touchTips: ['Tap to start the meter, tap again at the top', 'Tap once more on the line as the needle comes down', 'Move the stick to aim. Goal: make the kick'],
    tips: ['A (Space) starts the meter, the same again at the top sets the power', 'Once more as the needle comes back down to the line: that is accuracy', 'Left stick aims. Goal: make the kick'],
    plays: () => ({ off: getOffPlay('st_fg'), def: getDefPlay('st_fg_block') }),
    goal: (r) => !!r.fgGood,
    miss: () => 'No good: stop the needle right on the line on the way back',
  },
};
export const LESSON_IDS = Object.keys(LESSONS);
/** A drill or a lesson by id. */
export const drillDef = (id) => DRILLS[id] || LESSONS[id];
export const MEDALS = ['Bronze', 'Silver', 'Gold'];

export function newDrill(id, pick = false) {
  if (!drillDef(id)) throw new Error(`Unknown drill ${id}`);
  return { id, rep: 0, score: 0, log: [], done: false, pick: pick && !!drillDef(id).pickable };
}

/** The practice situation for the next rep (kicking moves back each rep). */
export function drillSpot(drill) {
  const d = drillDef(drill.id);
  if (d.distances) return { yardLine: 117 - d.distances[Math.min(drill.rep, d.distances.length - 1)], down: 4, toGo: 10 };
  return { yardLine: d.yardLine, down: d.side === 'defense' ? 3 : 1, toGo: d.side === 'defense' ? 7 : 10 };
}

export function drillPlays(drill) { return drillDef(drill.id).plays(drill.rep); }

/** Give the human the drill's player (the edge rusher, the corner). */
export function drillControl(sim, drill) {
  const want = drillDef(drill.id).control;
  drill.me = -1;
  if (!want) return;
  for (const slot of want) {
    const p = sim.bySlot(sim.defIdx, slot);
    if (p) { drill.me = p.id; if (sim.humanTeam !== null) sim.controlledId = p.id; return; }
  }
}

/** Track what the scoring needs while the rep runs (pressure on the QB, the human's man, broken tackles). */
export function drillWatch(sim, drill, events) {
  const w = (drill.watch ||= { pressure: false, broken: 0 });
  const me = sim.players[drill.me];
  const qb = sim.bySlot(sim.offIdx, 'QB');
  if (drill.id === 'passRush' && me && qb && !sim.passThrown && Math.hypot(me.x - qb.x, me.z - qb.z) < 1.6) w.pressure = true;
  for (const e of events) if (e.type === 'brokenTackle') w.broken++;
}

/** Points for a finished rep: { pts, text }. */
export function drillScore(drill, r, sim) {
  // Stick never touched (the phone's auto defense was still driving someone): a tackle by your man is not yours.
  if (drill.me >= 0 && sim?._auto != null && r.tackler === drill.me) r = { ...r, tackler: null };
  const w = drill.watch || { pressure: false, broken: 0 };
  drill.watch = null;
  const yds = Math.round(r.yards || 0);
  const td = r.touchdown !== null && r.touchdown !== undefined && r.touchdown === r.offTeam;
  let pts = 0, text = '';
  const L = LESSONS[drill.id];
  if (L) {
    const ok = !!L.goal(r, drill, w);
    pts = ok ? 1 : 0; text = ok ? 'Done!' : L.miss(r);
    drill.score += pts;
    drill.log.push({ rep: drill.rep + 1, pts, text });
    drill.rep++;
    drill.passed = ok;
    drill.done = ok || drill.rep >= (drill.reps || L.reps);
    return { pts, text };
  }
  switch (drill.id) {
    case 'passing':
      if (r.interception) { pts = -150; text = 'Intercepted'; }
      else if (r.sack) { pts = -50; text = `Sacked (${yds})`; }
      else if (r.complete) { pts = 50 + Math.max(0, yds) * 5 + (td ? 150 : 0) + (yds >= 20 ? 50 : 0); text = td ? `Touchdown, ${yds} yds` : `Complete, ${yds} yds`; }
      else if (r.passAttempt) { text = 'Incomplete'; }
      else { pts = Math.max(-50, yds * 5); text = `Scramble, ${yds} yds`; }
      break;
    case 'rushing':
      pts = yds * 10 + w.broken * 40 + (td ? 200 : 0) - (r.fumbleLost ? 150 : 0);
      text = `${yds} yds${w.broken ? `, ${w.broken} broken tackle${w.broken > 1 ? 's' : ''}` : ''}${td ? ', touchdown' : ''}${r.fumbleLost ? ', fumble' : ''}`;
      break;
    case 'kicking': {
      const dist = DRILLS.kicking.distances[drill.rep] || 0;
      pts = r.fgGood ? 100 + (dist - 25) * 5 : 0;
      text = `${dist} yds: ${r.fgGood ? 'Good' : 'No good'}`;
      break;
    }
    case 'passRush': {
      const meSack = r.sack && r.tackler === drill.me;
      if (meSack) { pts = 400; text = 'Sack!'; }
      else if (r.sack) { pts = 150; text = 'Team sack'; }
      else if (w.pressure) { pts = r.complete ? 100 : 200; text = r.complete ? 'Pressure' : 'Pressure, incomplete'; }
      else if (r.interception) { pts = 150; text = 'Interception'; }
      else { pts = r.complete ? 0 : 50; text = r.complete ? `Completed, ${yds} yds` : 'Incomplete'; }
      break;
    }
    case 'tackling': {
      const mine = r.tackler === drill.me;
      pts = td ? -150 : Math.max(-100, 150 - Math.max(0, yds) * 20 + (yds < 0 ? -yds * 20 : 0)) + (mine ? 60 : 0);
      text = td ? `Touchdown allowed, ${yds} yds` : `${mine ? 'Your tackle' : 'Team tackle'}, ${yds} yds`;
      break;
    }
    case 'coverage': {
      const meINT = r.interception && r.intBy === drill.me;
      if (r.interception) { pts = meINT ? 500 : 250; text = meINT ? 'Your interception!' : 'Interception'; }
      else if (r.sack) { pts = 100; text = 'Coverage sack'; }
      else if (r.complete) { pts = -Math.min(200, Math.max(0, yds) * 5); text = `Allowed ${yds} yds`; }
      else { pts = 150; text = 'Incomplete'; }
      break;
    }
  }
  drill.score += pts;
  drill.log.push({ rep: drill.rep + 1, pts, text });
  drill.rep++;
  drill.done = drill.rep >= DRILLS[drill.id].reps;
  return { pts, text };
}

/** Medal index (0 bronze, 1 silver, 2 gold) or -1. */
export function medalFor(id, score) {
  const m = DRILLS[id].medals;
  return score >= m[2] ? 2 : score >= m[1] ? 1 : score >= m[0] ? 0 : -1;
}
