# The new player model (tools/blender/build_player.py → art/model/player_base.blend) in the game's body format
# (src/assets/human.json, read by render/players.js loadHuman / render/body.js buildHumanGeometry), so the game's instanced,
# team-colored, 13-bone animated bodies can draw it. Writes src/assets/human_b.json; the game uses it with ?model=b (or the
# `model` pref) until the user switches the default.
#   python tools/blender/export_game_body.py -- art/model [--tris 20000]
# Steps: pose the rig with arms / legs hanging straight down (the game's bind pose), read the game's skeleton numbers off the
# posed joints, fold the 60 bones into the game's 21, tag each vertex with its uniform region (from the piece it came from),
# thin the mesh to a game budget, convert to yards (y up, +z = front, the player's left at -x) and write.
import bpy, bmesh, os, sys, math, json, base64, struct
from mathutils import Vector, Matrix

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = ARGS[0] if ARGS and not ARGS[0].startswith('--') else 'art/model'
TRIS = int(ARGS[ARGS.index('--tris') + 1]) if '--tris' in ARGS else 20000
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
OUT = os.path.join(ROOT, 'src/assets/human_b.json')
YD = 1 / 0.9144

bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC, 'player_base.blend'))
scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == 'ARMATURE')
pb = rig.pose.bones

# ---------- pose: limbs straight down ----------
def point_down(name):
    b = pb[name]; bpy.context.view_layer.update()
    M = b.matrix.copy(); h = M.to_translation()
    d = (M.to_3x3() @ Vector((0, 1, 0))).normalized()  # a bone's own +y runs head → tail
    q = d.rotation_difference(Vector((0, 0, -1)))
    b.matrix = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ M
    bpy.context.view_layer.update()
for s in ('l', 'r'):
    # parent to child, the twist bones too (they carry the second half of each limb: left bent, the knee sat 13 cm back)
    for n in ('upperarm', 'upperarm_twist', 'lowerarm', 'lowerarm_twist', 'hand', 'thigh', 'thigh_twist', 'calf', 'calf_twist'):
        if f'{n}_{s}' in pb: point_down(f'{n}_{s}')
bpy.context.view_layer.update()
J = lambda n: rig.matrix_world @ pb[n].head      # posed joint (meters, Blender frame)
def G(v): return Vector((v.x * YD, v.z * YD, -v.y * YD))  # Blender (x, front -y, up z) → game yards (x, up y, front +z)

# ---------- skeleton (yards) ----------
hipL, hipR = G(J('thigh_l')), G(J('thigh_r'))
knee = G(J('calf_l')); ank = G(J('foot_l'))
sh = G(J('upperarm_l')); el = G(J('lowerarm_l')); wr = G(J('hand_l'))
hd = G(J('head')); sp = G(J('spine_02'))
hipH = (hipL.y + hipR.y) / 2
# The game's legs swing about hip / knee / ankle joints at depth z = 0 (render/body.js bindOrigin). This model's hip joints sat
# ~12 cm behind that, so every bend swung the feet through the wrong arc (cleats into the turf, the user). Move the whole
# body so the hip joints are at z = 0.
SHIFTZ = (hipL.z + hipR.z) / 2
def G(v, _G=G): g = _G(v); return Vector((g.x, g.y, g.z - SHIFTZ))
hipL, hipR = G(J('thigh_l')), G(J('thigh_r'))
knee = G(J('calf_l')); ank = G(J('foot_l'))
sh = G(J('upperarm_l')); el = G(J('lowerarm_l')); wr = G(J('hand_l'))
hd = G(J('head')); sp = G(J('spine_02'))
sp3 = G(J('spine_03')); nk = G(J('neck_01')); cl = G(J('clavicle_l')); ball = G(J('ball_l'))
print(f'hips moved {SHIFTZ * 100:.1f} cm (yd) to z = 0; knee z {knee.z:.3f}, ankle z {ank.z:.3f}')
Bk = {
    'hipH': hipH, 'hipX': (abs(hipL.x) + abs(hipR.x)) / 2, 'thigh': hipH - knee.y, 'shin': knee.y - ank.y - 0.01,
    'shX': abs(sh.x), 'shY': sh.y - hipH, 'shZ': sh.z, 'upper': sh.y - el.y, 'fore': el.y - wr.y,
    'headY': hd.y - hipH, 'headZ': hd.z, 'spineY': sp.y - hipH, 'kneeZ': knee.z, 'footZ': ank.z,  # the ankle's real depth: the foot bone pivots there
    'spine2Y': sp3.y - hipH + 0.08, 'neckY': nk.y - hipH, 'neckZ': nk.z, 'clavX': abs(cl.x), 'clavY': cl.y - hipH, 'clavZ': cl.z,
    'ballY': ball.y - ank.y, 'ballZ': ball.z - ank.z,  # the toe joint from the ankle
}
print('skeleton:', {k: round(v, 4) for k, v in Bk.items()})

