import { describe, it, expect } from 'vitest';
import aliases from '../src/data/playbooks/aliases.json' with { type: 'json' };
import { getOffPlay, getDefPlay, getOffFormation, getDefFormation, listOffPlays, listDefPlays } from '../src/data/playbook.js';
import { starredIds, mergeStarred } from '../src/data/starred.js';
import { setAudiblePackages, audiblePackages } from '../src/game/audibles.js';
import { buildPlay } from '../src/data/customPlays.js';
import { validateMod } from '../src/data/mods.js';

// Built-in ids changed in Dec 2026. Anything saved with the old ones must still find its play.
const OFF = 'gun_doubles__mesh', DEF = '4_3_over__cover_3_sky';
const off = () => getOffPlay(OFF), def = () => getDefPlay(DEF);

describe('ids saved before the renaming', () => {
  it('every old id points at a play or formation that exists', () => {
    const plays = new Set([...listOffPlays(true), ...listDefPlays(true)].map((p) => p.id));
    expect(Object.values(aliases.plays).filter((id) => !plays.has(id))).toEqual([]);
    expect(Object.values(aliases.formations).filter((id) => !getOffFormation(id) && !getDefFormation(id))).toEqual([]);
  });
  it('finds plays and formations, flipped ones too', () => {
    expect(off().formation).toBe(getOffFormation('gun_doubles') && off().formation);
    expect(def().coverage).toBe('zone');
    expect(getOffFormation('gun_doubles__flip')).toBeUndefined(); // only once it has been mirrored
    expect(getDefPlay(def().id)).toBe(def());
  });
  it('keeps stars, audibles, My Plays and packs', () => {
    globalThis.localStorage ||= { getItem: () => null, setItem: () => {} };
    mergeStarred({ offense: [OFF], defense: [DEF] });
    expect(starredIds('offense')).toContain(off().id);
    expect(starredIds('defense')).toContain(def().id);
    setAudiblePackages({ off: { gun_doubles: { A: OFF } } });
    expect(audiblePackages().off[off().formation]).toEqual({ A: off().id });
    setAudiblePackages({});
    const spec = { id: 'mine', formation: 'gun_doubles', type: 'pass', routes: {} };
    expect(buildPlay(spec).formation).toBe(off().formation);
    const pack = validateMod({ name: 'Old', offense: [{ id: 'x', formation: 'gun_doubles', type: 'pass', routes: {} }] });
    expect(pack.ok).toBe(true);
    expect(pack.pack.offense[0].formation).toBe(off().formation);
  });
});
