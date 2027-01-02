import { frontBonus } from '../ai/defense.js';
// Offensive line blocking, pass rush and block shedding.
import { has } from '../data/traits.js';
import { clamp } from '../core/math.js';
import { GOAL_X } from '../core/constants.js';
import { lbs } from './contact.js';
import { addFoul, foulRate, rollReturnFoul } from './fouls.js';
const ENGAGE_DIST = 1.05;
const CONTACT_DIST = 0.85;

const BLOCKER_TASKS = new Set(['pass_block', 'run_block', 'stalk', 'escort', 'kr_block', 'screen_wall']);

export function canBlock(sim, b) {
  return b.team === sim.possTeam && b.state === 'active' && !b.engagement && BLOCKER_TASKS.has(b.task?.type) && b.id !== sim.ball.carrier
    && !(b.slot === 'C' && sim.ball.state === 'snap' && sim.t < 0.15); // JD7: a shotgun center gets his head up a beat late
}

/**
 * A lineman released on a screen (task screen_wall) lets the rushers go by on his way out (the screen invites them in);
 * before the catch he only takes on defenders downfield, between him and the screen (a backer or a corner flowing to it).
 * Before Dec 2026 the blocking pass re-grabbed the rusher he had just let go every tick, so the wall never formed.
 */
export function screenWallMayBlock(sim, b, d) {
  if (b.task?.type !== 'screen_wall' || sim.ballLiveRun) return true;
  return sim.toLocal(d.x, d.z).down > 1.2 && sim.toLocal(b.x, b.z).down > 0.3;
}

export function canBeBlocked(sim, d) {
  // Field goal protection blocks inside-out: the human's end man outside the wing (B1/B8) comes free, the long way round.
  // Not every time, though: the wing gets a hand on him on a good share of snaps (decided once per kick, by the
  // rusher's get-off against the wing's pass blocking), which costs him the half second he needed.
  if (sim.kick?.type === 'fg' && !sim.kick.launched && (d.slot === 'B1' || d.slot === 'B8') && sim.isHumanControlled(d)) {
    const k = sim.kick;
    if (k.edgeChip === undefined) {
      const wing = sim.players.filter((o) => o.team === sim.offIdx && o.task?.type === 'pass_block')
        .sort((a, b) => Math.hypot(a.x - d.x, a.z - d.z) - Math.hypot(b.x - d.x, b.z - d.z))[0];
      const edge = (sim.R(d, 'passRush') + sim.R(d, 'speed')) / 2 - (wing ? sim.R(wing, 'passBlock') : 60);
      k.edgeChip = sim.rng.next() < Math.max(0.3, Math.min(0.75, 0.55 - edge * 0.008));
    }
    if (!k.edgeChip) return false;
  }
  if (sim.kick?.type === 'punt' && !sim.kick.launched && d.task?.free) return false; // the overload man comes clean
  return d.team !== sim.possTeam && d.state === 'active' && !d.engagement && d.noEngageT <= 0;
}

function turnTo(p, a, dt) {
  let da = a - p.facing;
  while (da > Math.PI) da -= 2 * Math.PI;
  while (da < -Math.PI) da += 2 * Math.PI;
  const m = 15 * dt;
  p.facing += Math.max(-m, Math.min(m, da));
}

export function engage(sim, b, d, mode) {
  // They meet with the momentum they came in with: the pair moves on together, closes up and turns.
  const mb = lbs(b), md = lbs(d), x = d.x - b.x, z = d.z - b.z, gap = Math.hypot(x, z) || 1, wx = d.vx - b.vx, wz = d.vz - b.vz;
  const e = { b, d, t: 0, mode, helpers: [], bal: 0, vx: (b.vx * mb + d.vx * md) / (mb + md), vz: (b.vz * mb + d.vz * md) / (mb + md), gap, gapV: (wx * x + wz * z) / gap, spin: (x * wz - z * wx) / (gap * gap),
    rep: mode === 'run' && sim.offPlay.run?.style !== 'draw' ? sim.rng.gauss(GOAL_X - sim.losX * sim.dir <= 4 ? 15 : 0, 10) : 0 }; // who got the better first step: without it the same two men fight the same rep every run, and nobody is ever stuffed
  b.engagement = e;
  d.engagement = e;
  sim.engagements.push(e);
  sim.emit('engage', { b: b.id, d: d.id });
  // EC3: a lead blocker meeting a linebacker downhill in the hole: a collision that stops both dead (sound / a beat).
  const cv = Math.hypot(b.vx - d.vx, b.vz - d.vz);
  if (b.task?.type === 'run_block' && (b.pos === 'FB' || b.pos === 'HB') && (d.pos === 'MLB' || d.pos === 'OLB') && cv > 7) {
    b.vx *= 0.2; b.vz *= 0.2; d.vx *= 0.2; d.vz *= 0.2;
    sim.emit('leadHit', { b: b.id, d: d.id, power: Math.min(1, (cv - 7) / 6) });
  }
  return e;
}

