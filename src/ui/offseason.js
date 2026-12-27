import { el } from './nav.js';
import { jobOffers, takeJob } from '../franchise/owner.js';
import { lastSnapper } from '../data/rosterOps.js';
import { cutDownScreen } from './franchiseMore.js';
import { actionsPanel, playerTable } from './rosterEditor.js';
import { talksWith, makeOffer, PATIENCE, isAdvanced, roomMove } from '../franchise/negotiation.js';
import { dealRoomScreen } from './dealRoom.js';
import { numberPicker } from './rosterEditor.js';
import { logoCanvas } from '../render/logo.js';
import { draftDayOffers, executeDeal, dealText } from '../franchise/trades.js';
import { RNG } from '../core/rng.js';
import { needsPanel, rosterShort } from './franchiseMore.js';
import { applyTag, tagSalary } from '../franchise/honors.js';
import { LEAGUE } from '../data/leagueInfo.js';
import { POSITIONS, OVERALL_WEIGHTS, RATINGS } from '../data/positions.js';
import { POS_TABS } from './sortable.js';
import { leaders, PLAYOFF_ROUND_NAMES } from '../franchise/season.js';
import { startNextSeason } from '../franchise/franchise.js';
import { followCareer } from '../franchise/career.js';
import { progressPlayers, rookieReserve, expiring, resign, finishResigning, signFreeAgent, cpuFreeAgency, makeDraft, faAsk, faClock, advanceFreeAgency, FA_HOURS, makePick, simToUserPick, finishDraft, cutDownCharged, cpuCutDowns, ROSTER_LIMIT, askingSalary, projectedPayroll, fillRoster, needs } from '../franchise/offseason.js';
import { payroll, money, MIN_SALARY } from '../franchise/contracts.js';
import { logTransaction } from '../franchise/franchise.js';
import { capLine } from './franchiseMoney.js';
import { posLevels } from '../franchise/freeAgents.js';
import { addToPS } from '../franchise/practiceSquad.js';
import { scoutView, scoutProspect } from '../franchise/extras.js';
import { notice, confirmBox } from './dialog.js';

/**
 * Offseason screens for the franchise hub (FranchiseUI calls this when f.phase === 'offseason').
 * ctx = { screens, teams, league, onExit }; ui = the FranchiseUI (for hub()).
 */
export function offseasonScreen(ctx, ui) {
  const f = ctx.league.franchise;
  const step = f.offseason?.step || 'summary';
  const S = { summary, progression, resign: resignStep, freeagency, draft, cutdown }[step] || summary;
  ctx.screens.extraButtons = null;
  if (f.career && !['summary', 'progression'].includes(step)) { careerOffseason(f, ctx.teams); save(ctx); ui.hub(); return; }
  S(ctx, ui, f);
}

const save = (ctx) => ctx.league.changed();
const who = (p) => `${p.first} ${p.last}`;
const frame = (ctx, title, sub, list, buttons, help, opts = {}) => {
  ctx.screens.frame('stats-screen', el('h1', { text: title }), sub ? el('div.league-status', { text: sub }) : null,
    list, el('div.over-buttons', {}, buttons), el('div.setup-help', { html: help }));
  ctx.screens.nav.set([...(opts.rows || []), ...buttons], { columns: 1, index: opts.index || 0, onBack: ctx.onExit, onTab: opts.onTab });
};
const button = (label, fn, cls = '') => { const b = el(`div.start-btn${cls}`, { text: label }); b.activate = fn; return b; };
const row = (cells, cls = '') => el(`div.st-row${cls}`, {}, cells);

