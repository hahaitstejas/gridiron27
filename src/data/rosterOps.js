// Roster edits that keep depth charts consistent (pure logic, used by the roster editor).
import { DEPTH_SLOTS, buildDepthChart } from './depthChart.js';
import { overall } from './positions.js';
import { freeNumber } from './league.js';

/** Slots whose first-choice position is `pos` (where a player of that position belongs). */
const homeSlots = (pos) => Object.keys(DEPTH_SLOTS).filter((s) => DEPTH_SLOTS[s][0] === pos);

/** Refill any depth slot that ended up empty. */
function repairDepth(team) {
  const auto = buildDepthChart(team.roster);
  for (const slot of Object.keys(auto)) if (!team.depth[slot]?.length) team.depth[slot] = auto[slot];
}

function dropFromDepth(team, id, keep = () => false) {
  for (const slot of Object.keys(team.depth)) if (!keep(slot)) team.depth[slot] = team.depth[slot].filter((x) => x !== id);
}

/** Add a player to a team (slotted by rating at his position; the others keep their order), fixing a clashing number. */
export function addPlayer(team, p) {
  p.number = freeNumber(team, p.number || undefined, p.pos); // 0 = never numbered (generated man)
  p.ovr = overall(p);
  team.roster.push(p);
  // Ahead of the first lower-rated man at his position and of fill-ins from other positions (a new kicker goes ahead of
  // the punter). A job won (pinned) is not taken.
  const passes = (q) => q?.pos !== p.pos || (!q.pinned && q.ovr < p.ovr);
  for (const slot of homeSlots(p.pos)) {
    const list = (team.depth[slot] ||= []), at = list.findIndex((id) => passes(team.roster.find((q) => q.id === id)));
    list.splice(at < 0 ? list.length : at, 0, p.id);
  }
  repairDepth(team);
  return p;
}

/** A team that has a long snapper keeps one: its last can't be cut or traded. A team with none (roster file) stays so. */
/** The kicking specialists this team has nobody healthy at: 'K', 'P', 'LS'. */
export const missingKickers = (team) => ['K', 'P', 'LS'].filter((pos) => !team.roster.some((p) => p.pos === pos && !(p.injury?.weeks > 0)));
const KICK_WARNING = { K: 'No kicker: kicks will be short and wild.', P: 'No punter: punts will be short and wild.', LS: 'No long snapper: expect bad snaps.' };
export const kickWarning = (team) => missingKickers(team).map((pos) => KICK_WARNING[pos]).join(' ');

export const lastSnapper = (team, p) => p.pos === 'LS' && team.roster.filter((q) => q.pos === 'LS').length === 1;

/** Remove a player from the team and every depth slot. */
export function releasePlayer(team, id) {
  const i = team.roster.findIndex((p) => p.id === id);
  if (i < 0) return null;
  const [p] = team.roster.splice(i, 1);
  // An elevated squad man leaves the practice squad too, or he's in two places.
  if (p.elevated) { team.ps = team.ps?.filter((q) => q.id !== id); delete p.elevated; delete p.practiceSquad; }
  dropFromDepth(team, id);
  repairDepth(team);
  return p;
}

export function tradePlayer(from, to, id) {
  const p = releasePlayer(from, id);
  if (p) { delete p.pinned; addPlayer(to, p); }
  return p;
}

/** New position: leave slots he can't play, join the ones for the new position. */
export function changePosition(team, p, pos) {
  if (p.pos === pos) return;
  p.pos = pos;
  p.ovr = overall(p);
  dropFromDepth(team, p.id, (slot) => DEPTH_SLOTS[slot].includes(pos));
  for (const slot of homeSlots(pos)) if (!team.depth[slot]?.includes(p.id)) (team.depth[slot] ||= []).push(p.id);
  repairDepth(team);
}
