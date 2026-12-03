// node tools/lod-human-b.mjs : the sideline LOD for the new player model (src/assets/human_b.json `lodIndex`), like
// tools/buildhuman.mjs does for the old body: the same vertices, a much lighter index buffer (~30% of the triangles) for the
// bench / coaches (render/players.js bodyLod). Run after tools/blender/export_game_body.py.
import fs from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
const F = 'src/assets/human_b.json';
const h = JSON.parse(fs.readFileSync(F, 'utf8'));
const dec = (b64, T) => { const b = Buffer.from(b64, 'base64'); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
const pos = new Float32Array(dec(h.position, Float32Array));
const idx = new Uint32Array(dec(h.index, Uint16Array));
await MeshoptSimplifier.ready;
const [lod, err] = MeshoptSimplifier.simplify(idx, pos, 3, Math.floor((idx.length / 3) * 0.3) * 3, 0.08, ['LockBorder']);
h.lodIndex = Buffer.from(new Uint16Array(lod).buffer).toString('base64');
fs.writeFileSync(F, JSON.stringify(h));
console.log(`lod: ${idx.length / 3} → ${lod.length / 3} triangles (error ${err.toFixed(4)})`);
