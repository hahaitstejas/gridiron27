import { it, expect } from 'vitest';
import { syncFranchises } from '../src/ui/franchiseSync.js';

// Two devices and one account, all in memory.
const clone = (x) => (x ? JSON.parse(JSON.stringify(x)) : x);
const account = () => ({ saves: {}, n: 0 });
function device(acct, { pick = null } = {}) {
  const d = { disk: {}, stamps: {}, active: null, asked: 0, pick };
  let n = 0;
  d.sync = (check) => syncFranchises({
    stamps: d.stamps,
    listLocal: async () => Object.keys(d.disk).map((slot) => ({ slot })),
    read: async (s) => clone(d.disk[s]), write: async (s, v) => { d.disk[s] = clone(v); },
    freeSlot: async () => { let s; do s = `league-${++n}`; while (d.disk[s]); return s; },
    listCloud: async () => Object.entries(acct.saves).map(([slot, v]) => ({ slot, updated_at: v.at })),
    pull: async (s) => clone(acct.saves[s].data),
    push: async (s, _n, data) => { check?.(data); acct.saves[s] = { data: clone(data), at: `t${++acct.n}` }; },
    active: () => d.active, canAsk: () => true,
    ask: async () => { d.asked++; return d.pick; },
  });
  d.play = (slot, week) => { d.disk[slot].franchise.week = week; d.disk[slot].savedAt = `2027-01-0${week}`; };
  d.weeks = () => Object.values(d.disk).map((v) => v.franchise.week).sort();
  return d;
}
const save = () => ({ name: 'Mine', savedAt: '2027-01-01', teams: [], franchise: { week: 1, year: 2027 } });

it('a franchise goes to the other device and progress goes both ways without asking', async () => {
  const a = account(), mac = device(a), phone = device(a);
  mac.disk['league-1'] = save();
  await mac.sync(); await phone.sync();
  expect(phone.weeks()).toEqual([1]);
  phone.play('league-1', 3); await phone.sync(); await mac.sync();
  expect(mac.disk['league-1'].franchise.week).toBe(3);
  expect(mac.weeks()).toEqual([1, 3]); // the replaced version is kept
  await mac.sync(); await phone.sync();
  expect(Object.keys(a.saves)).toHaveLength(1); // the spare copy stays on the device
  expect(mac.asked + phone.asked).toBe(0);
});

it('both played: asks, keeps the other one as a spare, and waits when there is no answer', async () => {
  for (const pick of ['pull', 'push']) {
    const a = account(), mac = device(a), phone = device(a);
    mac.disk['league-1'] = save();
    await mac.sync(); await phone.sync();
    mac.play('league-1', 2); phone.play('league-1', 5);
    await mac.sync(); await phone.sync();
    expect(phone.asked).toBe(1);
    expect(phone.disk['league-1'].franchise.week).toBe(5); // no answer: nothing moved
    phone.pick = pick; await phone.sync();
    expect(phone.disk['league-1'].franchise.week).toBe(pick === 'pull' ? 2 : 5);
    expect(phone.weeks()).toEqual([2, 5]);
  }
});

it('never writes over the franchise being played, and a deleted one stays deleted here', async () => {
  const a = account(), mac = device(a), phone = device(a);
  mac.disk['league-1'] = save();
  await mac.sync(); await phone.sync();
  mac.play('league-1', 4); await mac.sync();
  phone.active = { slot: 'league-1', franchise: phone.disk['league-1'].franchise };
  await phone.sync();
  expect(phone.disk['league-1'].franchise.week).toBe(1);
  phone.active = null; delete phone.disk['league-1'];
  await phone.sync();
  expect(phone.disk['league-1']).toBeUndefined();
});

it('two devices with a different franchise in the same slot keep both', async () => {
  const a = account(), mac = device(a), phone = device(a);
  mac.disk['league-1'] = save();
  phone.disk['league-1'] = { ...save(), name: 'Other', franchise: { week: 7, year: 2027 } };
  await mac.sync(); await phone.sync(); await mac.sync();
  expect(mac.weeks()).toEqual([1, 7]);
  expect(phone.weeks()).toEqual([1, 7]);
});

it('one franchise that fails to sync does not stop the others, and is named', async () => {
  const a = account(), mac = device(a);
  mac.disk['league-1'] = { ...save(), name: 'Bad', savedAt: '2027-01-02' };
  mac.disk['league-2'] = { ...save(), name: 'Good' };
  const failed = await mac.sync((data) => { if (data.name === 'Bad') throw new Error('nope'); });
  expect(failed).toEqual([{ name: 'Bad', why: 'nope' }]);
  expect(Object.values(a.saves).map((v) => v.data.name)).toEqual(['Good']);
});

it('a spreadsheet saved with semicolons reads the same as one with commas', async () => {
  const { parseCSV } = await import('../src/data/csv.js');
  expect(parseCSV('team;pos;first\nAAA;QB;"Jo;e"\n')).toEqual(parseCSV('team,pos,first\nAAA,QB,"Jo;e"\n'));
});
