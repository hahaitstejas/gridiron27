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
