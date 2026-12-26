// The owner: three goals a season and a job security meter. At 0 you're fired (unless switched off) and pick a new team.
import { standings } from './season.js';
import { teamRatings } from '../data/positions.js';
import { addNews } from './extras.js';

export const HOT_SEAT = 30;

function record(f, teams) {
  const r = standings(teams, f.schedule).find((x) => x.team === f.userTeam);
  const made = !!f.playoffs && f.playoffs.seeds.flat().includes(f.userTeam);
  return { ...r, made };
}

/** This season's owner: { year, security, goals }. Goals fit the roster he sees at the start: more is asked of a good team. */
export function ownerState(f, teams) {
  const o = (f.owner ||= { security: 60 });
  if (o.year !== f.year) {
    const better = teams.filter((t) => teamRatings(t).ovr > teamRatings(teams[f.userTeam]).ovr).length / teams.length; // 0 = the best roster
    const wins = Math.round(f.games * (0.68 - 0.38 * better));
    o.year = f.year;
    o.goals = [{ kind: 'wins', n: wins }, { kind: better < 0.4 ? 'playoffs' : 'division' }, { kind: better < 0.6 ? 'points' : 'home' }];
  }
  return o;
}

/** Each goal with how it stands now: { text, now, done }. */
export function goalProgress(f, teams) {
  const r = record(f, teams);
  let hw = 0, hl = 0;
  for (const week of f.schedule) for (const g of week) if (g.score && g.home === f.userTeam && g.score[0] !== g.score[1]) g.score[0] > g.score[1] ? hw++ : hl++;
  return ownerState(f, teams).goals.map((g) => ({
    wins: { text: `Win ${g.n} games`, now: `${r.w} so far`, done: r.w >= g.n },
    playoffs: { text: 'Make the playoffs', now: r.made ? 'In' : 'Not yet', done: r.made },
    division: { text: 'Break even in the division', now: `${r.divW}-${r.divL}`, done: r.divW + r.divL > 0 && r.divW >= r.divL },
    points: { text: 'Score more than you give up', now: `${r.pf - r.pa > 0 ? '+' : ''}${r.pf - r.pa}`, done: r.pf > r.pa },
    home: { text: 'Win more than you lose at home', now: `${hw}-${hl}`, done: hw > hl },
  })[g.kind]);
}

/** Season over: the owner counts the goals and moves the meter. */
export function judgeSeason(f, teams, champion) {
  if (f.career || f.mode === 'season' || f.online || !teams[f.userTeam]) return; // an online league has no one owner to please
  const met = goalProgress(f, teams).filter((g) => g.done).length, o = f.owner;
  o.security = Math.max(0, Math.min(100, o.security + [-30, -10, 8, 18][met] + (champion === f.userTeam ? 30 : 0)));
  // Only a finished season fires anyone, so switching firing back on never does it on the spot.
  if (o.security === 0 && !f.settings.noFire) { o.fired = true; addNews(f, `${teams[f.userTeam].city} ${teams[f.userTeam].name} fire you.`, 'league'); return; }
  addNews(f, `The owner: ${met} of 3 goals met.${o.security <= HOT_SEAT ? ' Your job is on the line next season.' : ''}`, 'league');
}

/** After a firing only struggling teams call: the three weakest rosters. */
export function jobOffers(f, teams) {
  return teams.map((t, ti) => ({ ti, ovr: teamRatings(t).ovr })).filter((x) => x.ti !== f.userTeam).sort((a, b) => a.ovr - b.ovr).slice(0, 3);
}

/** Start over with another team in the same league: same year, same history, a fresh owner. */
export function takeJob(f, teams, ti) {
  const was = teams[f.userTeam], t = teams[ti];
  if (f.name === `${was.city} ${was.name} franchise`) f.name = `${t.city} ${t.name} franchise`;
  f.userTeam = ti;
  f.owner = { security: 60 };
  f.offers = [];
  f.injuryReport = [];
  f.needsCut = false;
  addNews(f, `You take the job with the ${t.city} ${t.name}.`, 'league');
}