export function updateBlocking(sim, dt) {
  // Ball on the ground after a fumble: everybody lets go and goes for it (play.js chaseLooseBall).
  if (sim.ball.state === 'loose' && sim.ball.looseFrom !== undefined) {
    while (sim.engagements.length) sim.breakEngagement(sim.engagements[0]);
    return;
  }
  // Form new engagements: blockers who are touching a defender they want to block.
  for (const b of sim.players) {
    if (!canBlock(sim, b)) continue;
    const tgtId = b.task.target;
    // Kick protection: everyone holds a gap, so they pick up rushers a little wider.
    let best = null, bd = sim.kick && !sim.kick.launched ? 1.45 : ENGAGE_DIST;
    for (const d of sim.players) {
      if (!canBeBlocked(sim, d)) continue;
      const dist = Math.hypot(d.x - b.x, d.z - b.z);
      if (dist < bd && (tgtId === undefined || tgtId === d.id || dist < 0.9) && screenWallMayBlock(sim, b, d)) { bd = dist; best = d; }
    }
    if (best) {
      const mode = (sim.offPlay.type === 'pass' || (sim.kick && !sim.kick.launched)) && !sim.ballLiveRun ? 'pass' : 'run';
      engage(sim, b, best, mode);
    }
  }
  // Double teams: a free pass blocker adjacent to an engaged rusher helps (not on kicks: everyone has a gap) — unless a
  // rusher is coming free at the quarterback (a blitzer from out wide), who is his first job (UPDATE 5.1).
  const qb = sim.bySlot(sim.offIdx, 'QB');
  const freeRusher = qb && !sim.passThrown && sim.players.some((d) => d.team !== sim.offIdx && d.state === 'active' && !d.engagement
    && Math.hypot(d.x - qb.x, d.z - qb.z) < 9 && (d.x - qb.x) * sim.dir > 0.5);
  if (freeRusher) for (const e of sim.engagements) {
    // Release helpers to go get him (once the double team is underway).
    for (const h of [...e.helpers]) if (h.task?.type === 'pass_block' && h.task.target === undefined && e.t > 0.25) { e.helpers.splice(e.helpers.indexOf(h), 1); h.engagement = null; h.task.target = -1; }
  }
  for (const b of sim.kick || freeRusher ? [] : sim.players) {
    if (!canBlock(sim, b) || b.task.type !== 'pass_block' || b.task.target !== undefined) continue;
    for (const e of sim.engagements) {
      if (e.helpers.length || Math.hypot(e.d.x - b.x, e.d.z - b.z) > ENGAGE_DIST) continue;
      e.helpers.push(b);
      b.engagement = e;
      break;
    }
  }

  runCombos(sim);
  for (const e of [...sim.engagements]) updateEngagement(sim, e, dt);
  spreadPairs(sim, dt);
}

const LANE = 1, SEAL = 0.4, PAIR_ROOM = { pass: 2.1, run: 1.5 }; // runs wider than this gave half a yard a carry away
/** Two blocks on top of each other drew as one pile of bodies: neighbours ease apart sideways. */
function spreadPairs(sim, dt) {
  if (sim.kick) return;
  const list = sim.engagements;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const p = list[i], q = list[j];
    const dx = (p.b.x + p.d.x - q.b.x - q.d.x) / 2, dz = (p.b.z + p.d.z - q.b.z - q.d.z) / 2;
    const room = PAIR_ROOM[p.mode];
    if (Math.abs(dx) > 1.2 || Math.abs(dz) >= room) continue;
    const step = Math.min((room - Math.abs(dz)) / 2, dt) * (Math.sign(dz) || (p.b.id < q.b.id ? 1 : -1));
    for (const [e, k] of [[p, step], [q, -step]]) for (const m of [e.b, e.d, ...e.helpers]) { m.z += k; m.vz = (m.z - m.pz) / dt; }
  }
}

const LB_POS = new Set(['MLB', 'OLB']);
/**
 * FD2 / FD9: zone runs: a guard / center with nobody on him helps his neighbour on a down lineman (a combo), then climbs to
 * the backer once he flows within 3.5 yds (or after 0.35 s), so the double team never holds both men on one defender.
 */
