// More franchise screens (Update 1.0): injury report with injured reserve, practice squad, waiver wire, league-wide
// player search and the pre-game preview from your coordinators. `ui` = FranchiseUI (ctx.screens, f, teams, save(), hub()).
import { el } from './nav.js';
import { playerTable, actionsPanel, playerCard, playerHero } from './rosterEditor.js';
import { POSITIONS, ROSTER_COUNTS } from '../data/positions.js';
import { logoCanvas } from '../render/logo.js';
import { sortHead, sortKeys, sortRows, POS_TABS } from './sortable.js';
import { gameStatus, reinjuryRisk, injuryLine, placeOnIR, activateFromIR, activeCount, IR_MIN, IR_RETURNS } from '../franchise/health.js';
import { PS_MAX, ELEVATE_MAX, ELEVATE_PER_GAME, addToPS, promoteFromPS, promoteAsk, elevate, psEligible, isVeteranPS, unelevate, releaseFromPS } from '../franchise/practiceSquad.js';
import { posLevels } from '../franchise/freeAgents.js';
import { payroll, money, chargeRelease } from '../franchise/contracts.js';
import { standings, rank } from '../franchise/season.js';
import { gameWhen } from '../franchise/nflSchedule.js';
import { moraleOf } from '../franchise/development.js';
import { traitsOf, TRAITS } from '../data/traits.js';
import { alphaOrder } from './screens.js';
import { logTransaction } from '../franchise/franchise.js';
import { addFreeAgent } from '../franchise/freeAgents.js';
import { cutDown } from '../franchise/offseason.js';
import { releasePlayer, lastSnapper } from '../data/rosterOps.js';
import { ensureDraftClass, scoutInSeason, importDraftClass } from '../franchise/draftClass.js';
import { scoutView } from '../franchise/extras.js';
import { pickFile } from '../data/storage.js';
import { parseCSV, freeAgentsFromRows } from '../data/csv.js';
import { notice, confirmBox, choose, ask } from './dialog.js';
import { draftClassesScreen, saveDraftClass } from './draftClasses.js';
import { draftPack, useDraftPack } from '../franchise/draftPacks.js';

const POS_FILTERS = POS_TABS;

/** A generic sortable player table. cols = [[label, getter(p, t), fmt?]]. */
function table(cols, list, sort, onRow) {
  const head = el('div.st-row.st-head', {}, sortHead(cols.map((c) => c[0]), sort, 'span.st-num').map((h, i) => { if (cols[i][3]) h.classList.add(cols[i][3]); return h; }));
  const rows = sortRows(list, sort, cols.map((c) => (x) => c[1](x))).map((x) => {
    const r = el(`div.st-row${x.mine ? '.mine' : ''}`, {}, cols.map((c, i) => el(`span.st-num${i === sort.col ? '.sorted' : ''}${c[3] ? '.' + c[3] : ''}`, { text: String(c[2] ? c[2](x) : c[1](x)) })));
    r.activate = () => onRow?.(x);
    return r;
  });
  return { head, rows };
}

// ---------------------------------------------------------------------------------------------------------------
/** Injury report: status (Out / Doubtful / Questionable / IR), the diagnosis, re-injury risk; IR moves; sit/play. */
export function injuryReport(ui, mine = true, sort = { col: null, asc: false, cur: 0 }) {
  const { screens } = ui.ctx;
  const f = ui.f, teams = ui.teams, me = teams[f.userTeam];
  const list = teams.flatMap((t, ti) => (mine && ti !== f.userTeam ? [] : t.roster.filter((p) => p.injury).map((p) => ({ p, t, ti }))));
  const cols = [['TM', (x) => x.t.abbr], ['POS', (x) => x.p.pos], ['PLAYER', (x) => `${x.p.first} ${x.p.last}`, null, 'wide'], ['OVR', (x) => x.p.ovr],
    ['STATUS', (x) => gameStatus(x.p.injury) || 'Healthy'], ['INJURY', (x) => injuryLine(x.p.injury), null, 'wide'], ['RISK', (x) => (x.p.injury.weeks <= 1 && !x.p.injury.ir ? reinjuryRisk(x.p.injury).toUpperCase() : '—')],
    ['PLAYS?', (x) => (x.p.injury.ir ? 'No' : x.p.injury.weeks >= 2 ? 'No' : x.p.injury.sit ? 'Sits' : 'Plays')]];
  const { head, rows } = table(cols, list.length ? list : [], sort, (x) => mine && action(x.p));
  const action = (p) => {
    const inj = p.injury;
    if (inj.ir) {
      if (activateFromIR(me, p)) { logTransaction(f, `${me.abbr} activate ${p.pos} ${p.first} ${p.last} from injured reserve`); ui.save(); }
    } else if (inj.weeks >= IR_MIN || inj.severe) {
      if (placeOnIR(me, p)) { logTransaction(f, `${me.abbr} place ${p.pos} ${p.first} ${p.last} on injured reserve`); ui.save(); }
    } else if (inj.weeks <= 1) { inj.sit = !inj.sit; ui.save(); }
    injuryReport(ui, mine, sort);
  };
  const empty = el('div.st-empty', { text: mine ? 'Your team is healthy.' : 'No injuries around the league.' });
  const irCount = me.roster.filter((p) => p.injury?.ir).length;
  screens.frame('stats-screen wide-table', el('h1', { text: 'Injury Report' }),
    el('div.st-team-filter', { text: mine ? `${me.city} ${me.name} · ${activeCount(me)}/53 active · ${irCount} on IR · ${IR_RETURNS - (me.irReturns || 0)} IR returns left` : 'Whole league' }),
    el('div.st-table', {}, head, rows.length ? rows : empty),
    el('div.setup-help', { html: `<b class="btn A">A</b> ${mine ? 'IR: place (out 4+ weeks) / activate · questionable: play or sit' : ''} &nbsp; ◀︎▶︎ column <b class="btn X">X</b> sort &nbsp; <b class="btn Y">Y</b> my team / league &nbsp; <b class="btn B">B</b> back` }));
  screens.nav.set(rows.length ? rows : [empty], { columns: 1, onBack: () => ui.hub('Team') });
  screens.extraButtons = (fr) => {
    if (sortKeys(fr, sort, cols.length, () => injuryReport(ui, mine, sort))) return;
    if (fr.pressed.Y) injuryReport(ui, !mine, sort);
  };
}