# ---------- bones: our 60 → the game's 21 (render/body.js BONE; the player's left = -x = Blender's _r side) ----------
BONE = {'hips': 0, 'chest': 1, 'head': 2, 'shL': 3, 'shR': 4, 'elL': 5, 'elR': 6, 'hipL': 7, 'hipR': 8, 'kneeL': 9, 'kneeR': 10, 'footL': 11, 'footR': 12,
        'clavL': 13, 'clavR': 14, 'spine': 15, 'neck': 16, 'handL': 17, 'handR': 18, 'toeL': 19, 'toeR': 20}
def fold(name):
    side = None
    if name.endswith('_l'): side = 'R'   # Blender _l sits at +x = the game's R
    elif name.endswith('_r'): side = 'L'
    n = name[:-2] if side else name
    if n == 'pelvis': return {'hips': 1}
    if n == 'spine_01': return {'hips': 0.4, 'spine': 0.6}
    if n == 'spine_02': return {'spine': 0.6, 'chest': 0.4}
    if n == 'spine_03': return {'chest': 1}
    if n == 'clavicle': return {'clav' + side: 0.7, 'chest': 0.3}  # the pads tip with the shoulder, not all the way
    if n == 'neck_01': return {'neck': 1}
    if n == 'head': return {'head': 1}
    if n in ('upperarm', 'upperarm_twist'): return {'sh' + side: 1}
    if n in ('lowerarm', 'lowerarm_twist'): return {'el' + side: 1}
    if n == 'hand' or n.split('_')[0] in ('thumb', 'index', 'middle', 'ring', 'pinky'): return {'hand' + side: 1}
    if n in ('thigh', 'thigh_twist'): return {'hip' + side: 1}
    if n in ('calf', 'calf_twist'): return {'knee' + side: 1}
    if n == 'foot': return {'foot' + side: 1}
    if n == 'ball': return {'toe' + side: 1}
    return {'chest': 1}

PIT_SMOOTH = 8  # passes over the armpit cloth
REGION = {'jersey': 0, 'sleeve': 1, 'pants': 2, 'stripe': 3, 'socks': 4, 'skin': 5, 'forearm': 6, 'gloves': 7, 'shoe': 8}
PIECE = [  # object name prefix → region
    ('PlayerBody', 'skin'), ('Jersey', 'jersey'), ('Undershirt', 'jersey'), ('Pants', 'pants'), ('Belt', 'pants'),
    ('Socks', 'socks'), ('Gloves', 'gloves'), ('GloveStrap', 'gloves'), ('WristTape', 'gloves'), ('Wristbands', 'forearm'),
    ('ElbowSleeve', 'forearm'), ('Cleat', 'shoe'), ('Tongue', 'shoe'), ('Buckle', 'shoe'),
]
def region_of(o):
    for pre, r in PIECE:
        if o.name.startswith(pre): return r
    return None