function runCombos(sim) {
  if (sim.kick || sim.offPlay.run?.scheme !== 'zone') return;
  for (const e of sim.engagements) {
    for (const h of [...e.helpers]) {
      if (!h.task?.combo) continue;
      const lb = sim.players.find((q) => q.team !== h.team && LB_POS.has(q.pos) && q.state === 'active' && !q.engagement && Math.hypot(q.x - h.x, q.z - h.z) < 3.5);
      if (!lb && e.t < 0.35) continue;
      if (e.bal > 2 && e.t < 0.8) continue; // IE3: don't climb off a down lineman who is still winning; seal him first
      e.helpers.splice(e.helpers.indexOf(h), 1);
      h.engagement = null; h.task.combo = false; h.task.climbed = true;
      if (lb) h.task.target = lb.id;
    }
  }
  if (sim.t > 0.8) return;
  for (const b of sim.players) {
    if (!canBlock(sim, b) || b.task.type !== 'run_block' || b.task.pull || b.task.climbed || !(b.slot === 'LG' || b.slot === 'C' || b.slot === 'RG')) continue;
    for (const e of sim.engagements) {
      if (e.mode !== 'run' || e.helpers.length || (e.d.pos !== 'DT' && e.d.pos !== 'DE') || Math.hypot(e.d.x - b.x, e.d.z - b.z) > ENGAGE_DIST) continue;
      e.helpers.push(b); b.engagement = e; b.task.combo = true;
      break;
    }
  }
}