// ---------------------------------------------------------------------------------------------------------------
/** Practice squad: your 16 in the roster-table look; A = actions (edit, elevate / undo, sign to the 53, release); X = add a free agent. */
export function practiceSquadScreen(ui, mode = 'squad', filter = 0, focus = 0) {
  const { screens } = ui.ctx;
  const f = ui.f, me = ui.teams[f.userTeam];
  const ps = me.ps ||= [];
  const levels = posLevels(ui.teams); // practice squads are for fringe players: starters / good backups want a real deal
  if (mode === 'add') {
    const [fname, positions] = POS_FILTERS[filter];
    const pool = (f.freeAgents || []).filter((p) => (!positions || positions.includes(p.pos)) && psEligible(me, p, levels)).sort((a, b) => b.ovr - a.ovr || (a.age ?? 30) - (b.age ?? 30)).slice(0, 60);
    playerTable(screens, {
      title: 'Add to Practice Squad', head: ['PLAYER', 'POS', 'OVR', 'AGE', 'TYPE'],
      rows: pool.map((p) => ({ p, team: me, cells: [`${p.first[0]}. ${p.last}`, p.pos, p.ovr, p.age, isVeteranPS(p) ? 'VET' : 'YOUNG'], act: () => {
        f.freeAgents.splice(f.freeAgents.indexOf(p), 1);
        if (addToPS(me, p, levels)) logTransaction(f, `${me.abbr} sign ${p.pos} ${p.first} ${p.last} to the practice squad`);
        ui.save(); practiceSquadScreen(ui);
      } })),
      chips: [`<b class="btn LB">LB</b><b class="btn RB">RB</b> ${fname.toUpperCase()}`], count: `${ps.length}/${PS_MAX} on the squad · up to 6 veterans · only players below backup level sign here`,
      bar: '<span><b class="btn A">A</b> SIGN TO THE PRACTICE SQUAD</span><span><b class="btn B">B</b> BACK</span>', empty: 'Nobody eligible here.',
      onBack: () => practiceSquadScreen(ui), onTab: (d) => practiceSquadScreen(ui, 'add', (filter + d + POS_FILTERS.length) % POS_FILTERS.length),
    });
    return;
  }
  const elevatedNow = me.roster.filter((p) => p.elevated).length;
  const list = [...ps].sort((a, b) => b.ovr - a.ovr);
  const again = (i = 0) => practiceSquadScreen(ui, 'squad', 0, i);
  playerTable(screens, {
    title: 'Practice Squad', head: ['PLAYER', 'POS', 'OVR', 'AGE', 'ELEV', 'STATUS'],
    rows: list.map((p, i) => ({ p, team: me, cls: p.elevated ? 'hl' : '', cells: [`${p.first[0]}. ${p.last}`, p.pos, p.ovr, p.age, `${p.elevations || 0}/${ELEVATE_MAX}`, p.elevated ? 'ELEVATED' : ''],
      act: () => psActions(ui, p, () => again(i)) })),
    count: `${ps.length}/${PS_MAX} players · elevated this week ${elevatedNow}/${ELEVATE_PER_GAME} · ${ELEVATE_MAX} elevations each a season`,
    bar: '<span><b class="btn A">A</b> ACTIONS</span><span><b class="btn Y">Y</b> SIGN TO THE 53</span><span><b class="btn X">X</b> ADD A FREE AGENT</span><span><b class="btn B">B</b> BACK</span>',
    empty: 'Empty. X adds players from free agency.', focus, onBack: () => ui.hub('Team'),
    extra: (fr) => {
      if (fr.pressed.X) { screens.extraButtons = null; practiceSquadScreen(ui, 'add'); return; }
      if (fr.pressed.Y) {
        const p = screens.nav.current?.player;
        if (p && promoteFromPS(me, p, f.cap)) { logTransaction(f, `${me.abbr} sign ${p.pos} ${p.first} ${p.last} off the practice squad (${money(p.salary)})`); ui.save(); }
        else if (p) { notice('No room: your roster is full or the salary cap is. Release someone first.').then(again); return; }
        again();
      }
    },
  });
}

/**
 * Cut down to 53 (the opening cut-down and the offseason one): your roster, lowest rated first; A on a player =
 * move him to the practice squad (if he's eligible and there's room) or release him. Y = let the coaches auto-cut
 * the rest. `onDone` runs once the roster is at 53 or fewer (a Continue row appears).
 */