# ---------- thin each piece toward the budget (the full model is ~60k triangles without the helmet) ----------
pieces = [o for o in scene.objects if o.type == 'MESH' and region_of(o)]
tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
total = sum(tri(o) for o in pieces)
# the cleats are 8k each in the source (detail for close renders): they go much further than the rest
WEIGHT = {'Cleat': 0.25}
want = {o.name: tri(o) * WEIGHT.get(o.name.split('_')[0], 1.0) for o in pieces}
k = TRIS / sum(want.values())
for o in pieces:
    r = min(1.0, k * want[o.name] / max(1, tri(o)))
    if r > 0.97 or tri(o) < 300: continue
    bpy.context.view_layer.objects.active = o
    if o.data.shape_keys: o.shape_key_clear()
    d = o.modifiers.new('LOD', 'DECIMATE'); d.ratio = r; d.use_collapse_triangulate = True
    o.modifiers.move(len(o.modifiers) - 1, 0)
    bpy.ops.object.modifier_apply(modifier=d.name)
print('triangles:', total, '->', sum(tri(o) for o in pieces))

# ---------- gather posed vertices ----------
dg = bpy.context.evaluated_depsgraph_get()
P, W, R, PIECEOF, TRI = [], [], [], [], []
for o in pieces:
    reg = REGION[region_of(o)]
    e = o.evaluated_get(dg); me = e.to_mesh()
    mw = e.matrix_world
    groups = {g.index: g.name for g in o.vertex_groups}
    rigid = o.parent_type == 'BONE' and o.parent_bone
    base = len(P)
    for v in me.vertices:
        P.append(G(mw @ v.co))
        acc = {}
        if rigid: acc = dict(fold(o.parent_bone))
        else:
            for g in o.data.vertices[v.index].groups if v.index < len(o.data.vertices) else []:
                name = groups.get(g.group)
                if not name or g.weight <= 0: continue
                for b, w in fold(name).items(): acc[b] = acc.get(b, 0) + w * g.weight
        if not acc: acc = {'hips': 1}
        top = sorted(acc.items(), key=lambda x: -x[1])[:4]; t = sum(w for _, w in top)
        W.append([(BONE[b], w / t) for b, w in top])
        R.append(reg); PIECEOF.append(o.name)
    me.calc_loop_triangles()
    for lt in me.loop_triangles: TRI.append(tuple(base + i for i in lt.vertices))
    e.to_mesh_clear()
n = len(P)
# Stand on the turf: the lowest cleat point at y = 0 (it was 2.4 cm up: players floated); the skeleton moves with it.
LIFT = min(p.y for p, r in zip(P, R) if r == REGION['shoe'])
for i in range(n): P[i] = Vector((P[i].x, P[i].y - LIFT, P[i].z))
Bk['hipH'] -= LIFT
for v_ in (knee, ank, sh, el, wr, hd, ball): v_.y -= LIFT
hipH = Bk['hipH']
print(f'lowered {LIFT * 100:.1f} cm onto the turf')
print('vertices', n, 'triangles', len(TRI))
assert n < 65536, 'too many vertices for 16-bit indices: lower --tris'

# The cleats are rigid to the foot bone: their front bends at the toe joint.
for i, p in enumerate(P):
    if R[i] != REGION['shoe'] or p.y > ank.y + 0.2: continue  # not the belt buckle: it shares the cleats' region
    k_ = max(0.0, min(1.0, (p.z - ball.z + 0.03) / 0.06)); k_ = k_ * k_ * (3 - 2 * k_)
    side = 'L' if p.x < 0 else 'R'
    W[i] = [(b, w) for b, w in ((BONE['foot' + side], 1 - k_), (BONE['toe' + side], k_)) if w > 0]

# Armpit: with the arms straight down the underside of the sleeve is folded into the chest, and cloth that follows the arm fully sat
# next to cloth that doesn't at all: every arm swing tore bits out through the side of the shirt. Smooth both the shape and the
# weights there, so it stretches as one sheet. Vertices at the same spot (seams) move together.
ARM_ = {BONE[b] for b in ('shL', 'shR', 'elL', 'elR')}
spot = {}
for i in range(n):
    if PIECEOF[i] == 'Jersey': spot.setdefault((round(P[i].x, 4), round(P[i].y, 4), round(P[i].z, 4)), []).append(i)
