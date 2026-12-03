import { describe, it, expect } from 'vitest';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
import { serializeLeague, deserializeLeague } from '../src/data/league.js';
import { importTeamsRows, exportTeamsCSV, parseCSV } from '../src/data/csv.js';
import { logoFor } from '../src/data/altLogos.js';
import { teamLookPack, applyTeamLook } from '../src/ui/sharePacks.js';

describe('alternate helmet / midfield logos', () => {
  it('reads helmet_logo / field_logo from the teams sheet and writes them back', () => {
    const teams = defaultTeams();
    const r = importTeamsRows(teams, [{ id: '3', helmet_logo: 'bolt.png', midfield_logo: 'https://x.test/mid.png' }, { id: '4', helmet_logo: '' }]);
    expect(teams[3].helmetLogo).toEqual({ image: 'bolt.png' });
    expect(teams[3].fieldLogo).toEqual({ image: 'https://x.test/mid.png' });
    expect(teams[4].helmetLogo).toBeUndefined();
    expect(r.logoImages.filter((x) => x.slot).map((x) => x.slot)).toEqual(['helmetLogo', 'fieldLogo']);
    const back = parseCSV(exportTeamsCSV(teams));
    expect(back[3].helmet_logo).toBe('bolt.png');
    expect(back[3].field_logo).toBe('https://x.test/mid.png');
    expect(back[0].helmet_logo).toBe('');
    // A sheet without the columns leaves them alone; a blank cell clears one.
    importTeamsRows(teams, [{ id: '3', city: 'Elsewhere' }]);
    expect(teams[3].helmetLogo).toEqual({ image: 'bolt.png' });
    importTeamsRows(teams, [{ id: '3', helmet_logo: '' }]);
    expect(teams[3].helmetLogo).toBeUndefined();
  });

  it('draws the alternate only once its picture is loaded', () => {
    const t = defaultTeams()[0];
    expect(logoFor(t, 'helmetLogo')).toBe(t.logo);
    t.helmetLogo = { image: 'a.png' };
    expect(logoFor(t, 'helmetLogo')).toBe(t.logo);
    const img = { width: 10, height: 10 };
    t.helmetLogo._img = img;
    expect(logoFor(t, 'helmetLogo')._img).toBe(img);
    expect(logoFor(t, 'fieldLogo')).toBe(t.logo);
  });

  it('saves without the loaded picture and survives a reload and a team look', () => {
    const teams = generateLeagueRosters(defaultTeams(), 21);
    teams[2].helmetLogo = { dataUrl: 'data:image/png;base64,AAAA', _img: {} };
    teams[2].fieldLogo = { image: 'mid.png', _img: {} };
    const data = JSON.parse(JSON.stringify(serializeLeague(teams)));
    expect(data.teams[2].helmetLogo).toEqual({ dataUrl: 'data:image/png;base64,AAAA' });
    expect(data.teams[2].fieldLogo).toEqual({ image: 'mid.png' });
    expect(data.teams[0].helmetLogo).toBeUndefined();
    const { teams: re } = deserializeLeague(data);
    expect(re[2].fieldLogo).toEqual({ image: 'mid.png' });
    const look = JSON.parse(JSON.stringify(teamLookPack(teams[2])));
    expect(look.look.helmetLogo).toEqual({ dataUrl: 'data:image/png;base64,AAAA' });
    const other = re[5];
    other.fieldLogo = { image: 'old.png' };
    applyTeamLook(other, look, { names: false });
    expect(other.helmetLogo).toEqual({ dataUrl: 'data:image/png;base64,AAAA' });
    expect(other.fieldLogo).toEqual({ image: 'mid.png' });
    applyTeamLook(other, teamLookPack(re[0]), { names: false });
    expect(other.helmetLogo).toBeUndefined();
  });
});

describe('adding the new columns to an older sheet', async () => {
  const { upgradeLeagueBook, upgradeTeamsCSV } = await import('../src/data/sheetUpgrade.js');
  const { importLeagueBook } = await import('../src/data/leagueBook.js');
  it('adds helmet_logo / field_logo to the TEAMS header only, once', () => {
    const old = '[README]\n"hi"\n\n[TEAMS],,\n# a note\nid,city,name,abbr,play_as,,\n3,"Port, City",Pirates,POR,Y\n[ROSTER]\nteam,first\n';
    const a = upgradeLeagueBook(old);
    expect(a.added).toBe(true);
    expect(a.text.split('\n')[5]).toBe('id,city,name,abbr,play_as,helmet_logo,field_logo');
    expect(a.text.replace('id,city,name,abbr,play_as,helmet_logo,field_logo', 'id,city,name,abbr,play_as,,')).toBe(old);
    expect(upgradeLeagueBook(a.text).added).toBe(false);
    const teams = defaultTeams();
    importLeagueBook(teams, a.text);
    expect(teams[3].city).toBe('Port, City');
    expect(teams[3].helmetLogo).toBeUndefined();
  });
  it('teams.csv and sheets that already have them', () => {
    expect(upgradeTeamsCSV('id,city\r\n0,A\r\n').text).toBe('id,city,helmet_logo,field_logo\r\n0,A\r\n');
    expect(upgradeTeamsCSV('id,city,helmet_logo,midfield_logo\n').added).toBe(false);
    expect(upgradeTeamsCSV('team,first\n').added).toBe(false); // not a teams sheet
  });
});

describe('the league file free agents / schedule travel with the league save', async () => {
  const { BOOK, setBook, bookJSON } = await import('../src/data/leagueBook.js');
  it('serialize -> deserialize keeps them, and an empty store saves nothing', () => {
    const teams = generateLeagueRosters(defaultTeams(), 31);
    setBook(null);
    expect(serializeLeague(teams, { book: bookJSON() }).book).toBeUndefined();
    const fa = { ...teams[0].roster[0], id: 999999, ratings: { ...teams[0].roster[0].ratings } };
    setBook({ freeAgents: [fa], schedule: [[{ home: 0, away: 1, date: '2026-09-10', score: 3 }]] });
    const data = JSON.parse(JSON.stringify(serializeLeague(teams, { book: bookJSON() })));
    expect(data.book.schedule[0][0]).toMatchObject({ home: 0, away: 1, date: '2026-09-10', score: null });
    setBook(null);
    expect(BOOK.schedule).toBeNull();
    const L = deserializeLeague(data);
    setBook(L.book);
    expect(BOOK.freeAgents[0].id).toBe(999999);
    expect(BOOK.schedule.length).toBe(1);
    setBook(null);
  });
});

describe('starred plays per franchise', async () => {
  const st = await import('../src/data/starred.js');
  it('a franchise starts from the browser list, then keeps its own', () => {
    const mem = {}; globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
    let f = null, saves = 0;
    st.setStarScope(() => f, () => saves++);
    if (!st.isStarred('offense', 'a1')) st.toggleStar('offense', 'a1'); // browser list
    f = {};
    expect(st.isStarred('offense', 'a1')).toBe(true); // copied in
    st.toggleStar('offense', 'f1');
    expect(saves).toBe(1);
    expect(f.starred.offense).toEqual(['a1', 'f1']);
    f = null;
    expect(st.isStarred('offense', 'f1')).toBe(false); // the browser list never saw it
    expect(st.starredData().offense).not.toContain('f1');
    st.setStarScope(null);
  });
});
