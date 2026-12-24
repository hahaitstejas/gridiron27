import { it, expect } from 'vitest';
import { previewRows } from '../src/ui/online.js';
import { defaultTeams } from '../src/data/teams.js';
import { generateLeagueRosters } from '../src/data/generator.js';
it('previews every kind of shared file, and says when a league is not whole', () => {
  const teams = generateLeagueRosters(defaultTeams(), 3), rows = previewRows('league', { teams });
  expect(rows[0]).toEqual(['Teams', '32']); expect(rows.length).toBeGreaterThan(40);
  expect(previewRows('league', { teams: [teams[0]] })[0][0]).toBe('Not a full league');
  expect(previewRows('playbook', { defs: [{ name: 'Zone' }] }).at(-1)[0]).toBe('Zone');
  expect(previewRows('look', {}).length).toBe(5); expect(previewRows('draft', { players: [{ pos: 'QB', first: 'A', last: 'B', age: 21, ovr: 70 }] })[1][1]).toBe('70');
});