function summary(ctx, ui, f) {
  const h = f.history[f.history.length - 1];
  const past = f.history.slice().reverse().map((x) => row([el('span.st-team', { text: String(x.year) }), el('span.st-name', { text: `Champion: ${x.championName}` }), el('span.st-num', { text: x.record })]));
  const rounds = f.playoffs?.rounds || [];
  const lost = rounds.flatMap((games, r) => games.map((g) => ({ g, r }))).find(({ g }) => g.score && ((g.home === f.userTeam && g.score[0] < g.score[1]) || (g.away === f.userTeam && g.score[1] < g.score[0])));
  let exit = h.madePlayoffs ? '' : ' and missed the playoffs';
  if (lost) {
    const mineHome = lost.g.home === f.userTeam, by = ctx.teams[mineHome ? lost.g.away : lost.g.home];
    exit = ` · out in the ${PLAYOFF_ROUND_NAMES[lost.r]}: ${by.city} ${by.name} beat you ${Math.max(...lost.g.score)}-${Math.min(...lost.g.score)}`;
  } else if (h.champion === f.userTeam) exit = ' and won it all';
  const head = (text) => el('div.dc-head', { text });
  const line = (tag, name, note) => row([el('span.st-team', { text: tag }), el('span.st-name', { text: name }), el('span.st-num', { text: note })]);
  const awards = (f.awards?.[h.year] || []).map((a) => el('div.fr-score', { text: `${a.award}: ${a.pos} ${a.name}, ${a.team} (${a.line})` }));
  const honors = f.honors?.[h.year];
  const nods = honors ? [...[['All-Pro', honors.allPro], ['All-Pro 2nd', honors.allPro2], ['All-Star', honors.allStar.flatMap((c) => c.players)]]
    .flatMap(([tag, list]) => list.filter((x) => x.ti === f.userTeam).map((x) => [x.rid, line(tag, `${x.pos} ${x.name}`, `${x.ovr} OVR`)])).reduce((m, [id, r]) => (m.has(id) ? m : m.set(id, r)), new Map()).values()] : [];
  const mine = { stats: Object.fromEntries(Object.entries(f.stats || {}).filter(([, s]) => s.teamIdx === f.userTeam)) };
  const best = [['passYds', 'pass yds'], ['rushYds', 'rush yds'], ['recYds', 'rec yds'], ['tackles', 'tackles'], ['sacks', 'sacks'], ['defInt', 'picks']]
    .flatMap(([k, label]) => leaders(mine, k, 1).map((x) => el('div.fr-score', { text: `${x.pos} ${x.name}: ${x.value.toLocaleString('en-US')} ${label}` })));
  const opener = f.offseason.next?.flatMap((w) => w).find((g) => g.home === f.userTeam || g.away === f.userTeam);
  const foe = opener && ctx.teams[opener.home === f.userTeam ? opener.away : opener.home];
  // Fired: the only way on is another team's offer.
  const fired = f.owner?.fired;
  const onward = () => { progressPlayers(f, ctx.teams); save(ctx); offseasonScreen(ctx, ui); };
  const go = fired ? jobOffers(f, ctx.teams).map(({ ti, ovr }) => button(`Join the ${ctx.teams[ti].name} (${ovr} OVR)`, () => { takeJob(f, ctx.teams, ti); onward(); }))
    : [button('Start the offseason', onward)];
  frame(ctx, `${h.year} Season Complete`, `${h.championName} won the ${LEAGUE.championship} · you went ${h.record}${exit}`,
    el('div.fr-sched', {},
      el('div.st-table', {}, ...(awards.length ? [head('League awards'), ...awards] : []), head('Your honors'), ...(nods.length ? nods : [el('div.st-empty', { text: 'Nobody on your team made an honors list.' })]), head('Seasons'), ...past),
      el('div.fr-week', {}, ...(best.length ? [head('Your leaders'), ...best] : []),
        ...(foe ? [head(`Next: ${f.year + 1} opener`), el('div.fr-score', { text: `${opener.home === f.userTeam ? 'Home against' : 'Away at'} the ${foe.city} ${foe.name}` })] : []))),
    [...go, button('Main Menu', ctx.onExit, '.secondary')],
    fired ? 'You were fired: the owner gave up on you. Pick your next team.' : 'Players age a year, then contracts, free agency, the draft and cut-downs.');
}

function progression(ctx, ui, f) {
  const rows = (f.offseason.report || []).map((r) => {
    const d = r.retired ? 'Retired' : `${r.after - r.before >= 0 ? '+' : ''}${r.after - r.before}`;
    return row([el('span.dc-pos', { text: r.pos }), el('span.st-name', { text: r.name }), el('span.st-num', { text: String(r.age) }),
      el('span.st-num', { text: `${r.before} → ${r.after ?? '—'}` }), el(`span.st-num${r.retired || r.after < r.before ? '.down' : r.after > r.before ? '.up' : ''}`, { text: d })]);
  });
  frame(ctx, 'Player Progression', `Your players a year older · ${f.offseason.retired} players retired around the league${f.offseason.hof?.length ? ` · Hall of Fame class: ${f.offseason.hof.map((h) => `${h.name} (${h.pos})`).join(', ')}` : ''}`,
    el('div.st-table', {}, row([el('span.dc-pos', { text: 'POS' }), el('span.st-name', { text: 'Player' }), el('span.st-num', { text: 'AGE' }), el('span.st-num', { text: 'OVR' }), el('span.st-num', { text: '+/-' })], '.st-head'), rows),
    [f.career ? button('Continue: the front office handles the rest', () => { careerOffseason(f, ctx.teams); save(ctx); ui.hub(); })
      : button('Contracts', () => { f.offseason.step = 'resign'; save(ctx); offseasonScreen(ctx, ui); })], '▲▼ scroll', { rows, index: rows.length }); // start on the button, not 54 presses above it
}

