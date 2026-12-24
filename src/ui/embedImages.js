// Shared leagues carry their pictures inside the file (the owner, Dec 2026: a Community File made on his computer showed its
// logos and photos on localhost but none on itch). A league from league.csv points at files in public/local/ (logos/, faces/)
// or web links fetched through the dev server's /remote relay: neither exists on another computer or on the web build. Before
// an upload every logo, alternate logo, league / conference logo, uniform patch image and player photo that isn't already a
// data URL is loaded the way the game loads it here and written back as a small data URL.
import { loadImage } from '../data/storage.js';
import { faceSrc, shrinkFace } from './faces.js';
import { maxFileText } from '../online/backend.js';
import { patchSrc, logoSrc } from './league.js';

const isData = (s) => typeof s === 'string' && /^data:/i.test(s);

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
// WebP is about a third of the size of JPEG / PNG. Safari can't write it (it gives a PNG back): JPEG faces and PNG logos there.
const WEBP = () => canvas(1, 1).toDataURL('image/webp').startsWith('data:image/webp');

function toData(img, max) {
  const k = Math.min(1, max / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const c = canvas(Math.max(1, Math.round((img.naturalWidth || img.width) * k)), Math.max(1, Math.round((img.naturalHeight || img.height) * k)));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  try { return c.toDataURL('image/webp', 0.9); } catch { return null; } // a picture from a host without CORS taints the canvas
}
const faceData = (img, max, q, type) => { try { return shrinkFace(img, Math.min(max, img.width, img.height), q, type); } catch { return null; } };

// Everybody who starts or plays a lot: their photos stay sharp longest when a file has to shrink.
const REGULARS = { WR: 3, CB: 3, TE: 2, DT: 2, HB: 2 };
const regulars = (t) => new Set(Object.entries(t.depth || {}).flatMap(([slot, ids]) => ids.slice(0, REGULARS[slot] || 1)));
// Photo sizes to try, biggest first: [regulars px, everyone else px, quality].
const SIZES = [[320, 256, 0.82], [288, 192, 0.8], [256, 160, 0.78], [224, 128, 0.76], [192, 112, 0.74], [160, 96, 0.72], [128, 96, 0.68], [96, 72, 0.6]];

async function pool(jobs, n, onStep) {
  let i = 0, done = 0;
  const run = async () => { while (i < jobs.length) { const j = jobs[i++]; try { await j(); } catch { /* keep the link */ } onStep?.(++done, jobs.length); } };
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, run));
}

/**
 * Embed the pictures of a serialized league (serializeLeague output) in place. Faces shrink until the whole file fits
 * `maxBytes` (text, before backend.js packs it for the 10 MB Community bucket), regulars last; a face that still doesn't fit keeps its link. Returns { logos, faces, missed }.
 */
export async function embedLeagueImages(data, { maxBytes = maxFileText(), onProgress } = {}) {
  const logoJobs = [], faceJobs = [];
  let logos = 0, missed = 0;
  const logoObj = (l) => {
    if (!l || l.dataUrl || !l.image || isData(l.image)) return;
    logoJobs.push(async () => {
      const img = await loadImage(logoSrc(l));
      const d = img && toData(img, 256);
      if (d) { l.dataUrl = d; delete l.image; logos++; } else missed++;
    });
  };
  for (const t of data.teams || []) {
    logoObj(t.logo); logoObj(t.helmetLogo); logoObj(t.fieldLogo);
    for (const u of Object.values(t.uniforms || {})) for (const p of Object.values(u?.patches || {})) {
      if (!p?.image || isData(p.image)) continue;
      logoJobs.push(async () => { const img = await loadImage(patchSrc(p.image)); const d = img && toData(img, 128); if (d) { p.image = d; logos++; } else missed++; });
    }
  }
  logoObj(data.info?.logo);
  for (const c of data.info?.confLogos || []) logoObj(c);

  // Faces: load each once, keep the image, encode at a size that fits.
  const people = [], main = new Set();
  for (const t of data.teams || []) { const r = regulars(t); for (const p of t.roster || []) if (r.has(p.id)) main.add(p); }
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
  loaded.sort((a, b) => main.has(b.p) - main.has(a.p)); // regulars first if the room runs out
  const type = WEBP() ? 'image/webp' : 'image/jpeg', last = SIZES.length - 1;
  // Sizes are guessed from every 20th photo first, so a big league isn't encoded eight times over.
  const bytes = (list, [a, b, q]) => list.reduce((n, { p, img }) => n + (faceData(img, main.has(p) ? a : b, q, type)?.length || 0), 0);
  const few = loaded.filter((_, i) => i % 20 === 0);
  let k = 0;
  while (k < last && base + bytes(few, SIZES[k]) * (loaded.length / few.length) * 1.03 > maxBytes) k++;
  let enc;
  for (; ; k++) {
    const [a, b, q] = SIZES[k];
    enc = loaded.map(({ p, img }) => faceData(img, main.has(p) ? a : b, q, type));
    if (k === last || base + enc.reduce((n, d) => n + (d ? d.length : 0), 0) <= maxBytes) break;
  }
  let room = maxBytes - base;
  loaded.forEach(({ p }, i) => { const d = enc[i]; if (d && d.length < room) { p.face = d; room -= d.length; faces++; } else missed++; });
  return { logos, faces, missed };
}
