import formationsJson from './playbooks/formations.json' with { type: 'json' };
import offenseJson from './playbooks/offense.json' with { type: 'json' };
import defenseJson from './playbooks/defense.json' with { type: 'json' };
import specialJson from './playbooks/special.json' with { type: 'json' };
import aliases from './playbooks/aliases.json' with { type: 'json' };
import { nameHash } from './names.js';

const offFormations = { ...formationsJson.offense, ...specialJson.formations.offense };
const defFormations = { ...formationsJson.defense, ...specialJson.formations.defense };
const offPlays = [...offenseJson.plays, ...specialJson.offense];
const defPlays = [...defenseJson.plays, ...specialJson.defense];
const SPECIAL = new Set(['kickoff', 'punt', 'fg', 'kneel', 'spike', 'return', 'block']);
/** Plays a team can pick from the normal play-call list (no special teams). */
export const isScrimmagePlay = (p) => !SPECIAL.has(p.type) && !p.fake;

/** Today's id for a built-in one saved before the Dec 2026 renaming (stars, audibles, My Plays, packs, older online peers). */
function today(map, id) {
  if (typeof id !== 'string') return id;
  const flip = /(__flip)*$/.exec(id)[0], base = id.slice(0, id.length - flip.length), h = nameHash(base);
  return Object.hasOwn(map, h) ? map[h] + flip : id;
}
export const playId = (id) => today(aliases.plays, id);
export const formationId = (id) => today(aliases.formations, id);

export const getOffFormation = (id) => offFormations[formationId(id)];
const aligned = new Map();
/** The formation a play lines up in: its formation with the play's own spots (`play.align` { slot: [down, lat] }) swapped in. */
export function playFormation(play) {
  const f = offFormations[play.formation];
  if (!f || !play.align) return f;
  const key = play.formation + '|' + JSON.stringify(play.align);
  if (!aligned.has(key)) aligned.set(key, { ...f, players: f.players.map((q) => (play.align[q.s] ? { ...q, at: play.align[q.s] } : q)) });
  return aligned.get(key);
}
export const getDefFormation = (id) => defFormations[formationId(id)];
export const listOffPlays = (all = false) => (all ? offPlays : offPlays.filter(isScrimmagePlay));
export const listDefPlays = (all = false) => (all ? defPlays : defPlays.filter(isScrimmagePlay));
export const getOffPlay = (id) => { const now = playId(id); return offPlays.find((p) => p.id === now); };
export const getDefPlay = (id) => { const now = playId(id); return defPlays.find((p) => p.id === now); };

/** Register additional plays/formations at runtime (used by playbook packs). */
export function registerPlaybook({ formations = {}, offense = [], defense = [] }) {
  Object.assign(offFormations, formations.offense || {});
  Object.assign(defFormations, formations.defense || {});
  offPlays.push(...offense);
  defPlays.push(...defense);
}

/** Replace the user's custom plays ("My Plays", data/customPlays.js) in the offensive list. */
export function setCustomPlays(plays) {
  for (let i = offPlays.length - 1; i >= 0; i--) if (offPlays[i].custom) offPlays.splice(i, 1);
  offPlays.push(...plays);
}

/** The user's defensive plays (Playbook → Defensive Plays). */
export function setCustomDefPlays(plays) {
  for (let i = defPlays.length - 1; i >= 0; i--) if (defPlays[i].custom) defPlays.splice(i, 1);
  defPlays.push(...plays);
}

const swapSide = (r) => (r.endsWith('_l') ? r.slice(0, -2) + '_r' : r.endsWith('_r') ? r.slice(0, -2) + '_l' : r);

/** Mirror an offensive play left/right ("flip" on the play-call screen). */
/** The defense set to the other side (the offense flipped its strength at the line): alignment mirrored, left / right zones,
 * man rules and blitz sides swapped. Mirroring twice gives back the original play. */
export function mirrorDefPlay(play) {
  const flipped = /__flip$/.test(play.id), base = flipped ? play.id.replace(/__flip$/, '') : play.id;
  if (flipped) return getDefPlay(base) || play;
  const f = getDefFormation(play.formation);
  if (!f) return play;
  const fid = play.formation + '__flip', sw = (v) => (v === 'L1' ? 'R1' : v === 'R1' ? 'L1' : v);
  defFormations[fid] ||= { ...f, name: f.name + ' (Flip)', players: f.players.map((q) => ({ ...q, at: [q.at[0], -q.at[1]], ...(q.align ? { align: sw(q.align) } : {}) })) };
  const side = (z) => z.replace(/_(l|r|ll|rr|lm|rm)$/, (_, x) => '_' + x.replace(/[lr]/g, (c) => (c === 'l' ? 'r' : 'l')));
  const assign = {};
  for (const [k, v] of Object.entries(play.assign || {})) assign[k] = v.startsWith('zone:') ? side(v) : v.startsWith('man:') ? v.replace(/^man:([LR])(?=\d)/, (_, c) => 'man:' + (c === 'L' ? 'R' : 'L')) : v;
  return { ...play, id: base + '__flip', formation: fid, assign, flipped: true };
}

export function mirrorOffPlay(play) {
  const f = getOffFormation(play.formation);
  const fid = play.formation + '__flip';
  if (!offFormations[fid]) {
    offFormations[fid] = {
      ...f,
      name: f.name + ' (Flip)',
      players: f.players.map((p) => ({ ...p, at: [p.at[0], -p.at[1]] })),
    };
  }
  const routes = {};
  for (const [k, v] of Object.entries(play.routes || {})) routes[k] = swapSide(v);
  const m = { ...play, id: play.id + '__flip', formation: fid, routes, flipped: true };
  if (play.align) m.align = Object.fromEntries(Object.entries(play.align).map(([k, [d, l]]) => [k, [d, -l]]));
  if (play.boot) m.boot = -play.boot;
  if (play.motion?.to !== undefined) m.motion = { ...play.motion, to: -play.motion.to };
  if (play.run) {
    m.run = {
      ...play.run,
      aim: [play.run.aim[0], -play.run.aim[1]],
      mesh: play.run.mesh ? [play.run.mesh[0], -play.run.mesh[1]] : undefined,
      side: -(play.run.side || 1),
      ...(play.run.slice && { slice: Object.fromEntries(Object.entries(play.run.slice).map(([k, l]) => [k, -l])) }),
    };
  }
  return m;
}

/**
 * A motion that crosses the ball would run through the line: bend it behind (a V through [depth, 0]).
 * Offense frame: start / end [down, lat], qbDown = where the QB stands, orbit = go behind the QB (and a back beside him).
 * Returns the bend point or null.
 */
export function motionVia(start, end, qbDown, orbit = false, backDown = qbDown) {
  if (Math.sign(start[1]) === Math.sign(end[1]) || Math.min(Math.abs(start[1]), Math.abs(end[1])) < 1) return null;
  const depth = orbit ? Math.min(qbDown, backDown) - 1.3 : qbDown > -2 ? qbDown - 1.3 : -2.3;
  return Math.max(start[0], end[0]) <= depth ? null : [depth, 0];
}
