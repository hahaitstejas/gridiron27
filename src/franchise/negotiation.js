// Contract talks (UPDATE 5.0, pure logic): re-signing is a negotiation instead of "pay the asking price".
// A player opens with a demand (salary for the years he wants: security for the young and the stars, short deals late in a
// career). An offer is judged on money against his ask, how far the years are from what he wants, his morale and whether
// the team wins; he accepts, counters (meeting you part of the way) or, after too many lowballs, walks to free agency.
// State lives in f.offseason.talks[pid] = { salary, years, patience, done?, walked? } (saved with the franchise).
import { RNG } from '../core/rng.js';
import { marketValue, MIN_SALARY } from './contracts.js';
import { teamMode } from './trades.js';
import { moraleOf } from './development.js';

export const PATIENCE = 3;
const round05 = (v) => Math.round(v * 20) / 20;

/** The years a player wants on his next deal. */
export function wantedYears(p) {
  const a = p.age ?? 27;
  if (a <= 26) return p.ovr >= 80 ? 5 : 4;
  if (a <= 29) return p.ovr >= 85 ? 4 : 3;
  if (a <= 32) return 2;
  return 1;
}

/** His opening demand: market value (stars ask a little over it), for the years he wants. */
export function openingDemand(p) {
  const mv = marketValue(p);
  return { salary: Math.max(MIN_SALARY, round05(mv * (p.ovr >= 85 ? 1.06 : 1))), years: wantedYears(p) };
}

/** The talks with a player (created on first look). `store` defaults to the offseason re-signing talks. */
export function talksWith(f, p, store = null) {
  const T = store || ((f.offseason ||= {}).talks ||= {});
  return (T[p.id] ||= { ...openingDemand(p), patience: PATIENCE });
}

// ---------- In-season extensions ----------
// A player in the last year of his deal can be extended during the season with the same talks (their own store per
// season: f.extTalks[year]). The new deal starts next season: p.ext = { salary, years } is applied when his current
// contract runs out in progressPlayers (offseason.js), so he never reaches the re-signing step.

/** Can the user open extension talks with him now? */
export function canExtend(f, p) {
  return f.style !== 'basic' && f.phase !== 'offseason' && f.phase !== 'done' && (p.years ?? 0) === 1 && !p.ext && !p.career;
}

/** This season's extension talks store. */
export function extStore(f) { return ((f.extTalks ||= {})[f.year] ||= {}); }

/** Extension offer: same judging as re-signing; on 'accept' the deal is booked on the player (p.ext). */
export function offerExtension(f, teams, team, p, offer) {
  const r = makeOffer(f, teams, team, p, offer, extStore(f));
  if (r.result === 'accept') p.ext = { ...r.talks.done };
  return r;
}

/** His current contract ran out: an extension takes over (true), else he's expiring. */
export function applyExtension(p) {
  if (!p.ext || (p.years ?? 0) > 0) return false;
  p.salary = p.ext.salary; p.years = p.ext.years;
  if (p.ext.bonus) p.bonusPer = Math.round(p.ext.bonus / p.years * 20) / 20; else delete p.bonusPer;
  applyTerms(p, p.ext);
  delete p.ext;
  return true;
}

/**
 * Make an offer { salary, years }. Returns { result: 'accept' | 'counter' | 'walk', text, talks }.
 * On 'accept' the deal is stored (talks.done) and the caller re-signs him at those terms.
 */
