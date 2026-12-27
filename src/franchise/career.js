import { freeNumber } from '../data/league.js';
// Career mode (pure logic): one created player, played as himself inside a franchise.
// The franchise state carries f.career = { rid, xp, points, spent, games: [] }; the player is a normal
// roster player flagged `career: true` (never retired, cut or traded by the CPU). Games he plays lock the
// controls to him (session settings.lockPlayer); XP from each game's stat line buys rating points.
import { generatePlayer } from '../data/generator.js';
import { overall, OVERALL_WEIGHTS } from '../data/positions.js';
import { addPlayer } from '../data/rosterOps.js';
import { DEPTH_SLOTS, placeInDepth } from '../data/depthChart.js';
import { addNews } from './extras.js';
import { gameGrade } from './development.js';

export const CAREER_POSITIONS = ['QB', 'HB', 'WR', 'TE', 'DE', 'OLB', 'MLB', 'CB', 'SS'];
export const XP_PER_POINT = 100;

/** Ratings a career player can train: his position's key ratings first, then the physical basics. */
export function careerKeys(pos) {
  const keys = Object.keys(OVERALL_WEIGHTS[pos] || {}).sort((a, b) => OVERALL_WEIGHTS[pos][b] - OVERALL_WEIGHTS[pos][a]);
  for (const k of ['speed', 'acceleration', 'agility', 'strength', 'awareness']) if (!keys.includes(k)) keys.push(k);
  if (['HB', 'WR', 'TE'].includes(pos)) for (const k of ['carrying', 'breakTackle']) if (!keys.includes(k)) keys.push(k);
  if (['OLB', 'MLB', 'CB', 'SS', 'DE'].includes(pos)) for (const k of ['tackling', 'hitPower', 'catching']) if (!keys.includes(k)) keys.push(k);
  return keys;
}

/** Points to raise a rating by one: cheap early, expensive near the top. */
export function upgradeCost(v) {
  return v < 70 ? 1 : v < 80 ? 2 : v < 88 ? 3 : v < 94 ? 4 : 6;
}

/**
 * Create the player and put him on the team as the starter at his position (a rookie with starter
 * ratings well below a veteran starter's, so the first seasons are about earning points).
 */
export function createCareerPlayer(team, { first, last, pos, number }, rng) {
  const p = generatePlayer(pos, rng, -11, { age: 21 });
  p.first = first || p.first;
  p.last = last || p.last;
  p.number = number || 0;
  p.career = true;
  p.potential = 90;
  const owner = team.roster.find((q) => q.number === p.number);
  if (p.number && owner) owner.number = freeNumber(team, undefined, owner.pos); // you wear the number you picked
  addPlayer(team, p);
  p.ovr = overall(p);
  slotCareer(team, p);
  return p;
}

/**
 * He isn't handed the job: he slides into his position's depth chart behind everyone rated higher.
 * upOnly: after training, he only moves past players he now out-rates (never dropped by it).
 */
export function slotCareer(team, p, upOnly = false) {
  const ovrOf = (id) => team.roster.find((q) => q.id === id)?.ovr ?? 0;
  for (const slot of Object.keys(DEPTH_SLOTS)) {
    if (DEPTH_SLOTS[slot][0] !== p.pos) continue;
    const list = (team.depth[slot] || []).filter((id) => id !== p.id);
    let at = list.findIndex((id) => ovrOf(id) < p.ovr);
    if (at < 0) at = list.length;
    const cur = (team.depth[slot] || []).indexOf(p.id);
    if (upOnly && cur >= 0 && cur <= at) continue;
    placeInDepth(team, slot, p.id, at);
  }
}

const STARTERS = { WR: 3, CB: 2 }; // per depth spot; everyone else: one
// The every-down spots (not the situational ones like a third-down back).
const SPOTS = { DE: ['LE', 'RE'], OLB: ['LOLB', 'ROLB'] };
const spots = (pos) => SPOTS[pos] || [pos];
/** A backup plays every other drive, so his game counts twice when it's graded. */
export const BACKUP_SHARE = 1 / 2;