/**
 * Career (the owner's call: the player has no say over the team): every club, his own included, re-signs, signs free
 * agents, drafts and cuts down by itself (manager.js `managed` is -1); then the new season starts. He may be let go or
 * moved along the way: followCareer puts f.userTeam on his new club.
 */
function careerOffseason(f, teams) {
  if (f.offseason.step === 'progression' || f.offseason.step === 'resign') finishResigning(f, teams);
  if (f.offseason.step === 'freeagency') { advanceFreeAgency(f, teams, FA_HOURS); cpuFreeAgency(f, teams); makeDraft(f, teams); }
  if (f.offseason.step === 'draft') finishDraft(f, teams);
  cpuCutDowns(f, teams);
  followCareer(f, teams);
  startNextSeason(f, teams);
  followCareer(f, teams);
}

function resignStep(ctx, ui, f, focus = 0, note = null) {
  const team = ctx.teams[f.userTeam];
  const keep = (f.offseason.keep ||= Object.fromEntries(expiring(team).map((p) => [p.id, p.ovr >= 68 && p.age < 32])));
  const list = expiring(team).sort((a, b) => b.ovr - a.ovr);
  // Contract talks (UPDATE 5.0): his terms = the deal agreed, else what he's asking now.
  const terms = (p) => { const t = talksWith(f, p); return t.done || { salary: t.salary, years: t.years }; };
  for (const p of list) if (talksWith(f, p).walked) keep[p.id] = false;
  for (const p of list) if (lastSnapper(team, p)) keep[p.id] = true; // the only long snapper always re-signs
  const keepIds = () => new Set(list.filter((p) => keep[p.id]).map((p) => p.id));
  const proj = projectedPayroll(team, keepIds(), terms);
  // Positions nobody will be left at (retirements and expired deals can empty one in a single summer).
  const empty = () => rosterShort(team.roster.filter((p) => p.years > 0 || keep[p.id])).filter(([pos, have]) => !have && pos !== 'FB' && pos !== 'LS').map(([pos]) => pos);
  const finish = async () => {
    const hold = rookieReserve(f, f.userTeam);
    if (projectedPayroll(team, keepIds(), terms) > f.cap - hold) { notice(`That's over the ${money(f.cap)} salary cap, counting ${money(hold)} held for your draft picks: let someone go.`); return; }
    const gone = empty();
    if (gone.length && !await confirmBox(`You'll have nobody at ${gone.map((pos) => (pos === 'QB' ? 'QUARTERBACK' : pos)).join(', ')}. You can still sign or draft one. Go on?`, { title: 'Empty position', danger: true })) { resignStep(ctx, ui, f, focus); return; }
    ctx.screens.extraButtons = null;
    for (const p of list) if (keep[p.id]) resign(team, p.id, terms(p));
    delete f.offseason.keep; delete f.offseason.talks;
    finishResigning(f, ctx.teams);
    save(ctx);
    offseasonScreen(ctx, ui);
  };
  // The roster-table look (same as the practice squad / cut-downs): one clean row per expiring player, his card on top.
  const head = (list.length ? `${list.length} contracts expired · next season ${money(proj)} of ${money(f.cap)}${proj > f.cap ? ' (OVER THE CAP)' : ''}${f.tagUsed === f.year ? ' · tag used' : ''}` : 'No contracts expired this year');
  playerTable(ctx.screens, {
    title: 'Re-sign Players', head: ['PLAYER', 'POS', 'AGE', 'OVR', 'NOW', 'TERMS', 'STATUS'],
    rows: list.map((p, i) => {
      const t = talksWith(f, p), tm = terms(p);
      const status = t.walked ? 'WALKED' : !keep[p.id] ? 'LET GO' : t.done ? 'SIGNED' : 'KEEP';
      return { p, team, cls: keep[p.id] && !t.walked ? 'hl' : '', cells: [`${p.first[0]}. ${p.last}`, p.pos, p.age, p.ovr, money(p.salary || 0), `${tm.years} yr ${money(tm.salary)}`, status],
        act: () => (isAdvanced(f) ? roomPanel(ctx, ui, f, p, keep, i) : talksPanel(ctx, ui, f, p, keep, i)) };
    }),
    count: note ? `${note} · ${head}` : head,
    chips: [...(empty().length ? [`<b style="color:#ff6b5e">WARNING: NO ${empty().join(', NO ')}</b>`] : []), (() => { const sh = rosterShort(team.roster.filter((p) => p.years > 0 || keep[p.id])); return sh.length ? `NEEDS ${sh.map(([pos, h, n]) => `${pos} ${h}/${n}`).join(' · ')}` : 'ROSTER SHAPE OK'; })()],
    bar: '<span><b class="btn A">A</b> NEGOTIATE</span><span><b class="btn Y">Y</b> FRANCHISE TAG</span><span><b class="btn X">X</b> DONE: FREE AGENCY</span><span><b class="btn B">B</b> MAIN MENU</span>',
    empty: 'No expiring contracts. Go on to free agency.', focus, onBack: ctx.onExit,
    extra: async (fr) => {
      if (fr.pressed.X) { finish(); return; }
      if (!fr.pressed.Y) return;
      const p = ctx.screens.nav.current?.player;
      if (!p) return;
      const price = tagSalary(ctx.teams, p);
      if (!await confirmBox(`Franchise tag ${who(p)} for one year at ${money(price)}?`)) return;
      const r = applyTag(f, ctx.teams, team, p);
      if (!r.ok) { notice(r.reason); return; }
      logTransaction(f, `${team.abbr} use the franchise tag on ${p.pos} ${who(p)} (${money(r.salary)})`);
      save(ctx); resignStep(ctx, ui, f);
    },
  });
}