export function makeOffer(f, teams, team, p, offer, store = null) {
  const t = talksWith(f, p, store);
  if (t.walked) return { result: 'walk', text: `${p.last} has moved on: he's testing free agency.`, talks: t };
  const ti = teams.indexOf(team);
  const mode = ti >= 0 ? teamMode(f, teams, ti) : 'middle';
  const rng = new RNG((f.seed || 1) * 7919 + (p.id || 0) * 31 + (f.year || 0) + (PATIENCE - t.patience) * 101);
  // What the offer is worth to him: the money against his ask, minus each year away from what he wants.
  const yearsOff = Math.abs(offer.years - t.years) * (offer.years < t.years && (p.age ?? 27) <= 29 ? 0.05 : 0.03);
  const mood = (moraleOf(p) - 70) * 0.0015 + (mode === 'contend' ? 0.03 : mode === 'rebuild' ? -0.03 : 0);
  const v = offer.salary / t.salary - yearsOff + mood + rng.range(-0.015, 0.015);
  if (v >= 0.985) {
    t.done = { salary: round05(offer.salary), years: offer.years };
    return { result: 'accept', text: `${p.first} ${p.last} agrees: ${offer.years} yr${offer.years > 1 ? 's' : ''} at $${t.done.salary.toFixed(2)}M a year.`, talks: t };
  }
  // A lowball costs more patience than a near miss.
  t.patience -= v < 0.86 ? 2 : 1;
  if (t.patience <= 0) {
    t.walked = true;
    return { result: 'walk', text: `${p.first} ${p.last} is done talking: he'll test free agency.`, talks: t };
  }
  // Counter: he comes part of the way toward the offer on money, and meets you halfway on years.
  t.salary = round05(Math.max(offer.salary, t.salary - (t.salary - offer.salary) * 0.3));
  t.years = Math.round((t.years + offer.years) / 2);
  const tone = v < 0.86 ? 'That offer insulted him.' : 'Close.';
  return { result: 'counter', text: `${tone} He'd take ${t.years} yr${t.years > 1 ? 's' : ''} at $${t.salary.toFixed(2)}M.`, talks: t };
}

// ---------- Franchise style (Dec 2026, the owner's call) ----------
// 'basic': contracts are handled at the end of the season (re-signing), no in-season extensions, morale stays level (no
// demands); trades, trade offers, free agents and injuries work as usual (the owner: only the very complex stuff goes).
// 'advanced': in-season extensions, the deal-room talks below (base salary, signing bonus, years; patience and interest),
// player personas and morale that moves with them. Franchises made before the choice existed are advanced (they had it all).
export const FRANCHISE_STYLES = ['basic', 'advanced'];
export const franchiseStyle = (f) => (f?.style === 'basic' ? 'basic' : 'advanced');
export const isAdvanced = (f) => franchiseStyle(f) === 'advanced';

// ---------- Personas (advanced) ----------
// Each player has a focus that shapes what he wants from a deal and how his morale moves. Derived from his id (no save data).
export const FOCI = {
  money: { label: 'Financial', mind: 'Wants to be paid what he is worth, with money up front.', weights: { value: 'HIGH', bonus: 'HIGH', contender: 'LOW', length: 'MODERATE' } },
  security: { label: 'Security', mind: 'Wants a long deal and a place he can stay.', weights: { value: 'MODERATE', bonus: 'MODERATE', contender: 'LOW', length: 'HIGH' } },
  winning: { label: 'Winning', mind: 'Wants a ring more than the last dollar.', weights: { value: 'MODERATE', bonus: 'LOW', contender: 'HIGH', length: 'LOW' } },
  loyalty: { label: 'Loyalty', mind: 'Likes it here; a happy locker room keeps him.', weights: { value: 'MODERATE', bonus: 'LOW', contender: 'MODERATE', length: 'MODERATE' } },
};
const TRAIT_WORDS = ['Steady', 'Direct', 'Patient', 'Proud', 'Reliable', 'Fiery', 'Quiet leader', 'Accountable', 'Unpredictable', 'Team first'];

/** His persona: { focus, label, mind, traits[2] } (deterministic from the player id). */
export function personaOf(p) {
  let h = ((p.id || 1) * 2654435761) >>> 0;
  const next = () => (h = (h * 1103515245 + 12345) >>> 0) / 4294967296;
  next();
  const keys = Object.keys(FOCI);
  // Older players lean toward winning, young stars toward money.
  let k = keys[Math.floor(next() * 4)];
  if ((p.age ?? 27) >= 31 && next() < 0.35) k = 'winning';
  else if ((p.age ?? 27) <= 26 && p.ovr >= 82 && next() < 0.3) k = 'money';
  const a = Math.floor(next() * TRAIT_WORDS.length), b = (a + 1 + Math.floor(next() * (TRAIT_WORDS.length - 1))) % TRAIT_WORDS.length;
  return { focus: k, ...FOCI[k], traits: [TRAIT_WORDS[a], TRAIT_WORDS[b]] };
}