of = {i: k for k, vs in spot.items() for i in vs}
near = {k: set() for k in spot}
for t in TRI:
    if t[0] in of:
        for a_ in t:
            for b_ in t:
                if of[a_] != of[b_]: near[of[a_]].add(of[b_])
pos = {k: P[vs[0]].copy() for k, vs in spot.items()}
wts = {k: dict(W[vs[0]]) for k, vs in spot.items()}
pit = [k for k in spot if sh.y - 0.3 < k[1] < sh.y - 0.03 and abs(k[0]) > 0.08]
fold_ = {k for k in pit if abs(k[0]) < 0.205 and sum(w for b, w in wts[k].items() if b in ARM_) > 0.25}
for k in fold_: pos[k].x = math.copysign(max(abs(k[0]), 0.16), k[0])
for _ in range(PIT_SMOOTH):
    new = {k: sum((pos[q] for q in near[k]), Vector((0, 0, 0))) / len(near[k]) for k in fold_ if near[k]}
    for k, v in new.items(): pos[k] = pos[k].lerp(v, 0.6)
    nw = {}
    for k in pit:
        acc = {}
        for q in near[k]:
            for b, w in wts[q].items(): acc[b] = acc.get(b, 0) + 0.6 * w / len(near[k])
        for b, w in wts[k].items(): acc[b] = acc.get(b, 0) + 0.4 * w
        nw[k] = acc
    wts.update(nw)
for k in pit:
    top = sorted(wts[k].items(), key=lambda e: -e[1])[:4]; t_ = sum(w for _, w in top)
    for i in spot[k]: P[i] = pos[k].copy(); W[i] = [(b, w / t_) for b, w in top]
print('armpit: smoothed', len(pit), 'spots,', len(fold_), 'folded in')

# ---------- per-vertex extras the shader reads ----------
waistY = max(p.y for p, r in zip(P, R) if r == REGION['pants']) - 0.02
collarY = max(p.y for p, r, nm in zip(P, R, PIECEOF) if nm == 'Jersey')
BODY = [(-1.0, -1.0)] * n
# jersey: angle around the torso (seam under the left arm, front = PI/2) and height between the waist and the collar
for i, (p, r) in enumerate(zip(P, R)):
    if r == REGION['jersey'] and PIECEOF[i] == 'Jersey':
        a = math.atan2(p.x, p.z) + math.pi / 2
        if a < 0: a += 2 * math.pi
        BODY[i] = (a, (p.y - waistY) / (collarY - waistY))
# pants: the stripe angle around each leg's own center (render/body.js: vBody.y -2 / -3 = player's left / right leg)
slabs = {}
for i, (p, r) in enumerate(zip(P, R)):
    if PIECEOF[i] == 'Pants':
        key = (p.x < 0, round(p.y / 0.03)); c = slabs.setdefault(key, [0, 0, 0]); c[0] += p.x; c[1] += p.z; c[2] += 1
for i, (p, r) in enumerate(zip(P, R)):
    if PIECEOF[i] == 'Pants':
        c = slabs[(p.x < 0, round(p.y / 0.03))]; side = -1 if p.x < 0 else 1
        if abs(p.x) < 0.05 and p.y > hipH - 0.05: continue  # the seat: no stripe
        a = math.atan2((p.x - c[0] / c[2]) * side, p.z - c[1] / c[2]) - math.pi / 2
        if a <= -math.pi: a += 2 * math.pi
        BODY[i] = (math.cos(a), -2.0 if side < 0 else -3.0)
# face: photo / painted-face coordinates on the front of the head (v + 10 marks them), chin at v = 0
head = [i for i in range(n) if PIECEOF[i] == 'PlayerBody' and any(b == BONE['head'] and w > 0.5 for b, w in W[i])]
nose = max((P[i] for i in head if abs(P[i].x) < 0.02), key=lambda p: p.z)
chin = min((P[i] for i in head if abs(P[i].x) < 0.02 and P[i].z > nose.z - 0.07 and P[i].y > nose.y - 0.2), key=lambda p: p.y)
fh = (nose.y - chin.y) / 0.375
fcz = Bk['headZ'] + 0.05
for i in head:
    p = P[i]
    if p.z > fcz - 0.02: BODY[i] = ((p.x) / 0.16 + 0.5, (p.y - chin.y) / fh + 10)