/** Does he have a starting spot? `out` = ids who can't play today (the next man up starts). */
export function careerStarts(team, p, out = null) {
  return spots(p.pos).some((slot) => (team.depth[slot] || []).filter((id) => !out?.has(id)).slice(0, STARTERS[p.pos] || 1).includes(p.id));
}

/** The man a backup spells: the last starter at his position. */
export function spelledStarter(team, p) {
  return (team.depth[spots(p.pos)[0]] || []).filter((id) => id !== p.id)[(STARTERS[p.pos] || 1) - 1];
}

/** Three backup games in a row averaging a B or better: the job is his (the pin keeps the weekly depth chart from taking it back). */
function earnJob(f, team, p) {
  const last = f.career.games.slice(0, 3);
  if (last.length < 3 || !last.every((g) => g.backup) || last.reduce((s, g) => s + grade(p.pos, g.line, true), 0) / 3 < 0.6) return;
  p.pinned = 0.5;
  for (const slot of spots(p.pos)) placeInDepth(team, slot, p.id, 0);
  addNews(f, `${p.first} ${p.last} wins the starting ${p.pos} job`, 'signing');
}

export function startCareer(f, p) {
  f.career = { rid: p.id, xp: 0, points: 3, spent: 0, games: [], seasons: [] };
  p.rookieYear = f.year;
  return f.career;
}

export function careerPlayer(f, teams) {
  if (!f?.career) return null;
  for (const t of teams) { const p = t.roster.find((q) => q.id === f.career.rid); if (p) return p; }
  return null;
}

/** XP for one game's stat line: production, efficiency and the big plays, by position group. */
export function gameXP(line = {}, pos) {
  let xp = 25; // showing up
  xp += (line.passYds || 0) * 0.25 + (line.passTD || 0) * 30 - (line.int || 0) * 25 + (line.passCmp || 0) * 2;
  xp += (line.rushYds || 0) * 0.6 + (line.rushTD || 0) * 30;
  xp += (line.recYds || 0) * 0.6 + (line.rec || 0) * 6 + (line.recTD || 0) * 30;
  xp += (line.tackles || 0) * 9 + (line.sacks || 0) * 35 + (line.defInt || 0) * 45 + (line.ff || 0) * 30;
  // Linemen and blockers rarely fill a box score: a flat bonus for the snaps.
  if (pos === 'DE' && !(line.tackles || line.sacks)) xp += 15;
  return Math.max(10, Math.round(xp));
}

/** Award a game's XP (played or simmed) and log it. Returns the XP. */
export function awardCareerGame(f, teams, g, lines) {
  const c = f.career, p = careerPlayer(f, teams);
  if (!c || !p) return 0;
  // No stat line (a quiet day in a quick-simmed game) still counts if he was healthy enough to suit up.
  const line = lines?.[c.rid] || lines?.[String(c.rid)] || (p.injury ? null : {});
  if (!line) return 0;
  const xp = gameXP(line, p.pos);
  c.xp += xp;
  while (c.xp >= XP_PER_POINT) { c.xp -= XP_PER_POINT; c.points++; }
  const team = teams.find((t) => t.roster.includes(p)), backup = !careerStarts(team, p);
  if (line.playGrade != null) c.trust = Math.round(0.6 * line.playGrade + 0.4 * (c.trust ?? 65)); // where your next game starts
  c.games.unshift({ year: f.year, week: f.phase === 'regular' ? f.week + 1 : null, opp: g.home === f.userTeam ? g.away : g.home, line: { ...line }, xp, ...(backup && { backup }) });
  if (c.games.length > 40) c.games.length = 40;
  if (backup) earnJob(f, team, p);
  return xp;
}