export function cutDownScreen(ui, { onDone, onAuto = null, limit = 53, title = 'Cut Down to 53', pos = null, side = 'left', focus = 0 } = {}) {
  // Depth-chart style (UPDATE 6.0, the user's ask): positions on the left with how many you have against a typical
  // roster, the picked position's players on the right (best first) under the focused player's header; A on a player =
  // practice squad / release / keep. Cutting below a position's minimum asks first (the box starts on No).
  const { screens } = ui.ctx;
  const f = ui.f, me = ui.teams[f.userTeam];
  const over = me.roster.length - limit;
  // The offseason cut-down also has to get under the cap, and you pick who pays for it.
  const overCap = f.phase === 'offseason' ? Math.max(0, payroll(me) - f.cap) : 0;
  const done = over <= 0 && overCap <= 0;
  const levels = posLevels(ui.teams);
  const have = {};
  for (const p of me.roster) have[p.pos] = (have[p.pos] || 0) + 1;
  const minOf = (ps) => Math.max(1, (ROSTER_COUNTS[ps] || 1) - 1);
  // Start on the position with the most extra bodies.
  const cur = pos || [...POSITIONS].sort((x, y) => ((have[y] || 0) - ROSTER_COUNTS[y]) - ((have[x] || 0) - ROSTER_COUNTS[x]))[0];
  const again = (o = {}) => cutDownScreen(ui, { onDone, onAuto, limit, title, pos: cur, side: 'right', focus: 0, ...o });
  const left = POSITIONS.map((ps) => {
    const n = have[ps] || 0, typ = ROSTER_COUNTS[ps];
    const r = el(`div.dx-pos${ps === cur ? '.on' : ''}${n > typ ? '.cd-over' : n < minOf(ps) ? '.hurt' : ''}`, {},
      el('b', { text: ps }), el('span', { text: n > typ ? `${n - typ} extra` : n < minOf(ps) ? 'short' : '' }), el('em', { text: `${n}/${typ}` }));
    r.activate = () => cutDownScreen(ui, { onDone, onAuto, limit, title, pos: ps, side: 'right' });
    r.onfocusitem = () => { if (ps !== cur && side === 'left') queueMicrotask(() => cutDownScreen(ui, { onDone, onAuto, limit, title, pos: ps, side: 'left' })); };
    return r;
  });
  const list = me.roster.filter((p) => p.pos === cur).sort((x, y) => y.ovr - x.ovr);
  const heroBox = el('div.cd-hero');
  const showHero = (p) => { heroBox.replaceChildren(p ? playerHero(p, me) : el('div.dx-empty', { text: cur })); };
  const cutOne = async (p, how) => {
    if (lastSnapper(me, p)) { await notice(`${p.first} ${p.last} is your only long snapper. Sign another before you cut him.`); again({ focus: list.indexOf(p) }); return; }
    if ((have[p.pos] || 0) - 1 < minOf(p.pos)
      && !(await confirmBox(`That leaves you with ${(have[p.pos] || 0) - 1} at ${p.pos} (a team usually keeps at least ${minOf(p.pos)}). Cut him anyway?`, { yes: 'Cut Him', no: 'Keep Him', title: 'Short at ' + p.pos, danger: true }))) { again({ focus: list.indexOf(p) }); return; }
    if (how === 'ps') { addToPS(me, p, levels); logTransaction(f, `${me.abbr} cut-down: ${p.pos} ${p.first} ${p.last} to the practice squad`); }
    else { if (f.phase === 'offseason') chargeRelease(f, me, p); releasePlayer(me, p.id); addFreeAgent(f, p); logTransaction(f, `${me.abbr} cut-down: released ${p.pos} ${p.first} ${p.last}`); }
    ui.save(); again({ focus: Math.max(0, list.indexOf(p) - 1) });
  };
  const right = list.map((p, i) => {
    const ps = psEligible(me, p, levels);
    const r = el(`div.dx-row.cd-row${p.career ? '.avail' : ''}`, {}, el('span.dx-rank', { text: String(i + 1) }), el('span.dx-name', { text: `${p.first} ${p.last}${p.career ? ' (you)' : ''}` }),
      el('span.dx-c', { text: String(p.age ?? '') }), el('span.dx-c.ovr', { text: String(p.ovr) }), el('span.dx-c', { text: (p.salary ?? 0).toFixed(2) }), el('span.dx-c', { text: ps ? 'PS OK' : '' }));
    r.onfocusitem = () => showHero(p);
    r.activate = () => {
      if (p.career) return;
      actionsPanel(screens, `${p.first} ${p.last}`, [
        ps ? ['Move to Practice Squad', () => cutOne(p, 'ps'), `${(me.ps || []).length}/${PS_MAX} on the squad`] : null,
        ['Release', () => cutOne(p, 'cut'), 'he becomes a free agent'],
        ['Keep', () => again({ focus: i })],
      ], () => again({ focus: i }));
    };
    r.navTo = { left: left[POSITIONS.indexOf(cur)] };
    return r;
  });
  if (right.length) left[POSITIONS.indexOf(cur)].navTo = { right: right[0] };
  showHero(list[Math.min(focus, list.length - 1)]);
  const head = el('div.dx-row.dx-head.cd-row', {}, el('span.dx-rank', { text: '#' }), el('span.dx-name', { text: 'PLAYER' }), el('span.dx-c', { text: 'AGE' }),
    el('span.dx-c.ovr', { text: 'OVR' }), el('span.dx-c', { text: '$M' }), el('span.dx-c', { text: 'SQUAD' }));
  screens.frame('mono-screen dx-screen',
    el('div.dx-top', {}, el('h1', { text: title }),
      el('div.cd-count' + (done ? '.ok' : '.over'), { text: `${me.roster.length} / ${limit}` }),
      el('div.dx-note', { text: [overCap > 0 ? `OVER THE CAP BY ${money(overCap)}` : f.phase === 'offseason' ? `${money(f.cap - payroll(me))} under the cap` : null,
        over > 0 ? `${over} more to cut · practice squad ${(me.ps || []).length}/${PS_MAX}` : done ? `You're at ${me.roster.length}: continue when ready` : 'release players to get under'].filter(Boolean).join(' · ') })),
    el('div.dx-main', {},
      el('div.dx-left', {}, left),
      el('div.dx-right', {}, heroBox, el('div.dx-title', { text: `${cur} · ${list.length} on the roster (typical ${ROSTER_COUNTS[cur]})` }),
        el('div.dx-table', {}, head, right.length ? right : el('div.st-empty', { text: `Nobody at ${cur}.` })))),
    el('div.mm2-bar', { html: `<span><b class="btn A">A</b> ${side === 'left' ? 'PICK POSITION' : 'PRACTICE SQUAD / RELEASE'}</span>${done ? '<span><b class="btn X">X</b> CONTINUE</span>' : '<span><b class="btn Y">Y</b> AUTO-CUT THE REST</span>'}<span><b class="btn B">B</b> ${side === 'left' ? 'MAIN MENU' : 'POSITIONS'}</span>` }));
  const items = [...left, ...right];
  const index = side === 'left' || !right.length ? POSITIONS.indexOf(cur) : left.length + Math.min(focus, right.length - 1);
  screens.nav.set(items, { spatial: true, index,
    onBack: () => (screens.nav.index >= left.length ? cutDownScreen(ui, { onDone, onAuto, limit, title, pos: cur, side: 'left' }) : confirmBox('Leave the franchise for the main menu? It is saved.', { yes: 'Main Menu', title: 'Leave Franchise' }).then((ok) => { if (ok) { screens.extraButtons = null; ui.ctx.onExit(); } })) });
  screens.extraButtons = (fr) => {
    if (fr.pressed.X && done) { screens.extraButtons = null; onDone(); }
    else if (fr.pressed.Y && !done) {
      screens.extraButtons = null;
      if (onAuto) { onAuto(); return; }
      for (const p of cutDown(me, limit, Infinity, f).sort((a, b) => (a.age ?? 25) - (b.age ?? 25))) {
        if (addToPS(me, p, levels)) logTransaction(f, `${me.abbr} cut-down: ${p.pos} ${p.first} ${p.last} to the practice squad`);
        else { addFreeAgent(f, p); logTransaction(f, `${me.abbr} cut-down: released ${p.pos} ${p.first} ${p.last}`); }
      }
      ui.save(); onDone();
    }
  };
  return items;
}