function updateEngagement(sim, e, dt) {
  const { b, d } = e;
  if (b.state !== 'active' || (d.state !== 'active' && d.state !== 'engaged')) { sim.breakEngagement(e); return; }
  e.t += dt;
  const rng = sim.rng;
  const pass = e.mode === 'pass';
  const carrier = sim.carrier();

  // Power contest.
  const dPow = (pass ? sim.R(d, 'passRush') : sim.R(d, 'blockShed')) * 0.6 + sim.R(d, 'strength') * 0.4 + d.bulk * 6 + e.rep;
  let bPow = (pass ? sim.R(b, 'passBlock') : sim.R(b, 'runBlock')) * 0.6 + sim.R(b, 'strength') * 0.4 + b.bulk * 6;
  for (const h of e.helpers) bPow += ((pass ? sim.R(h, 'passBlock') : sim.R(h, 'runBlock')) * 0.6 + sim.R(h, 'strength') * 0.4) * (h.task?.combo ? 0.3 : 0.55); // a zone combo is a chip on the way to the backer
  // A user who keeps working (stick held) gets a little extra leverage.
  // Brick Wall linemen hold up in pass protection.
  const diff = dPow - bPow + frontBonus(sim, d, pass) + rng.gauss(0, 4) + (d.userActive && sim.isHumanControlled(d) ? 5 : 0) - (b.userPush && sim.isHumanControlled(b) ? 5 * b.userPush : 0) - (pass && has(b, 'brickWall') ? 6 : 0)
    + (b.slot === 'C' && e.t < 0.3 && !sim.kick ? 3 : 0) // DE5: the center snaps, then steps: a nose right over him gets the first punch
    - (!pass && e.t < 0.6 && sim.down >= 3 && sim.firstDownX != null && (sim.firstDownX - sim.losX) * sim.dir <= 1.2 ? 2 : 0); // MD8: short yardage on 3rd / 4th: the line fires off
  e.bal = e.bal * 0.95 + diff * 0.05;

  // Where the defender wants to go.
  let gx, gz;
  const qb = sim.bySlot(sim.offIdx, 'QB');
  if (carrier) { gx = carrier.x; gz = carrier.z; } else if (qb) { gx = qb.x; gz = qb.z; } else { gx = b.x; gz = b.z; }
  const mx = (b.x + d.x) / 2, mz = (b.z + d.z) / 2;
  // Pocket shape: still well in front of the passer, a pair is walked back down its own lane, not in toward one spot.
  if (pass && !carrier && qb && !sim.kick) gz += (mz - gz) * clamp(((mx - gx) * sim.dir - 1) / 3, 0, 1) * LANE;
  let ux = gx - mx, uz = gz - mz;
  const ul = Math.hypot(ux, uz) || 1;
  ux /= ul; uz /= ul;

  let speed;
  if (pass) {
    // Pocket slowly collapses when the rusher wins, holds when the blocker wins.
    speed = Math.max(0.08, Math.min(2.2, 1.2 + e.bal * 0.04)); // blockers give ground: at 0.6 a beaten block was still 8 yds from the QB and the ball was gone first
  } else {
    // Run blocking drives the defender toward the blocker's drive direction.
    const drive = b.task?.drive || { x: sim.dir, z: 0 };
    const push = Math.max(-1.6, Math.min(1.4, -e.bal * 0.06 - 0.2));
    // push > 0 means blocker winning: move along drive vector instead of toward the goal.
    if (push > 0) {
      // Open a lane: a winning blocker turns his man out, away from where the run is meant to hit.
      const aim = sim.offPlay.run?.aim, hole = aim ? sim.toWorld(0, aim[1]).z : sim.ballZ;
      ux = drive.x; uz = drive.z + (sim.kick || b.team !== sim.offIdx ? 0 : Math.sign(mz - hole) * SEAL);
      const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; speed = push;
    } else { speed = -push; }
  }
  // feet change the pair's speed at a human rate, never at once
  const ex = ux * speed - e.vx, ez = uz * speed - e.vz, el = Math.hypot(ex, ez), acc = el > 1e-6 ? Math.min(1, PAIR_ACC * dt / el) : 0;
  e.vx += ex * acc; e.vz += ez * acc;
  const nmx = mx + e.vx * dt, nmz = mz + e.vz * dt;

  // Keep the pair facing each other across the contact axis; rotate the axis slightly as the defender works.
  let ax = d.x - b.x, az = d.z - b.z;
  const al = Math.hypot(ax, az) || 1;
  ax /= al; az /= al;
  // Defender rotates around the blocker toward his goal when winning.
  const side = Math.sign((gx - mx) * az - (gz - mz) * ax) || 1;
  let rot = Math.min(Math.max(0, e.bal) * 0.004 * 60, 2.6) * side * dt; // TC1: at most 2.6 rad/s round him (a winning blitzer used to whip round a back at up to 7)
  e.spin += ((e.off ? 4.5 * side : rot / dt) - e.spin) * Math.min(1, dt * 9); rot = e.spin * dt;
  e.gapV += (((e.off ? 1 : CONTACT_DIST) - e.gap) * 150 - e.gapV * 20) * dt; // arms give, then lock out
  const gap = e.gap = clamp(e.gap + e.gapV * dt, 0.7, 1.3);
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const nax = ax * cr - az * sr, naz = ax * sr + az * cr;
  b.x = nmx - nax * gap / 2; b.z = nmz - naz * gap / 2;
  d.x = nmx + nax * gap / 2; d.z = nmz + naz * gap / 2;
  b.vx = (b.x - b.px) / dt; b.vz = (b.z - b.pz) / dt;
  d.vx = (d.x - d.px) / dt; d.vz = (d.z - d.pz) / dt;
  // FG6: square up over a few ticks, not in one (a man who engages while running the other way used to spin 3 rad in a frame)
  turnTo(b, Math.atan2(naz, nax), dt);
  turnTo(d, Math.atan2(-naz, -nax), dt);
  b.anim = 'block'; d.anim = 'block';
  for (const h of e.helpers) {
    // hip to hip beside the main blocker on his own side (pulling him onto b's spot merged the two bodies)
    const sd = Math.sign((h.x - b.x) * -naz + (h.z - b.z) * nax) || 1, hx = b.x - naz * sd * 0.86, hz = b.z + nax * sd * 0.86;
    h.x += (hx - h.x) * 0.05; h.z += (hz - h.z) * 0.05;
    h.facing = Math.atan2(d.z - h.z, d.x - h.x);
    h.anim = 'block';
  }

  // KD3: a strong tackle can split a (non-combo) run double team once, about 0.4 s in: strength + shed vs the pair's average
  if (!pass && !e.splitTried && e.t > 0.4 && e.helpers.length && !e.helpers[0].task?.combo && d.pos === 'DT') {
    e.splitTried = true;
    const h = e.helpers[0], pair = (sim.R(b, 'runBlock') + sim.R(b, 'strength') + sim.R(h, 'runBlock') + sim.R(h, 'strength')) / 4;
    if (rng.next() < clamp(((sim.R(d, 'strength') + sim.R(d, 'blockShed')) / 2 - pair) * 0.02, 0, 0.3)) { shed(sim, e, gx, gz, 'split'); d.moveVis.kind = 'rip'; sim.emit('split', { player: d.id }); return; }
  }
  // Holding: a beaten blocker grabs, mostly when the defender is about to make a play.
  const legal = b.team === sim.offIdx && !sim.kick; // never on returners after a takeaway: the flag would hand the ball back
  if (e.bal > 6 && legal) {
    const target = pass ? qb : carrier;
    if (target && Math.hypot(target.x - d.x, target.z - d.z) < 4 && rng.next() < 0.05 * foulRate(sim) * dt * (e.bal / 8)) {
      addFoul(sim, 'holding_off', b.team, b, { spotX: b.x, run: !pass });
    }
  }
  // AI9: on a long run the officials see the block the runner went by (a blocker still tied up with a man near the runner's path).
  if (!pass && carrier && legal && e.bal > 2 && (carrier.x - sim.losX) * sim.dir > 8 && Math.hypot(carrier.x - d.x, carrier.z - d.z) < 6
    && rng.next() < 0.1 * foulRate(sim) * dt) addFoul(sim, 'holding_off', b.team, b, { spotX: b.x, run: true }); // ~0.4 a game
  // DE1: a run block won big can put the defender on his back (a pancake: stat, and he's out of the play for a beat).
  if (!pass && !sim.kick && e.bal < -20 && e.t > 0.6 && carrier && (carrier.x - d.x) * sim.dir > 1 && rng.next() < 0.3 * (1 + 0.6 * sim.sl(b.team, 'runBlocking')) * dt) { // EC7: the run blocking slider too
    sim.breakEngagement(e); d.state = 'down'; d.downT = 0.8; d.anim = 'down'; d.animT = 0; d.noEngageT = 1.2;
    (sim.stats.pancakes ||= []).push(b.id); b.pancakeT = sim.t; sim.emit('pancake', { player: b.id, d: d.id }); return;
  }
  if (b.task?.type === 'kr_block' && sim.ballLiveRun) rollReturnFoul(sim, b, d, e, dt);
  // Shed chance.
  let rate = (pass ? 0.2 : 0.07) * Math.exp((dPow - bPow) / 13);
  if (!pass && !sim.kick) rate *= sim.isHuman(b.team) ? 1.5 : 2.1; // CPU: blockers pick up the man at their elbow now, so they hold a little less
  if (!pass && carrier && Math.hypot(carrier.x - d.x, carrier.z - d.z) < 2) rate *= 6.5;
  if (pass && sim.passThrown) rate *= 0.5;
  // Backs now help in protection (backProtect), so sacks fell; rushers win a bit more as the down wears on (blockers tire, QBs hold it).
  // A set blocker rarely loses in the first second; the danger grows as the QB holds it (tools/pockettime.mjs).
  // CPU blockers give way sooner (sacks 7%); a person keeps the pocket he had.
  if (pass && !sim.kick) rate *= ((sim.isHuman(b.team) ? 2.7 : 5) + 0.4 * Math.min(1, Math.max(0, e.t - 1.5))) * clamp((sim.t - 0.9) / 1.3, 0.12, 1);
  // Sliders: blockers hold longer, rushers/defenders shed faster.
  rate *= (1 - 0.45 * sim.sl(b.team, pass ? 'passBlocking' : 'runBlocking')) * (1 + 0.45 * sim.sl(d.team, pass ? 'passRush' : 'runDefense'));
  // Field goal / punt protection is a wall of big bodies for ~1.3 s: rushers rarely get clean through.
  if (sim.kick && b.team === sim.offIdx && b.task?.type === 'pass_block' && !sim.kick.launched) rate *= 0.22;
  if (b.task?.type === 'escort') rate *= sim.kick ? 10 : b.task.wall ? 1.2 : b.team !== sim.offIdx ? 8 : 3; // open-field blocks don't hold long (a set screen wall does), least of all on a turnover return (pick-six was 1 in 5)
  if (b.task?.type === 'screen_wall') rate *= 1.1;
  // EC8: a receiver's stalk block holds while the run comes his way and gives way once it's gone to the other side.
  if (b.task?.type === 'stalk' && carrier) rate *= Math.abs(carrier.z - b.z) < 10 ? 0.8 : 1.4;
  if (b.task?.type === 'kr_block') rate *= sim.ball.state === 'kick' ? (sim.kick?.type === 'punt' ? 5 : 3) : sim.kick?.type === 'punt' ? 16 : 8; // coverage fights through return blocks (vises hold gunners a bit longer)
  if (pass && sim.isHumanControlled(d) && d.userActive) rate *= 1.25; // a human working his rush: a bit more push
  if (b.userPush && sim.isHumanControlled(b)) rate *= 1 - 0.25 * b.userPush; // PH1: a human blocker leaning into his man
  // FD1: a fast edge against a slower tackle: the tackle oversets to stop the outside speed and the rusher counters inside (once a rep).
  if (pass && !sim.kick && !e.ctr && e.t > 0.75 && (b.slot === 'LT' || b.slot === 'RT') && !e.helpers.length && !sim.isHumanControlled(d)) {
    e.ctr = true;
    const edge = sim.R(d, 'speed') - sim.R(b, 'agility') - 18;
    if (edge > 0 && rng.next() < Math.min(0.12, edge * 0.008) * (1 - rushTired(d) * 3)) { rushSpend(sim, d); sim.emit('counterInside', { d: d.id, b: b.id }); shed(sim, e, gx, gz, 'spin'); return; }
  }
  // A run defender sees the runner go by a beat late, then fights to get off and chase.
  if (!pass && carrier && !sim.kick) {
    e.pastT = (carrier.x - d.x) * sim.teamDir(carrier.team) > 1 ? (e.pastT || 0) + dt : 0;
    if (e.pastT > 0.65 - sim.R(d, 'awareness') * 0.005) rate *= 3;
  }
  if (e.off) { if ((e.off -= dt) <= 0) shed(sim, e, gx, gz, d.moveVis?.kind); } // working his way round the blocker, then gone
  else if (e.t > 0.5 - OFF_T && rng.next() < rate * dt) { e.off = OFF_T; d.moveVis = moveOf(d, gx, gz, sim.t); }
}

