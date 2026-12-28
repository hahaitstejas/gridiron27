// Career mode screens: create your player (New Career) and the My Player card in the franchise hub
// (ratings, skill points to spend, game log). Logic lives in franchise/career.js.
import { TOUCH } from '../input/touch.js';
import { el } from './nav.js';
import { alphaOrder } from './screens.js';
import { RNG } from '../core/rng.js';
import { RATINGS, OVERALL_WEIGHTS } from '../data/positions.js';
import { DIFFICULTY, DIFFICULTY_KEYS } from '../ai/difficulty.js';
import { createFranchise } from '../franchise/franchise.js';
import { SEASON_LENGTHS } from '../franchise/season.js';
import { traitsOf, TRAITS } from '../data/traits.js';
import { CAREER_POSITIONS, createCareerPlayer, startCareer, careerPlayer, careerKeys, upgradeCost, trainRating, lineText, gradeLetter, careerStarts, XP_PER_POINT } from '../franchise/career.js';
import { letterFor, START_GRADE } from '../game/playGrade.js';
import { ask, confirmBox } from './dialog.js';

const POS_NAMES = { QB: 'Quarterback (calls the offense)', HB: 'Running back', WR: 'Wide receiver', TE: 'Tight end', DE: 'Defensive end', OLB: 'Outside linebacker',
  MLB: 'Middle linebacker (calls the defense)', CB: 'Cornerback', SS: 'Strong safety' };
const label = (k) => RATINGS.find((r) => r[0] === k)?.[1] || k;

/** New Career: your player (name, position, number) and the franchise around him. */
export function newCareer(ui) {
  const { screens, prefs } = ui.ctx;
  const o = { first: 'Jordan', last: 'Reyes', pos: 'WR', number: 18, team: prefs.home, weeks: 17, difficulty: prefs.difficulty, quarterMinutes: prefs.quarterMinutes };
  const rows = [];
  const option = (lab, values, key, fmt) => {
    const row = el('div.opt-row');
    const draw = () => { row.innerHTML = ''; row.append(el('span.opt-label', { text: lab }), el('span.opt-val', { html: `◀︎ ${fmt(o[key])} ▶︎` })); };
    row.spin = (d) => { const i = Math.max(0, values.indexOf(o[key])); o[key] = values[(i + d + values.length) % values.length]; draw(); };
    row.activate = () => row.spin(1);
    draw();
    rows.push(row);
    return row;
  };
  const text = (lab, key) => {
    const row = el('div.opt-row');
    const draw = () => { row.innerHTML = ''; row.append(el('span.opt-label', { text: lab }), el('span.opt-val', { text: o[key] })); };
    row.activate = async () => { const v = await ask(lab, o[key]); if (v && v.trim()) { o[key] = v.trim().slice(0, 18); draw(); } };
    draw();
    rows.push(row);
    return row;
  };
  text('First name', 'first');
  text('Last name', 'last');
  rows.push(positionCarousel(o));
  option('Number', Array.from({ length: 99 }, (_, i) => i + 1), 'number', (n) => `#${n}`);
  option('Team', alphaOrder(ui.teams), 'team', (i) => `${ui.teams[i].city} ${ui.teams[i].name}`);
  option('Season length', SEASON_LENGTHS, 'weeks', (w) => `${w} games`);
  option('Difficulty', DIFFICULTY_KEYS, 'difficulty', (k) => DIFFICULTY[k].label);
  option('Quarter length', [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15], 'quarterMinutes', (v) => `${v} min`);
  const start = el('div.start-btn', { text: 'Start Career' });
  start.activate = async () => {
    const L = ui.ctx.league;
    // Save the real league before the career player joins a roster: leaving the career goes back to it.
    if (L.slot && !L.franchise) await L.saveNow();
    const baseSlot = L.franchise ? L.franchise.baseSlot ?? null : L.slot ?? null;
    const seed = (Date.now() % 100000) + 1;
    const p = createCareerPlayer(ui.teams[o.team], o, new RNG(seed));
    L.franchise = createFranchise(ui.teams, { userTeam: o.team, weeks: o.weeks, short: true, difficulty: o.difficulty, quarterMinutes: o.quarterMinutes, seed, name: `${o.first} ${o.last} career` });
    startCareer(L.franchise, p);
    L.franchise.baseSlot = baseSlot;
    L.name = L.franchise.name;
    L.slot = null;
    await L.saveNow();
    careerScreen(ui);
  };
  screens.frame('setup-screen career-new', el('h1', { text: 'New Career' }),
    el('div.league-status', { text: TOUCH ? 'Early testing. You play one rookie; the snaps they sit out play themselves. Earn XP to raise their ratings.' : 'Career is in early testing. Quick Play works best for now.' }),
    el('div.league-status', { text: 'Create a rookie and play only as him: games lock the controls to your player; the snaps he sits out play themselves. Earn XP every game and spend it on his ratings.' }),
    el('div.setup-opts', {}, ...rows, TOUCH ? null : start),
    TOUCH && start, // a phone keeps it under the list: stuck inside, it sat on top of the last row
    el('div.setup-help', { html: '<b class="btn A">A</b>/◀︎▶︎ change &nbsp; <b class="btn B">B</b> back' }));
  screens.nav.set([...rows, start], { columns: 1, onBack: () => ui.open(), index: TOUCH ? 0 : rows.length }); // a phone opens at the top
}