print('face frame: chin', round(chin.y, 3), 'nose', round(nose.y, 3))

# ---------- build: a lineman's mass per vertex (render: COL_FLAGS.y = the player's bulk, 0 slim .. 1 ~320 lb) ----------
# The same radial profiles as tools/buildhuman.mjs `mass`: growth away from each part's own axis, one continuous profile down
# the trunk, thighs and calves tapering from the hip, thick upper arms. (Exported as zeros at first: every lineman was a
# receiver, and the legs read thin, the user.)
def smooth(t): t = max(0.0, min(1.0, t)); return t * t * (3 - 2 * t)
def profile(tab, y):
    if y <= tab[0][0]: return tab[0][1]
    for k_ in range(1, len(tab)):
        if y <= tab[k_][0]:
            t = (y - tab[k_ - 1][0]) / (tab[k_][0] - tab[k_ - 1][0]); return tab[k_ - 1][1] + (tab[k_][1] - tab[k_ - 1][1]) * smooth(t)
    return tab[-1][1]
shY_ = hipH + Bk['shY']; kneeY, ankleY = knee.y, ank.y
TRUNK = [[hipH - 0.3, 0.0], [hipH - 0.15, 0.03], [waistY, 0.05], [waistY + 0.2, 0.055], [shY_ - 0.3, 0.05], [shY_ - 0.1, 0.045], [shY_ + 0.05, 0.03], [collarY + 0.04, 0.034]]
GUT = [[hipH - 0.1, 0], [waistY + 0.1, 1], [shY_ - 0.32, 0.8], [shY_ - 0.12, 0]]
THIGH = [[ankleY, 0], [kneeY - 0.1, 0.012], [kneeY + 0.1, 0.024], [hipH - 0.25, 0.034], [hipH - 0.05, 0.03]]
def wsum(i, names): return sum(w for b, w in W[i] if b in [BONE[n_] for n_ in names])
BULK = []
for i, p in enumerate(P):
    y, side = p.y, (-1 if p.x < 0 else 1)
    def radial(cx, amt, front=1.0):
        dx, dz = p.x - cx, p.z; r = math.hypot(dx, dz) or 1e-6
        fw = 1 + (front - 1) * dz / r if dz / r > 0 else 1
        return (dx / r * amt * fw, 0.0, dz / r * amt * fw)
    if wsum(i, ('footL', 'footR', 'toeL', 'toeR')) > 0.5 or R[i] == REGION['shoe']: BULK.append((0.0, 0.0, 0.0)); continue
    if wsum(i, ('head',)) > 0.6: BULK.append((0.0, 0.0, 0.0)); continue
    fore = wsum(i, ('elL', 'elR', 'handL', 'handR')); arm = wsum(i, ('shL', 'shR'))
    if fore > 0.5: BULK.append(radial(side * Bk['shX'], 0.02 * smooth((y - (wr.y + 0.02)) / 0.12))); continue
    if arm > 0.5 and y < shY_ - 0.04:
        BULK.append(radial(side * Bk['shX'], 0.042 * smooth((shY_ - 0.04 - y) / 0.06) * (1 - 0.35 * smooth((shY_ - Bk['upper'] - y) / 0.15 + 1)))); continue
    tr = radial(0, profile(TRUNK, y), 1 + 0.7 * profile(GUT, y)); lg = radial(side * Bk['hipX'], profile(THIGH, y))
    k_ = smooth((hipH - 0.05 - y) / 0.14)
    BULK.append((tr[0] + (lg[0] - tr[0]) * k_, 0.0, tr[2] + (lg[2] - tr[2]) * k_))
# a little more thigh / calf for everyone (the pants were smoothed thin): 0.35 of the lineman's leg growth as the base
for i, p in enumerate(P):
    if R[i] in (REGION['pants'], REGION['socks']) and p.y < hipH - 0.04:
        b_ = BULK[i]; P[i] = Vector((p.x + b_[0] * 0.35, p.y, p.z + b_[2] * 0.35))

