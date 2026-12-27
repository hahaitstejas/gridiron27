// Deal room (Dec 2026, advanced franchises; the owner's reference pictures, our own design): contract talks as a conversation.
// Top: the offer on the table (years, total, cap hit a year, signing bonus) and the player's mindset (focus, what matters to
// him, cap space). Middle: his photo with patience / interest bars and his last line; your coach's line on the right.
// Bottom: the moves on the table (negotiation.js roomMoves / MOVES) as cards. A = make the move, B = leave (talks are kept).
import { el } from './nav.js';
import { money, payroll } from '../franchise/contracts.js';
import { dealRoom, roomMoves, MOVES, personaOf, capHit, dealbreakerOf, DEALBREAKERS } from '../franchise/negotiation.js';
import { faceImg } from './faces.js';

/**
 * opts: { f, teams, team, p, store (null = offseason re-signing), title, onMove(move) → { result, quote, talks }, onDone(result), onBack }
 * onDone gets 'accept' / 'walk' after the closing line has been shown.
 */
export function dealRoomScreen(screens, opts, focus = 0) {
  const { f, teams, team, p, store } = opts;
  const t = dealRoom(f, teams, team, p, store), o = t.room, per = personaOf(p), db = dealbreakerOf(p);
  const tc = team.colors?.primary || '#1f3a8a';
  const space = f.cap - payroll(team);
  const total = o.base * o.years + (o.bonus || 0);
  const stat = (big, small) => el('div.dr-stat', {}, el('b', { text: big }), el('small', { text: small }));
  const lvl = (k) => el(`em.dr-lvl.${per.weights[k].toLowerCase()}`, { text: per.weights[k] });
  const face = faceImg(p, 'dr-face') || el('div.dr-face.dr-num', { text: `#${p.number ?? ''}` });
  const coach = team.coaches?.hc?.name || 'Head Coach';
  const meter = (label, v, cls) => el(`div.dr-meter.${cls}`, {}, el('span', { text: label }), el('b', { text: `${Math.round(v)}%` }), el('i', {}, el('u', { style: { width: `${Math.max(0, Math.min(100, v))}%` } })));
  const over = t.done || t.walked;
  const cards = over ? [] : roomMoves(t).map((k) => {
    const m = MOVES[k];
    const c = el('div.dr-card', {}, el('b', { text: m.label }), el('span', { text: m.text }));
    c.activate = () => {
      const r = opts.onMove(k);
      void r;
      dealRoomScreen(screens, opts, Math.min(focus, 4));
    };
    return c;
  });
  screens.frame('dr-screen', el('div.dr-bg', { style: { '--tc': tc } }),
    el('div.dr-top', {},
      el('div.dr-deal', {}, el('h3', { text: opts.title || 'CONTRACT OFFER' }),
        el('div.dr-stats', {}, stat(`${o.years} YR${o.years > 1 ? 'S' : ''}`, 'LENGTH'), stat(money(total), 'TOTAL VALUE'), stat(money(capHit(o)), 'CAP HIT / YEAR'),
          stat(money(o.bonus || 0), 'SIGNING BONUS'), stat(money(o.base), 'BASE / YEAR')),
        (o.ntc || o.incent) ? el('div.dr-extras', {}, o.ntc ? el('span', { text: 'NO-TRADE CLAUSE' }) : null, o.incent ? el('span', { text: `INCENTIVES ${money(o.incent)} / YR` }) : null) : null,
        el('div.dr-ask', { text: `HE WANTS ${t.years} YR${t.years > 1 ? 'S' : ''} AT ${money(t.salary)} A YEAR · ${p.pos} · ${p.ovr} OVR · AGE ${p.age ?? '?'}` })),
      el('div.dr-mind', {}, el('h3', { text: 'MINDSET' }),
        el('div.dr-focus', {}, el('b', { text: `Focus: ${per.label}` }), el('span', { text: per.mind })),
        el('div.dr-traits', {}, per.traits.map((x) => el('span', { text: x }))),
        db ? el(`div.dr-db${DEALBREAKERS[db.id].met(o, t) ? '.met' : ''}`, {}, el('span', { text: 'DEALBREAKER' }), el('b', { text: db.label })) : null,
        el('div.dr-weights', {}, [['Total value', 'value'], ['Signing bonus', 'bonus'], ['Playoff contender', 'contender'], ['Contract length', 'length']]
          .map(([l, k]) => el('div', {}, el('span', { text: l }), lvl(k))))),
      el('div.dr-cap', {}, el('b', { text: money(Math.max(0, space)) }), el('small', { text: space < 0 ? 'OVER THE CAP' : 'CAP SPACE' }))),
    el('div.dr-talk', {},
      el('div.dr-him', {}, el('div.dr-photo', {}, face),
        el('div.dr-meters', {}, meter('PATIENCE', o.patience, 'pat'), meter('INTEREST', o.interest, o.interest >= 80 ? 'hi' : o.interest >= 50 ? 'mid' : 'lo')),
        el('div.dr-quote', {}, el('q', { text: o.quote || '' }), el('small', { text: `${p.first?.[0] || ''}. ${p.last}`.toUpperCase() }))),
      o.said ? el('div.dr-me', {}, el('div.dr-quote', {}, el('q', { text: o.said }), el('small', { text: coach.toUpperCase() })),
        el('div.dr-photo.dr-coach', { style: { '--tc': tc } }, el('span', { text: coach.split(' ').map((w) => w[0]).join('') }))) : null),
    over ? el('div.dr-result', { text: t.done ? `SIGNED · ${t.done.years} YR${t.done.years > 1 ? 'S' : ''} · ${money(t.done.salary)} A YEAR${t.done.bonus ? ` · ${money(t.done.bonus)} BONUS` : ''}${t.done.ntc ? ' · NO-TRADE' : ''}${t.done.incent ? ' · INCENTIVES' : ''}` : 'HE WALKED AWAY' })
      : el('div.dr-cards', {}, cards),
    el('div.dr-foot', { html: over ? '' : '<span><b class="btn A">A</b> SELECT</span><span><b class="btn B">B</b> LEAVE THE TALKS</span>' }));
  if (over) {
    // The closing line shows for a moment, then the caller moves on (B skips the wait); once only.
    let gone = false;
    const leave = () => { if (gone) return; gone = true; clearTimeout(timer); opts.onDone(t.done ? 'accept' : 'walk'); };
    const timer = setTimeout(leave, 1800);
    screens.nav.set([], { onBack: leave });
    return;
  }
  screens.nav.set(cards, { spatial: true, index: Math.min(focus, cards.length - 1), onBack: opts.onBack });
  screens.root.scrollTop = 0; // a phone scrolls here: open on the offer, not on the focused card
}
