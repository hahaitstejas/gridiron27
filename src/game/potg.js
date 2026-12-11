// Player of the Game: picks the best individual performance from the final match stats. Pure logic, deterministic.

/** Raw performance score of one stat line (before the winner bonus). */
export function potgScore(s) {
  const n = (v) => v || 0;
  return n(s.passYds) / 25 + n(s.passTD) * 4 - n(s.int) * 2
    + n(s.rushYds) / 10 + n(s.rushTD) * 6
    + n(s.recYds) / 10 + n(s.recTD) * 6
    + n(s.tackles) + n(s.sacks) * 4 + n(s.defInt) * 5 + n(s.ff) * 3 + n(s.fgMade) * 2;
}

/** Short stat line for the dominant part of the performance, e.g. "24/31, 312 YDS, 3 TD" or "9 TKL, 2 SCK". */
export function potgLine(s) {
  const n = (v) => v || 0;
  const r = Math.round;
  const parts = [
    { v: n(s.passYds) / 25 + n(s.passTD) * 4, t: () => [`${n(s.passCmp)}/${n(s.passAtt)}`, `${r(n(s.passYds))} YDS`, n(s.passTD) ? `${s.passTD} TD` : '', n(s.int) ? `${s.int} INT` : ''] },
    { v: n(s.rushYds) / 10 + n(s.rushTD) * 6, t: () => [`${n(s.rushAtt)} CAR`, `${r(n(s.rushYds))} YDS`, n(s.rushTD) ? `${s.rushTD} TD` : ''] },
    { v: n(s.recYds) / 10 + n(s.recTD) * 6, t: () => [`${n(s.rec)} REC`, `${r(n(s.recYds))} YDS`, n(s.recTD) ? `${s.recTD} TD` : ''] },
    { v: n(s.tackles) + n(s.sacks) * 4 + n(s.defInt) * 5 + n(s.ff) * 3, t: () => [n(s.tackles) ? `${s.tackles} TKL` : '', n(s.sacks) ? `${s.sacks} SCK` : '', n(s.defInt) ? `${s.defInt} INT` : '', n(s.ff) ? `${s.ff} FF` : ''] },
    { v: n(s.fgMade) * 2, t: () => [`${n(s.fgMade)}/${n(s.fgAtt)} FG`] },
  ];
  parts.sort((a, b) => b.v - a.v);
  let out = parts[0].t().filter(Boolean);
  // A dual-threat day (passer who also ran for real yards, etc.) gets the second category tacked on.
  if (parts[1].v >= 3 && parts[0].v < 40) out = out.concat(parts[1].t().filter(Boolean).slice(0, 2));
  return out.join(', ');
}

/**
 * The player of the game for a finished (or in-progress) match: { rid, team, name, pos, line, score } or null.
 * Winners' players score x1.15; ties on score go to the lower team index, then the lower rid.
 */
export function playerOfGame(m) {
  let best = null;
  const sc0 = m.score || [0, 0];
  const winner = m.winner ?? (sc0[0] > sc0[1] ? 0 : sc0[1] > sc0[0] ? 1 : -1);
  for (const s of Object.values(m.stats.players)) {
    let sc = potgScore(s);
    if (winner === s.team) sc *= 1.15;
    if (sc <= 0) continue;
    if (!best || sc > best.sc || (sc === best.sc && (s.team < best.s.team || (s.team === best.s.team && s.rid < best.s.rid)))) best = { s, sc };
  }
  if (!best) return null;
  const { s, sc } = best;
  const p = m.teams[s.team].roster.find((x) => x.id === s.rid);
  return { rid: s.rid, team: s.team, name: p ? `${p.first} ${p.last}` : '?', pos: p?.pos ?? '', line: potgLine(s), score: sc };
}