const PAIR_ACC = 22, OFF_T = 0.2;
const moveOf = (d, gx, gz, t, kind) => ({ kind: kind || (d.id % 2 ? 'swim' : 'rip'), t, side: Math.sign((gz - d.z) * Math.cos(d.facing) - (gx - d.x) * Math.sin(d.facing)) || 1 });

export function shed(sim, e, gx, gz, kind = null) {
  const { b, d } = e;
  // Render-only marker: the move the rusher beat him with (the arm swim / rip shows for a beat after the shed).
  if (e.off === undefined) d.moveVis = moveOf(d, gx, gz, sim.t, kind);
  sim.breakEngagement(e);
  d.noEngageT = 1.0;
  b.state = 'stumble';
  b.stumbleT = 0.45;
  b.speedCap = 0.4;
  // CE6: beaten badly (a lopsided rep, not a lucky shed) he goes down for a moment.
  if (e.bal > 12 && !sim.kick && sim.rng.next() < 0.3) { b.state = 'down'; b.downT = 0.9; b.anim = 'down'; b.animT = 0; sim.emit('blockerDown', { player: b.id }); }
  // Defender slips past toward the goal.
  const ux = gx - d.x, uz = gz - d.z;
  const ul = Math.hypot(ux, uz) || 1;
  const sp = (sim.isHumanControlled(d) && d.userActive) || kind === 'split' ? 4.5 : 2.5; // GI6 / MD7: a human holding the stick, or a tackle splitting a double team, comes off with a burst
  const free = e.off !== undefined && kind !== 'split'; // off his own move he keeps the speed he worked up and runs from there
  d.vx = free ? d.vx * 0.8 + (ux / ul) * sp * 0.5 : (ux / ul) * sp; d.vz = free ? d.vz * 0.8 + (uz / ul) * sp * 0.5 : (uz / ul) * sp;
  sim.emit('shed', { d: d.id, b: b.id });
}

