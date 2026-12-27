import { TOUCH } from '../input/touch.js';
import { mouseMode } from '../input/keyboard.js';
import { el } from './nav.js';
import { playerHero, ratingCols, actionsPanel } from './rosterEditor.js';
import { OVERALL_WEIGHTS, RATINGS } from '../data/positions.js';

const CODE = Object.fromEntries(RATINGS);
import { DEPTH_SLOTS, eligibleForSlot, slotRating, placeInDepth, removeFromDepth, buildDepthChart } from '../data/depthChart.js';
import { kickWarning } from '../data/rosterOps.js';
import { confirmBox } from './dialog.js';

// Per team: the depth chart before "play the backups" (to put the starters back) and how far it went.
let BENCH = new WeakMap();
/** Forget every "play the backups" state (main.js, when a game's depth charts are put back). */
export function resetBench() { BENCH = new WeakMap(); }

const SLOT_NAMES = {
  QB: 'Quarterback', HB: 'Halfback', FB: 'Fullback', WR: 'Wide receiver', TE: 'Tight end', LT: 'Left tackle', LG: 'Left guard',
  C: 'Center', RG: 'Right guard', RT: 'Right tackle', LE: 'Left end', RE: 'Right end', DT: 'Defensive tackle',
  LOLB: 'Left OLB', MLB: 'Middle LB', ROLB: 'Right OLB', CB: 'Cornerback', FS: 'Free safety', SS: 'Strong safety',
  K: 'Kicker', P: 'Punter', LS: 'Long snapper', KR: 'Kick returner', PR: 'Punt returner',
  '3DRB': '3rd down back', PWHB: 'Power back', SLWR: 'Slot receiver', NB: 'Nickel back', SUBLB: 'Sub package LB',
  KOS: 'Kickoff specialist', RLE: 'Kick block left edge', RRE: 'Kick block right edge', RDT: 'Kick block tackle',
};

/**
 * Coaching: depth chart editor for one team (changes apply from the next snap).
 * energy(id) -> 0..1 shows how fresh each player is during a game (optional).
 */