/** Spend points on one rating. Returns false when he can't afford it or it's maxed. */
export function trainRating(f, p, key, team = null) {
  const v = p.ratings[key] ?? 40;
  const cost = upgradeCost(v);
  if (v >= 99 || f.career.points < cost) return false;
  f.career.points -= cost;
  f.career.spent += cost;
  p.ratings[key] = v + 1;
  p.ovr = overall(p);
  if (team) slotCareer(team, p, true); // earn the promotion
  return true;
}

/** One-line summary of a stat line for the career log. */
/** Letter grade for one game line (development.js gameGrade: ~1 = a very good game). */
const grade = (pos, line, backup) => gameGrade({ pos }, line) / (backup ? BACKUP_SHARE : 1);
export function gradeLetter(pos, line, backup = false) {
  const g = grade(pos, line, backup);
  return [[1.1, 'A+'], [0.9, 'A'], [0.75, 'B+'], [0.6, 'B'], [0.45, 'C+'], [0.3, 'C'], [0.15, 'D']].find(([min]) => g >= min)?.[1] || 'F';
}

export function lineText(line = {}) {
  const parts = [];
  if (line.passAtt) parts.push(`${line.passCmp}/${line.passAtt}, ${Math.round(line.passYds)} yds, ${line.passTD} TD, ${line.int} INT`);
  if (line.rushAtt) parts.push(`${line.rushAtt} car, ${Math.round(line.rushYds)} yds${line.rushTD ? `, ${line.rushTD} TD` : ''}`);
  if (line.rec) parts.push(`${line.rec} rec, ${Math.round(line.recYds)} yds${line.recTD ? `, ${line.recTD} TD` : ''}`);
  if (line.tackles || line.sacks || line.defInt) parts.push(`${line.tackles || 0} tkl${line.sacks ? `, ${line.sacks} sk` : ''}${line.defInt ? `, ${line.defInt} INT` : ''}`);
  return parts.join(' · ') || 'No stats';
}

/**
 * The CPU runs every team in a career (manager.js), so the player can be traded or released. Call after anything
 * that moves players: if he's on another team now, f.userTeam follows him; if he's without a team, the club that
 * needs his position most (best at it first) signs him right away. Returns a line for the news, or null.
 */
export function followCareer(f, teams) {
  if (!f?.career) return null;
  const rid = f.career.rid;
  const at = teams.findIndex((t) => t.roster.some((q) => q.id === rid));
  if (at >= 0) {
    if (at === f.userTeam) return null;
    delete teams[at].roster.find((q) => q.id === rid).pinned; // a job won on the old team doesn't travel
    const from = teams[f.userTeam];
    f.userTeam = at;
    const line = `You've been traded: ${from?.abbr || 'your team'} sent you to the ${teams[at].city} ${teams[at].name}`;
    addNews(f, line, 'trade');
    return line;
  }
  // Released: take him out of whichever pool he landed in and sign him where he's needed.
  let p = null;
  for (const pool of [f.freeAgents, f.offseason?.pool]) {
    const i = (pool || []).findIndex((q) => q.id === rid);
    if (i >= 0) [p] = pool.splice(i, 1);
  }
  if (!p) return null;
  const from = teams[f.userTeam];
  const depthAt = (t) => t.roster.filter((q) => q.pos === p.pos && q.ovr > p.ovr).length; // how many he'd be behind
  const ti = teams.map((t, i) => i).filter((i) => i !== f.userTeam).sort((a, b) => depthAt(teams[a]) - depthAt(teams[b]) || teams[a].roster.length - teams[b].roster.length)[0];
  if (ti === undefined) return null;
  p.years = Math.max(1, p.years || 1); p.salary = Math.max(0.75, p.salary || 0.75);
  delete p.practiceSquad;
  addPlayer(teams[ti], p);
  delete p.pinned;
  slotCareer(teams[ti], p);
  f.userTeam = ti;
  const line = `${from?.abbr || 'Your team'} released you; the ${teams[ti].city} ${teams[ti].name} signed you`;
  addNews(f, line, 'trade');
  return line;
}