/**
 * User pass-rush moves while engaged (A / RS up: bull rush, X / RS left: swim, Y / RS right: spin, RS down: rip).
 * Each is a rating contest against the blocker: power moves use strength, finesse moves use pass rush and
 * agility. Only a human throws these (the CPU has counterInside), so the odds are generous (Dec 24, the owner: too hard to get to the QB);
 * double teams are still hard to beat.
 */
export const RUSH_MOVES = {
  bull: { atk: (s, d) => s.R(d, 'strength') * 0.6 + s.R(d, 'passRush') * 0.4, def: (s, b) => s.R(b, 'strength') * 0.55 + s.R(b, 'passBlock') * 0.45 },
  swim: { atk: (s, d) => s.R(d, 'passRush') * 0.65 + s.R(d, 'agility') * 0.35, def: (s, b) => s.R(b, 'passBlock') * 0.7 + s.R(b, 'agility') * 0.3 },
  spin: { atk: (s, d) => s.R(d, 'passRush') * 0.55 + s.R(d, 'agility') * 0.25 + s.R(d, 'acceleration') * 0.2, def: (s, b) => s.R(b, 'passBlock') * 0.75 + s.R(b, 'awareness') * 0.25 },
  rip: { atk: (s, d) => s.R(d, 'passRush') * 0.5 + s.R(d, 'strength') * 0.5, def: (s, b) => s.R(b, 'passBlock') * 0.6 + s.R(b, 'strength') * 0.4 },
  club: { atk: (s, d) => s.R(d, 'passRush') * 0.5 + s.R(d, 'strength') * 0.3 + s.R(d, 'agility') * 0.2, def: (s, b) => s.R(b, 'passBlock') * 0.65 + s.R(b, 'strength') * 0.35 },
  longarm: { atk: (s, d) => s.R(d, 'strength') * 0.7 + s.R(d, 'passRush') * 0.3, def: (s, b) => s.R(b, 'strength') * 0.55 + s.R(b, 'passBlock') * 0.45 },
  // A: get off the block (run or pass): shed technique against the blocker's hands.
  disengage: { atk: (s, d) => s.R(d, 'blockShed') * 0.7 + s.R(d, 'strength') * 0.3, def: (s, b) => Math.max(s.R(b, 'runBlock'), s.R(b, 'passBlock')) * 0.7 + s.R(b, 'strength') * 0.3 },
};