export function depthChartScreen(screens, team, opts) {
  const { energy = null, onDone, onChange = () => {}, inGame = false, status = null, teams = null } = opts;
  const byId = new Map(team.roster.map((p) => [p.id, p]));
  // Why a player isn't playing: hurt today (status(id) from the game: 'OUT' / 'QUES'), or a roster injury.
  const hurt = (p) => {
    const st = status?.(p.id);
    if (st) return ` · ${st}`;
    return p.injury ? ` · INJ ${p.injury.weeks >= 8 ? 'season' : p.injury.weeks > 0 ? p.injury.weeks + ' wk' : 'Q'}` : '';
  };
  const out = (p) => !!status?.(p.id) && status(p.id) !== 'BACK' || (p.injury?.weeks > 0);
  const fresh = (p) => {
    if (!energy) return null;
    const e = energy(p.id);
    return el('span.dc-energy', {}, el('i', { style: { width: `${Math.round(e * 100)}%`, background: e > 0.75 ? '#3fbf3f' : e > 0.5 ? '#e8c32c' : '#e0403a' } }));
  };

  // One table per position (the owner's Dec 16 reference): the focused player's card on top, LT / RT position (hold = the list) and LB / RB team
  // chips, then SLOT / PLAYER / POS / OVR / AGE / ratings: the depth order numbered, everyone else who can play it as "--".
  const SLOTS = Object.keys(DEPTH_SLOTS);
  let cur = 0;
  let drag = null; // the man under a mouse button: released on another row, he moves there
  let shown = -1, before = null; // the slot on screen (same one: keep the scroll); its order before a pick-up, for cancel
  const ORD = ['STARTER', '2ND STRING', '3RD STRING'];
  const blowSkip = ['K', 'P', 'LS', 'KR', 'PR', 'KOS', 'RLE', 'RRE', 'RDT'];

  function draw(focusIdx = 0, holding = null) {
    screens.extraButtons = null;
    drag = null;
    const scroll = shown === cur ? screens.root.querySelector('.rt-body')?.scrollTop : 0;
    shown = cur;
    const slot = SLOTS[cur];
    const rcols = ratingCols(OVERALL_WEIGHTS[slot] ? slot : DEPTH_SLOTS[slot][0]);
    const list = (team.depth[slot] || []).filter((id) => byId.has(id));
    const listed = new Set(list);
    const others = eligibleForSlot(team, slot).filter((p) => !listed.has(p.id));
    const hero = el('div.rh-host');
    const show = (p, i) => { hero.innerHTML = ''; if (p) hero.append(playerHero(p, team, { depth: i < 0 ? 'NOT LISTED' : ORD[i] || `${i + 1}TH STRING` })); };
    const cells = (p, rank) => [rank, `${p.first[0]}. ${p.last}${hurt(p)}`, p.pos, slotRating(p, slot), p.age, ...rcols.map((k) => p.ratings[k])]
      .map((v, i) => el(`span.rt-c${i === 1 ? '.name' : ''}`, { text: String(v) }));
    const mk = (p, rank, cls) => el(`div.rt-row.dx2${cls}${out(p) ? '.hurt' : ''}`, {}, cells(p, rank), energy ? fresh(p) : null);
    const move = (id, to) => { placeInDepth(team, slot, id, to); onChange(); draw(to); };
    const pickUp = (id, i) => { before = [...list]; draw(i, id); };
    const remove = async (id, i) => {
      // A phone's REMOVE button sits by the thumb and acts on whoever is lit, the starter at first.
      if (TOUCH && !await confirmBox(`Take ${byId.get(id).last} off the ${SLOT_NAMES[slot]} depth chart?`, { yes: 'Remove', danger: true })) return;
      removeFromDepth(team, slot, id); onChange(); draw(Math.max(0, Math.min(i, list.length - 2)));
    };
    const depthRows = list.map((id, i) => {
      const p = byId.get(id);
      const r = mk(p, `${i + 1}.`, holding === id ? '.holding' : '');
      // A, click or tap: pick up; then the same on any row puts him there.
      r.activate = () => (!holding ? pickUp(id, i) : holding === id ? draw(i) : move(holding, i));
      r.onfocusitem = () => {
        show(p, i);
        // The stick or arrows carry him along. A pointer only points: hovering used to drag him around the list.
        if (holding && holding !== id && !screens.nav.pointer) { placeInDepth(team, slot, holding, i); onChange(); queueMicrotask(() => draw(i, holding)); }
      };
      r.onmousedown = () => { drag = id; };
      r.onmouseup = () => { if (drag && drag !== id && !TOUCH) move(drag, i); drag = null; };
      r.removePlayer = () => remove(id, i);
      return r;
    });
    const rest = others.map((p) => {
      const r = mk(p, '--', '.dim');
      r.onfocusitem = () => show(p, -1);
      r.activate = () => { before = [...list]; placeInDepth(team, slot, p.id, list.length); onChange(); draw(list.length, p.id); };
      return r;
    });
    const rows = [...depthRows, ...rest];
    const head = el('div.rt-row.dx2.rt-head', {}, ['SLOT', 'PLAYER', 'POS', 'OVR', 'AGE', ...rcols.map((k) => CODE[k])].map((h, i) => el(`span.rt-c${i === 1 ? '.name' : ''}`, { text: h })),
      energy ? el('span.rt-c', { text: 'ENERGY' }) : null);
    const bench = BENCH.get(team);
    const key = (b, label) => `<span data-b="${b}"><b class="btn ${b}">${b}</b> ${label}</span>`;
    const menuKey = mouseMode() ? 'View' : 'Menu'; // with keys and mouse, Esc goes back and Enter picks
    screens.frame('mono-screen rt-screen dx2-screen', hero,
      el('div.rt-filters', {},
        el('div.rt-chip', { html: `${teams ? `<b class="btn LB" data-b="LB">LB</b><b class="btn RB" data-b="RB">RB</b> ` : ''}${(team.name || team.abbr).toUpperCase()}` }),
        el('div.rt-chip.slot-chip', { html: `<b class="btn LT" data-b="LT">LT</b><b class="btn RT" data-b="RT">RT</b> ${slot} · ${SLOT_NAMES[slot].toUpperCase()}` }),
        el('div.rt-count', { text: TOUCH ? (!holding && !inGame && kickWarning(team)) || `${holding ? 'Now tap the spot to move them to. BACK cancels.' : 'Tap a player, then tap the spot to move them to.'}${inGame ? ' This game only.' : ''}` : inGame ? 'Changes last for this game only. Players marked OUT are skipped.' : kickWarning(team) || `${list.length} on the depth chart · ${others.length} more can play it` })),
      el('div.rt-table', {}, head, el('div.rt-body', {}, rows.length ? rows : el('div.rt-empty', { text: 'Nobody on the roster can play this spot.' }))),
      el('div.mm2-bar', { html: holding
        ? `<span>▲▼ MOVE PLAYER</span>${key('A', 'DROP HERE')}${key('X', 'REMOVE')}${key('B', 'CANCEL')}`
        : `${key('A', 'SELECT')}${key('X', 'REMOVE')}${key('Y', 'AUTO REORDER')}<span><b class="btn LT" data-b="LT">LT</b><b class="btn RT" data-b="RT">RT</b> POSITION${TOUCH ? '' : ' (HOLD: LIST)'}</span>${teams ? '<span><b class="btn LB" data-b="LB">LB</b><b class="btn RB" data-b="RB">RB</b> TEAM</span>' : ''}<span data-b="Menu"><b class="btn ${menuKey}">${menuKey === 'View' ? 'View' : '☰'}</b> ${bench ? 'BACKUPS / ' : ''}WHOLE CHART</span>${key('B', 'BACK')}` }));
    const goTeam = (d) => { if (holding || !teams) return; const n = teams.length, i = teams.indexOf(team); depthChartScreen(screens, teams[(i + d + n) % n], { ...opts, slot: cur }); };
    const cancel = () => { team.depth[slot] = before; onChange(); draw(Math.max(0, before.indexOf(holding))); };
    const back = () => (holding ? cancel() : (screens.extraButtons = null, onDone()));
    const reorder = () => { // this position best first (hurt players last)
      team.depth[slot] = [...list].sort((x, y) => (out(byId.get(x)) - out(byId.get(y))) || slotRating(byId.get(y), slot) - slotRating(byId.get(x), slot));
      onChange(); draw(0);
    };
    // While he is held only the depth order takes focus, so the highlight can't leave him for a "--" row.
    const items = holding ? depthRows : rows;
    screens.nav.set(items.length ? items : [el('div')], { columns: 1, exact: true, index: Math.max(0, Math.min(focusIdx, items.length - 1)), onTab: goTeam, onBack: back });
    if (!rows.length) show(null);
    // A redraw must not jump the list from under the pointer. After nav.set: the player card sets the list's height.
    const at = screens.root.querySelector('.rt-body');
    if (at) { at.scrollTop = scroll || 0; screens.nav.current?.scrollIntoView({ block: 'nearest' }); }
    // Mouse: the button hints and chips are clickable (a phone turns the bar into its own buttons).
    if (TOUCH) screens.root.querySelector('.slot-chip').onclick = () => { if (!holding) slotList(); }; // every position, by finger
    if (!TOUCH) screens.root.querySelector('.mm2-bar').onclick = screens.root.querySelector('.rt-filters').onclick = (e) => {
      const b = e.target.closest('[data-b]')?.dataset.b;
      if (b === 'B') back();
      else if (b === 'A' && holding) draw(screens.nav.index);
      else if (b === 'X' && holding) remove(holding, list.indexOf(holding));
      else if (b === 'Y') reorder();
      else if (b === 'Menu') wholeChart();
      else if (b === 'LT' || b === 'RT') { if (!holding) { cur = (cur + (b === 'RT' ? 1 : -1) + SLOTS.length) % SLOTS.length; draw(0); } }
      else if (b === 'LB' || b === 'RB') goTeam(b === 'RB' ? 1 : -1);
      else if (!holding && e.target.closest('.slot-chip')) slotList();
    };
    screens.extraButtons = (f) => {
      if (holding) { if (f.pressed.X) remove(holding, list.indexOf(holding)); return; }
      if (trig?.list) return slotTrigger(f); // the position list is open
      if (f.pressed.X && depthRows.includes(screens.nav.current)) screens.nav.current.removePlayer();
      else if (f.pressed.Y) reorder();
      else if (f.pressed.Menu || f.pressed.View) wholeChart();
      slotTrigger(f);
    };
  }

  // Positions on the triggers, like Manage Players: a tap steps one (LT back, RT forward); holding one opens the list,
  // ▲▼ to pick, let go (or A) to jump to it.
  let trig = null;
  function slotTrigger(f) {
    const now = performance.now();
    if (f.pressed.LT || f.pressed.RT) { trig = { at: now, d: f.pressed.RT ? 1 : -1, list: null }; return; }
    if (!trig) return;
    const t = trig, held = f.down.LT || f.down.RT || (f.lt || 0) > 0.4 || (f.rt || 0) > 0.4;
    if (held && !t.list && now - t.at > 320) t.list = slotList();
    if (held) return;
    trig = null;
    if (t.list) { const sl = t.list.pick(); if (sl) cur = SLOTS.indexOf(sl); }
    else cur = (cur + t.d + SLOTS.length) % SLOTS.length;
    draw(0);
  }
  function slotList() {
    const items = SLOTS.map((sl, i) => {
      const it = el(`div.rx-pos${i === cur ? '.on' : ''}`, { text: `${sl} · ${SLOT_NAMES[sl].toUpperCase()}` });
      it.slot = sl;
      it.activate = () => { trig = null; cur = i; draw(0); };
      return it;
    });
    screens.root.append(el('div.rx-poslist', {}, items));
    screens.nav.set(items, { columns: 1, index: cur, onBack: () => { trig = null; draw(0); } });
    return { pick: () => screens.nav.current?.slot };
  }

  // Menu: the whole chart at once. Blowouts work only among the players already listed at each spot (kickers and returners
  // untouched): the backups move up (A B C -> B C A), then worst first (C B A); "starters back in" puts the order from before back.
  function wholeChart() {
    const back = () => draw(screens.nav.index);
    const st = BENCH.get(team) || { mode: 0, snap: null };
    const blow = (mode) => {
      if (!st.snap) st.snap = Object.fromEntries(SLOTS.map((sl) => [sl, [...(team.depth[sl] || [])]]));
      st.mode = mode;
      for (const sl of SLOTS) {
        if (blowSkip.includes(sl)) continue;
        const base = st.snap[sl] || [];
        team.depth[sl] = mode === 1 ? [...base.slice(1), ...base.slice(0, 1)] : [...base].reverse();
      }
      BENCH.set(team, st); onChange(); draw(0);
    };
    actionsPanel(screens, `${team.abbr || team.name} depth chart`, [
      ['Rebuild Best First', () => confirmBox(`Rebuild the ${team.abbr || team.name} depth chart from the whole roster, best player first at every position? Your order is replaced.`, { yes: 'Rebuild', no: 'Cancel', title: 'Depth Chart' })
        .then((yes) => {
          if (yes) {
            // Hurt / practice-squad players left off (the owner's ask).
            const fresh = buildDepthChart(team.roster.filter((p) => !p.practiceSquad && !p.injury?.ir && !out(p)));
            for (const k of Object.keys(fresh)) team.depth[k] = fresh[k];
            for (const p of team.roster) delete p.pinned;
            BENCH.delete(team); onChange();
          }
          draw(0);
        }), 'every position, from the whole roster'],
      st.mode < 1 && ['Play the Backups', () => blow(1), 'backups move up everywhere (blowouts)'],
      st.mode === 1 && ['Worst First', () => blow(2), 'every list turned upside down'],
      st.snap && ['Starters Back In', () => {
        for (const sl of SLOTS) if (!blowSkip.includes(sl)) team.depth[sl] = [...(st.snap[sl] || [])];
        BENCH.delete(team); onChange(); draw(0);
      }, 'the order from before'],
    ], back);
  }

  cur = Math.max(0, SLOTS.indexOf(opts.slot ?? 'QB'));
  if (typeof opts.slot === 'number') cur = opts.slot;
  draw(0);
}

