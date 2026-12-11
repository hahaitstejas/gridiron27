// Delegate to the GM (Dec 2026, the owner's list; our own design). Each week the hub shows a few front-office story
// cards for your team (a hurt starter still on top of the depth chart, a thin position, a starter in the last year of
// his deal, an unhappy player); each one can be handed to the GM (`gmHandle`), done by hand, or put off. GM Delegation
// (`f.gmAuto`) lets him take a kind of card every week by himself (`gmWeekly`, from franchise.js advance). Pure logic.
import { buildDepthChart } from '../data/depthChart.js';
import { ROSTER_COUNTS } from '../data/positions.js';
import { signInSeason, inSeasonAsk } from './freeAgents.js';
import { canExtend, extStore, talksWith, offerExtension, isAdvanced } from './negotiation.js';
import { fits, payroll, tradeValue } from './contracts.js';
import { activeCount } from './health.js';
import { addNews } from './extras.js';
import { managed } from './manager.js';

export const GM_KINDS = {
  depth: { label: 'Depth chart', desc: 'Moves a healthy player up when a starter is hurt (rebuilds the chart best first).' },
  need: { label: 'Thin positions', desc: 'Signs the best free agent he can afford at a position two players short.' },
  extend: { label: 'Extensions', desc: 'Extends starters in the last year of their deal at their asking price, if the cap allows (advanced).' },
  request: { label: 'Unhappy players', desc: 'Sits down with a player who wants out and talks him round.' },
};

const hurt = (p) => !!p.injury && (p.injury.weeks > 0 || p.injury.ir);
const nm = (p) => `${p.first[0]}. ${p.last}`;
const weekKey = (f) => `${f.year}:${f.week}`;

/** This week's story cards for your team: [{ id, kind, title, text, gm }] (most pressing first, at most 4). */
export function gmCards(f, teams) {
  const ti = managed(f);
  const team = teams[ti];
  if (!team || f.phase === 'offseason' || f.phase === 'done') return [];
  const out = [];
  const byId = new Map(team.roster.map((p) => [p.id, p]));
  // A hurt starter still on top of the depth chart.
  const topHurt = [...new Set(Object.values(team.depth || {}).map((ids) => ids[0]))].map((id) => byId.get(id)).filter((p) => p && hurt(p));
  if (topHurt.length) {
    const p = topHurt.sort((a, b) => b.ovr - a.ovr)[0];
    out.push({ id: `depth:${p.id}`, kind: 'depth', title: 'Depth chart', text: `${p.pos} ${nm(p)} is hurt but still first on the depth chart${topHurt.length > 1 ? ` (and ${topHurt.length - 1} more)` : ''}.`, gm: 'Rebuild the depth chart best first' });
  }
  // A position two (or more) healthy players short.
  const have = {};
  for (const p of team.roster) if (!hurt(p) && !p.practiceSquad) have[p.pos] = (have[p.pos] || 0) + 1;
  const thin = Object.entries(ROSTER_COUNTS).map(([pos, n]) => [pos, n - (have[pos] || 0), have[pos] || 0]).filter(([pos, s, h]) => s >= 2 || (h === 0 && ['QB', 'K', 'P'].includes(pos))).sort((a, b) => b[1] - a[1]);
  if (thin.length) {
    const [pos, s, h] = thin[0];
    const fa = bestFreeAgent(f, team, pos);
    out.push({ id: `need:${pos}`, kind: 'need', title: `Thin at ${pos}`, text: `Only ${h} healthy ${pos}${h === 1 ? '' : 's'} (you usually carry ${h + s}).${fa ? ` Best free agent: ${nm(fa)}, ${fa.ovr} OVR, $${inSeasonAsk(fa).toFixed(2)}M.` : ' No affordable free agent there.'}`, gm: fa ? `Sign ${nm(fa)}` : 'Look for help' , pos });
  }
  // Starters in the last year of their deal (advanced franchises: in-season extensions).
  if (isAdvanced(f)) {
    const starters = new Set(Object.values(team.depth || {}).map((ids) => ids[0]));
    const due = team.roster.filter((p) => starters.has(p.id) && p.ovr >= 74 && canExtend(f, p) && !extStore(f)[p.id]?.walked).sort((a, b) => b.ovr - a.ovr);
    if (due.length) {
      const p = due[0], t = talksWith(f, p, extStore(f));
      out.push({ id: `extend:${p.id}`, kind: 'extend', title: 'Contract year', text: `${p.pos} ${nm(p)} (${p.ovr} OVR) is in the last year of his deal: he wants ${t.years} yr at $${t.salary.toFixed(2)}M.${due.length > 1 ? ` ${due.length - 1} more starters too.` : ''}`, gm: 'Extend him at his price' });
    }
  }
  // Unhappy players.
  const unhappy = team.roster.filter((p) => p.tradeRequest).sort((a, b) => b.ovr - a.ovr);
  if (unhappy.length) {
    const p = unhappy[0];
    out.push({ id: `request:${p.id}`, kind: 'request', title: 'Wants out', text: `${p.pos} ${nm(p)} has asked for a trade (morale ${Math.round(p.morale ?? 50)}).`, gm: 'Talk him round' });
  }
  const off = f.gmLater?.[weekKey(f)] || [];
  return out.filter((c) => !off.includes(c.id)).slice(0, 4);
}