// Rush stamina: every move costs energy (less for a great rusher, `rushSpent` is charged again in fatigue.js after the play),
// and a winded rusher's moves land less often (nothing below 0.75 energy is free; fresh = unchanged).
export function rushSpend(sim, d) {
  const cost = 0.006 + 0.014 * clamp((95 - sim.R(d, 'passRush')) / 45, 0, 1);
  d.energy = Math.max(0, (d.energy ?? 1) - cost);
  d.rushSpent = (d.rushSpent || 0) + cost;
  return cost;
}
export const rushTired = (d) => Math.max(0, 0.75 - (d.energy ?? 1)) * 0.4;

const DRIVES = { bull: 0.7, longarm: 0.55 }; // these walk him back; they don't always get by
/** The move most likely to get this rusher past the man on him (`not`: the one just missed, for the counter). */
export function bestRush(sim, d, not) {
  const b = d.engagement.b, odds = (k) => (k === not ? -1 : clamp(0.4 + (RUSH_MOVES[k].atk(sim, d) - RUSH_MOVES[k].def(sim, b)) * 0.013, 0.2, 0.9) * (DRIVES[k] ?? 1));
  return Object.keys(RUSH_MOVES).reduce((a, k) => (odds(k) > odds(a) ? k : a));
}

export function passRushMove(sim, d, type, bonus = 0) {
  const e = d.engagement;
  // AI4: after a missed move a different one (the counter) comes back sooner than the same move again, and a bit better.
  const counter = d.rushFail && d.rushFail.type !== type && sim.t - d.rushFail.t >= 0.7 && sim.t - d.rushFail.t < 2.5;
  if (!e || e.d !== d || ((d.rushMoveCd || 0) > sim.t && !counter)) return;
  d.rushFail = null;
  // One go a block, plus the counter to a miss. Anything more fails (hammering the button used to beat waiting for the moment).
  const again = e.tried && !counter;
  e.tried = true;
  const mv = RUSH_MOVES[type] || RUSH_MOVES.swim;
  const edge = mv.atk(sim, d) - mv.def(sim, e.b) + (has(d, 'edgeBender') ? 10 : 0) - (has(e.b, 'brickWall') ? 8 : 0);
  // Quick get-off (a move early in the rep) helps; each extra blocker hurts. FI6: but not before the hands are on him (the first 0.2 s of contact).
  const p = Math.max(0.2, Math.min(0.9, 0.4 + edge * 0.013 + (e.t < 0.2 ? -0.2 : e.t < 1 ? 0.06 : 0) + (counter ? 0.08 : 0) + bonus - e.helpers.length * 0.18 - rushTired(d)));
  rushSpend(sim, d);
  sim.emit('rushMove', { player: d.id, kind: type });
  d.moveVis = { kind: type, t: sim.t, side: d.id % 2 ? 1 : -1, tried: true }; // render-only: the attempt shows even if it fails
  const qb = sim.bySlot(sim.offIdx, 'QB');
  const roll = sim.rng.next();
  if (roll < p && !again) {
    if (has(d, 'edgeBender') && roll >= p - 0.13) sim.emit('trait', { player: d.id, trait: 'edgeBender' });
    d.rushMoveCd = sim.t + 0.9;
    if (type === 'bull' || type === 'longarm') {
      // Walk the blocker back into the pocket; often that's enough to shed him too (the long arm drives less, sheds less).
      e.bal += type === 'bull' ? 18 : 14;
      if (sim.rng.next() < (type === 'bull' ? 0.5 : 0.35)) shed(sim, e, qb ? qb.x : d.x, qb ? qb.z : d.z, type);
    } else if (type === 'disengage') {
      const c = sim.carrier(), to = c && c.team !== d.team ? c : qb;
      shed(sim, e, to ? to.x : d.x, to ? to.z : d.z, type);
    } else {
      shed(sim, e, qb ? qb.x : d.x, qb ? qb.z : d.z, type);
      if (type === 'spin') { d.speedCap = 1; d.recoverAt = 0; }
    }
    sim.emit('rushWin', { player: d.id, kind: type });
  } else {
    // A missed move costs ground (a failed spin most of all).
    d.rushMoveCd = sim.t + 1.2;
    if (!counter && !again) d.rushFail = { type, t: sim.t }; // one counter a block
    e.bal -= type === 'spin' ? 10 : 6;
  }
}

