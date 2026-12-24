"""python3 tools/blender/tuck_flap.py : run after smooth_armpit.py, before lod-human-b.mjs (needs numpy).
The loose lower rim of the jersey under each sleeve (y 1.48-1.53 beside the arm) still followed the chest while the cloth round it followed the arm:
it showed as a spike of cloth from the armpit to the arm. It is tucked up into the sleeve and follows the arm like its neighbours."""
import base64, json, os
import numpy as np
P = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/assets/human_b.json'); h = json.load(open(P))
D = lambda k, t: np.frombuffer(base64.b64decode(h[k]), t).copy()
E = lambda a, t: base64.b64encode(a.astype(t).tobytes()).decode()
p = D('position', 'f4').reshape(-1, 3); n = len(p); reg = D('region', 'u1'); idx = D('index', 'u2').reshape(-1, 3)
si = D('skinIndex', 'u1').reshape(n, 4); sw = D('skinWeight', 'f4').reshape(n, 4)
W = np.zeros((n, 21)); np.add.at(W, (np.repeat(np.arange(n), 4), si.ravel()), sw.ravel())
key = {}; ids = np.array([key.setdefault(tuple(np.round(v, 4)), len(key)) for v in p]) # points in one place move together
flap = (reg == 0) & (np.abs(p[:, 0]) > 0.165) & (p[:, 1] > 1.48) & (p[:, 1] < 1.53)
for s in (-1, 1):
    f = np.nonzero(flap & (np.sign(p[:, 0]) == s))[0]
    up = np.nonzero((reg == 0) & (np.sign(p[:, 0]) == s) & (np.abs(p[:, 0]) > 0.165) & (p[:, 1] >= 1.53) & (p[:, 1] < 1.56))[0]
    w = {}
    for i in f:
        if ids[i] not in w: # weights of the nearest cloth just above
            d = np.linalg.norm((p[up] - p[i]) * [1, 0.3, 1], axis=1); o = np.argsort(d)[:6]; w[ids[i]] = W[up[o]].mean(0)
    for i in f:
        v = w[ids[i]]; t = np.argsort(-v)[:4]; si[i] = t; sw[i] = v[t] / v[t].sum(); p[i, 1] = 1.53 + (p[i, 1] - 1.53) * 0.15
    print('side', s, 'points', len(f))
h['position'] = E(p, 'f4'); h['skinIndex'] = E(si, 'u1'); h['skinWeight'] = E(sw, 'f4')
json.dump(h, open(P, 'w'), separators=(',', ':'))
