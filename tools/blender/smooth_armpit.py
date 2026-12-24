"""python3 tools/blender/smooth_armpit.py [in.json] : run once after export_game_body.py (needs numpy), then lod-human-b.mjs.
The jersey's side under the arm: slimmed to clear the hanging arm, then smoothed as it lies in poses the game really shows
(pit_poses.json = the 21 bones while standing, running, catching, blocking, throwing), not with the arms straight down, where the sleeve is
folded into the chest. The arm is thinner where the sleeve hides it, so it doesn't cut through the cloth."""
import base64, json, os, sys
import numpy as np
here = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(here, '../../src/assets/human_b.json')
h = json.load(open(sys.argv[1] if len(sys.argv) > 1 else out))
if h.get('pitSmooth'): sys.exit('already smoothed: export the body again first')
D = lambda k, t: np.frombuffer(base64.b64decode(h[k]), t).copy()
p = D('position', 'f4').reshape(-1, 3).astype(float); n = len(p); reg = D('region', 'u1'); idx = D('index', 'u2').reshape(-1, 3)
si = D('skinIndex', 'u1').reshape(n, 4); sw = D('skinWeight', 'f4').reshape(n, 4).astype(float)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
p0, idx0 = p.copy(), idx.copy()
x, y, z = p.T; ax = np.abs(x); cloth = reg == 0
k = ss(1.27, 1.38, y) * ss(1.51, 1.46, y) * cloth * (ax > 0.145)
p[:, 0] = np.sign(x) * (ax * (1 - k) + k * (0.145 + (ax - 0.145) * 0.35))
arm = (reg == 5) * (sw * np.isin(si, [3, 4])).sum(1) * ss(1.49, 1.53, y); s = 1 - 0.2 * arm
p[:, 0] = np.where(ax > 0.1, np.sign(x) * (0.205 + (np.abs(p[:, 0]) - 0.205) * s), p[:, 0]); p[:, 2] = np.where(ax > 0.1, 0.033 + (z - 0.033) * s, z)
# spots (vertices in one place move together), their neighbours, the open edges (hem, collar, cuffs) that stay put
key = {}; ids = np.array([key.setdefault((*np.round(v, 4), bool(c)), len(key)) for v, c in zip(np.c_[x, y, z], cloth)]); m = len(key)
rep = np.zeros(m, int); rep[ids] = np.arange(n)
near = [set() for _ in range(m)]; edges = {}
for t in ids[idx[cloth[idx[:, 0]]]]:
    for a, b in ((0, 1), (1, 2), (2, 0)):
        near[t[a]].add(t[b]); near[t[b]].add(t[a]); e = tuple(sorted((t[a], t[b]))); edges[e] = edges.get(e, 0) + 1
link = {}
for (a, b), c in edges.items():
    if c == 1: link.setdefault(a, []).append(b); link.setdefault(b, []).append(a)
rim = set(link); more = []
for v0 in sorted(rim): # the slit inside each armpit (about 22 points, |x| 0.16) is no hem: sew it shut
    if v0 not in rim: continue
    loop, seen = [v0], {v0}
    while (nx := [v for v in link[loop[-1]] if v not in seen]): loop.append(nx[0]); seen.add(nx[0])
    b = p[rep[loop]]
    if len(loop) > 30 or np.ptp(b[:, 0]) > 0.04 or abs(b[0, 0]) < 0.12: continue
    print('sewn:', len(loop), 'points'); rim -= seen; a, c = 0, len(loop) - 1
    while c - a > 1:
        for t in ((a, a + 1, c), (a + 1, c - 1, c)):
            if len(set(t)) == 3: more.append([rep[loop[k]] for k in t]); near[loop[t[0]]] |= {loop[t[1]], loop[t[2]]}; near[loop[t[1]]] |= {loop[t[0]], loop[t[2]]}; near[loop[t[2]]] |= {loop[t[0]], loop[t[1]]}
        a += 1; c -= 1