/**
 * Pause → Coaching: a small menu (Depth Chart, Injury Center). `game` = { session, team, energy }.
 */
export function coachingScreen(screens, { session, team, energy, onDone }) {
  const t = session.teams[team];
  const status = gameStatus(session, team);
  const item = (label, note, act) => { const it = el('div.pz-item', {}, el('span', { text: label }), el('small', { text: note })); it.activate = act; return it; };
  const menu = () => {
    screens.extraButtons = null;
    const hurtCount = (session.injuries || []).filter((i) => i.team === team && i.status !== 'returned').length + (session.settings.unavailable?.[team] || []).length;
    const items = [
      item('Depth Chart', 'starters and rotation · this game', () => depthChartScreen(screens, t, { energy, onDone: menu, inGame: true, status })),
      item('Injury Center', hurtCount ? `${hurtCount} unavailable` : 'everyone healthy', () => injuryCenter(screens, session, team, menu)),
    ];
    screens.frame('mono-screen pz-screen', el('h1', { text: 'Coaching' }), el('div.pz-main', {}, el('div.pz-list', {}, items), el('div')),
      el('div.setup-help.pz-help', { html: '<b class="btn A">A</b> Select &nbsp; <b class="btn B">B</b> Back' }));
    screens.nav.set(items, { columns: 1, onBack: onDone });
  };
  menu();
}