/** Advanced franchises: the deal room (base salary, signing bonus, years; patience and interest). */
function roomPanel(ctx, ui, f, p, keep, i) {
  const team = ctx.teams[f.userTeam];
  const t = talksWith(f, p);
  if (t.walked || t.done) { resignStep(ctx, ui, f, i, t.walked ? `${who(p)} is testing free agency.` : `${who(p)} is signed: ${t.done.years} yr at ${money(t.done.salary)}.`); return; }
  dealRoomScreen(ctx.screens, { f, teams: ctx.teams, team, p, store: null, title: 'RE-SIGN · CONTRACT OFFER',
    onMove: (move) => { const r = roomMove(f, ctx.teams, team, p, move); if (r.result === 'accept') keep[p.id] = true; if (r.result === 'walk') keep[p.id] = false; save(ctx); return r; },
    onDone: () => resignStep(ctx, ui, f, i, t.done ? `${who(p)} signs: ${t.done.years} yr, ${money(t.done.salary)} a year${t.done.bonus ? ` (${money(t.done.bonus)} bonus)` : ''}.` : `${who(p)} walked away: he'll test free agency.`),
    onBack: () => resignStep(ctx, ui, f, i) });
}

/** Contract talks with one expiring player: offers at his ask / below it / with more or fewer years, or let him go. */
function talksPanel(ctx, ui, f, p, keep, i, msg = null) {
  const team = ctx.teams[f.userTeam];
  const t = talksWith(f, p);
  const back = (note = null) => resignStep(ctx, ui, f, i, note);
  const offer = (salary, years) => () => {
    const r = makeOffer(f, ctx.teams, team, p, { salary, years });
    if (r.result === 'accept') keep[p.id] = true;
    if (r.result === 'walk') keep[p.id] = false;
    save(ctx);
    if (r.result === 'counter') talksPanel(ctx, ui, f, p, keep, i, r.text); else back(r.text);
  };
  const r05 = (v) => Math.round(v * 20) / 20;
  const dots = '●'.repeat(Math.max(0, t.patience)) + '○'.repeat(Math.max(0, PATIENCE - t.patience));
  const title = `${who(p)} · ${p.pos} ${p.ovr} · asks ${t.years} yr at ${money(t.salary)} · patience ${dots}${msg ? ` · ${msg}` : ''}`;
  if (t.walked || t.done) { back(t.walked ? `${who(p)} is testing free agency.` : `${who(p)} is signed: ${t.done.years} yr at ${money(t.done.salary)}.`); return; }
  actionsPanel(ctx.screens, title, [
    [`Meet his ask: ${t.years} yr, ${money(t.salary)}`, offer(t.salary, t.years), 'he signs'],
    [`Offer 5% less (${money(r05(t.salary * 0.95))})`, offer(r05(t.salary * 0.95), t.years), 'a small ask'],
    [`Offer 12% less (${money(r05(t.salary * 0.88))})`, offer(r05(t.salary * 0.88), t.years), 'he may counter'],
    [`Offer 20% less (${money(r05(t.salary * 0.8))})`, offer(r05(t.salary * 0.8), t.years), 'lowballs cost patience'],
    t.years > 1 ? [`One year shorter (${t.years - 1} yr) at his ask`, offer(t.salary, t.years - 1), (p.age ?? 27) <= 29 ? 'young players want security' : 'older players mind less'] : null,
    [`One year longer (${t.years + 1} yr), 4% less`, offer(r05(t.salary * 0.96), t.years + 1), (p.age ?? 27) >= 30 ? 'a vet likes the security' : ''],
    keep[p.id] ? ['Let him go', () => { keep[p.id] = false; back(); }, 'he becomes a free agent'] : ['Keep him (at his terms)', () => { keep[p.id] = true; back(); }, ''],
  ], () => back());
}