/** Put a card off until next week. */
export function gmLater(f, card) { ((f.gmLater = { [weekKey(f)]: f.gmLater?.[weekKey(f)] || [] })[weekKey(f)]).push(card.id); }

function bestFreeAgent(f, team, pos) {
  return (f.freeAgents || []).filter((p) => p.pos === pos && fits(team, inSeasonAsk(p), 0, f.cap)).sort((a, b) => b.ovr - a.ovr)[0] || null;
}

/** The GM takes a card. Returns { ok, text } (text goes to the news too). */
export function gmHandle(f, teams, card) {
  const team = teams[managed(f)];
  if (!team) return { ok: false, text: 'Your GM has nothing to do here.' };
  let text = null;
  if (card.kind === 'depth') {
    team.depth = buildDepthChart(team.roster.filter((p) => !hurt(p) && !p.practiceSquad));
    text = 'GM: depth chart rebuilt around the injuries';
  } else if (card.kind === 'need') {
    const fa = bestFreeAgent(f, team, card.pos);
    if (!fa) return { ok: false, text: `No free agent at ${card.pos} fits under the cap.` };
    // A full roster: release the least valuable healthy player at the deepest position first.
    let cut = null;
    if (activeCount(team) >= 53) {
      const have = {};
      for (const p of team.roster) have[p.pos] = (have[p.pos] || 0) + 1;
      cut = team.roster.filter((p) => !p.career && !p.practiceSquad && !p.injury?.ir && p.pos !== card.pos && have[p.pos] > (ROSTER_COUNTS[p.pos] || 1))
        .sort((a, b) => tradeValue(a) - tradeValue(b))[0] || null;
    }
    const r = signInSeason(f, team, fa.id, cut?.id ?? null, f.cap);
    if (!r.ok) return { ok: false, text: r.reason === 'roster-full' ? 'The roster is full and nobody is spare.' : r.reason };
    text = `GM: signed ${fa.pos} ${nm(fa)} ($${fa.salary.toFixed(2)}M)${cut ? `, released ${cut.pos} ${nm(cut)}` : ''}`;
  } else if (card.kind === 'extend') {
    const p = team.roster.find((q) => `extend:${q.id}` === card.id);
    if (!p) return { ok: false, text: 'He is not on the roster any more.' };
    const t = talksWith(f, p, extStore(f));
    if (payroll(team) - (p.salary || 0) + t.salary > f.cap) return { ok: false, text: `Extending ${nm(p)} at $${t.salary.toFixed(2)}M would put next season over the cap.` };
    const r = offerExtension(f, teams, team, p, { salary: t.salary, years: t.years });
    if (r.result !== 'accept') return { ok: false, text: `${nm(p)} turned the GM down.` };
    text = `GM: extended ${p.pos} ${nm(p)}, ${t.years} yr at $${t.salary.toFixed(2)}M from next season`;
  } else if (card.kind === 'request') {
    const p = team.roster.find((q) => `request:${q.id}` === card.id);
    if (!p) return { ok: false, text: 'He is not on the roster any more.' };
    p.tradeRequest = false;
    p.morale = Math.min(100, (p.morale ?? 50) + 12);
    text = `GM: talked ${p.pos} ${nm(p)} out of his trade request`;
  }
  if (!text) return { ok: false, text: 'Nothing to do.' };
  addNews(f, text, 'money');
  return { ok: true, text };
}

/** Every week: the GM takes the kinds of cards you delegated (f.gmAuto). Returns what he did. */
export function gmWeekly(f, teams) {
  const auto = f.gmAuto || {};
  if (!Object.values(auto).some(Boolean)) return [];
  const done = [];
  for (let k = 0; k < 6; k++) {
    const card = gmCards(f, teams).find((c) => auto[c.kind] && !done.some((d) => d.id === c.id));
    if (!card) break;
    const r = gmHandle(f, teams, card);
    done.push({ id: card.id, ...r });
    if (!r.ok) gmLater(f, card);
  }
  return done;
}
