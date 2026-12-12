// Opponent tendencies for the Gameday game-plan card (pure): run / pass split, points for / against and the top
// passer / rusher, all from this season's results (f.schedule scores, score = [home, away]) and player totals (f.stats).
export function opponentTendencies(f, teams, ti) {
  let gp = 0, pf = 0, pa = 0;
  for (const wk of f.schedule || []) for (const g of wk) {
    if (!g.score || (g.home !== ti && g.away !== ti)) continue;
    gp++; pf += g.score[g.home === ti ? 0 : 1]; pa += g.score[g.home === ti ? 1 : 0];
  }
  const mine = teams[ti].roster.map((p) => ({ p, s: f.stats?.[p.id] })).filter((x) => x.s);
  const sum = (k) => mine.reduce((a, x) => a + (x.s[k] || 0), 0);
  const pass = sum('passAtt'), run = sum('rushAtt');
  const top = (k) => mine.filter((x) => x.s[k] > 0).sort((a, b) => b.s[k] - a.s[k])[0];
  const q = top('passYds'), r = top('rushYds');
  const passPct = pass + run ? Math.round((100 * pass) / (pass + run)) : null;
  const name = (x, k) => (x ? { name: `${x.p.first[0]}. ${x.p.last}`, pos: x.p.pos, yds: Math.round(x.s[k]) } : null);
  const plan = passPct === null ? 'No film yet: play balanced.'
    : passPct >= 60 ? 'They throw it: get pressure and play coverage.'
    : passPct <= 45 ? 'They want to run: load the box and stop the back.'
    : 'Balanced attack: stay disguised.';
  return { gp, pf: gp ? pf / gp : 0, pa: gp ? pa / gp : 0, passPct, passer: name(q, 'passYds'), rusher: name(r, 'rushYds'), plan };
}