// ---------- Deal room (advanced talks) ----------
// The offer has a base salary (per year), a signing bonus (total, guaranteed: its yearly share counts against the cap and all
// of what's left is dead money if he's cut) and years. Each move changes the offer and he answers; patience (0-100) runs
// down with every move that doesn't get it done; interest (0-100) shows how close the offer is to what he wants.
export const MOVES = {
  base5: { label: 'Raise Base Salary 5%', text: 'A small step up to build trust.', say: 'We can move the base a little without throwing off the structure.', cost: 9 },
  base10: { label: 'Raise Base Salary 10%', text: 'A real raise to show how much we value him.', say: 'We hear you. Here is a real step up on the base.', cost: 6 },
  bonus10: { label: 'Add a Signing Bonus', text: 'Guaranteed money now; its share counts against every year of the cap.', say: 'This puts guaranteed money in your hands the day you sign.', cost: 7 },
  bonus20: { label: 'Add a Big Signing Bonus', text: 'A big guaranteed check up front.', say: 'A big check up front. That is how much we want you here.', cost: 5 },
  yearUp: { label: 'Add a Year', text: 'More security for him, more cap commitment for you.', say: 'We want you here long term. Let us add a year.', cost: 8 },
  yearDown: { label: 'Take Off a Year', text: 'A shorter deal: less risk for the team.', say: 'A shorter deal keeps both sides flexible.', cost: 10 },
  cut5: { label: 'Trim the Base 5%', text: 'He is close to yes: try to save a little.', say: 'We think this is a little rich. Can we trim the base?', cost: 14 },
  hold: { label: 'Hold Firm', text: 'Keep the terms as they are and see if he moves.', say: 'This is a fair offer. We are comfortable where it is.', cost: 15 },
  ntc: { label: 'Add a No-Trade Clause', text: 'He can\'t be traded while this deal runs. Worth a lot to some players.', say: 'You will not be moved. This is your team for as long as the deal runs.', cost: 8 },
  incent: { label: 'Add Incentives', text: '+15% a year if he makes the All-Star Game or an All-Pro team; it counts against next year\'s cap only when earned.', say: 'Play to your level and you will earn more on top.', cost: 7 },
};

// ---------- Contract extras (Dec 2026, the owner's list; advanced deal room) ----------
// A no-trade clause (p.noTrade while the deal runs: no trades by you or the CPU), incentives (p.incentive $M a year, paid
// when he makes the All-Star Game / an All-Pro team: honors.js books it on next season's cap) and dealbreakers: some players won't
// sign at all without one thing (`dealbreakerOf`), shown in the Mindset panel.
export const DEALBREAKERS = {
  years: { label: 'The years he asked for', met: (o, t) => o.years >= t.years },
  bonus: { label: 'A signing bonus', met: (o, t) => (o.bonus || 0) >= t.salary * t.years * 0.05 },
  ntc: { label: 'A no-trade clause', met: (o) => !!o.ntc },
};

/** His dealbreaker for these talks, if he has one: { id, label } (deterministic; stars have one more often). */
export function dealbreakerOf(p) {
  let h = ((p.id || 1) * 2246822519 + 7) >>> 0;
  h = (h * 1103515245 + 12345) >>> 0;
  const r = h / 4294967296;
  if (r > (p.ovr >= 82 ? 0.35 : 0.12)) return null;
  const id = { money: 'bonus', security: 'years', winning: 'ntc', loyalty: 'ntc' }[personaOf(p).focus];
  return { id, label: DEALBREAKERS[id].label };
}

/** A signed deal's extras onto the player (re-signing, extensions); no deal = a plain contract (extras cleared). */
export function applyTerms(p, deal) {
  if (deal?.ntc) p.noTrade = true; else delete p.noTrade;
  if (deal?.incent) p.incentive = deal.incent; else delete p.incentive;
}

/** May he be traded? (career players and no-trade clauses can't). */
export const tradeable = (p) => !p.career && !p.noTrade;
const r05 = (v) => Math.round(v * 20) / 20;

/** The deal-room state for a player's talks (created on first look): his ask, your opening offer, patience, interest. */
export function dealRoom(f, teams, team, p, store = null) {
  const t = talksWith(f, p, store);
  if (!t.room) {
    const per = personaOf(p);
    const patience = Math.round(Math.max(25, Math.min(85, 50 + (moraleOf(p) - 70) * 0.6 + (per.focus === 'loyalty' ? 15 : per.focus === 'money' ? -8 : 0))));
    t.room = { base: r05(t.salary * 0.8), bonus: 0, years: t.years, patience, log: [] };
    t.room.interest = roomValue(f, teams, team, p, t).interest;
    t.room.quote = openingQuote(p, per);
  }
  return t;
}

