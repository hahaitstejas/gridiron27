// Shared leagues carry their pictures inside the file (the owner, Dec 2026: a Community File made on his computer showed its
// logos and photos on localhost but none on itch). A league from league.csv points at files in public/local/ (logos/, faces/)
// or web links fetched through the dev server's /remote relay: neither exists on another computer or on the web build. Before
// an upload every logo, alternate logo, league / conference logo, uniform patch image and player photo that isn't already a
// data URL is loaded the way the game loads it here and written back as a small data URL.
import { loadImage } from '../data/storage.js';
import { faceSrc } from './faces.js';
import { patchSrc, logoSrc } from './league.js';

const isData = (s) => typeof s === 'string' && /^data:/i.test(s);

function toData(img, max, type, q) {
  const k = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(1, Math.round((img.naturalWidth || img.width) * k)), h = Math.max(1, Math.round((img.naturalHeight || img.height) * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (type === 'image/jpeg') { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
  g.drawImage(img, 0, 0, w, h);
  try { return c.toDataURL(type, q); } catch { return null; } // a picture from a host without CORS taints the canvas
}

async function pool(jobs, n, onStep) {
  let i = 0, done = 0;
  const run = async () => { while (i < jobs.length) { const j = jobs[i++]; try { await j(); } catch { /* keep the link */ } onStep?.(++done, jobs.length); } };
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, run));
}

/**
 * Embed the pictures of a serialized league (serializeLeague output) in place. Faces shrink until the whole file fits
 * `maxBytes` (the Community bucket is 10 MB); a face that still doesn't fit keeps its link. Returns { logos, faces, missed }.
 */
export async function embedLeagueImages(data, { maxBytes = 9.4 * 1024 * 1024, onProgress } = {}) {
  const logoJobs = [], faceJobs = [];
  let logos = 0, missed = 0;
  const logoObj = (l) => {
    if (!l || l.dataUrl || !l.image || isData(l.image)) return;
    logoJobs.push(async () => {
      const img = await loadImage(logoSrc(l));
      const d = img && toData(img, 256, 'image/png');
      if (d) { l.dataUrl = d; delete l.image; logos++; } else missed++;
    });
  };
  for (const t of data.teams || []) {
    logoObj(t.logo); logoObj(t.helmetLogo); logoObj(t.fieldLogo);
    for (const u of Object.values(t.uniforms || {})) for (const p of Object.values(u?.patches || {})) {
      if (!p?.image || isData(p.image)) continue;
      logoJobs.push(async () => { const img = await loadImage(patchSrc(p.image)); const d = img && toData(img, 128, 'image/png'); if (d) { p.image = d; logos++; } else missed++; });
    }
  }
  logoObj(data.info?.logo);
  for (const c of data.info?.confLogos || []) logoObj(c);

  // Faces: load each once, keep the image, encode at a size that fits.
  const people = [];
  for (const t of data.teams || []) people.push(...(t.roster || []), ...(t.ps || []));
  people.push(...(data.book?.freeAgents || []));
  const loaded = [];
  for (const p of people) {
    if (!p?.face || typeof p.face !== 'string' || isData(p.face)) continue;
    const src = faceSrc(p);
    if (!src) continue;
    faceJobs.push(async () => { const img = await loadImage(src); if (img) loaded.push({ p, img }); else missed++; });
  }
  const total = logoJobs.length + faceJobs.length;
  let step = 0;
  const tick = () => onProgress?.(++step, total);
  await pool(logoJobs, 6, tick);
  await pool(faceJobs, 8, tick);

  const base = JSON.stringify(data).length;
  let faces = 0;
  for (const [max, q] of [[160, 0.78], [128, 0.72], [96, 0.66], [72, 0.6]]) {
    const enc = loaded.map(({ img }) => toData(img, max, 'image/jpeg', q));
    const extra = enc.reduce((n, d) => n + (d ? d.length : 0), 0);
    if (base + extra <= maxBytes || max === 72) {
      let room = maxBytes - base;
      loaded.forEach(({ p }, i) => { const d = enc[i]; if (d && d.length < room) { p.face = d; room -= d.length; faces++; } else missed++; });
      break;
    }
  }
  return { logos, faces, missed };
}