# ---------- printed numbers and name: flat patches dropped onto the shirt (like tools/buildhuman.mjs decals) ----------
# Without them the game prints the numbers in the body shader by the angle around the torso, which bends the back number and
# the name plate around the rounded back and pads (the user, Dec 3: "the numbers and the name on the back look a bit warped").
# Each grid point is dropped straight onto the jersey along z (front: from +z, back: from -z) and takes that spot's exact
# skinning and build delta, so the print moves with the shirt.
JT = [t for t in TRI if all(PIECEOF[v] == 'Jersey' for v in t)]
DEC = {'pos': [], 'bulk': [], 'pad': [], 'si': [], 'sw': [], 'uv': [], 'kind': [], 'idx': []}
def decal_patch(kind, side, yc, hw, hh, nx, ny, xc=0.0):
    base = len(DEC['pos']) // 3
    tris = []
    for t in JT:
        a_, b_, c_ = (P[v] for v in t)
        if min(a_.y, b_.y, c_.y) > yc + hh + 0.05 or max(a_.y, b_.y, c_.y) < yc - hh - 0.05: continue
        if min(a_.x, b_.x, c_.x) > xc + hw + 0.05 or max(a_.x, b_.x, c_.x) < xc - hw - 0.05: continue
        if (a_.z + b_.z + c_.z) / 3 * side < 0: continue
        tris.append(t)
    for gy in range(ny):
        for gx in range(nx):
            x = xc - hw + 2 * hw * gx / (nx - 1); y = yc - hh + 2 * hh * gy / (ny - 1)
            hit = None
            for t in tris:
                P0, P1, P2 = (P[v] for v in t)
                d = (P1.y - P2.y) * (P0.x - P2.x) + (P2.x - P1.x) * (P0.y - P2.y)
                if abs(d) < 1e-12: continue
                w0 = ((P1.y - P2.y) * (x - P2.x) + (P2.x - P1.x) * (y - P2.y)) / d
                w1 = ((P2.y - P0.y) * (x - P2.x) + (P0.x - P2.x) * (y - P2.y)) / d
                w2 = 1 - w0 - w1
                if w0 < -1e-6 or w1 < -1e-6 or w2 < -1e-6: continue
                zz = w0 * P0.z + w1 * P1.z + w2 * P2.z
                if hit is None or zz * side > hit[0] * side: hit = (zz, t, (w0, w1, w2))
            if hit is None:  # off the shirt's edge: the nearest jersey point
                v = min((v for t in tris for v in t), key=lambda v: (P[v].x - x) ** 2 + (P[v].y - y) ** 2)
                hit = (P[v].z, (v, v, v), (1, 0, 0))
            zz, t, ws = hit
            bk = [sum(ws[k] * BULK[t[k]][c] for k in range(3)) for c in range(3)]
            DEC['pos'] += [x, y, zz + side * 0.004]; DEC['bulk'] += bk; DEC['pad'] += [0.0, 0.0, 0.0]
            bones = {}
            for k in range(3):
                for b_, w_ in W[t[k]]: bones[b_] = bones.get(b_, 0) + w_ * ws[k]
            top = sorted(bones.items(), key=lambda e: -e[1])[:4]; tw = sum(w_ for _, w_ in top) or 1
            top += [(0, 0.0)] * (4 - len(top))
            DEC['si'] += [b_ for b_, _ in top]; DEC['sw'] += [w_ / tw for _, w_ in top]
            if kind >= 3: u, v = gx / (nx - 1), gy / (ny - 1)  # patches: straight into the patch atlas cell
            else:
                u = 1 - gx / (nx - 1) if side > 0 else gx / (nx - 1)
                v = 1 - gy / (ny - 1) if (side > 0 or kind >= 1) else gy / (ny - 1)
            DEC['uv'] += [u, v]; DEC['kind'].append(kind)
    for gy in range(ny - 1):
        for gx in range(nx - 1):
            a_ = base + gy * nx + gx; b_ = a_ + 1; c_ = a_ + nx; d_ = c_ + 1
            DEC['idx'] += ([a_, b_, c_, b_, d_, c_] if side > 0 else [a_, c_, b_, b_, c_, d_])