/** Deal-room extension: on 'accept' the new deal (incl. the bonus) is booked on the player and starts next season. */
export function roomExtension(f, teams, team, p, move) {
  const r = roomMove(f, teams, team, p, move, extStore(f));
  if (r.result === 'accept') p.ext = { ...r.talks.done };
  return r;
}

/** Cap hit per year of the offer (base + the bonus spread over the years). */
export const capHit = (o) => r05(o.base + (o.bonus || 0) / Math.max(1, o.years));

/** What the offer is worth to him against his ask: { v (1 = his ask), interest 0-100 }. */
export function roomValue(f, teams, team, p, t) {
  const o = t.room, per = personaOf(p);
  const bw = per.focus === 'money' ? 1.4 : per.focus === 'security' ? 1.2 : 1.1; // guaranteed money is worth more than base
  const want = t.salary * t.years;
  let v = (o.base * o.years + (o.bonus || 0) * bw) / want;
  // Years: per year away from what he wants (fewer hurt the young and the security minded more).
  const short = o.years < t.years, off = Math.abs(o.years - t.years);
  v -= off * (per.focus === 'security' ? (short ? 0.08 : -0.01) : short && (p.age ?? 27) <= 29 ? 0.05 : 0.03);
  // A longer deal at the same yearly pay is worth more in total: count it only partly (he priced the years he asked for).
  if (o.years > t.years) v -= (o.base * (o.years - t.years)) / want * 0.75;
  const ti = teams.indexOf(team);
  const mode = ti >= 0 ? teamMode(f, teams, ti) : 'middle';
  const win = per.focus === 'winning' ? 2.2 : 1;
  v += (mode === 'contend' ? 0.03 : mode === 'rebuild' ? -0.03 : 0) * win + (moraleOf(p) - 70) * (per.focus === 'loyalty' ? 0.003 : 0.0015);
  // Extras: a no-trade clause is worth most to the security / loyalty minded; incentives count about half (not guaranteed).
  if (o.ntc) v += { security: 0.05, loyalty: 0.05, winning: 0.035, money: 0.02 }[per.focus];
  // He weighs incentives by his chance of earning them (an All-Star level player counts them most).
  if (o.incent) v += (o.incent * o.years) / want * Math.max(0.1, Math.min(0.6, ((p.ovr ?? 70) - 72) / 25)) * (per.focus === 'money' ? 0.8 : 1);
  // A dealbreaker that isn't met: he won't sign whatever the money.
  const db = dealbreakerOf(p), broken = !!db && !DEALBREAKERS[db.id].met(o, t);
  if (broken) v = Math.min(v, 0.97);
  return { v, broken, interest: Math.round(Math.max(0, Math.min(100, (v - 0.72) / 0.265 * 100))) };
}

/** Which moves make sense right now (4-5 cards, like a real deal room changes what's on the table). */
export function roomMoves(t) {
  const o = t.room, m = [];
  const close = o.interest >= 85;
  m.push(close ? 'base5' : 'base10');
  if (!close) m.push('base5');
  m.push(o.bonus > 0 ? 'bonus10' : 'bonus20');
  if (o.years < t.years) m.push('yearUp'); else if (o.years > t.years || o.years >= 5) m.push('yearDown'); else if (o.years < 5) m.push('yearUp');
  if (close) m.push('cut5');
  if (!o.ntc) m.push('ntc');
  if (!o.incent) m.push('incent');
  if (m.length > 6) m.splice(m.indexOf('base5'), m.indexOf('base5') >= 0 ? 1 : 0);
  m.push('hold');
  return m.slice(0, 7);
}

/**
 * Make a move in the deal room. Returns { result: 'accept' | 'counter' | 'walk', quote, talks }. On 'accept' talks.done holds
 * { salary: cap hit per year, years, base, bonus } and the caller signs him.
 */