function freeagency(ctx, ui, f, filter = 0, focus = 0) {
  const team = ctx.teams[f.userTeam];
  const tabs = ['All', ...POSITIONS];
  const fa = faClock(f);
  const pool = f.offseason.pool.filter((p) => filter === 0 || p.pos === tabs[filter]).slice(0, 60);
  const redo = (i = ctx.screens.nav.index) => freeagency(ctx, ui, f, filter, i);
  const rows = pool.map((p) => {
    const ask = faAsk(f, p), full = askingSalary(p);
    const r = row([el('span.dc-pos', { text: p.pos }), el('span.st-name', { text: who(p) }), el('span.st-num', { text: `age ${p.age}` }), el('span.st-num', { text: String(p.ovr) }),
      el(`span.st-num${payroll(team) + ask > f.cap ? '.down' : ask < full ? '.up' : ''}`, { text: money(ask) })]);
    r.activate = async () => {
      if (team.roster.length >= ROSTER_LIMIT + 8) { notice('Your roster is full: release someone in the Roster screen first.'); return; }
      // Money for the rookies is held back; a minimum-deal body can still be signed.
      const hold = ask > MIN_SALARY * 2 ? rookieReserve(f, f.userTeam) : 0;
      const short = payroll(team) + ask > f.cap - hold;
      if (!short && !await confirmBox(`Sign ${p.pos} ${who(p)} for ${money(ask)}?`, { yes: 'Sign' })) return; // one tap only looks (testers, Dec 26)
      if (short || !signFreeAgent(f, team, p.id)) { notice(`Not enough cap space: he wants ${money(ask)}${hold ? ` and ${money(hold)} is held for your draft picks` : ''}.`); return; }
      if (p.ovr >= 72) logTransaction(f, `${team.abbr} signs free agent ${p.pos} ${who(p)} (${money(ask)})`);
      save(ctx);
      const at = ctx.screens.nav.index; // before the number picker takes the cursor
      const after = () => { save(ctx); redo(at); };
      if (ui.ctx?.prefs?.autoNumbers) after(); else numberPicker(ctx.screens, team, p, after); // you pick his number
    };
    return r;
  });
  const leave = () => { ctx.screens.extraButtons = null; };
  const advance = (h) => {
    const out = advanceFreeAgency(f, ctx.teams, h);
    for (const x of out) if (x.ovr >= 72) logTransaction(f, `${x.team} signs free agent ${x.pos} ${x.name} (${money(x.salary)})`);
    save(ctx); redo();
  };
  const done = button(fa.hour >= FA_HOURS ? 'Done: on to the draft' : 'Finish free agency: on to the draft', () => {
    leave();
    advanceFreeAgency(f, ctx.teams, FA_HOURS);
    cpuFreeAgency(f, ctx.teams);
    makeDraft(f, ctx.teams);
    save(ctx);
    offseasonScreen(ctx, ui);
  });
  const left = FA_HOURS - fa.hour;
  const feed = fa.feed.slice(0, 14).map((x) => el(`div.fa-sign${x.ovr >= 80 ? '.star' : ''}`, {}, el('span.fa-h', { text: `H${x.hour}` }), el('b', { text: x.team }),
    el('span', { text: `${x.pos} ${x.name}` }), el('em', { text: `${x.ovr} · ${money(x.salary)}` })));
  ctx.screens.frame('stats-screen', el('h1', { text: 'Free Agency' }),
    el('div.fa-clock', {}, el('b', { text: left > 0 ? `HOUR ${fa.hour} OF ${FA_HOURS}` : 'FREE AGENCY IS OVER' }),
      el('i', {}, el('u', { style: { width: `${(100 * fa.hour) / FA_HOURS}%` } })),
      el('span', { text: left > 0 ? `Prices drop every hour (now ${Math.round(100 - (30 * fa.hour) / FA_HOURS)}% of the ask) · other teams sign the players they need while you wait` : 'The clock has run out: sign who is left, then on to the draft' })),
    el('div.league-status', { text: `Your roster: ${team.roster.length} players · ${capLine(f, team)} · ${money(rookieReserve(f, f.userTeam))} held for draft picks · pick a player to sign him at his price` }),
    el('div.pc-tabs', {}, tabs.map((t, i) => el(`div.pc-tab${i === filter ? '.on' : ''}`, { text: t }))),
    el('div.fr-sched', {}, el('div.st-table', {}, rows.length ? rows : el('div.st-empty', { text: 'Nobody available at this position.' })),
      el('div.fr-week', {}, el('div.dc-head', { text: 'Latest signings' }), el('div.fa-feed', {}, feed.length ? feed : el('div.st-empty', { text: 'Nobody has signed yet.' })),
        el('div.dc-head', { text: 'Your roster' }), needsPanel(team))),
    el('div.over-buttons', {}, done),
    el('div.setup-help', { html: `<b class="btn A">A</b> sign &nbsp; ${left > 0 ? '<b class="btn Y">Y</b> wait 1 hour &nbsp; <b class="btn X">X</b> wait 6 hours &nbsp; ' : ''}<b class="btn LB">LB</b>/<b class="btn RB">RB</b> position &nbsp; ▲▼ scroll` }));
  ctx.screens.nav.set([...rows, done], { columns: 1, index: Math.min(focus, rows.length), onBack: () => { leave(); ctx.onExit(); }, onTab: (d) => freeagency(ctx, ui, f, (filter + d + tabs.length) % tabs.length) });
  ctx.screens.extraButtons = left > 0 ? (fr) => { if (fr.pressed.Y) advance(1); else if (fr.pressed.X) advance(6); } : null;
}

