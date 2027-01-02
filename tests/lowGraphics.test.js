import { describe, it, expect } from 'vitest';
import { GameRenderer } from '../src/render/renderer.js';

// Settings > Frame rate: what a slow machine loses, in order, and when.
const proto = GameRenderer.prototype;
const fake = (over = {}) => ({ quality: 'high', pixelRatio: 1.5, key: { shadow: { mapSize: { x: 2048 } } }, renderer: { setPixelRatio() {} }, resize() {},
  dropPixels: proto.dropPixels, setSamples: proto.setSamples, setLite(on) { this.lite = on; }, ...over });

describe('quality ladder', () => {
  it('Low drops pixels to 0.625 and stops', () => {
    const f = fake({ quality: 'low', lite: true, pixelRatio: 1 });
    expect([proto.shedStep.call(f), proto.shedStep.call(f), proto.shedStep.call(f), proto.shedStep.call(f)]).toEqual([true, true, true, false]);
    expect(f.pixelRatio).toBe(0.625);
  });
  it('High keeps every pixel until everything else is gone', () => {
    const msaa = { samples: 4, dispose() {} }, f = fake({ msaa, bloom: { enabled: true }, composer: {} });
    while (f.pixelRatio === 1.5) proto.shedStep.call(f);
    expect([f.bloom.enabled, msaa.samples, f.noPost, f.lite]).toEqual([false, 0, true, true]);
  });
});

describe('when it steps down', () => {
  const run = (ms, over = {}, live = false) => {
    let shed = 0;
    const f = { frameTimes: [], shedStep: () => ++shed > 0, ...over };
    for (let i = 0; i < 180; i++) proto.adapt.call(f, ms(i), live);
    return shed;
  };
  const at40 = (i) => (i % 20 < 11 ? 16.7 : 33.3), slow = () => 33.3;
  it('notices 40 fps, not one hitch', () => {
    expect([run(at40), run((i) => (i === 5 ? 400 : 16.7))]).toEqual([1, 0]);
    expect(run((i) => (i < 90 ? 33.3 : 16.7))).toBe(0); // one rough patch costs nothing
  });
  it('takes several steps at once on a very slow machine', () => {
    expect(run(slow)).toBe(3);
  });
  it('does not wait long on a machine that crawls, or take its own slowness for the screen', () => {
    let shed = 0;
    const f = { frameTimes: [], shedStep: () => ++shed > 0, refresh: 50 };
    for (let i = 0; i < 61; i++) proto.adapt.call(f, 50);
    expect(shed).toBe(5); // 3 seconds, not 9
  });
  it('waits for the whistle, can be switched off, and leaves a 30 Hz screen alone', () => {
    expect([run(slow, {}, true), run(slow, { autoSpeed: false }), run(slow, { refresh: 33.3 }), run(slow, { saver: true })]).toEqual([0, 0, 0, 0]);
  });
  it("learns the screen's own frame time from any frame", () => {
    const f = {};
    for (let i = 0; i <= 60; i++) proto.tick.call(f, i * 33.3);
    expect(Math.round(f.refresh)).toBe(33);
  });
});

describe('body detail', () => {
  it('is full only for a close-up', () => {
    const near = (x) => proto.closeUp.call({ players: { _nMain: 1, frameNo: 3, drawnAt: [{ x, z: 0, frame: 3 }] } }, { fov: 40, position: { x: 0, y: 2, z: 0 } });
    expect([near(5), near(25)]).toEqual([true, false]);
  });
});

// A field named like a method once hid it, and every flag threw.
it('no renderer method is also used as a field', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/render/renderer.js', import.meta.url), 'utf8');
  const hidden = Object.getOwnPropertyNames(GameRenderer.prototype).filter((n) => new RegExp(`this\\.${n}\\s*=[^=]`).test(src));
  expect(hidden).toEqual([]);
});