def sleeve_patch(kind, sgn, yc, hz, hh, nz, ny):
    """A patch on the outside of the upper arm (wearer's left = +x, right = -x): the grid runs over (z, y) and is dropped
    along x onto the sleeve, like tools/buildhuman.mjs sleevePatch."""
    base = len(DEC['pos']) // 3
    arm = lambda v: P[v].x * sgn > Bk['shX'] - 0.03  # the sleeve: outside the shoulder joint (the outermost hit wins)
    tris = [t for t in JT if all(arm(v) for v in t) and min(P[v].y for v in t) < yc + hh + 0.06 and max(P[v].y for v in t) > yc - hh - 0.06]
    vs = sorted({v for t in tris for v in t})
    band = [v for v in vs if abs(P[v].y - yc) < hh] or vs
    zc = (min(P[v].z for v in band) + max(P[v].z for v in band)) / 2 if band else 0.0  # the arm's middle at the patch's height
    miss = [0]; xs = []
    for gy in range(ny):
        for gz in range(nz):
            z = zc - hz + 2 * hz * gz / (nz - 1); y = yc - hh + 2 * hh * gy / (ny - 1)
            hit = None
            for t in tris:
                P0, P1, P2 = (P[v] for v in t)
                d = (P1.y - P2.y) * (P0.z - P2.z) + (P2.z - P1.z) * (P0.y - P2.y)
                if abs(d) < 1e-12: continue
                w0 = ((P1.y - P2.y) * (z - P2.z) + (P2.z - P1.z) * (y - P2.y)) / d
                w1 = ((P2.y - P0.y) * (z - P2.z) + (P0.z - P2.z) * (y - P2.y)) / d
                w2 = 1 - w0 - w1
                if w0 < -1e-6 or w1 < -1e-6 or w2 < -1e-6: continue
                xx = w0 * P0.x + w1 * P1.x + w2 * P2.x
                if hit is None or xx * sgn > hit[0] * sgn: hit = (xx, t, (w0, w1, w2))
            if hit is None:
                miss[0] += 1
                v = min(vs, key=lambda v: (P[v].z - z) ** 2 + (P[v].y - y) ** 2)
                hit = (P[v].x, (v, v, v), (1, 0, 0))
            xx, t, ws = hit
            bk = [sum(ws[k] * BULK[t[k]][c] for k in range(3)) for c in range(3)]
            xs.append(xx)
            DEC['pos'] += [xx + sgn * 0.004, y, z]; DEC['bulk'] += bk; DEC['pad'] += [0.0, 0.0, 0.0]
            bones = {}
            for k in range(3):
                for b_, w_ in W[t[k]]: bones[b_] = bones.get(b_, 0) + w_ * ws[k]
            top = sorted(bones.items(), key=lambda e: -e[1])[:4]; tw = sum(w_ for _, w_ in top) or 1
            top += [(0, 0.0)] * (4 - len(top))
            DEC['si'] += [b_ for b_, _ in top]; DEC['sw'] += [w_ / tw for _, w_ in top]
            # seen from the wearer's left (+x) the viewer's right is -z; from his right (-x) it is +z
            DEC['uv'] += [1 - gz / (nz - 1) if sgn > 0 else gz / (nz - 1), gy / (ny - 1)]; DEC['kind'].append(kind)
    print('sleeve patch', kind, 'misses', miss[0], 'x', round(min(xs), 3), round(max(xs), 3))
    for gy in range(ny - 1):
        for gz in range(nz - 1):
            a_ = base + gy * nz + gz; b_ = a_ + 1; c_ = a_ + nz; d_ = c_ + 1
            DEC['idx'] += ([a_, c_, b_, b_, c_, d_] if sgn > 0 else [a_, b_, c_, b_, d_, c_])