/** Letter grade for a rating / overall (scouting report, draft board). */
const GRADES = [[90, 'A+'], [85, 'A'], [81, 'A-'], [78, 'B+'], [74, 'B'], [71, 'B-'], [68, 'C+'], [64, 'C'], [60, 'C-'], [55, 'D']];
const letterOf = (v) => (GRADES.find(([min]) => v >= min) || [0, 'F'])[1];
const SHORT = Object.fromEntries(RATINGS);

function draft(ctx, ui, f, focus = 0, filter = 0, follow = null) {
  const d = f.offseason.draft;
  const teams = ctx.teams;
  if (d.at >= d.picks.length) { finishDraft(f, teams); save(ctx); offseasonScreen(ctx, ui); return; }
  const pick = d.picks[d.at];
  const mine = pick.team === f.userTeam;
  const myPicks = d.picks.filter((p) => p.team === f.userTeam && p.player).map((p) => row([el('span.st-team', { text: `R${p.round}` }), el('span.dc-pos', { text: p.player.pos }), el('span.st-name', { text: p.player.name }), el('span.st-num', { text: String(p.player.ovr) })]));
  const recent = d.picks.slice(Math.max(0, d.at - 6), d.at).reverse().map((p) => el('div.fr-score', { text: `R${p.round} #${p.pick} ${teams[p.team].abbr}: ${p.player.name} (${p.player.pos} ${p.player.ovr})` }));
  let rows = [];
  let buttons;
  if (mine) {
    // You see scouting estimates: a range for overall and no potential until you spend a scouting point (X).
    const want = POS_TABS[filter][1];
    const all = d.cls.filter((p) => !want || want.includes(p.pos)).map((p) => ({ p, v: scoutView(p) })).sort((a, b) => b.v.rank - a.v.rank);
    // The man just scouted stays on the board (and under the cursor) even if he fell out of the top 40.
    const board = all.filter((x, i) => i < 40 || x.p.id === follow);
    const need = needs(teams[f.userTeam]);
    rows = board.map(({ p, v }, i) => {
      const grade = letterOf(v.sort);
      const r = row([el('span.st-team', { text: String(i + 1) }), el('span.dc-pos', { text: p.pos }), el('span.st-name', { text: who(p) }), el('span.st-num', { text: `age ${p.age}` }),
        el(`span.st-num${v.scouted ? '.up' : ''}`, { text: v.ovr }), el('span.st-num', { text: v.pot }),
        el(`span.st-num.dr-lg.g-${grade[0]}`, { text: v.scouted ? grade : `${grade}?` }), el(`span.st-num.dr-fit${need[p.pos] > 0 ? '.on' : ''}`, { text: need[p.pos] > 0 ? 'NEED' : '' })]);
      r._pv = { p, v };
      r.activate = async () => { if (!await confirmBox(`Draft ${p.pos} ${who(p)}?`, { yes: 'Draft him' })) return; makePick(f, teams, p.id); save(ctx); draft(ctx, ui, f); };
      r.scout = () => { if (scoutProspect(f, p.id)) { save(ctx); draft(ctx, ui, f, 0, filter, p.id); } };
      return r;
    });
    buttons = [button('Auto-pick', () => { makePick(f, teams); save(ctx); draft(ctx, ui, f); }, '.secondary'),
      button('Trade this pick', () => pickOffers(ctx, ui, f), '.secondary')];
  } else {
    buttons = [
      button('Sim to my next pick', () => { simToUserPick(f, teams); save(ctx); draft(ctx, ui, f); }),
      button('Sim the rest of the draft', () => { finishDraft(f, teams); save(ctx); offseasonScreen(ctx, ui); }, '.secondary'),
    ];
  }
  // Your last pick's grade (shown until the next pick of yours).
  const lg = d.lastGrade && d.at - d.lastGrade.at <= 8 ? d.lastGrade : null;
  const gradeCard = lg ? el('div.dr-grade', {}, el('small', { text: `${lg.pos} ${lg.name.toUpperCase()}` }), el('b', { text: lg.word }),
    el('div.dr-gl', {}, el('span.dr-letter', { text: lg.letter }), el('span', { text: `#${lg.trueRank} on the board by true value when you took him (pick ${lg.pick})` }))) : null;
  // Slide 8: the clock panel, the focused prospect's header, the board, and the wall of picks so far.
  const ot = teams[pick.team];
  const next = d.picks.slice(d.at + 1, d.at + 5);
  const clock = el('div.dr-clock', { style: { '--tc': ot.colors.primary } }, logoCanvas(ot.logo, 54),
    el('div', {}, el('small', { text: `RD ${pick.round} · PK ${pick.pick}` }), el('b', { text: mine ? 'YOU ARE ON THE CLOCK' : `${ot.abbr} ON THE CLOCK` }),
      next.length ? el('div.dr-next', {}, el('small', { text: 'NEXT' }), next.map((pk) => el(`span${pk.team === f.userTeam ? '.me' : ''}`, { style: { '--tc': teams[pk.team].colors.primary } }, logoCanvas(teams[pk.team].logo, 20), teams[pk.team].abbr))) : null));
  const head = el('div.dr-head');
  const showProspect = (p, v) => {
    head.innerHTML = '';
    if (!p) { head.append(el('div.dr-hname', { text: mine ? 'Pick a prospect' : `${ot.city} ${ot.name}` })); return; }
    head.append(el('div.dr-hpos', { text: p.pos }), el('div', {}, el('small', { text: `${p.age} yrs${p.college ? ` · ${p.college}` : ''}${p.height ? ` · ${Math.floor(p.height / 12)}'${p.height % 12}"` : ''}${p.weight ? ` · ${p.weight} lbs` : ''}`.toUpperCase() }),
      el('div.dr-hname', { text: `${p.first} ${p.last}`.toUpperCase() })),
      el('div.dr-hstats', {}, [['OVR', v.ovr], ['POTENTIAL', v.pot], ['SCOUTED', v.scouted ? '100%' : `${d.scoutLeft ?? 0} pts left`]].map(([l, x]) => el('div', {}, el('b', { text: x }), el('small', { text: l })))),
      // Scouting report: the position's key ratings as letter grades (unscouted: shifted by the same scouting error, marked ?).
      el('div.dr-report', {}, Object.entries(OVERALL_WEIGHTS[p.pos] || {}).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k]) => {
        const g = letterOf((p.ratings?.[k] ?? 50) + (v.scouted ? 0 : p.scoutErr || 0));
        return el('div', {}, el(`b.g-${g[0]}`, { text: v.scouted ? g : `${g}?` }), el('small', { text: SHORT[k] }));
      })));
  };
  if (mine) rows.forEach((r, i) => { const { p, v } = r._pv; r.onfocusitem = () => showProspect(p, v); if (i === 0) showProspect(p, v); });
  else showProspect(null);
  const wall = el('div.dr-wall', {}, d.picks.slice(Math.max(0, d.at - 24), d.at).map((pk) => el('div.dr-tile', { style: { '--tc': teams[pk.team].colors.primary } },
    logoCanvas(teams[pk.team].logo, 30), el('div', {}, el('small', { text: `R${pk.round} P${pk.pick} · ${pk.player.pos}` }), el('b', { text: (pk.player.first ? `${pk.player.first[0]}. ${pk.player.last}` : pk.player.name.replace(/^(\S)\S*\s/, '$1. ')).toUpperCase() })))));
  ctx.screens.frame('stats-screen dr-screen', el('div.dr-top', {}, clock, head, gradeCard),
    el('div.dr-body', {}, mine ? el('div.dr-board', {}, el('div.pc-tabs', {}, POS_TABS.map(([n], i) => el(`div.pc-tab${i === filter ? '.on' : ''}`, { text: n }))), el('div.st-row.st-head', {}, ['#', 'POS', 'PROSPECT', 'AGE', 'OVR', 'POT', 'GRADE', 'FIT'].map((h, i) => el(`span.${i === 0 ? 'st-team' : i === 2 ? 'st-name' : i === 1 ? 'dc-pos' : 'st-num'}`, { text: h }))), el('div.st-table', {}, rows))
      : el('div.dr-board', {}, el('div.dc-head', { text: 'Your picks' }), el('div.st-table', {}, myPicks.length ? myPicks : el('div.st-empty', { text: 'Your picks will show here.' }))),
      el('div.dr-side', {}, el('div.dc-head', { text: 'Draft board' }), wall, el('div.dc-head', { text: 'Your roster' }), needsPanel(teams[f.userTeam]))),
    recent.length ? el('div.dr-ticker', {}, el('b', { text: 'THE PICKS' }), el('div.dr-tk', {}, recent)) : null,
    el('div.over-buttons', {}, buttons),
    el('div.setup-help', { html: mine ? '<b class="btn A">A</b> draft &nbsp; <b class="btn X">X</b> scout &nbsp; <b class="btn LB">LB</b>/<b class="btn RB">RB</b> position &nbsp; ▲▼ scroll' : '<b class="btn A">A</b> select' }));
  const at = rows.findIndex((r) => r._pv.p.id === follow);
  ctx.screens.nav.set([...rows, ...buttons], { columns: 1, onBack: ctx.onExit, index: at < 0 ? focus : at, exact: at >= 0,
    onTab: mine ? (dd) => draft(ctx, ui, f, 0, (filter + dd + POS_TABS.length) % POS_TABS.length) : undefined });
  ctx.screens.extraButtons = mine ? (fr) => { if (fr.pressed.X) ctx.screens.nav.items[ctx.screens.nav.index]?.scout?.(); } : null;
}