// What each career position does, for the position cards (our own words).
const POS_ROLE = {
  QB: 'Run the offense: call every play, read the defense, throw it or keep it.',
  HB: 'Carry the load: find the hole, break tackles, catch out of the backfield.',
  WR: 'Get open: beat press, run clean routes, win the ball in the air.',
  TE: 'Do it all: block on the edge, find the soft spot in the zone.',
  DE: 'Get to the quarterback: beat tackles off the edge, set the edge on runs.',
  OLB: 'Rush, cover and chase: the most versatile player on the defense.',
  MLB: 'Call the defense: read the run, fill gaps, drop into coverage.',
  CB: 'Lock down receivers: press, mirror, break on the ball.',
  SS: 'Play in the box and deep: support the run, hit, take the ball away.',
};
const POS_SIDE = { QB: 'OFFENSE', HB: 'OFFENSE', WR: 'OFFENSE', TE: 'OFFENSE', DE: 'DEFENSE', OLB: 'DEFENSE', MLB: 'DEFENSE', CB: 'DEFENSE', SS: 'DEFENSE' };

/** New Career's position picker: a carousel of position cards (◀▶), the picked one big in the middle. */
function positionCarousel(o) {
  const row = el('div.opt-row.pc-car');
  row.dataset.desc = 'Your player\'s position (◀︎▶︎). A quarterback calls the plays on offense, a middle linebacker on defense; everyone else plays only his own snaps.';
  const list = CAREER_POSITIONS;
  const card = (pos, k) => {
    const keys = Object.entries(OVERALL_WEIGHTS[pos] || {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key]) => label(key));
    return el(`div.pcar-card.k${k}`, {},
      el('small', { text: POS_SIDE[pos] }), el('b', { text: pos }), el('span.pcar-name', { text: POS_NAMES[pos].replace(/ \(.*\)/, '') }),
      ...(k === 0 ? [el('p', { text: POS_ROLE[pos] }), el('div.pcar-keys', {}, ...keys.map((t) => el('i', { text: t })))] : []));
  };
  const draw = () => {
    const i = Math.max(0, list.indexOf(o.pos));
    row.innerHTML = '';
    const strip = el('div.pcar-strip');
    // A click goes where it points: a card to the middle, an arrow one step its own way.
    const go = (node, d) => { node.onclick = (e) => { e.stopPropagation(); row.spin(d); }; return node; };
    for (let k = -2; k <= 2; k++) strip.append(go(card(list[(i + k + list.length) % list.length], Math.abs(k)), k));
    row.append(el('span.opt-label', { text: 'Position' }), go(el('span.pcar-arrow', { text: '◀︎' }), -1), strip, go(el('span.pcar-arrow', { text: '▶︎' }), 1));
  };
  row.spin = (d) => { const i = Math.max(0, list.indexOf(o.pos)); o.pos = list[(i + d + list.length) % list.length]; draw(); };
  row.activate = () => row.spin(1);
  draw();
  return row;
}