/** status(id) for the depth chart during a game: 'OUT' / 'QUES' (hurt today, not back yet), 'BACK' (returned), null. */
export function gameStatus(session, team) {
  const map = new Map();
  for (const id of session.settings.unavailable?.[team] || []) map.set(id, 'OUT');
  for (const i of session.injuries || []) if (i.team === team) map.set(i.rid, i.status === 'returned' ? 'BACK' : i.status === 'questionable' ? 'QUES' : 'OUT');
  return (id) => map.get(id) || null;
}

/** Injury Center: today's injuries (both teams) and who was already out before the game (your team). */
export function injuryCenter(screens, session, team, onBack) {
  const rows = [];
  const line = (abbr, p, what, st) => el('div.dc-row.hurt', {}, el('span.dc-rank', { text: abbr }), el('span.dc-name', { text: p }), el('span.dc-pos', { text: what }), el('span.dc-ovr', { text: st }));
  for (const i of session.injuries || []) {
    rows.push(line(session.teams[i.team].abbr, `${i.pos} #${i.number} ${i.name}`, i.part || 'injury',
      i.status === 'returned' ? 'returned' : i.status === 'questionable' ? 'questionable' : 'out'));
  }
  const before = [];
  const t = session.teams[team];
  for (const p of t.roster) {
    if (!p.injury) continue;
    const today = (session.settings.unavailable?.[team] || []).includes(p.id);
    before.push(line(t.abbr, `${p.pos} #${p.number} ${p.first} ${p.last}`, p.injury.name || p.injury.type || 'injury',
      today ? (p.injury.ir ? 'IR' : 'out') : p.injury.weeks > 0 ? `${p.injury.weeks} wk` : 'questionable'));
  }
  const all = [...rows, ...before];
  all.forEach((r) => { r.activate = () => {}; });
  screens.frame('depth-screen', el('h1', { text: 'Injury Center' }),
    el('div.dc-list', {}, el('div.dc-head', { text: 'This game' }), rows.length ? rows : el('div.st-empty', { text: 'No injuries in this game.' }),
      el('div.dc-head', { text: `${t.abbr} injury report` }), before.length ? before : el('div.st-empty', { text: 'Nobody on the injury report.' })),
    el('div.setup-help', { html: 'Hurt players are skipped on the depth chart automatically. &nbsp; <b class="btn B">B</b> back' }));
  const dummy = el('div');
  dummy.activate = () => {};
  screens.nav.set(all.length ? all : [dummy], { columns: 1, onBack });
}