/** One practice-squad player's actions: edit him, elevate for this week's game (or undo it), sign him to the 53, release. */
function psActions(ui, p, back) {
  const { screens } = ui.ctx;
  const f = ui.f, me = ui.teams[f.userTeam];
  const done = (msg) => { if (msg) logTransaction(f, msg); ui.save(); back(); };
  const name = `${p.pos} ${p.first} ${p.last}`;
  const full = me.roster.filter((q) => q.elevated).length >= ELEVATE_PER_GAME;
  const editCtx = { screens, teams: ui.teams, onChange: () => ui.save(), pickTeam: ui.ctx.pickTeam, cardBack: back };
  actionsPanel(screens, `${p.first} ${p.last}`, [
    ['Edit Player', () => playerCard(editCtx, f.userTeam, p.id)],
    p.elevated === 'played' ? null : p.elevated
      ? ['Undo Elevation', () => { unelevate(me, p); done(); }, 'he stays on the practice squad this week']
      : ['Elevate for This Game', () => { if (elevate(me, p)) done(`${me.abbr} elevate ${name} from the practice squad`); },
        (p.elevations || 0) >= ELEVATE_MAX ? 'used all elevations: sign him to play' : full ? `already ${ELEVATE_PER_GAME} elevated: undo one first` : `${ELEVATE_MAX - (p.elevations || 0)} elevations left this season`],
    ['Sign to the 53', () => { if (promoteFromPS(me, p, f.cap)) done(`${me.abbr} sign ${name} off the practice squad (${money(p.salary)})`); },
      me.roster.filter((q) => !q.injury?.ir && !q.elevated).length >= 53 ? 'roster full: release someone first'
        : payroll(me) + promoteAsk(p) > f.cap ? `asks ${money(promoteAsk(p))}: not enough cap space` : `one year at ${money(promoteAsk(p))}`],
    ['Release', () => { releaseFromPS(me, p, (q) => addFreeAgent(f, q)); done(`${me.abbr} release ${name} from the practice squad`); }, 'he becomes a free agent'],
  ], back);
}