idx = np.vstack([idx, np.array(more, idx.dtype).reshape(-1, 3)])
w = ss(1.2, 1.36, y) * ss(1.85, 1.75, y) * ss(0.03, 0.09, ax) * ss(0.5, 0.4, ax)
w0 = ss(1.33, 1.41, y) * ss(1.63, 1.57, y) * ss(0.07, 0.11, ax) * ss(0.3, 0.24, ax) # where the shape changes (w: only who the cloth follows)
pit = [v for v in range(m) if near[v] and v not in rim and cloth[rep[v]] and w[rep[v]] > 0.01]
lift = ss(0.45, 0.75, (sw * np.isin(si, [3, 4])).sum(1)) * cloth * (ax < 0.21) * (y < 1.545) * (y > 1.4) # cloth on the arm's inside hung below the sleeve's hem as a flap
p[:, 1] += lift * (1.545 - y) * 0.85
W = np.zeros((m, 21)); np.add.at(W, (np.repeat(ids[rep], 4), si[rep].ravel()), sw[rep].ravel())
nb = [np.array(sorted(near[v])) for v in pit]; wq = w0[rep[pit]][:, None]; q = p[rep].copy()
RK = 0.3 # the cuffs give a little too
soft = [v for v in range(m) if near[v] and v in rim and cloth[rep[v]] and w[rep[v]] > 0.01 and 1.5 < y[rep[v]] < 1.66]
allv = pit + soft; an = [np.array(sorted(near[v])) for v in allv]; aw = np.array([w[rep[v]] * (RK if v in rim else 1) for v in allv])[:, None]
for _ in range(120): W[allv] += 0.5 * aw * (np.array([W[a].mean(0) for a in an]) - W[allv])
P = [np.array(v).reshape(21, 4, 4).transpose(0, 2, 1) for v in json.load(open(os.path.join(here, 'pit_poses.json'))).values()]
M = [np.einsum('vb,bij->vij', W / W.sum(1, keepdims=True), a) for a in P]; I = [np.linalg.inv(a[pit]) for a in M]
for _ in range(14):
    goal = 0
    for a, inv in zip(M, I):
        s_ = np.einsum('vij,vj->vi', a, np.c_[q, np.ones(m)]); g = np.array([s_[b].mean(0) for b in nb])
        goal = goal + np.einsum('vij,vj->vi', inv, g)[:, :3] / len(P)
    q[pit] += 0.6 * wq * (goal - q[pit])
inpit = np.zeros(m, bool); inpit[allv] = True
for i in np.nonzero(cloth & inpit[ids])[0]:
    p[i] = q[ids[i]]; v = W[ids[i]]; t = np.argsort(-v)[:4]; si[i] = t; sw[i] = v[t] / v[t].sum()
# the printed numbers, name and patches ride on the same cloth: each point keeps its spot on the triangle it was dropped on
d = h['decals']; G = lambda k, t: np.frombuffer(base64.b64decode(d[k]), t)
dp = G('position', 'f4').reshape(-1, 3).astype(float); f = idx0[cloth[idx0].all(1)]; a, b, c = (p0[f[:, k]] for k in range(3))
full = np.zeros((n, 21)); np.add.at(full, (np.repeat(np.arange(n), 4), si.ravel()), sw.ravel()); di, dw = [], []
v0, v1 = b - a, c - a; d00, d01, d11 = (v0 * v0).sum(1), (v0 * v1).sum(1), (v1 * v1).sum(1); den = np.maximum(d00 * d11 - d01 * d01, 1e-14)
for i, q0 in enumerate(dp.copy()):
    v2 = q0 - a; d20, d21 = (v2 * v0).sum(1), (v2 * v1).sum(1); u1, u2 = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
    bc = np.clip(np.c_[1 - u1 - u2, u1, u2], 0, None); bc /= bc.sum(1, keepdims=True)
    at = bc[:, :1] * a + bc[:, 1:2] * b + bc[:, 2:] * c; t = np.argmin(((at - q0) ** 2).sum(1)); g = bc[t]
    dp[i] = q0 + (g[:, None] * (p[f[t]] - p0[f[t]])).sum(0); v = (g[:, None] * full[f[t]]).sum(0); o = np.argsort(-v)[:4]; di.append(o); dw.append(v[o] / v[o].sum())
E = lambda a, t: base64.b64encode(a.astype(t).tobytes()).decode()
h['position'] = E(p, 'f4'); h['index'] = E(idx, 'u2'); h['skinIndex'] = E(si, 'u1'); h['skinWeight'] = E(sw, 'f4'); dp[:, 2] += 0.007 * np.isin(G('kind', 'u1'), [3, 4]); d['position'] = E(dp, 'f4'); d['skinIndex'] = E(np.array(di), 'u1'); d['skinWeight'] = E(np.array(dw), 'f4'); h['pitSmooth'] = 1
json.dump(h, open(out, 'w'), separators=(',', ':')); print('armpit:', len(pit), 'spots')