/** My Player: the card, skill points (A on a rating trains it) and the game log. */
export function careerScreen(ui, focus = 0) {
  const { screens } = ui.ctx;
  const f = ui.f, c = f.career, p = careerPlayer(f, ui.teams);
  if (!c || !p) { ui.hub(); return; }
  const team = ui.teams.find((t) => t.roster.includes(p));
  const rows = careerKeys(p.pos).map((k) => {
    const v = p.ratings[k] ?? 40, cost = upgradeCost(v);
    const row = el(`div.cr-row${c.points >= cost && v < 99 ? '' : '.dim'}`, {},
      el('span.cr-k', { text: label(k) }), el('span.cr-bar', {}, el('i', { style: { width: `${v}%` } })), el('b', { text: String(v) }), el('small', { text: v >= 99 ? 'MAX' : `+1 · ${cost} pt${cost > 1 ? 's' : ''}` }));
    row.activate = async () => {
      // By finger the rows are small and a point can't be taken back.
      if (TOUCH && c.points >= cost && v < 99 && !await confirmBox(`Spend ${cost} point${cost > 1 ? 's' : ''} on ${label(k)}?`, { yes: 'Spend' })) return;
      if (trainRating(f, p, k, ui.teams.find((t) => t.roster.includes(p)))) { ui.save(); careerScreen(ui, rows.indexOf(row)); }
    };
    return row;
  });
  // Traits: the ones he has, and what the others at his position need (a goal for the skill points).
  const have = traitsOf(p);
  const goals = Object.entries(TRAITS).filter(([id, t]) => t.pos.includes(p.pos) && !have.includes(id))
    .map(([, t]) => `${t.name}: ${Object.entries(t.need).map(([k, v]) => `${label(k)} ${p.ratings[k] ?? 0}/${v}`).join(', ')}`);
  const traitBox = el('div.cr-traits', { html: `${have.map((t) => `<i>★ ${TRAITS[t].name}</i>`).join('')}${goals.length ? `<small>To unlock · ${goals.join(' · ')}</small>` : ''}` });
  const back = el('div.start-btn', { text: TOUCH ? 'Continue' : 'Back to the Hub' });
  back.activate = () => ui.hub();
  const log = c.games.slice(0, 8).map((g) => el('div.cr-game', {}, el('b', { text: `${g.year}${g.week ? ` · Wk ${g.week}` : ' · Playoffs'} vs ${ui.teams[g.opp]?.abbr || '?'}` }),
    el('span', { text: lineText(g.line) }), el('em', { text: `${g.line.playGrade != null ? letterFor(g.line.playGrade) : gradeLetter(p.pos, g.line, g.backup)} · +${g.xp} XP` })));
  screens.frame('setup-screen career-screen',
    el('div.cr-head', { style: { '--tc': team?.colors.primary || '#333' } },
      el('div.cr-num', { text: `#${p.number}` }),
      el('div', {}, el('div.cr-name', { text: `${p.first} ${p.last}` }), el('div.cr-sub', { text: `${p.pos} · ${team ? `${team.city} ${team.name}` : 'Free agent'} · age ${p.age} · year ${f.year - (p.rookieYear || f.year) + 1}` })),
      el('div.cr-ovr', {}, el('small', { text: 'OVR' }), el('b', { text: String(p.ovr) })),
      el('div.cr-pts', {}, el('small', { text: 'SKILL POINTS' }), el('b', { text: String(c.points) }), el('div.cr-xp', {}, el('i', { style: { width: `${(100 * c.xp) / XP_PER_POINT}%` } })))),
    traitBox,
    ...(!['HB', 'WR', 'TE'].includes(p.pos) ? [] : [el('div.cr-traits', {}, el('small', { text: `Coach's grade ${letterFor(c.trust ?? START_GRADE)}. Good routes, blocks and plays raise it, and the quarterback throws your way more. On a route you can call for the ball.` }))]),
    el('div.cr-body', {}, el('div.cr-ratings', {}, rows), el('div.cr-log', {}, el('h3', { text: 'Game log' }),
      ...(team && !careerStarts(team, p) ? [el('div.cr-game', { text: 'You are the backup and play every other drive. Average a B over three games to win the job.' })] : []), ...(log.length ? log : [el('div.cr-game', { text: 'No games yet: play (or sim) your first game from the hub.' })]))),
    back,
    el('div.setup-help', { html: `<b class="btn A">A</b> train the rating (+1) &nbsp; <b class="btn B">B</b> back &nbsp; · XP comes from every game, played or simmed (${XP_PER_POINT} XP = 1 point)` }));
  screens.nav.set([...rows, back], { columns: 1, onBack: () => ui.hub(), index: Math.min(focus, rows.length) });
}