/** Draft day: teams behind you offer their pick plus more to move up into your spot. */
function pickOffers(ctx, ui, f) {
  const teams = ctx.teams;
  const offers = draftDayOffers(f, teams, new RNG(f.seed + f.offseason.draft.at));
  const rows = offers.map((o) => {
    const r = row([el('span.st-team', { text: teams[o.from].abbr }), el('span.st-name', { text: `Your pick for ${dealText(teams, o.give)}` })]);
    r.activate = () => {
      executeDeal(f, teams, f.userTeam, { players: [], picks: [o.gets] }, o.from, o.give);
      logTransaction(f, `${teams[f.userTeam].abbr} trade down with ${teams[o.from].abbr}: get ${dealText(teams, o.give)}`);
      save(ctx); draft(ctx, ui, f);
    };
    return r;
  });
  const back = button('Keep the pick', () => draft(ctx, ui, f), '.secondary');
  ctx.screens.frame('stats-screen', el('h1', { text: 'Trade Down Offers' }),
    el('div.league-status', { text: rows.length ? 'Teams picking later want your spot. A accepts.' : 'Nobody wants to move up right now.' }),
    el('div.st-table', {}, rows), el('div.over-buttons', {}, back),
    el('div.setup-help', { html: '<b class="btn A">A</b> accept &nbsp; <b class="btn B">B</b> back' }));
  ctx.screens.nav.set([...rows, back], { columns: 1, onBack: () => draft(ctx, ui, f) });
}

function cutdown(ctx, ui, f) {
  const team = ctx.teams[f.userTeam];
  const next = () => {
    // Anyone still over (and back under the cap), with dead money; the young ones go to your practice squad, the rest are free.
    const levels = posLevels(ctx.teams);
    for (const p of cutDownCharged(f, team, f.cap).sort((a, b) => (a.age ?? 25) - (b.age ?? 25))) {
      if (addToPS(team, p, levels)) logTransaction(f, `${team.abbr} cut-down: ${p.pos} ${p.first} ${p.last} to the practice squad`);
      else { f.offseason.pool.push(p); logTransaction(f, `${team.abbr} cut-down: released ${p.pos} ${p.first} ${p.last}`); }
    }
    fillRoster(f, team, 46); // a short roster gets the best affordable free agents
    cpuCutDowns(f, ctx.teams);
    startNextSeason(f, ctx.teams);
    save(ctx);
    ui.hub();
  };
  // Same screen as the opening cut-down: A = practice squad / release, Y = auto-cut, then Continue starts the season.
  cutDownScreen(ui, { onDone: next, onAuto: next, title: `Cut Down to 53 · ${f.year + 1}` });
}
