import { test, expect, vi } from 'vitest';

test('music: menu songs, mute, and the band never over a live ball', async () => {
  const els = [];
  vi.stubGlobal('Audio', class { paused = true; currentTime = 1; src = ''; constructor() { els.push(this); } addEventListener() {} play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } });
  vi.stubGlobal('document', { hidden: false, addEventListener() {} });
  const { setMusicVolumes, updateMusic, bandCue } = await import('../src/audio/music.js');
  setMusicVolumes({});
  updateMusic(0.1, { menus: true });
  const rap = els[0];
  expect(rap.paused).toBe(false);
  setMusicVolumes({ menuMusic: 0 }); // the player's own music
  updateMusic(0.1, { menus: true });
  expect(rap.paused).toBe(true);
  updateMusic(0.1, { menus: false });
  expect(bandCue('between')).toBe(true);
  const band = els[1];
  for (let i = 0; i < 60; i++) updateMusic(0.1, { menus: false, live: true }); // the snap fades it out
  expect(band.paused).toBe(true);
  bandCue('stop'); // a pick: waits for the whistle
  updateMusic(0.1, { menus: false, live: true });
  expect(band.paused).toBe(true);
  updateMusic(0.1, { menus: false, live: false });
  expect(band.paused).toBe(false);
  setMusicVolumes({ bandMusic: 0 });
  expect(bandCue('touchdown')).toBe(false);
  vi.unstubAllGlobals();
});