/**
 * A human blocker's moves (RS up: aggressive impact block, RS down: cut block). Impact: a strength contest that drives the
 * man back or puts him down. Cut: at his legs: both go down, and if it works the defender stays down longer.
 */
export function userBlockMove(sim, b, kind) {
  const e = b.engagement;
  if (!e || e.b !== b || (b.blockMoveCd || 0) > sim.t) return;
  const d = e.d, rng = sim.rng;
  b.blockMoveCd = sim.t + 1.2;
  sim.emit('blockMove', { player: b.id, kind });
  if (kind === 'impact') {
    const edge = sim.R(b, 'strength') * 0.5 + sim.R(b, 'runBlock') * 0.5 - (sim.R(d, 'strength') * 0.5 + sim.R(d, 'blockShed') * 0.5);
    if (rng.next() < clamp(0.4 + edge * 0.015, 0.12, 0.8)) {
      e.bal -= 20;
      if (rng.next() < 0.35) {
        sim.breakEngagement(e); d.state = 'down'; d.downT = 0.8; d.anim = 'down'; d.animT = 0; d.noEngageT = 1.2;
        (sim.stats.pancakes ||= []).push(b.id); b.pancakeT = sim.t; sim.emit('pancake', { player: b.id, d: d.id });
      }
    } else e.bal += 8;
    return;
  }
  // Cut block: he goes to the ground either way; the defender's feet decide whether he does too.
  const won = rng.next() < clamp(0.45 + (sim.R(b, 'runBlock') - sim.R(d, 'agility')) * 0.012, 0.15, 0.75);
  sim.breakEngagement(e);
  b.state = 'down'; b.downT = 1.0; b.anim = 'down'; b.animT = 0; b.noEngageT = 1.2;
  if (won) { d.state = 'down'; d.downT = 1.1; d.anim = 'down'; d.animT = 0; d.noEngageT = 1.4; }
  else d.noEngageT = 0.6;
}

/** RS flick at a blocker closing on him (not yet engaged): blow him up (he goes down) or bounce off him. */
export function blowUpBlocker(sim, d) {
  let b = null, bd = 1.2; // arm's reach: nobody goes down without contact
  for (const o of sim.players) {
    if (o.team === d.team || o.state !== 'active' || o.engagement || sim.ball.carrier === o.id || !/block|escort|stalk|wall/.test(o.task?.type || '')) continue;
    const dist = Math.hypot(o.x - d.x, o.z - d.z);
    if (dist < bd && Math.cos(d.facing) * (o.x - d.x) + Math.sin(d.facing) * (o.z - d.z) > 0) { bd = dist; b = o; }
  }
  if (!b || (d.blowCd || 0) > sim.t) return false;
  d.blowCd = sim.t + 1;
  d.anim = 'shove'; d.animT = 0;
  const edge = sim.R(d, 'hitPower') * 0.5 + sim.R(d, 'strength') * 0.5 - (sim.R(b, 'strength') * 0.6 + sim.R(b, 'runBlock') * 0.4);
  if (sim.rng.next() < clamp(0.45 + edge * 0.015, 0.15, 0.8)) {
    b.state = 'down'; b.downT = 0.9; b.anim = 'down'; b.animT = 0; b.noEngageT = 1.2; d.noEngageT = 0.6;
    sim.emit('blockerDown', { player: b.id });
  } else { d.state = 'stumble'; d.stumbleT = 0.4; d.speedCap = 0.4; d.anim = 'stumble'; d.animT = 0; }
  return true;
}
