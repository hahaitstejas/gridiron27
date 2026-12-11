import { getDefFormation } from './playbook.js';

// Pure (no DOM): how much heat a defensive call brings, read from its `assign` ('rush' / 'blitz' / 'contain' entries).
const GROUP = { MLB: 'LB', LOLB: 'LB', ROLB: 'LB', SS: 'S', FS: 'S', LCB: 'CB', RCB: 'CB', NB: 'CB', SLOT: 'CB' };
const groupOf = (s) => GROUP[s] || (/CB/.test(s) ? 'CB' : /LB/.test(s) ? 'LB' : /S$/.test(s) ? 'S' : 'DL');

/** Gap a blitzer attacks, from his lateral alignment (yards from the ball): A inside ~1.6, B to ~3.2, C / edge beyond. */
function gapOf(lat) {
  const a = Math.abs(lat);
  return a <= 1.6 ? 'A' : a <= 3.2 ? 'B' : 'C';
}

/**
 * pressureOf(play) -> { rushers, blitzers: [slots], gaps: [letters], label }.
 * rushers = every 'rush' / 'blitz' / 'contain' assignment; blitzers = the 'blitz' ones (extra rushers from behind the line).
 * label: "5-MAN PRESSURE · LB BLITZ A GAP" with blitzers, "4-MAN RUSH · COVER 3" without.
 */
export function pressureOf(play) {
  const assign = play?.assign || {};
  const f = play?.formation ? getDefFormation(play.formation) : null;
  const at = new Map((f?.players || []).map((p) => [p.s, p.at]));
  let rushers = 0;
  const blitzers = [];
  for (const [slot, a] of Object.entries(assign)) {
    if (a === 'rush' || a === 'contain') rushers++;
    else if (a === 'blitz') { rushers++; blitzers.push(slot); }
  }
  const gaps = [...new Set(blitzers.map((s) => (at.get(s) ? gapOf(at.get(s)[1]) : null)).filter(Boolean))].sort();
  let label;
  if (blitzers.length) {
    const groups = [...new Set(blitzers.map(groupOf))];
    label = `${rushers}-MAN PRESSURE · ${groups.join('+')} BLITZ${gaps.length ? ` ${gaps.join('/')} GAP` : ''}`;
  } else {
    label = `${rushers}-MAN RUSH · ${String(play?.name || '').replace(/ blitz$/i, '').toUpperCase()}`;
  }
  return { rushers, blitzers, gaps, label };
}