// ---------------------------------------------------------------------------------------------------------------
/** Waiver wire: players released this week; A puts in (or withdraws) a claim. Claims are processed in waiver order. */
export function waiversScreen(ui) {
  const { screens } = ui.ctx;
  const f = ui.f, teams = ui.teams;
  const list = f.waivers || [];
  const rows = list.map((w) => {
    const claimed = w.claims.includes(f.userTeam);
    const r = el(`div.st-row${claimed ? '.mine' : ''}`, {}, el('span.st-num', { text: w.p.pos }), el('span.st-num.wide', { text: `${w.p.first} ${w.p.last}` }),
      el('span.st-num', { text: String(w.p.ovr) }), el('span.st-num', { text: String(w.p.age) }), el('span.st-num', { text: w.from !== null && w.from !== undefined ? teams[w.from].abbr : '' }),
      el('span.st-num', { text: claimed ? 'CLAIMED' : '' }));
    r.activate = () => { if (claimed) w.claims.splice(w.claims.indexOf(f.userTeam), 1); else w.claims.push(f.userTeam); ui.save(); waiversScreen(ui); };
    return r;
  });
  const order = rank(standings(teams, f.schedule)).reverse().map((r) => r.team);
  const pos = order.indexOf(f.userTeam) + 1;
  screens.frame('stats-screen', el('h1', { text: 'Waiver Wire' }),
    el('div.st-team-filter', { text: `Your waiver priority: ${pos} of ${teams.length} (worst record claims first). Claims go through when the week ends.` }),
    el('div.st-row.st-head', {}, ['POS', 'PLAYER', 'OVR', 'AGE', 'FROM', ''].map((h, i) => el(`span.st-num${i === 1 ? '.wide' : ''}`, { text: h }))),
    el('div.st-table', {}, rows.length ? rows : el('div.st-empty', { text: 'Nobody on waivers right now.' })),
    el('div.setup-help', { html: '<b class="btn A">A</b> Claim / withdraw &nbsp; <b class="btn B">B</b> back' }));
  screens.nav.set(rows.length ? rows : [el('div')], { columns: 1, onBack: () => ui.hub('Front Office') });
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * Every player in the league: a name search box (type; Menu jumps into it), position filter (LB/RB), team filter (Y),
 * sortable columns, your players highlighted. With no search it is the league's best players by overall.
 */
export function playerSearch(ui, state = null) {
  const { screens } = ui.ctx;
  const f = ui.f, teams = ui.teams;
  const st = state || { filter: 0, team: null, q: '', sort: { col: 3, asc: false, cur: 3 } };
  const words = (st.q || '').toLowerCase().split(/\s+/).filter(Boolean);
  // Each typed word matches the start of the first name, last name or team ("mi" finds Miles and Mitchell, not Dominic).
  const hit = (p, t) => {
    if (!words.length) return true;
    const toks = `${p.first} ${p.last} ${t.abbr || ''}`.toLowerCase().split(/[\s'.-]+/);
    return words.every((w) => toks.some((k) => k.startsWith(w)));
  };
  const [fname, positions] = POS_FILTERS[st.filter];
  const order = alphaOrder(teams);
  const list = [];
  teams.forEach((t, ti) => {
    if (st.team !== null && st.team !== ti) return;
    for (const p of t.roster) if ((!positions || positions.includes(p.pos)) && hit(p, t)) list.push({ p, t, ti, mine: ti === f.userTeam });
  });
  if (st.team === -1 || st.team === null) for (const p of f.freeAgents || []) if ((!positions || positions.includes(p.pos)) && hit(p, { abbr: 'FA' })) list.push({ p, t: { abbr: 'FA' }, ti: -1 });
  const cols = [['TM', (x) => x.t.abbr], ['POS', (x) => x.p.pos], ['PLAYER', (x) => `${x.p.first} ${x.p.last}`, null, 'wide'], ['OVR', (x) => x.p.ovr], ['AGE', (x) => x.p.age ?? 0],
    ['$M', (x) => x.p.salary ?? 0, (x) => (x.p.salary ?? 0).toFixed(1)], ['YRS', (x) => x.p.years ?? 0], ['MOOD', (x) => moraleOf(x.p)],
    ['TRAITS', (x) => traitsOf(x.p).length, (x) => traitsOf(x.p).map((id) => TRAITS[id].name).join(', ') || '', 'wide']];
  const all = sortRows(list, st.sort, cols.map((c) => (x) => c[1](x))).slice(0, 150);
  const head = el('div.st-row.st-head', {}, sortHead(cols.map((c) => c[0]), st.sort, 'span.st-num').map((h, i) => { if (cols[i][3]) h.classList.add(cols[i][3]); return h; }));
  const rows = all.map((x) => {
    const r = el(`div.st-row${x.mine ? '.mine' : ''}`, {}, cols.map((c, i) => el(`span.st-num${i === st.sort.col ? '.sorted' : ''}${c[3] ? '.' + c[3] : ''}`, { text: String(c[2] ? c[2](x) : c[1](x)) })));
    r.activate = () => { if (x.ti >= 0) ui.ctx.rosterScreen(x.ti, () => playerSearch(ui, st)); };
    return r;
  });
  const teamLabel = st.team === null ? 'Whole league + free agents' : `${teams[st.team].city} ${teams[st.team].name}`;
  // The search box: every keystroke filters (the game's keyboard controls ignore a focused text field).
  const box = el('input.ps-search', { type: 'text', placeholder: 'Type a name to search…', spellcheck: 'false' });
  box.value = st.q || '';
  const refocus = st.typing; // read before the re-render: the old box losing focus clears st.typing
  box.addEventListener('input', () => { st.q = box.value; st.typing = true; playerSearch(ui, st); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape' || e.key === 'ArrowDown') { e.preventDefault(); st.typing = false; box.blur(); } });
  box.addEventListener('focus', () => { st.typing = true; });
  box.addEventListener('blur', () => { st.typing = false; });
  screens.frame('stats-screen wide-table', el('h1', { text: 'Player Search' }), box,
    el('div.pc-tabs', {}, POS_FILTERS.map(([n], i) => el(`div.pc-tab${i === st.filter ? '.on' : ''}`, { text: n }))),
    el('div.st-team-filter', { text: `${words.length ? `"${st.q.trim()}" · ` : 'Top players · '}${teamLabel} · ${list.length} players${list.length > 150 ? ' (top 150 shown)' : ''}` }),
    el('div.st-table', {}, head, rows.length ? rows : el('div.st-empty', { text: 'Nobody.' })),
    el('div.setup-help', { html: `<b class="btn LB">LB</b>/<b class="btn RB">RB</b> ${fname} &nbsp; ◀︎▶︎ column <b class="btn X">X</b> sort &nbsp; <b class="btn Y">Y</b> team &nbsp; <b class="btn A">A</b> open roster &nbsp; <b class="btn Menu">☰</b> search &nbsp; <b class="btn B">B</b> back` }));
  screens.nav.set(rows.length ? rows : [el('div')], { columns: 1, onBack: () => ui.hub('Front Office'), onTab: (d) => playerSearch(ui, { ...st, filter: (st.filter + d + POS_FILTERS.length) % POS_FILTERS.length }) });
  if (refocus) { st.typing = true; box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
  screens.extraButtons = (fr) => {
    if (fr.pressed.Menu) { box.focus(); return; }
    if (sortKeys(fr, st.sort, cols.length, () => playerSearch(ui, st))) return;
    if (fr.pressed.Y) {
      const i = st.team === null ? -1 : order.indexOf(st.team);
      st.team = i + 1 >= order.length ? null : order[i + 1];
      playerSearch(ui, st);
    }
  };
}

// ---------------------------------------------------------------------------------------------------------------
/** Season team ranks from the franchise stats (per game): offense and defense yards, points, 3rd downs. */
export function teamRanks(f, teams) {
  const n = teams.length;
  const T = teams.map(() => ({ gp: 0, pf: 0, pa: 0, passY: 0, rushY: 0, passA: 0, rushA: 0, passYA: 0, rushYA: 0, sacks: 0, sacked: 0 }));
  for (const wk of f.schedule) for (const g of wk) {
    if (!g.score) continue;
    for (const [ti, oi, pf, pa] of [[g.home, g.away, g.score[0], g.score[1]], [g.away, g.home, g.score[1], g.score[0]]]) { T[ti].gp++; T[ti].pf += pf; T[ti].pa += pa; }
  }
  // Player season totals by team (roster ownership now).
  const owner = new Map();
  teams.forEach((t, ti) => t.roster.forEach((p) => owner.set(String(p.id), ti)));
  for (const [rid, s] of Object.entries(f.stats || {})) {
    const ti = owner.get(rid) ?? s.teamIdx;
    if (ti === undefined || ti < 0) continue;
    T[ti].passY += s.passYds || 0; T[ti].rushY += s.rushYds || 0; T[ti].sacks += s.sacks || 0;
  }
  const per = (k) => T.map((x) => (x.gp ? x[k] / x.gp : 0));
  const rankOf = (vals, low = false) => vals.map((v) => 1 + vals.filter((w) => (low ? w < v : w > v)).length);
  const passY = per('passY'), rushY = per('rushY'), pf = per('pf'), pa = per('pa'), sacks = per('sacks');
  return { passY, rushY, pf, pa, sacks, r: { passY: rankOf(passY), rushY: rankOf(rushY), pf: rankOf(pf), pa: rankOf(pa, true), sacks: rankOf(sacks) }, n };
}

/** Pre-game preview: your coordinators on the opponent — their stars and leaders, and how the teams rank. */
export function gamePreview(ui, g) {
  const { screens } = ui.ctx;
  const f = ui.f, teams = ui.teams;
  const oi = g.home === f.userTeam ? g.away : g.home;
  const opp = teams[oi], me = teams[f.userTeam];
  const R = teamRanks(f, teams);
  const lead = (ti, k) => Object.entries(f.stats || {}).filter(([rid]) => teams[ti].roster.some((p) => String(p.id) === rid)).map(([rid, s]) => ({ s, p: teams[ti].roster.find((q) => String(q.id) === rid) }))
    .filter((x) => (x.s[k] || 0) > 0).sort((a, b) => b.s[k] - a.s[k])[0];
  const leaderRow = (label, x, k, unit) => el('div.pg-lead', {}, el('small', { text: label }), el('b', { text: x ? `${x.p.pos} ${x.p.first[0]}. ${x.p.last}` : '—' }), el('span', { text: x ? `${Math.round(x.s[k])} ${unit}` : '' }));
  const stars = [...opp.roster].sort((a, b) => b.ovr - a.ovr).slice(0, 4);
  const coord = (role) => opp.coaches?.[role]?.name || (role === 'oc' ? 'Offensive coordinator' : 'Defensive coordinator');
  const myOC = me.coaches?.oc?.name || 'Your offensive coordinator', myDC = me.coaches?.dc?.name || 'Your defensive coordinator';
  const ord = (k) => { const r = R.r[k][oi]; return `${r}${r % 10 === 1 && r !== 11 ? 'st' : r % 10 === 2 && r !== 12 ? 'nd' : r % 10 === 3 && r !== 13 ? 'rd' : 'th'}`; };
  const passD = lead(oi, 'passYds'), rushD = lead(oi, 'rushYds'), recD = lead(oi, 'recYds'), sackD = lead(oi, 'sacks'), intD = lead(oi, 'defInt');
  const dc = el('div.pv-card', {}, el('div.pg-ptitle', { text: `${myDC.toUpperCase()}: THEIR OFFENSE` }),
    el('p', { text: !R.pf.some(Boolean) ? 'No games played yet, so there is nothing to scout.' : `${opp.name} average ${R.pf[oi].toFixed(1)} points (${ord('pf')}), ${R.passY[oi].toFixed(0)} passing yards (${ord('passY')}) and ${R.rushY[oi].toFixed(0)} rushing yards (${ord('rushY')}) a game.` }),
    leaderRow('PASS', passD, 'passYds', 'yds'), leaderRow('RUSH', rushD, 'rushYds', 'yds'), leaderRow('REC', recD, 'recYds', 'yds'),
    el('p.pv-key', { text: rushD && R.r.rushY[oi] <= 8 ? `Stop the run: ${rushD.p.last} is the key.` : passD ? `Keep ${passD.p.last} uncomfortable: pressure and disguise.` : 'Play sound, assignment football.' }));
  const oc = el('div.pv-card', {}, el('div.pg-ptitle', { text: `${myOC.toUpperCase()}: THEIR DEFENSE` }),
    el('p', { text: !R.pf.some(Boolean) ? 'No games played yet.' : `${opp.name} allow ${R.pa[oi].toFixed(1)} points a game (${ord('pa')}) and get ${R.sacks[oi].toFixed(1)} sacks a game (${ord('sacks')}).` }),
    leaderRow('SACKS', sackD, 'sacks', ''), leaderRow('INT', intD, 'defInt', ''),
    el('p.pv-key', { text: sackD && sackD.s.sacks >= 4 ? `Account for ${sackD.p.last} on every pass: slide protection his way.` : intD ? `${intD.p.last} has a nose for the ball: don't stare down your first read.` : 'Take what the coverage gives you.' }));
  const starsCard = el('div.pv-card', {}, el('div.pg-ptitle', { text: 'PLAYERS TO WATCH' }),
    ...stars.map((p) => el('div.pg-lead', {}, el('small', { text: p.pos }), el('b', { text: `${p.first} ${p.last}` }), el('span', { text: `${p.ovr} OVR${traitsOf(p).length ? ' · ' + traitsOf(p).map((id) => TRAITS[id].name).join(', ') : ''}` }))));
  // Team matchup (the user's reference): a banner in both teams' colors, then each stat side by side with its league rank
  // (top ten green, bottom ten red).
  const A = g.away, H = g.home;
  const rk = (k, ti) => R.r[k][ti];
  const rkCls = (r) => (r <= 10 ? '.good' : r > teams.length - 10 ? '.bad' : '');
  const ordN = (r) => `${r}${r % 10 === 1 && r !== 11 ? 'ST' : r % 10 === 2 && r !== 12 ? 'ND' : r % 10 === 3 && r !== 13 ? 'RD' : 'TH'}`;
  const statRow = (label, k, dec = 1) => el('div.mu-row', {},
    el(`span.mu-rk${rkCls(rk(k, A))}`, { text: ordN(rk(k, A)) }), el('b.mu-v', { text: R[k][A].toFixed(dec) }),
    el('span.mu-l', { text: label }), el('b.mu-v', { text: R[k][H].toFixed(dec) }), el(`span.mu-rk${rkCls(rk(k, H))}`, { text: ordN(rk(k, H)) }));
  const matchup = el('div.mu', {},
    el('div.mu-band', {}, el('div.mu-side', { style: { '--tc': teams[A].colors.primary } }, logoCanvas(teams[A].logo, 64), el('b', { text: teams[A].abbr })),
      el('div.mu-side.r', { style: { '--tc': teams[H].colors.primary } }, el('b', { text: teams[H].abbr }), logoCanvas(teams[H].logo, 64))),
    el('div.mu-head', { text: 'TEAM MATCHUP' }),
    statRow('POINTS / G', 'pf'), statRow('PASS YDS / G', 'passY'), statRow('RUSH YDS / G', 'rushY'), statRow('POINTS ALLOWED / G', 'pa'), statRow('SACKS / G', 'sacks'));
  const start = el('div.start-btn', { text: 'Play Game' });
  start.activate = () => ui.ctx.playGame(g);
  // Play only the big drives (game/skip.js). A career player already skips the snaps he isn't in.
  const moments = f.career ? null : el('div.start-btn', { text: 'Play Moments' });
  if (moments) moments.activate = () => ui.ctx.playGame(g, { moments: true });
  screens.frame('mono-screen pv-screen', el('h1', { text: 'Game Preview' }),
    el('div.pv-top', {}, logoCanvas(teams[g.away].logo, 90), el('div.pv-vs', {}, el('b', { text: `${teams[g.away].abbr} @ ${teams[g.home].abbr}` }), el('small', { text: `${gameWhen(g)}${g.venue ? ` · ${g.venue.stadium}, ${g.venue.city}` : ''}` }),
        (g.short || []).length ? el('small', { text: `Short week: ${g.short.map((t) => teams[t].abbr).join(', ')} (tired legs)` }) : null), logoCanvas(teams[g.home].logo, 90)),
    R.pf.some((v) => v > 0) ? matchup : null, el('div.pv-grid', {}, dc, oc, starsCard), el('div.pv-go', {}, start, moments),
    el('div.setup-help', { html: '<b class="btn A">A</b> Play &nbsp; <b class="btn B">B</b> back' }));
  screens.nav.set([start, moments].filter(Boolean), { columns: 2, onBack: () => ui.hub() });
}

// ---------------------------------------------------------------------------------------------------------------
/**
 * Draft scouting all season: next year's class (generated, or imported from a CSV with Y), sorted by what your scouts
 * think. X spends a scouting point (3 a week) to see a prospect's real overall and potential.
 */
export function scoutingScreen(ui, filter = 0, follow = null) {
  const { screens } = ui.ctx;
  const f = ui.f;
  const dc = ensureDraftClass(f);
  const [fname, positions] = POS_FILTERS[filter];
  const list = dc.players.filter((p) => !positions || positions.includes(p.pos)).map((p) => ({ p, v: scoutView(p) })).sort((a, b) => b.v.rank - a.v.rank).filter((x, i) => i < 80 || x.p.id === follow);
  const rows = list.map(({ p, v }, i) => {
    const r = el(`div.st-row${v.scouted ? '.mine' : ''}`, {}, el('span.st-num', { text: String(i + 1) }), el('span.st-num', { text: p.pos }), el('span.st-num.wide', { text: `${p.first} ${p.last}` }),
      el('span.st-num.sc-school', { text: p.college || '' }), el('span.st-num', { text: String(p.age) }), el('span.st-num', { text: v.ovr }), el('span.st-num', { text: v.pot }));
    r.scout = () => { if (scoutInSeason(f, p.id)) { ui.save(); scoutingScreen(ui, filter, p.id); } };
    r.activate = r.scout;
    return r;
  });
  screens.frame('stats-screen', el('h1', { text: `${dc.year} Draft Class` }),
    el('div.pc-tabs', {}, POS_FILTERS.map(([n], i) => el(`div.pc-tab${i === filter ? '.on' : ''}`, { text: n }))),
    el('div.st-team-filter', { text: `${f.scoutPoints ?? 0} scouting points (3 more each week; the rest carry into the draft) · ${dc.name ? `"${dc.name}"` : dc.imported ? 'imported class' : 'generated class'}` }),
    el('div.st-row.st-head', {}, ['RK', 'POS', 'PROSPECT', 'SCHOOL', 'AGE', 'OVR', 'POT'].map((h, i) => el(`span.st-num${i === 2 ? '.wide' : i === 3 ? '.sc-school' : ''}`, { text: h }))),
    el('div.st-table', {}, rows),
    el('div.setup-help', { html: `<b class="btn A">A</b>/<b class="btn X">X</b> scout &nbsp; <b class="btn Y">Y</b> use a saved class / import a CSV / save this class &nbsp; <b class="btn LB">LB</b>/<b class="btn RB">RB</b> ${fname} &nbsp; <b class="btn B">B</b> back` }));
  const at = list.findIndex((x) => x.p.id === follow);
  screens.nav.set(rows, { columns: 1, index: Math.max(0, at), exact: at >= 0, onBack: () => ui.hub('Season'), onTab: (d) => scoutingScreen(ui, (filter + d + POS_FILTERS.length) % POS_FILTERS.length) });
  screens.extraButtons = async (fr) => {
    if (fr.pressed.X) screens.nav.items[screens.nav.index]?.scout?.();
    if (fr.pressed.Y) {
      screens.extraButtons = null;
      const how = await choose(`The ${dc.year} draft class: replace it or keep a copy. Replacing it starts scouting over.`,
        [['Use a Saved Class', 'saved'], ['Import a CSV', 'csv'], ['Save This Class', 'save']], { title: 'Draft Class' });
      if (how === 'saved') {
        draftClassesScreen(screens, {
          title: 'USE A DRAFT CLASS', note: `Pick a class for the ${dc.year} draft.`,
          onBack: () => scoutingScreen(ui, filter),
          onPick: async (c) => {
            if (await confirmBox(`Use "${c.pack.name}" (${c.pack.players.length} prospects) as the ${dc.year} draft class? The current class and its scouting are replaced.`, { yes: 'Use It' })) {
              try { useDraftPack(f, c.pack); ui.save(); notice(`"${c.pack.name}" is the ${dc.year} draft class.`); } catch (e) { notice(e.message); }
            }
            scoutingScreen(ui, filter);
          },
        });
        return;
      }
      if (how === 'save') {
        const name = await ask('Name this draft class', `${f.name || 'Franchise'} ${dc.year} class`, { max: 60 });
        if (name && name.trim()) {
          try { saveDraftClass(draftPack(dc.players, name.trim())); await notice(`Saved "${name.trim()}" to My Draft Classes.`); } catch (e) { await notice(e.message); }
        }
      }
      if (how === 'csv') {
        const file = await pickFile('.csv,text/csv');
        if (file) {
          const rowsCSV = parseCSV(file.data);
          const { players } = freeAgentsFromRows(rowsCSV);
          if (players.length) { importDraftClass(f, players, rowsCSV); ui.save(); notice(`Imported ${players.length} prospects for the ${f.year + 1} draft.`); }
          else notice('No prospects found (roster.csv format: first, last, pos, ratings...; optional POT column).');
        }
      }
      scoutingScreen(ui, filter);
    }
  };
}

/** Your roster by position against what a 53-man roster usually carries (for the draft / re-signing / trades). */
const TARGET = { QB: 3, HB: 4, FB: 1, WR: 6, TE: 3, T: 4, G: 4, C: 2, DE: 4, DT: 4, OLB: 4, MLB: 3, CB: 6, FS: 2, SS: 2, K: 1, P: 1 };
/** Positions short of a full 53-man shape: [pos, have, want] (the re-sign screen's NEEDS chip). */
export function rosterShort(roster) {
  const have = {};
  for (const p of roster) have[p.pos] = (have[p.pos] || 0) + 1;
  return Object.entries(TARGET).filter(([pos, n]) => (have[pos] || 0) < n).map(([pos, n]) => [pos, have[pos] || 0, n]);
}
export function needsPanel(team) {
  const have = {}, best = {};
  for (const p of team.roster) { have[p.pos] = (have[p.pos] || 0) + 1; best[p.pos] = Math.max(best[p.pos] || 0, p.ovr); }
  return el('div.fd-needs', {}, Object.entries(TARGET).map(([pos, n]) => el(`div${(have[pos] || 0) >= n ? '.ok' : (have[pos] || 0) === 0 ? '.none' : ''}`, {},
    el('span', { text: pos }), el('b', { text: `${have[pos] || 0}/${n}` }), el('small', { text: best[pos] ? ` top ${best[pos]}` : '' }))));
}
