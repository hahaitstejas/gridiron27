import { describe, it, expect } from 'vitest';
import { GameRenderer } from '../src/render/renderer.js';

// The quality ladder on a slow machine: Low has no post chain to shed, so it goes straight to fewer pixels.
describe('quality ladder', () => {
  const fake = (quality) => ({ quality, lite: quality === 'low', pixelRatio: 1, key: { shadow: { mapSize: { x: 2048 } } }, renderer: { setPixelRatio() {} }, resize() {}, dropPixels: GameRenderer.prototype.dropPixels });
  it('Low drops pixels to 0.75 and stops', () => {
    const f = fake('low'), step = () => GameRenderer.prototype.shedStep.call(f, 0);
    expect([step(), step(), step()]).toEqual([true, true, false]);
    expect(f.pixelRatio).toBe(0.75);
  });
  it('High goes light before going under full resolution', () => {
    const f = fake('high'); f.noPost = true; f.setLite = (on) => { f.lite = on; };
    GameRenderer.prototype.shedStep.call(f, 0);
    expect([f.lite, f.pixelRatio]).toEqual([true, 1]);
  });
});

describe('a slow Mac', () => {
  it('keeps every pixel until the edge smoothing is gone', () => {
    const msaa = { samples: 4, dispose() {} }, proto = GameRenderer.prototype;
    const f = { quality: 'high', pixelRatio: 1.5, msaa, bloom: { enabled: true }, key: { shadow: { mapSize: { x: 2048 } } }, setSamples: proto.setSamples };
    while (proto.shedStep.call(f, 0));
    expect([f.bloom.enabled, msaa.samples, f.pixelRatio]).toEqual([false, 0, 1.5]);
  });
});

describe('the ladder notices 40 fps', () => {
  it('sheds when half the frames miss a refresh, not for one hitch', () => {
    const run = (ms) => {
      let shed = 0;
      const f = { frameTimes: [], pixelRatio: 1, maxPixelRatio: 1, shedStep: () => ++shed > 0 };
      for (let i = 0; i < 90; i++) GameRenderer.prototype.adapt.call(f, ms(i));
      return shed;
    };
    expect(run((i) => (i % 20 < 11 ? 16.7 : 33.3))).toBeGreaterThan(0);
    expect(run((i) => (i === 5 ? 400 : 16.7))).toBe(0);
  });
});
