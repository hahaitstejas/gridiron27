// Reads a BVH file (the CMU Motion Capture Database in cgspeed's conversion, public domain) into joint positions per frame.
import fs from 'node:fs';

const D = Math.PI / 180;
const mul = (a, b) => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
  a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
  a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8]];
const apply = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const ROT = {
  X: (a) => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)],
  Y: (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)],
  Z: (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1],
};

/** { dt, frames: [{ JointName: [x, y, z] }] } */
export function readBVH(file) {
  const [head, body] = fs.readFileSync(file, 'utf8').split('MOTION');
  const joints = [], stack = [];
  let cur = null;
  for (const line of head.split('\n').map((l) => l.trim().split(/\s+/))) {
    if (line[0] === 'ROOT' || line[0] === 'JOINT') { cur = { name: line[1], parent: stack.at(-1), channels: [] }; joints.push(cur); }
    else if (line[0] === 'End') cur = { name: null, channels: [] };
    else if (line[0] === '{') stack.push(cur);
    else if (line[0] === '}') stack.pop();
    else if (line[0] === 'OFFSET' && cur.name) cur.offset = line.slice(1).map(Number);
    else if (line[0] === 'CHANNELS') cur.channels = line.slice(2);
  }
  const rows = body.trim().split('\n');
  const dt = +rows[1].split(':')[1];
  const frames = rows.slice(2).map((row) => {
    const v = row.trim().split(/\s+/).map(Number);
    let k = 0;
    const out = {}, world = new Map();
    for (const j of joints) {
      let t = j.offset, r = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const pos = [0, 0, 0];
      let moved = false;
      for (const c of j.channels) {
        if (c.endsWith('position')) { pos['XYZ'.indexOf(c[0])] = v[k++]; moved = true; }
        else r = mul(r, ROT[c[0]](v[k++] * D));
      }
      if (moved) t = pos;
      const p = j.parent && world.get(j.parent);
      const w = p ? { r: mul(p.r, r), p: apply(p.r, t).map((x, i) => x + p.p[i]) } : { r, p: t };
      world.set(j, w);
      out[j.name] = w.p;
    }
    return out;
  });
  return { dt, frames };
}