shAbs = hipH + Bk['shY']
NAME_Y = collarY - 0.13
decal_patch(0, 1, shAbs - 0.205, 0.178, 0.14, 24, 20)          # front number
decal_patch(1, -1, NAME_Y - 0.225, 0.185, 0.165, 28, 24)       # back number, under the name plate
decal_patch(2, -1, NAME_Y, 0.17, 0.05, 30, 8)                 # name plate across the shoulders
# Patches (kinds 3..7 = left chest, right chest, left sleeve, right sleeve, collar; left / right are the wearer's, his left is
# +x): the uniform's chest / sleeve / collar patches and the captain's C (it takes the right chest). Placed for this body by eye
# with tools/shots/pose-live.mjs: chest patches high on the plates beside the V-neck, clear of the front number.
PATCH_Y = float(os.environ.get('G27_PATCH_Y', '-0.035')); PATCH_X = float(os.environ.get('G27_PATCH_X', '0.13'))
decal_patch(3, 1, shAbs + PATCH_Y, 0.04, 0.045, 12, 12, PATCH_X)    # left chest
decal_patch(4, 1, shAbs + PATCH_Y, 0.04, 0.045, 12, 12, -PATCH_X)   # right chest (captain)
SLEEVE_Y = float(os.environ.get('G27_SLEEVE_Y', '-0.05'))  # this body's sleeve is short (outside: ~0.1 yd below the shoulder)
sleeve_patch(5, 1, shAbs + SLEEVE_Y, 0.034, 0.034, 12, 12)          # left sleeve
sleeve_patch(6, -1, shAbs + SLEEVE_Y, 0.034, 0.034, 12, 12)         # right sleeve
vtip = float(os.environ.get('G27_VTIP', str(waistY + 0.83 * (collarY - waistY))))
decal_patch(7, 1, vtip - 0.047, 0.043, 0.04, 12, 12)                 # under the V-neck
print('decals:', len(DEC['kind']), 'points')

# ---------- write (the same layout as tools/buildhuman.mjs) ----------
b64 = lambda fmt, vals: base64.b64encode(struct.pack('<%d%s' % (len(vals), fmt), *vals)).decode()
idx4, wt4 = [], []
for ws in W:
    ws = ws + [(0, 0.0)] * (4 - len(ws))
    idx4 += [b for b, _ in ws]; wt4 += [w for _, w in ws]
flat_idx = [i for t in TRI for i in t]
pos = [c for p in P for c in (p.x, p.y, p.z)]
shoeY = max(p.y for p, r in zip(P, R) if r == REGION['shoe'] and p.y < knee.y)
out = {
    'source': 'Gridiron 27 player model (tools/blender/build_player.py: MakeHuman CC0 body, CC0 helmet, CC BY cleats; see src/assets/CREDITS.md)',
    'skeleton': {**{k: round(v, 4) for k, v in Bk.items()}, 'waistY': round(waistY, 4), 'collarY': round(collarY, 4),
                 'sleeveY': round(sh.y - 0.2, 4), 'wristY': round(wr.y + 0.01, 4), 'sockY': round(knee.y - 0.07, 4), 'shoeY': round(shoeY, 4)},
    'count': n,
    'position': b64('f', pos),
    'bulk': b64('f', [c for b_ in BULK for c in b_]), 'pad': b64('f', [0.0] * (n * 3)),
    'skinIndex': b64('B', idx4), 'skinWeight': b64('f', wt4),
    'region': b64('B', R),  # no 'part': body.js then uses -1 (the region as given; this model's uniform edges are real geometry)
    'body': b64('f', [c for b_ in BODY for c in b_]),
    'index': b64('H', flat_idx), 'lodIndex': b64('H', flat_idx),
    'decals': {'count': len(DEC['kind']), 'position': b64('f', DEC['pos']), 'bulk': b64('f', DEC['bulk']), 'pad': b64('f', DEC['pad']),
               'skinIndex': b64('B', DEC['si']), 'skinWeight': b64('f', DEC['sw']), 'uv': b64('f', DEC['uv']), 'kind': b64('B', DEC['kind']),
               'index': b64('H', DEC['idx'])},
}
json.dump(out, open(OUT, 'w'))
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