export function roomMove(f, teams, team, p, move, store = null) {
  const t = dealRoom(f, teams, team, p, store), o = t.room, per = personaOf(p);
  if (t.walked) return { result: 'walk', quote: `${p.last} has moved on.`, talks: t };
  const want = t.salary * t.years;
  const before = o.interest;
  if (move === 'base5') o.base = r05(o.base * 1.05);
  else if (move === 'base10') o.base = r05(o.base * 1.1);
  else if (move === 'bonus10') o.bonus = r05((o.bonus || 0) + want * 0.03); // ~ a third of a year's pay on a 5-year deal
  else if (move === 'bonus20') o.bonus = r05((o.bonus || 0) + want * 0.06);
  else if (move === 'yearUp') o.years = Math.min(6, o.years + 1);
  else if (move === 'yearDown') o.years = Math.max(1, o.years - 1);
  else if (move === 'cut5') o.base = r05(o.base * 0.95);
  else if (move === 'ntc') o.ntc = true;
  else if (move === 'incent') o.incent = r05(t.salary * 0.15);
  o.said = MOVES[move]?.say || '';
  const rng = new RNG((f.seed || 1) * 7919 + (p.id || 0) * 31 + (f.year || 0) + o.log.length * 101);
  // Holding firm with an interested player sometimes gets him to come down a little.
  if (move === 'hold' && o.interest >= 70 && rng.next() < 0.45) t.salary = r05(t.salary * 0.97);
  const { v, interest, broken } = roomValue(f, teams, team, p, t);
  o.interest = interest;
  o.log.push(move);
  if (v + rng.range(-0.01, 0.01) >= 0.985) {
    t.done = { salary: capHit(o), years: o.years, base: o.base, bonus: o.bonus || 0, ntc: !!o.ntc, incent: o.incent || 0 };
    o.quote = pick(rng, ACCEPT[per.focus]);
    return { result: 'accept', quote: o.quote, talks: t };
  }
  o.patience -= (MOVES[move]?.cost || 10) + (interest < before ? 8 : 0) + (v < 0.8 ? 6 : 0);
  if (o.patience <= 0) {
    o.patience = 0; t.walked = true;
    o.quote = pick(rng, WALK);
    return { result: 'walk', quote: o.quote, talks: t };
  }
  o.quote = broken && v >= 0.93 ? `The money works, but I will not sign without ${dealbreakerOf(p).label.toLowerCase()}.`
    : pick(rng, v < 0.82 ? FAR[per.focus] : v < 0.93 ? MID[per.focus] : CLOSE[per.focus]);
  return { result: 'counter', quote: o.quote, talks: t };
}

const pick = (rng, list) => list[Math.floor(rng.next() * list.length)];
function openingQuote(p, per) {
  return { money: 'I know what I bring to this team. I expect the number to show it.', security: 'I want to know where I will be for the next few years.',
    winning: 'I want to win. Show me this team is going somewhere.', loyalty: 'I like it here. Let us find something that works for both of us.' }[per.focus];
}
const FAR = {
  money: ['That number is not close. The total has to come up a lot.', 'We are far apart. Guaranteed money is what gets this done.'],
  security: ['That is not the kind of commitment I am looking for.', 'I need more than that, and I need the years.'],
  winning: ['Money is not everything, but that offer is not serious.', 'I want to stay on a winner, but not for that.'],
  loyalty: ['I want to stay, but this is hard to take.', 'That stings a little. I thought we had a good thing here.'],
};
const MID = {
  money: ['Better. The total value still needs to come up.', 'We are moving. Put more money up front and we can talk.'],
  security: ['Getting there. Give me some security and we will be close.', 'That helps. The length matters to me.'],
  winning: ['I like where the team is going. We are not there yet on the deal.', 'Keep building this roster and we will get there.'],
  loyalty: ['Okay, that is more like it. A little more and we are there.', 'I appreciate that. We are not far off.'],
};
const CLOSE = {
  money: ['I like where this is. Settle the value and we are done.', 'Close. One more step and I sign.'],
  security: ['We are close. Get the term right and I am in.', 'Almost there. I can see myself here.'],
  winning: ['Close. I would rather win here than chase money somewhere else.', 'This is almost it. Let us finish this.'],
  loyalty: ['We are almost there. I want this done.', 'One more step and I am staying.'],
};
const ACCEPT = {
  money: ['That works. Let us get it signed.'], security: ['That is what I needed. I am in.'],
  winning: ['Done. Now let us go win something.'], loyalty: ['Done. This is home.'],
};
const WALK = ['I am done talking. I will see what is out there.', 'We are not getting anywhere. I am going to test the market.'];
