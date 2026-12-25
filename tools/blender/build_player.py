# Gridiron 27 player model, stage 1 (the model restart, Dec 2026): an athletic body on a standard game skeleton.
#
#   blender -b -P tools/blender/build_player.py -- [makehuman/data dir] [out dir]
#   (or, without Blender installed: pip install bpy==5.2.5, then python tools/blender/build_player.py -- ...)
#
# Source: the CC0 MakeHuman base mesh (hm08), its macro shape targets and its default 163-bone rig + weights
# (github.com/makehumancommunity/makehuman). MakeHuman's bones are folded into a standard 60-bone humanoid (pelvis, 3 spine,
# neck, head, clavicles, upper / lower arms with twist bones, hands with 15 finger bones, thighs / calves with twist bones,
# feet, balls), so motion capture (CMU BVH, your own FreeMoCap recordings) maps onto it directly. The body is the athletic
# male shape; a "Heavy" shape key holds the lineman build. Units: meters, Z up, facing -Y (Blender's front view).
# Out: art/model/player_base.blend, player_base.glb, and preview renders (front / side / back) for review.
# Stage 2 (next): the uniform pieces (jersey over shoulder pads, pants with thigh / knee pads, socks, gloves, cleats,
# helmet) modeled on this body and weighted to the same skeleton.
import bpy, bmesh, json, math, os, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DATA = argv[0] if len(argv) > 0 else '/home/user/makehumancommunity/makehuman/makehuman/data'
OUT = argv[1] if len(argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'art', 'model')
os.makedirs(OUT, exist_ok=True)
HEIGHT = 1.88  # meters (6 ft 2 in); per-player height is a scale in the game

# ---------------------------------------------------------------- load MakeHuman
V, faces, group = [], [], ''
EYE_FACES = {}
with open(os.path.join(DATA, '3dobjs/base.obj')) as f:
    for l in f:
        if l.startswith('v '):
            _, x, y, z = l.split()[:4]; V.append([float(x), float(y), float(z)])
        elif l.startswith('g '):
            group = l[2:].strip()
        elif l.startswith('f ') and group == 'body':
            faces.append([int(t.split('/')[0]) - 1 for t in l.split()[1:]])
        elif l.startswith('f ') and group in ('helper-l-eye', 'helper-r-eye'):  # the eyeballs (Dec 3: the face had none)
            EYE_FACES.setdefault(group[7], []).append([int(t.split('/')[0]) - 1 for t in l.split()[1:]])

def target(name):
    d = {}
    with open(os.path.join(DATA, 'targets/macrodetails', name)) as f:
        for l in f:
            if not l.strip() or l[0] == '#': continue
            i, x, y, z = l.split()[:4]; d[int(i)] = (float(x), float(y), float(z))
    return d

def mix(parts):
    """The base mesh plus a weighted sum of target deltas."""
    P = [v[:] for v in V]
    for name, k in parts:
        for i, d in target(name).items(): P[i] = [P[i][0] + d[0] * k, P[i][1] + d[1] * k, P[i][2] + d[2] * k]
    return P

# Football build, not a bodybuilder: muscle between average and max, a little extra height for longer limbs (the whole
# figure is scaled to HEIGHT after, so this reads as leaner proportions). Heavy = the lineman: max weight at the same muscle.
MUSCLE = 0.75  # Dec 3: up from 0.55 toward the 2003-era look (big, cut athletes)
# Face (2016-look pass): the bare base mesh read young / generic. MakeHuman's own default mixes the three ethnicity targets
# equally; with a touch of the "old" end of the age range (~30 years) the face reads as a grown man.
AGE = float(os.environ.get('G27_AGE', '0.08'))  # 0 = 25 years, 1 = 90 (MakeHuman's age scale)
FACE = [(f'{r}-male-young.target', (1 - AGE) / 3) for r in ('african', 'asian', 'caucasian')] + \
       [(f'{r}-male-old.target', AGE / 3) for r in ('african', 'asian', 'caucasian')]
def build(weight):
    return mix([(f'universal-male-young-maxmuscle-{weight}.target', MUSCLE * (1 - AGE)), (f'universal-male-young-averagemuscle-{weight}.target', (1 - MUSCLE) * (1 - AGE)),
                (f'universal-male-old-maxmuscle-{weight}.target', MUSCLE * AGE), (f'universal-male-old-averagemuscle-{weight}.target', (1 - MUSCLE) * AGE),
                ('height/male-young-averagemuscle-averageweight-maxheight.target', 0.5)] + FACE)
ATH = build('averageweight')
HEAVY = build('maxweight')
skel = json.load(open(os.path.join(DATA, 'rigs/default.mhskel')))
W = json.load(open(os.path.join(DATA, 'rigs/default_weights.mhw')))['weights']

def joint(P, name):
    ids = skel['joints'][name]
    return [sum(P[i][k] for i in ids) / len(ids) for k in range(3)]

# MakeHuman: decimeters, Y up, facing +Z  ->  Blender: meters, Z up, facing -Y.
ys = [ATH[i][1] for f in faces for i in f]
SCALE = HEIGHT / ((max(ys) - min(ys)) * 0.1)
FLOOR = min(ys)
def conv(p): return Vector((p[0] * 0.1 * SCALE, -p[2] * 0.1 * SCALE, (p[1] - FLOOR) * 0.1 * SCALE))

# ---------------------------------------------------------------- the skeleton
KEEP = {'root': 'pelvis', 'spine04': 'spine_01', 'spine03': 'spine_02', 'spine02': 'spine_03', 'neck01': 'neck_01', 'head': 'head'}
FING = {1: 'thumb', 2: 'index', 3: 'middle', 4: 'ring', 5: 'pinky'}
for mh, s in (('L', 'l'), ('R', 'r')):
    KEEP.update({f'clavicle.{mh}': f'clavicle_{s}', f'upperarm01.{mh}': f'upperarm_{s}', f'upperarm02.{mh}': f'upperarm_twist_{s}',
                 f'lowerarm01.{mh}': f'lowerarm_{s}', f'lowerarm02.{mh}': f'lowerarm_twist_{s}', f'wrist.{mh}': f'hand_{s}',
                 f'upperleg01.{mh}': f'thigh_{s}', f'upperleg02.{mh}': f'thigh_twist_{s}', f'lowerleg01.{mh}': f'calf_{s}',
                 f'lowerleg02.{mh}': f'calf_twist_{s}', f'foot.{mh}': f'foot_{s}', f'toe1-1.{mh}': f'ball_{s}'})
    for k in range(1, 6):
        for j in range(1, 4): KEEP[f'finger{k}-{j}.{mh}'] = f'{FING[k]}_0{j}_{s}'
# MakeHuman's ".L" is the character's left (at +x in its frame = our left when he faces -Y? MakeHuman faces +Z, x+ = his left).
bones = skel['bones']
def kept_for(b):
    """The kept bone a MakeHuman bone's weights fold into (toes into the ball, everything else into its nearest kept ancestor)."""
    if b.startswith('toe') and b[-2:] in ('.L', '.R'): return KEEP['toe1-1' + b[-2:]]
    while b and b not in KEEP: b = bones[b]['parent']
    return KEEP.get(b, 'pelvis')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
arm_data = bpy.data.armatures.new('PlayerRig')
rig = bpy.data.objects.new('PlayerRig', arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
eb = {}
for mh, name in KEEP.items():
    b = arm_data.edit_bones.new(name)
    b.head = conv(joint(ATH, bones[mh]['head']))
    b.tail = conv(joint(ATH, bones[mh]['tail']))
    if (b.tail - b.head).length < 1e-4: b.tail = b.head + Vector((0, 0, 0.02))
    eb[mh] = b
for mh, b in eb.items():
    p = bones[mh]['parent']
    while p and p not in KEEP: p = bones[p]['parent']
    if p: b.parent = eb[p]; b.use_connect = False
# Rolls: a consistent convention so retargeted rotations behave (Z up along the body, the hands' palms down).
bpy.ops.armature.select_all(action='SELECT')
bpy.ops.armature.calculate_roll(type='GLOBAL_POS_Z')
bpy.ops.object.mode_set(mode='OBJECT')

# ---------------------------------------------------------------- the body mesh
used = sorted({i for f in faces for i in f})
remap = {v: k for k, v in enumerate(used)}
me = bpy.data.meshes.new('PlayerBody')
me.from_pydata([conv(ATH[i]) for i in used], [], [[remap[i] for i in f] for f in faces])
me.update()
body = bpy.data.objects.new('PlayerBody', me)
scene.collection.objects.link(body)
for p in me.polygons: p.use_smooth = True
# Shape keys: Basis = athletic, Heavy = the lineman build.
body.shape_key_add(name='Basis')
hk = body.shape_key_add(name='Heavy', from_mix=False)
for k, i in enumerate(used): hk.data[k].co = conv(HEAVY[i])
hk.value = 0.0  # the athletic build is the default (a new key came out at 1.0: every render showed the lineman's arms / neck)
# Weights: MakeHuman bone -> kept bone (summed), normalized per vertex, the 4 largest kept (glTF / GPU skinning).
acc = [dict() for _ in used]
for b, lst in W.items():
    kb = kept_for(b) if b in bones else 'pelvis'
    for vi, w in lst:
        if vi in remap: d = acc[remap[vi]]; d[kb] = d.get(kb, 0) + w
groups = {name: body.vertex_groups.new(name=name) for name in KEEP.values()}
for k, d in enumerate(acc):
    top = sorted(d.items(), key=lambda x: -x[1])[:4]
    s = sum(w for _, w in top) or 1
    if not top: top, s = [('pelvis', 1)], 1
    for name, w in top: groups[name].add([k], w / s, 'REPLACE')
mod = body.modifiers.new('Armature', 'ARMATURE'); mod.object = rig
body.parent = rig
mat = bpy.data.materials.new('Skin'); mat.use_nodes = True
mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.36, 0.22, 0.14, 1)  # medium brown (per player in the game)

# Football arms (ref04.*: big forearms, thick upper arms): push the arm skin out along its normals, most in the middle of
# each segment (biceps / triceps belly, forearm muscle near the elbow), tapering to the joints so elbows / wrists stay slim.
def beef_arms():
    names = {g.index: g.name for g in body.vertex_groups}
    for v in me.vertices:
        w_up = sum(g.weight for g in v.groups if names[g.group].startswith('upperarm'))
        w_lo = sum(g.weight for g in v.groups if names[g.group].startswith('lowerarm'))
        if w_up + w_lo < 0.3: continue
        sd = 'l' if v.co.x > 0 else 'r'
        a, e, h = (rig.data.bones[n].head_local for n in (f'upperarm_{sd}', f'lowerarm_{sd}', f'hand_{sd}'))
        if w_up >= w_lo:
            t = (v.co - a).dot(e - a) / (e - a).length_squared
            k = 0.026 * math.sin(math.pi * min(1, max(0, t)))            # up to 2 cm at mid upper arm
        else:
            t = (v.co - e).dot(h - e) / (h - e).length_squared
            k = 0.028 * max(0.0, 1 - abs(t - 0.28) / 0.65) ** 1.3       # forearm muscle, high on the forearm (contact plan: thicker)
        d = v.normal * k * min(1.0, w_up + w_lo)
        v.co += d
        for kb in me.shape_keys.key_blocks: kb.data[v.index].co += d  # shape keys hold the real positions
beef_arms()
mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.55
me.materials.append(mat)

# ---------------------------------------------------------------- stage 2: the uniform (first pass)
# Each piece is a copy of the body's faces in its zone, pushed out along the normals (cloth thickness; the jersey also over
# shoulder pads), smoothed into a clean shell and weighted from the body (Data Transfer), so it rides the same 60 bones.
import bmesh
from mathutils import kdtree

def jpos(name): return rig.data.bones[name].head_local.copy()
Z_HIP = jpos('thigh_l').z
Z_CHEST = jpos('spine_03').z
Z_NECK = jpos('neck_01').z
Z_KNEE = jpos('calf_l').z
Z_ANKLE = jpos('foot_l').z
SH_X = abs(jpos('upperarm_l').x)
HIP_X = abs(jpos('thigh_l').x) + 0.075  # half-width of the hips at the jersey hem
Z_SH = jpos('upperarm_l').z  # shoulder joint height: the pads sit around it (spine_03 is the lower chest)

def weights_of(o):
    """vertex index -> {group: weight}"""
    names = {g.index: g.name for g in o.vertex_groups}
    return [{names[g.group]: g.weight for g in v.groups} for v in o.data.vertices]
BW = weights_of(body)
def wsum(i, pre): return sum(w for n, w in BW[i].items() if any(n.startswith(p) for p in pre))

def piece(name, keep_face, push, color, smooth=0, rough=0.7, solid=0.0):
    """A new mesh object from the body faces where keep_face(face) is true, each vertex moved out by push(v, co, n)."""
    bm = bmesh.new(); bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    gone = [f for f in bm.faces if not keep_face(f)]
    COVERED.update(f.index for f in bm.faces if keep_face(f))
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)  # a few source faces are wound the other way: they'd be pushed inward
    bm.normal_update()
    src = {}
    for v in bm.verts:
        src[v.index] = v
    # remember the original index for weights
    lay = bm.verts.layers.int.get('orig')
    for v in bm.verts:
        v.co = v.co + v.normal * push(v, v.co, v.normal)
    m = bpy.data.meshes.new(name); bm.to_mesh(m); bm.free()
    o = bpy.data.objects.new(name, m); scene.collection.objects.link(o)
    # The copy brought the body's shape keys along; with keys, later vertex edits are ignored. (TODO: a Heavy key for the
    # clothes, transferred from the body, once the shapes are signed off.)
    if m.shape_keys: o.shape_key_clear()
    for pl in m.polygons: pl.use_smooth = True
    if smooth:
        sm = o.modifiers.new('Smooth', 'CORRECTIVE_SMOOTH'); sm.iterations = smooth; sm.use_only_smooth = True; sm.factor = 0.6
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=sm.name)
    if solid:
        so = o.modifiers.new('Thick', 'SOLIDIFY'); so.thickness = solid; so.offset = -1
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=so.name)
    # weights from the body (nearest face, interpolated)
    for g in body.vertex_groups: o.vertex_groups.new(name=g.name)
    dt = o.modifiers.new('Weights', 'DATA_TRANSFER'); dt.object = body; dt.use_vert_data = True
    dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.datalayout_transfer(modifier=dt.name)
    bpy.ops.object.modifier_apply(modifier=dt.name)
    am = o.modifiers.new('Armature', 'ARMATURE'); am.object = rig; o.parent = rig
    mt = bpy.data.materials.new(name + 'Mat'); mt.use_nodes = True
    bs = mt.node_tree.nodes['Principled BSDF']; bs.inputs['Base Color'].default_value = color; bs.inputs['Roughness'].default_value = rough
    m.materials.append(mt)
    return o

COVERED = set()  # body faces under some piece of the uniform
def fz(f): return sum(body.data.vertices[v.index].co.z for v in f.verts) / len(f.verts)
def fw(f, pre): return sum(wsum(v.index, pre) for v in f.verts) / len(f.verts)
smooth01 = lambda a, b, x: 0 if x <= a else 1 if x >= b else ((x - a) / (b - a)) ** 2 * (3 - 2 * (x - a) / (b - a))

TORSO = ('pelvis', 'spine', 'clavicle', 'neck')
ARM_UP = ('upperarm',)
# Jersey: torso from just above the hips to the neck line, plus the upper arm to ~40% down (short sleeves over the pads).
def jersey_face(f):
    z = fz(f)
    if z < Z_HIP + 0.02 or z > Z_NECK + 0.01: return False
    if fw(f, ('head', 'neck')) > 0.5: return False
    up = fw(f, ARM_UP); fore = fw(f, ('lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky'))
    if fore > 0.05: return False
    if up > 0.5:
        # keep the top part of the upper arm only (the sleeve)
        c = sum((body.data.vertices[v.index].co for v in f.verts), Vector()) / len(f.verts)
        sx = 1 if c.x > 0 else -1
        a = jpos('upperarm_l' if sx > 0 else 'upperarm_r'); e = jpos('lowerarm_l' if sx > 0 else 'lowerarm_r')
        t = (c - a).dot(e - a) / (e - a).length_squared
        return t < 0.42
    return fw(f, ('lowerarm', 'hand')) < 0.05
def jersey_push(v, co, n):
    # cloth ~1 cm, shoulder pads: up to 7 cm over the chest / back / shoulder caps, flat on top, nothing below the ribs
    padz = smooth01(Z_SH - 0.30, Z_SH - 0.12, co.z)
    cap = smooth01(SH_X * 0.35, SH_X * 1.05, abs(co.x)) * (1 - smooth01(SH_X * 1.15, SH_X * 1.6, abs(co.x)))
    top = max(0.0, n.z)  # less push straight up: the pads' crest is flat and low
    front = max(0.0, -n.y)  # the chest plate sits closer than the back plate (it bulged forward: the user, Dec 2)
    sleeve = smooth01(SH_X * 1.22, SH_X * 1.42, abs(co.x)) * (1 - smooth01(Z_SH - 0.10, Z_SH - 0.02, co.z))
    # Rounder tops (the user, Dec 3): the crest is no longer pressed flat, and the push swells toward the middle of each
    # shoulder (a dome from the collar to the cap edge) instead of a flat shelf.
    dome = math.sin(math.pi * min(1.0, max(0.0, (abs(co.x) - SH_X * 0.25) / (SH_X * 1.05))))
    pad = 0.095 * padz * (1 - 0.25 * top + 0.20 * top * dome) * (1 - 0.85 * front) + 0.060 * cap * padz  # Dec 3: bigger pads (2003-era look)
    return 0.010 + pad * (1 - 0.95 * sleeve)  # sleeves hug the arm (2016-look pass: tighter, was 0.012 / 0.8) (the armhole gap was too big: the user, Dec 2)
jersey = piece('Jersey', jersey_face, jersey_push, (0.07, 0.12, 0.32, 1), smooth=12, rough=0.48)

def box_torso(o):
    """Below the pads the jersey stops following the body (no belly, no hollows under the arms): every height gets a clean
    rounded-box section (superellipse) that narrows from the chest to the waist, like a jersey hanging off shoulder pads."""
    me = o.data
    gi = {g.name: g.index for g in o.vertex_groups}
    arm_ids = [gi[n] for n in gi if n.startswith(('upperarm', 'lowerarm', 'hand'))]
    def arm_w(v): return sum(g.weight for g in v.groups if g.group in arm_ids)
    torso = [v for v in me.vertices if arm_w(v) < 0.15]
    z_top, z_bot = Z_SH - 0.07, Z_HIP + 0.03
    def extent(z0, band=0.03):
        ring = [v.co for v in torso if abs(v.co.z - z0) < band]
        return (max(abs(p.x) for p in ring), min(p.y for p in ring), max(p.y for p in ring))
    W_t, F_t, B_t = extent(z_top)
    W_t = max(W_t, SH_X * 1.16)  # the cloth hangs from the pads' edge, not from the armpit
    W_b, F_b, B_b = extent(z_bot)
    # The waist tucks into the pants: no wider than the hips, and a little slimmer front to back than the body there.
    W_b = HIP_X - 0.014  # contact plan: a solid trunk, not a pinched waist
    yc_b = (F_b + B_b) / 2; F_b = yc_b + (F_b - yc_b) * 0.97; B_b = yc_b + (B_b - yc_b) * 0.97
    N = 2.8  # superellipse exponent (2016-look pass: rounder, was 3.2): 2 = ellipse, higher = boxier
    for v in torso:
        c = v.co
        if not (z_bot - 0.02 < c.z < z_top + 0.05): continue
        t = min(1.0, max(0.0, (c.z - z_bot) / (z_top - z_bot)))
        e = t ** 0.6  # stays broad down the chest, narrows near the waist
        W = W_b + (W_t - W_b) * e
        F = F_b + (F_t - F_b) * e; B = B_b + (B_t - B_b) * e
        yc = (F + B) / 2; D = (B - F) / 2
        dx, dy = c.x, c.y - yc
        r = math.hypot(dx, dy)
        if r < 1e-6: continue
        ux, uy = dx / r, dy / r
        rad = 1.0 / ((abs(ux) / W) ** N + (abs(uy) / D) ** N) ** (1.0 / N)
        k = smooth01(z_bot - 0.02, z_bot + 0.04, c.z) * (1 - smooth01(z_top - 0.02, z_top + 0.05, c.z))
        c.x += (ux * rad - dx) * k
        c.y += (yc + uy * rad - c.y) * k

def shape_jersey(o):
    """Pads under a jersey: the front and back hang as flat-ish plates from the pads (no chest muscles through the cloth),
    the shoulder caps stand out square past the deltoids, the sides drop straight to the hem."""
    me = o.data
    pts = [v.co for v in me.vertices]
    chest = [p for p in pts if Z_SH - 0.25 < p.z < Z_SH + 0.02 and abs(p.x) < SH_X * 0.6]
    front = min(p.y for p in chest); back = max(p.y for p in chest)
    # where the chest plate should sit: the front of the lower torso (the user's red line), a hair forward for the cloth
    low = [p for p in pts if Z_SH - 0.45 < p.z < Z_SH - 0.36 and abs(p.x) < SH_X * 0.4]
    front_ref = min(p.y for p in low) - 0.008 if low else front
    for v in me.vertices:
        c = v.co
        k = smooth01(Z_SH - 0.42, Z_SH - 0.20, c.z)              # how much of the plate look (none at the belly / hem)
        top = 1 - smooth01(Z_NECK - 0.08, Z_NECK, c.z)
        w = 1 - smooth01(SH_X * 0.85, SH_X * 1.6, abs(c.x))        # the chest and back panels, easing into the sides
        curve = 0.05 * (c.x / max(SH_X, 1e-3)) ** 2                # plates curve gently around the body
        if c.y < 0:  # front plate: flat, in line with the lower torso
            tgt = front_ref + curve
            c.y = c.y + (tgt - c.y) * k * w * top * (1.0 if c.y < tgt else 0.6)
        else:        # back plate
            tgt = back + 0.012 - curve
            c.y = c.y + (max(c.y, tgt) - c.y) * k * w * top + (tgt - c.y) * 0.6 * k * w * top * (c.y < tgt)
        # square shoulder caps: push out sideways over the deltoid at pad height
        cap = smooth01(SH_X * 0.75, SH_X * 1.1, abs(c.x)) * smooth01(Z_SH - 0.12, Z_SH - 0.02, c.z)
        c.x += (1 if c.x > 0 else -1) * 0.062 * cap  # contact plan: wide round caps that stand out from the chest
    me.update()
    # Plain (Laplacian) smoothing: the corrective kind keeps the body's detail, which is exactly the chest we want gone.
    sm = o.modifiers.new('Smooth2', 'SMOOTH'); sm.iterations = 14; sm.factor = 0.5
    bpy.context.view_layer.objects.active = o
    o.modifiers.move(len(o.modifiers) - 1, 0)
    bpy.ops.object.modifier_apply(modifier=sm.name)
    # The box section goes on after the heavy smoothing (Laplacian smoothing shrinks a tube), then a light blend.
    box_torso(o)
    me.update()
    sm = o.modifiers.new('Blend', 'SMOOTH'); sm.iterations = 3; sm.factor = 0.4
    o.modifiers.move(len(o.modifiers) - 1, 0)
    bpy.ops.object.modifier_apply(modifier=sm.name)
shape_jersey(jersey)
def pads_ride_chest(o):
    """A shoulder pad is a rigid shell on the chest: it must not swing with the arm (it ballooned when the arm was raised).
    The cloth over the pad moves its upper-arm weight to the clavicle (the game's collarbone bone, mostly chest); only the sleeve,
    past the cap and below it, follows the arm."""
    groups = {g.name: g for g in o.vertex_groups}
    for v in o.data.vertices:
        c = v.co
        k = smooth01(Z_SH - 0.09, Z_SH - 0.01, c.z) * (1 - 0.8 * smooth01(SH_X * 1.55, SH_X * 1.9, abs(c.x)))
        if k <= 0: continue
        side = 'l' if c.x > 0 else 'r'
        moved = 0.0
        for g in list(v.groups):
            name = o.vertex_groups[g.group].name
            if name.startswith('upperarm'):
                moved += g.weight * k; g.weight *= 1 - k
        if moved > 0:
            cl = groups.get('clavicle_' + side) or o.vertex_groups.new(name='clavicle_' + side)
            groups[cl.name] = cl
            cl.add([v.index], moved, 'ADD')
pads_ride_chest(jersey)
# One level of subdivision: rounder pads, and room for crisp trim lines (weights interpolate along).
sd = jersey.modifiers.new('Sub', 'SUBSURF'); sd.levels = 1; sd.render_levels = 1
bpy.context.view_layer.objects.active = jersey; jersey.modifiers.move(len(jersey.modifiers) - 1, 0)
bpy.ops.object.modifier_apply(modifier=sd.name)

# Pants: from the hips (a bit above, under the jersey hem) to just below the knee; thigh pad and knee pad bumps.
ARMS = ('upperarm', 'lowerarm', 'hand', 'thumb', 'index', 'middle', 'ring', 'pinky')
def pants_face(f):
    # a height band (the hands hang beside the hips in the A pose: leave the arms out)
    z = fz(f)
    return Z_KNEE - 0.08 <= z <= Z_HIP + 0.17 and fw(f, ARMS) < 0.2
def pants_push(v, co, n):
    side = 'l' if co.x > 0 else 'r'
    hip, knee = jpos('thigh_' + side), jpos('calf_' + side)
    t = (co - hip).dot(knee - hip) / (knee - hip).length_squared
    front = max(0.0, -n.y)  # facing forward (-Y)
    thigh_pad = 0.018 * front * smooth01(0.25, 0.4, t) * (1 - smooth01(0.7, 0.8, t))
    knee_pad = 0.007 * front * smooth01(0.88, 0.95, t) * (1 - smooth01(1.04, 1.1, t))
    waist = smooth01(Z_HIP + 0.02, Z_HIP + 0.12, co.z)  # the waistband sits over the tucked jersey
    full = 0.026 * smooth01(0.05, 0.3, t) * (1 - smooth01(0.55, 0.95, t))  # full thighs all round
    return 0.022 + full + thigh_pad + knee_pad + 0.004 * waist  # smoothing pulls a shell in: start it well clear of the skin
pants = piece('Pants', pants_face, pants_push, (0.70, 0.70, 0.69, 1), smooth=5, rough=0.42)  # satin sheen (2003-era pants shine)

# Socks: below the pants to the ankle.
def sock_push(v, co, n):
    side = 'l' if co.x > 0 else 'r'
    knee, ankle = jpos('calf_' + side), jpos('foot_' + side)
    t = (co - knee).dot(ankle - knee) / (ankle - knee).length_squared
    calf = 0.030 * max(0.0, 1 - abs(t - 0.34) / 0.3) ** 1.3 * smooth01(0.12, 0.26, t) * (0.55 + 0.45 * max(0.0, n.y))  # most at the back, clear of the pants
    return 0.006 + 0.006 * smooth01(Z_ANKLE + 0.06, Z_ANKLE + 0.16, co.z) + calf
socks = piece('Socks', lambda f: Z_ANKLE + 0.01 <= fz(f) <= Z_KNEE + 0.03 and fw(f, ARMS) < 0.2, sock_push, (0.07, 0.12, 0.32, 1), smooth=1, rough=0.8)  # tight at the ankle (into the cleat)
# Gloves: hands and fingers.
def along_forearm(co, side):
    a, e = jpos('lowerarm_' + side), jpos('hand_' + side)
    return (co - a).dot(e - a) / (e - a).length_squared
def glove_face(f):
    if fw(f, ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky')) > 0.5: return True
    # the cuff: the last bit of the forearm, under the wristband (the skin used to show between them)
    c = sum((body.data.vertices[v.index].co for v in f.verts), Vector()) / len(f.verts)
    return fw(f, ('lowerarm',)) > 0.5 and along_forearm(c, 'l' if c.x > 0 else 'r') > 0.86
KNUCKLES = [jpos(f'{f}_01_{s}') for f in ('index', 'middle', 'ring', 'pinky') for s in ('l', 'r')]
def glove_push(v, co, n):
    side = 'l' if co.x > 0 else 'r'
    out = n.x * (1 if co.x > 0 else -1)  # the back of the hand faces out in the A pose
    knuckle = max(0.0, 1 - min((co - k).length for k in KNUCKLES) / 0.022) * max(0.0, out)
    cuff = smooth01(0.80, 0.95, 1.0 - min(1.0, max(0.0, along_forearm(co, side) - 0.86) / 0.14)) if along_forearm(co, side) < 1.0 else 0
    return 0.0022 + 0.0028 * knuckle + 0.004 * cuff  # thinner (2016-look pass: fingers looked puffy)
gloves = piece('Gloves', glove_face, glove_push, (0.95, 0.95, 0.95, 1), smooth=0, rough=0.45)
if os.environ.get('G27_GLOVE_SUB', '0') == '1':  # 4x the triangles (26k) for a slightly cleaner color edge; off by default
    _gs = gloves.modifiers.new('Sub', 'SUBSURF'); _gs.levels = 1; _gs.render_levels = 1
    bpy.context.view_layer.objects.active = gloves; gloves.modifiers.move(len(gloves.modifiers) - 1, 0); bpy.ops.object.modifier_apply(modifier=_gs.name)
# Cleats: the feet below the ankle, thicker, with a flat sole.
def cleat_push(v, co, n): return 0.016 + 0.008 * max(0.0, -n.z)
cleats = piece('Cleats', lambda f: fz(f) < Z_ANKLE + 0.03 and fw(f, ('foot', 'ball')) > 0.4, cleat_push, (0.05, 0.05, 0.06, 1), smooth=0, rough=0.35)
def shape_cleats(o):
    """A shoe, not a sock over toes: melt the toes into one toe box (Laplacian smoothing), then a flat sole."""
    sm = o.modifiers.new('Melt', 'SMOOTH'); sm.iterations = 70; sm.factor = 0.9  # 25 left the toes showing (Dec 3)
    bpy.context.view_layer.objects.active = o; o.modifiers.move(len(o.modifiers) - 1, 0)
    bpy.ops.object.modifier_apply(modifier=sm.name)
    lo = min(v.co.z for v in o.data.vertices)
    for v in o.data.vertices:
        if v.co.z < lo + 0.012: v.co.z = lo  # flat sole
    o.data.update()
shape_cleats(cleats)

# Real cleats (Dec 3): smoothing the MakeHuman foot left five toe bumps showing through the shoe, so the shoe is now the
# game's own cleat (src/assets/cleat.json: the CC BY 4.0 "American Football Player" by Stuffed Dog Digital, shape only;
# see src/assets/CREDITS.md), fitted to each foot and riding the foot bone (rigid, like the helmet on the head). The
# foot-shaped piece above only marks the skin it covers (hidden below) and is removed.
def full_res_cleat():
    """One cleat at full detail from the source glTF (download it to art/sketchfab/american_football_player.zip first, see CREDITS.md; the game's cleat.json is the
    same shape simplified to ~2k triangles, which looked jagged up close): vertices in cleat space (x across, y up, z toe,
    glTF units) and triangles, the foot at x > -2 only (the other is its mirror), welded, then reduced to ~8k triangles."""
    import zipfile, tempfile, json, struct
    zp = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'art', 'sketchfab', 'american_football_player.zip')
    tmp = tempfile.mkdtemp()
    with zipfile.ZipFile(zp) as z: z.extract('scene.gltf', tmp); z.extract('scene.bin', tmp)
    g = json.load(open(os.path.join(tmp, 'scene.gltf'))); binb = open(os.path.join(tmp, 'scene.bin'), 'rb').read()
    def acc(i):
        a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]
        n = {'VEC3': 3, 'SCALAR': 1}[a['type']]; fmt = {5126: 'f', 5125: 'I', 5123: 'H'}[a['componentType']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        return struct.unpack_from('<%d%s' % (a['count'] * n, fmt), binb, off)
    prim = g['meshes'][0]['primitives'][0]
    P0 = acc(prim['attributes']['POSITION']); I0 = acc(prim['indices'])
    key = {}; P = []; I = []
    def vid(k):
        x, y, z = P0[k * 3], P0[k * 3 + 1], P0[k * 3 + 2]
        kk = (round(x * 200), round(y * 200), round(z * 200))
        if kk not in key: key[kk] = len(P); P.append((x, y, z))
        return key[kk]
    for t in range(0, len(I0), 3):
        a, b2, c = I0[t], I0[t + 1], I0[t + 2]
        if P0[a * 3] < -2 or P0[b2 * 3] < -2 or P0[c * 3] < -2: continue
        A_, B_, C_ = vid(a), vid(b2), vid(c)
        if A_ != B_ and B_ != C_ and A_ != C_: I.append((A_, B_, C_))
    # reduce in Blender (keeps the studs and the toe's curve)
    m = bpy.data.meshes.new('CleatSrc'); m.from_pydata(P, [], I); m.update()
    o = bpy.data.objects.new('CleatSrc', m); scene.collection.objects.link(o)
    if len(I) > 9000:
        dm = o.modifiers.new('Dec', 'DECIMATE'); dm.ratio = 8000 / len(I)
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=dm.name)
    bm3 = bmesh.new(); bm3.from_mesh(o.data); bmesh.ops.triangulate(bm3, faces=bm3.faces)
    Pv = [tuple(v.co) for v in bm3.verts]; bm3.verts.index_update()
    If = [i for f in bm3.faces for i in (f.verts[0].index, f.verts[1].index, f.verts[2].index)]
    bm3.free(); bpy.data.objects.remove(o, do_unlink=True)
    print(f'cleat: {len(I)} source triangles -> {len(If) // 3}')
    return Pv, If

def game_cleats():
    P, I = full_res_cleat()
    # cleat space (yards): x across (right foot = +x side out), y up (sole at -0.079), z toward the toe; origin = ankle
    zs = [p[2] for p in P]; length_yd = max(zs) - min(zs); sole_y = min(p[1] for p in P)
    floor = min(v.co.z for v in cleats.data.vertices)
    mat = bpy.data.materials.new('Cleat'); mat.use_nodes = True
    b = mat.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0.05, 0.05, 0.06, 1); b.inputs['Roughness'].default_value = 0.5
    # two-tone (ref16.*): a black upper on a light sole plate
    cnt = mat.node_tree; ctc = cnt.nodes.new('ShaderNodeTexCoord'); csz = cnt.nodes.new('ShaderNodeSeparateXYZ')
    cnt.links.new(ctc.outputs['Object'], csz.inputs['Vector'])
    cmr = cnt.nodes.new('ShaderNodeMapRange'); cmr.interpolation_type = 'SMOOTHSTEP'
    cmr.inputs['From Min'].default_value = floor + 0.016; cmr.inputs['From Max'].default_value = floor + 0.020
    cnt.links.new(csz.outputs['Z'], cmr.inputs['Value'])
    cmx = cnt.nodes.new('ShaderNodeMix'); cmx.data_type = 'RGBA'
    cmx.inputs['A'].default_value = (0.82, 0.82, 0.82, 1); cmx.inputs['B'].default_value = (0.03, 0.03, 0.035, 1)
    cnt.links.new(cmr.outputs['Result'], cmx.inputs['Factor']); cnt.links.new(cmx.outputs['Result'], b.inputs['Base Color'])
    out = []
    for side, sx in (('l', 1), ('r', -1)):
        A, Bl = jpos('foot_' + side), jpos('ball_' + side)
        fwd = Vector((Bl.x - A.x, Bl.y - A.y, 0)).normalized()
        up = Vector((0, 0, 1))
        out_dir = fwd.cross(up).normalized()                     # to one side; flipped to point away from the body
        if out_dir.x * sx < 0: out_dir = -out_dir
        # the foot this shoe covers: heel to toe along fwd, from the old foot-shaped piece on this side
        vs = [v.co for v in cleats.data.vertices if (v.co.x > 0) == (sx > 0)]
        along = [(c - A).dot(fwd) for c in vs]
        foot_len = max(along) - min(along)
        k = (foot_len + 0.025) / length_yd                         # a little longer than the foot (meters per yard unit)
        heel_at = min(along) - 0.012
        z0 = min(zs)
        verts = []
        for (x, y, z) in P:
            w = A + fwd * (heel_at + (z - z0) * k) + out_dir * (x * k) + up * 0
            w.z = floor + (y - sole_y) * k
            verts.append(w)
        faces = [(I[t], I[t + 1], I[t + 2]) if sx < 0 else (I[t], I[t + 2], I[t + 1]) for t in range(0, len(I), 3)]
        # Attach it to the leg (the user, Dec 3: "cleats don't look attached"): its opening sat ~4 cm out and ~5 cm forward
        # of the sock. Slide the shoe so the centre of its opening is right under the bottom of the sock.
        top_z = max(v.z for v in verts)
        top = [v for v in verts if v.z > top_z - 0.02]
        open_c = sum(top, Vector()) / len(top)
        sv = [v.co for v in socks.data.vertices if (v.co.x > 0) == (sx > 0)]
        sz = min(c.z for c in sv)
        ring = [c for c in sv if c.z < sz + 0.012]
        sock_c = sum(ring, Vector()) / len(ring)
        shift = Vector((sock_c.x - open_c.x, sock_c.y - open_c.y, 0))
        verts = [v + shift for v in verts]
        print(f'cleat {side}: moved {shift.length * 100:.1f} cm to sit under the sock')
        m = bpy.data.meshes.new('Cleat_' + side); m.from_pydata([tuple(v) for v in verts], [], faces); m.update()
        bm2 = bmesh.new(); bm2.from_mesh(m); bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
        # the decimated upper is lumpy (blotchy reflections on black): relax it, leaving the sole and studs as they are
        up_v = [v for v in bm2.verts if v.co.z > floor + 0.026]
        for _ in range(8): bmesh.ops.smooth_vert(bm2, verts=up_v, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm2.to_mesh(m); bm2.free()
        # smooth by angle (Dec 3): plain smooth shading over the decimated triangles came out crumpled and chrome-like
        for pl in m.polygons: pl.use_smooth = True
        try: m.set_sharp_from_angle(angle=math.radians(60))
        except Exception as e_: print('cleat sharp edges:', e_)
        m.materials.append(mat)
        o = bpy.data.objects.new('Cleat_' + side, m); scene.collection.objects.link(o)
        mw = o.matrix_world.copy(); o.parent = rig; o.parent_type = 'BONE'; o.parent_bone = 'foot_' + side; o.matrix_world = mw
        out.append(o)
    return out
try:
    new_cleats = game_cleats()
    bpy.data.objects.remove(cleats, do_unlink=True)
    cleats = None
except Exception as e:
    print('game cleats skipped:', e); new_cleats = []

# Tongue (Dec 3): the source cleat's lacing area is a deep recess that read as a slot in front of the sock. A grid over the
# instep, each point lifted to the highest cleat surface around it (the recess's rim), bridges it like a tongue / laces.
def tongue_for(cl, side):
    pts = [cl.matrix_world @ v.co for v in cl.data.vertices]
    A, Bl = jpos('foot_' + side), jpos('ball_' + side)
    fwd = Vector((Bl.x - A.x, Bl.y - A.y, 0)).normalized(); acr = Vector((-fwd.y, fwd.x, 0))
    sv = [v.co for v in socks.data.vertices if (v.co.x > 0) == (side == 'l')]
    sz = min(c.z for c in sv); ring = [c for c in sv if c.z < sz + 0.012]
    sc = sum(ring, Vector()) / len(ring)
    along = [(q - sc).dot(fwd) for q in pts]
    kd = kdtree.KDTree(len(pts))
    for i, q in enumerate(pts): kd.insert(Vector((q.x, q.y, 0)), i)
    kd.balance()
    NA, NC = 14, 7
    a0, a1 = 0.01, max(along) * 0.5             # from the sock's front edge to past the instep
    grid = []
    for i in range(NA):
        for j in range(NC):
            t = a0 + (a1 - a0) * i / (NA - 1); c = (j / (NC - 1) - 0.5) * 0.068
            p = sc + fwd * t + acr * c
            near = kd.find_range(Vector((p.x, p.y, 0)), 0.014)
            zs_ = sorted(pts[k].z for _, k, _ in near)
            z = zs_[int(len(zs_) * 0.85)] if zs_ else p.z   # the rim, not the heel collar's peak
            z = min(z, sz + 0.002)                            # never above the sock's bottom edge
            dome = 0.003 * (1 - (2 * j / (NC - 1) - 1) ** 2)
            grid.append(Vector((p.x, p.y, z + 0.001 + dome)))
    faces = [(i * NC + j, i * NC + j + 1, (i + 1) * NC + j + 1, (i + 1) * NC + j) for i in range(NA - 1) for j in range(NC - 1)]
    m = bpy.data.meshes.new('Tongue_' + side); m.from_pydata([tuple(g) for g in grid], [], faces); m.update()
    for pl in m.polygons: pl.use_smooth = True
    o = bpy.data.objects.new('Tongue_' + side, m); scene.collection.objects.link(o)
    bm_ = bmesh.new(); bm_.from_mesh(m)
    for _ in range(3): bmesh.ops.smooth_vert(bm_, verts=bm_.verts[:], factor=0.5, use_axis_z=True)
    bmesh.ops.recalc_face_normals(bm_, faces=bm_.faces)
    if sum(f.normal.z for f in bm_.faces) < 0: bmesh.ops.reverse_faces(bm_, faces=bm_.faces)
    bm_.to_mesh(m); bm_.free()
    sol = o.modifiers.new('T', 'SOLIDIFY'); sol.thickness = 0.004; sol.offset = -1
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=sol.name)
    m.materials.append(cl.data.materials[0])
    mw = o.matrix_world.copy(); o.parent = rig; o.parent_type = 'BONE'; o.parent_bone = 'foot_' + side; o.matrix_world = mw
    return o
def fill_recess(cl, side):
    """Raise the cleat's own lacing recess (its floor sat ~2 cm under the rim: a dark pocket) up to the rim around it."""
    me_ = cl.data; mw_ = cl.matrix_world; inv_ = mw_.inverted()
    W_ = [mw_ @ v.co for v in me_.vertices]
    A, Bl = jpos('foot_' + side), jpos('ball_' + side)
    fwd = Vector((Bl.x - A.x, Bl.y - A.y, 0)).normalized(); acr = Vector((-fwd.y, fwd.x, 0))
    sv = [v.co for v in socks.data.vertices if (v.co.x > 0) == (side == 'l')]
    sz = min(c.z for c in sv); sc = sum([c for c in sv if c.z < sz + 0.012], Vector()) / max(1, len([c for c in sv if c.z < sz + 0.012]))
    floor_ = min(w.z for w in W_)
    kd = kdtree.KDTree(len(W_))
    for i, w in enumerate(W_): kd.insert(Vector((w.x, w.y, 0)), i)
    kd.balance()
    L = max((w - sc).dot(fwd) for w in W_)
    moved = 0
    for i, w in enumerate(W_):
        t = (w - sc).dot(fwd); c = abs((w - sc).dot(acr))
        if not (-0.01 < t < L * 0.55 and c < 0.035 and w.z > floor_ + 0.03): continue
        zs_ = sorted(W_[k].z for _, k, _ in kd.find_range(Vector((w.x, w.y, 0)), 0.022))
        rim = min(zs_[int(len(zs_) * 0.9)], sz + 0.002)
        if w.z < rim - 0.004:
            W_[i] = Vector((w.x, w.y, rim - 0.002 - 0.002 * (c / 0.035) ** 2)); moved += 1
    for i, v in enumerate(me_.vertices): v.co = inv_ @ W_[i]
    me_.update()
    return moved
if os.environ.get('G27_FILL', '1') == '1':
    for cl in new_cleats:
        try: print('cleat recess filled:', cl.name, fill_recess(cl, 'l' if cl.name.endswith('_l') else 'r'))
        except Exception as e: print('fill skipped:', e)
if os.environ.get('G27_TONGUE', '0') == '1':
    for cl in new_cleats:
        try: tongue_for(cl, 'l' if cl.name.endswith('_l') else 'r')
        except Exception as e: print('tongue skipped:', e)

# Clean hems: cut each piece with a flat plane (the body's faces don't line up horizontally, so face-picked edges were ragged).
from mathutils.bvhtree import BVHTree
def cut(o, co, no):
    """Keep the side of the plane (co, no) that `no` points away from (clear the side it points to)."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
    bm.to_mesh(o.data); bm.free(); o.data.update()
WAIST = Z_HIP + 0.16
cut(pants, Vector((0, 0, WAIST)), Vector((0, 0, 1)))                # waistband: a straight line
cut(pants, Vector((0, 0, Z_KNEE - 0.06)), Vector((0, 0, -1)))       # pants bottom, just below the knee
cut(socks, Vector((0, 0, Z_KNEE - 0.01)), Vector((0, 0, 1)))        # sock top, under the pants
cut(jersey, Vector((0, 0, WAIST - 0.06)), Vector((0, 0, -1)))       # jersey hem, tucked inside the pants
# sleeve ends: a plane square to each upper arm (face-picked, the edge zigzagged and the stripes followed it: Dec 3)
SLEEVE_T = 0.40
SLEEVE_PLANE = {}
for _s in ('l', 'r'):
    _a, _e = jpos('upperarm_' + _s), jpos('lowerarm_' + _s)
    _d = (_e - _a).normalized(); _p = _a + (_e - _a) * SLEEVE_T
    SLEEVE_PLANE[_s] = (_p, _d)
    bmc = bmesh.new(); bmc.from_mesh(jersey.data)
    dl = bmc.verts.layers.deform.verify()
    up_i = jersey.vertex_groups['upperarm_' + _s].index
    tw = jersey.vertex_groups.get('upperarm_twist_' + _s)
    tw_i = tw.index if tw else -1
    def on_arm(f): return sum(v[dl].get(up_i, 0) + v[dl].get(tw_i, 0) for v in f.verts) / len(f.verts) > 0.55
    arm_geom = set()
    for f in bmc.faces:
        if on_arm(f): arm_geom.add(f); arm_geom.update(f.edges); arm_geom.update(f.verts)
    bmesh.ops.bisect_plane(bmc, geom=list(arm_geom), plane_co=_p, plane_no=_d)
    def near_axis(c):  # within the sleeve's radius of the arm's own axis (not the torso side under the armpit)
        r_ = (c - _a) - _d * (c - _a).dot(_d); return r_.length < 0.08
    gone = [f for f in bmc.faces if (f.calc_center_median().x > 0) == (_s == 'l') and on_arm(f)
            and (f.calc_center_median() - _p).dot(_d) > 0 and near_axis(f.calc_center_median())]
    print('sleeve', _s, 'faces cut off:', len(gone))
    bmesh.ops.delete(bmc, geom=gone, context='FACES')
    bmesh.ops.delete(bmc, geom=[v for v in bmc.verts if not v.link_faces], context='VERTS')
    bmc.to_mesh(jersey.data); bmc.free(); jersey.data.update()
# Tuck: inside the waistband the jersey stays just under the pants (no cloth poking through at the belt line).
bvh = BVHTree.FromObject(pants, bpy.context.evaluated_depsgraph_get())
for v in jersey.data.vertices:
    if v.co.z < WAIST + 0.015:
        hit = bvh.find_nearest(v.co)
        if hit[0] is None: continue
        p, n = hit[0], hit[1]
        if (v.co - p).dot(n) > -0.012: v.co = p - n * 0.014
jersey.data.update()

# Trim (the 2003-era look in ref04.*: striped sleeve ends, a collar band, a side stripe down the pants). Painted per pixel
# from a cylindrical UV map (u = angle around the body / the limb, v = height / distance along it), so stripes are exact lines
# on any mesh. The game reads the same UVs: the colors are uniform parameters, the stripe layout is the texture's mask.
import numpy as np
TEX = 512
def cyl_uv(o, axis_of):
    """UV per loop: u = angle around the local axis (0..1), v = position along it (meters, raw)."""
    me = o.data
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            a, d = axis_of(co)
            r = co - a
            r = r - d * r.dot(d)
            ang = math.atan2(r.x * (1 if co.x >= 0 else -1), -r.y)  # 0 = front, ±pi = back, mirrored per side
            uv.data[li].uv = ((ang / (2 * math.pi)) % 1.0, (co - a).dot(d))
        # a face across the wrap (u 0.99 next to 0.01) would smear the whole texture across it: thin stray lines (Dec 3)
        us = [uv.data[li].uv[0] for li in poly.loop_indices]
        if max(us) - min(us) > 0.5:
            for li in poly.loop_indices:
                if uv.data[li].uv[0] < 0.5: uv.data[li].uv = (uv.data[li].uv[0] + 1.0, uv.data[li].uv[1])
    return uv
def textured(o, name, paint, base_color):
    """paint(px) -> mask image (TEX x TEX, 1 = trim); material mixes base / trim colors by it."""
    img = bpy.data.images.new(name + 'Mask', TEX, TEX, alpha=False)
    m = paint()
    rgba = np.zeros((TEX, TEX, 4), np.float32); rgba[..., 0] = rgba[..., 1] = rgba[..., 2] = m; rgba[..., 3] = 1
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = os.path.join(OUT, name + '_mask.png'); img.file_format = 'PNG'; img.save()
    img.pack()  # inside the .blend / .glb too (the preview renders reload the saved file)
    mt = o.data.materials[0]
    nt = mt.node_tree
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = img; tx.interpolation = 'Linear'
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = base_color; mix.inputs['B'].default_value = TRIM_C
    nt.links.new(tx.outputs['Color'], mix.inputs['Factor'])
    nt.links.new(mix.outputs['Result'], nt.nodes['Principled BSDF'].inputs['Base Color'])
TRIM_C = (0.95, 0.95, 0.95, 1)
JERSEY_C = (0.07, 0.12, 0.32, 1)
# Jersey trim: a mask per vertex from 3D distances (exact lines, no UV seams): distance from the sleeve's cuff edge along
# the arm (two stripes) and from the collar edge (a band). Stored as vertex colors "Trim" (the game reads it as an attribute).
import bmesh as _bm
bmj = _bm.new(); bmj.from_mesh(jersey.data)
edge_v = {v.index for e in bmj.edges if e.is_boundary for v in e.verts}
bmj.free()
jv = jersey.data.vertices
def on_sleeve_v(co): return abs(co.x) > SH_X * 1.0 and co.z < Z_SH + 0.04
cuff_pts = [jv[i].co.copy() for i in edge_v if on_sleeve_v(jv[i].co) and abs(jv[i].co.x) > SH_X * 1.25]
top_z = max(v.co.z for v in jv)
collar_pts = [jv[i].co.copy() for i in edge_v if jv[i].co.z > Z_SH - 0.06 and abs(jv[i].co.x) < SH_X * 0.8]
kc = kdtree.KDTree(len(cuff_pts)); [kc.insert(p, i) for i, p in enumerate(cuff_pts)]; kc.balance()
kn = kdtree.KDTree(len(collar_pts)); [kn.insert(p, i) for i, p in enumerate(collar_pts)]; kn.balance()
def band(d, a, b, soft=0.004): return smooth01(a - soft, a + soft, d) * (1 - smooth01(b - soft, b + soft, d))
# Dec 3 (2016-look pass): the distances themselves are stored per vertex (smooth fields) and the bands are cut per pixel
# in the shader, so the stripe edges are crisp lines instead of the blotchy per-vertex steps on the coarse cap.
ca = jersey.data.color_attributes.new('TrimDist', 'FLOAT_COLOR', 'POINT')
for i, v in enumerate(jv):
    _pl = SLEEVE_PLANE['l' if v.co.x > 0 else 'r']
    dc = -(v.co - _pl[0]).dot(_pl[1])  # distance up the arm from the sleeve's (now straight) end
    dn = kn.find(v.co)[2] if collar_pts else 9.0
    ca.data[i].color = (dc, dn, 1.0 if on_sleeve_v(v.co) else 0.0, 1)
nt = jersey.data.materials[0].node_tree
at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'TrimDist'
sep = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(at.outputs['Color'], sep.inputs['Color'])
def _ramp(sock, lo, hi, up=True):
    m = nt.nodes.new('ShaderNodeMapRange'); m.interpolation_type = 'SMOOTHSTEP'; m.clamp = True
    m.inputs['From Min'].default_value = lo; m.inputs['From Max'].default_value = hi
    m.inputs['To Min'].default_value = 0.0 if up else 1.0; m.inputs['To Max'].default_value = 1.0 if up else 0.0
    nt.links.new(sock, m.inputs['Value']); return m.outputs['Result']
def _op(op, x, y):
    m = nt.nodes.new('ShaderNodeMath'); m.operation = op
    for k_, s_ in enumerate((x, y)):
        if isinstance(s_, float): m.inputs[k_].default_value = s_
        else: nt.links.new(s_, m.inputs[k_])
    return m.outputs['Value']
SOFT = 0.0012
def _band(sock, a_, b_): return _op('MULTIPLY', _ramp(sock, a_ - SOFT, a_ + SOFT), _ramp(sock, b_ - SOFT, b_ + SOFT, up=False))
cuff = _op('MULTIPLY', _op('MAXIMUM', _band(sep.outputs['Red'], 0.018, 0.035), _band(sep.outputs['Red'], 0.05, 0.067)),
           _ramp(sep.outputs['Blue'], 0.4, 0.6))
collar = _ramp(sep.outputs['Green'], 0.022 - SOFT, 0.022 + SOFT, up=False)
trim_f = _op('MAXIMUM', cuff, collar)
# Optional shoulder yoke (a uniform style, ref16.1: a second color over the shoulder caps, curving down to the armpit
# front and back). Off unless G27_YOKE=1: a uniform design choice, the league decides (uniforms.csv could carry it later).
YOKE = os.environ.get('G27_YOKE', '0') == '1'
if YOKE:
    # per pixel from the object-space position (per vertex, the edge was jagged on the coarse jersey mesh)
    ytc = nt.nodes.new('ShaderNodeTexCoord'); ysp = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(ytc.outputs['Object'], ysp.inputs['Vector'])
    ax_ = _op('ABSOLUTE', ysp.outputs['X'], 0.0)
    t_ = _ramp(ax_, SH_X * 0.55, SH_X * 1.15)
    edge_ = _op('SUBTRACT', Z_SH - 0.02, _op('MULTIPLY', t_, 0.17))
    yz = _ramp(_op('SUBTRACT', ysp.outputs['Z'], edge_), -0.002, 0.002)
    yx = _ramp(ax_, SH_X * 0.44, SH_X * 0.47)
    class _Y: pass
    yat = _Y(); yat.outputs = {'Fac': _op('MULTIPLY', yz, yx)}
    YOKE_C = (0.02, 0.03, 0.07, 1)
mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
mx.inputs['A'].default_value = JERSEY_C; mx.inputs['B'].default_value = TRIM_C
nt.links.new(trim_f, mx.inputs['Factor'])
if YOKE:
    ymx = nt.nodes.new('ShaderNodeMix'); ymx.data_type = 'RGBA'; ymx.inputs['A'].default_value = JERSEY_C; ymx.inputs['B'].default_value = YOKE_C
    nt.links.new(yat.outputs['Fac'], ymx.inputs['Factor']); nt.links.new(ymx.outputs['Result'], mx.inputs['A'])
nt.links.new(mx.outputs['Result'], nt.nodes['Principled BSDF'].inputs['Base Color'])
# Numbers (front, back, both shoulders; ref04.*): drawn with the game's jersey font (Oswald 700, OFL) into a 4-cell atlas
# and projected straight onto the jersey (planar UVs per region). In the game each player's number swaps the atlas cell.
NUMBER = '27'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
FONT = os.environ.get('G27_NUMBER_FONT') or os.path.join(OUT, 'oswald700.ttf')
if not os.path.exists(FONT):
    try:  # the game's own Oswald (OFL, @fontsource) -> a TTF Pillow can read (pip install fonttools brotli)
        from fontTools.ttLib import TTFont
        f = TTFont(os.path.join(ROOT, 'node_modules/@fontsource/oswald/files/oswald-latin-700-normal.woff2')); f.flavor = None; f.save(FONT)
    except Exception as e: print('number font:', e)
def number_image(text, w=256, h=256, outline=10):
    from PIL import Image, ImageDraw, ImageFont
    im = Image.new('L', (w, h), 0); dr = ImageDraw.Draw(im)
    try: font = ImageFont.truetype(FONT, int(h * 0.92))
    except OSError: font = ImageFont.load_default()
    bb = dr.textbbox((0, 0), text, font=font)
    x = (w - (bb[2] - bb[0])) / 2 - bb[0]; y = (h - (bb[3] - bb[1])) / 2 - bb[1]
    dr.text((x, y), text, fill=255, font=font, stroke_width=outline, stroke_fill=128)  # 255 = number, 128 = outline
    return np.asarray(im, np.float32) / 255.0
num = number_image(NUMBER)
nuv = jersey.data.uv_layers.new(name='NumberUV')
# upper-arm weight per jersey vertex: the sleeve numbers go on the sleeve only (they spilled onto the torso under the arm)
_ua = {jersey.vertex_groups[n].index for n in ('upperarm_l', 'upperarm_r', 'upperarm_twist_l', 'upperarm_twist_r') if n in jersey.vertex_groups}
ARMW = [sum(g.weight for g in v.groups if g.group in _ua) for v in jersey.data.vertices]
jme = jersey.data
# Regions: (center x, center z, half width, half height, facing y sign) in meters; u/v in 0..1 of the image.
FRONT_C = Vector((0, 0, Z_SH - 0.20)); BACK_C = Vector((0, 0, Z_SH - 0.205))
regions = [('front', FRONT_C, 0.125, 0.13, -1), ('back', BACK_C, 0.14, 0.145, 1)]
for poly in jme.polygons:
    for li in poly.loop_indices:
        co = jme.vertices[jme.loops[li].vertex_index].co
        uvv = (-1.0, -1.0)
        for name, c, hw, hh, sy in regions:
            # only faces that look the number's way (a projection smears where the cloth turns to the side)
            if poly.normal.y * sy > 0.55 and abs(co.x) < SH_X * 0.9:
                u = 0.5 + (co.x * (-sy)) / (2 * hw) * (1 if sy < 0 else 1)
                u = 0.5 + (co.x / (2 * hw)) * (1 if sy < 0 else -1)
                v = 0.5 + (co.z - c.z) / (2 * hh)
                uvv = (u, v)
        # TV numbers on the outside of each sleeve, above the stripes (projected sideways onto the sleeve)
        if abs(co.x) > SH_X * 1.18 and co.z < Z_SH - 0.03 and abs(poly.normal.x) > 0.6 and ARMW[jme.loops[li].vertex_index] > 0.5:
            sx = 1 if co.x > 0 else -1
            u = 0.5 + (co.y * sx) / 0.10
            v = 0.5 + (co.z - (Z_SH - 0.07)) / 0.075
            uvv = (u, v)
        elif abs(co.x) > SH_X * 0.9:
            uvv = (-1.0, -1.0)  # nothing on the pad caps
        nuv.data[li].uv = uvv
    # all-or-nothing per face: a face with some loops parked at (-1, -1) would interpolate across the whole image (streaks)
    if any(nuv.data[li].uv[0] < 0 for li in poly.loop_indices):
        for li in poly.loop_indices: nuv.data[li].uv = (-1.0, -1.0)
nimg = bpy.data.images.new('NumberAtlas', num.shape[1], num.shape[0], alpha=True)
px = np.zeros((num.shape[0], num.shape[1], 4), np.float32)
fill = (num > 0.75).astype(np.float32); edge = ((num > 0.35) & (num <= 0.75)).astype(np.float32)
px[..., 0] = px[..., 1] = px[..., 2] = fill  # white number
px[..., 3] = np.clip(fill + edge, 0, 1)      # outline shows as the trim's dark edge
nimg.pixels.foreach_set(np.flipud(px).ravel()); nimg.pack()
nt = jme.materials[0].node_tree
uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'NumberUV'
tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = nimg; tx.extension = 'CLIP'; tx.interpolation = 'Closest' if False else 'Linear'
nt.links.new(uvn.outputs['UV'], tx.inputs['Vector'])
bsdf = nt.nodes['Principled BSDF']
prev = bsdf.inputs['Base Color'].links[0].from_socket
mxn = nt.nodes.new('ShaderNodeMix'); mxn.data_type = 'RGBA'
nt.links.new(prev, mxn.inputs['A'])
# number color = the trim color; outline = a darker shade of the jersey
num_col = nt.nodes.new('ShaderNodeMix'); num_col.data_type = 'RGBA'
num_col.inputs['A'].default_value = (0.02, 0.03, 0.08, 1); num_col.inputs['B'].default_value = TRIM_C
nt.links.new(tx.outputs['Color'], num_col.inputs['Factor'])
nt.links.new(num_col.outputs['Result'], mxn.inputs['B'])
nt.links.new(tx.outputs['Alpha'], mxn.inputs['Factor'])
nt.links.new(mxn.outputs['Result'], bsdf.inputs['Base Color'])
# Name bar on the back (ref16.9): a made-up name in the same font, straight across above the number.
PLAYER_NAME = os.environ.get('G27_NAME', 'CARTER')
def name_image(text, w=512, h=96):
    from PIL import Image, ImageDraw, ImageFont
    im = Image.new('L', (w, h), 0); dr = ImageDraw.Draw(im)
    try: font = ImageFont.truetype(FONT, int(h * 0.86))
    except OSError: font = ImageFont.load_default()
    spaced = ' '.join(text)  # letter-spaced like a sewn name plate
    bb = dr.textbbox((0, 0), spaced, font=font)
    x = (w - (bb[2] - bb[0])) / 2 - bb[0]; y = (h - (bb[3] - bb[1])) / 2 - bb[1]
    dr.text((x, y), spaced, fill=255, font=font)
    return np.asarray(im, np.float32) / 255.0
nm = name_image(PLAYER_NAME)
NAME_C, NAME_HW, NAME_HH = Vector((0, 0, Z_SH - 0.036)), 0.16, 0.03
nmuv = jme.uv_layers.new(name='NameUV')
for poly in jme.polygons:
    ok = poly.normal.y > 0.55
    for li in poly.loop_indices:
        co = jme.vertices[jme.loops[li].vertex_index].co
        nmuv.data[li].uv = (0.5 - co.x / (2 * NAME_HW), 0.5 + (co.z - NAME_C.z) / (2 * NAME_HH)) if ok else (-1.0, -1.0)
    if not ok or any(not (-0.2 < nmuv.data[li].uv[0] < 1.2 and -0.2 < nmuv.data[li].uv[1] < 1.2) for li in poly.loop_indices):
        for li in poly.loop_indices: nmuv.data[li].uv = (-1.0, -1.0)
nmi = bpy.data.images.new('NameBar', nm.shape[1], nm.shape[0], alpha=True)
pxn = np.zeros((nm.shape[0], nm.shape[1], 4), np.float32); pxn[..., 0] = pxn[..., 1] = pxn[..., 2] = 1; pxn[..., 3] = nm
nmi.pixels.foreach_set(np.flipud(pxn).ravel()); nmi.pack()
uvm = nt.nodes.new('ShaderNodeUVMap'); uvm.uv_map = 'NameUV'
txm = nt.nodes.new('ShaderNodeTexImage'); txm.image = nmi; txm.extension = 'CLIP'
nt.links.new(uvm.outputs['UV'], txm.inputs['Vector'])
mxm = nt.nodes.new('ShaderNodeMix'); mxm.data_type = 'RGBA'; mxm.inputs['B'].default_value = TRIM_C
nt.links.new(mxn.outputs['Result'], mxm.inputs['A']); nt.links.new(txm.outputs['Alpha'], mxm.inputs['Factor'])
nt.links.new(mxm.outputs['Result'], bsdf.inputs['Base Color'])
tw = nt.nodes.new('ShaderNodeMath'); tw.operation = 'MAXIMUM'
nt.links.new(tx.outputs['Alpha'], tw.inputs[0]); nt.links.new(txm.outputs['Alpha'], tw.inputs[1])
# printing only on the outside of the cloth (the back name showed mirrored on the inside, through the collar)
geo_ = nt.nodes.new('ShaderNodeNewGeometry')
for mixn, alpha in ((mxn, tx.outputs['Alpha']), (mxm, txm.outputs['Alpha'])):
    fr_ = nt.nodes.new('ShaderNodeMath'); fr_.operation = 'SUBTRACT'; fr_.inputs[0].default_value = 1.0
    nt.links.new(geo_.outputs['Backfacing'], fr_.inputs[1])
    am_ = nt.nodes.new('ShaderNodeMath'); am_.operation = 'MULTIPLY'
    nt.links.new(alpha, am_.inputs[0]); nt.links.new(fr_.outputs['Value'], am_.inputs[1])
    nt.links.new(am_.outputs['Value'], mixn.inputs['Factor'])
TWILL_ALPHA = tw.outputs['Value']  # numbers + name: no mesh holes there

# Pants: axis down each thigh, u = 0 at the front, the stripe at the outside (u = 0.25).
def pants_axis(co):
    s = 'l' if co.x > 0 else 'r'
    a, e = jpos('thigh_' + s), jpos('calf_' + s)
    return a, (e - a).normalized()
puv = cyl_uv(pants, pants_axis)
pme = pants.data
for p_ in pme.polygons:
    for li in p_.loop_indices:
        u, v = puv.data[li].uv
        puv.data[li].uv = (u, 0.5 + 0.45 * v / 0.6)
def pants_mask():
    m = np.zeros((TEX, TEX), np.float32)
    c = int(0.25 * TEX); w = int(0.022 * TEX)
    m[:, c - w:c + w] = 1
    return m
TRIM_SAVE = TRIM_C; TRIM_C = JERSEY_C
textured(pants, 'Pants', pants_mask, (0.70, 0.70, 0.69, 1))
TRIM_C = TRIM_SAVE

# Wristbands: a band of the forearm just above the glove.
wb = piece('Wristbands', lambda f: (lambda c, s: 0.70 < (c - jpos('lowerarm_' + s)).dot(jpos('hand_' + s) - jpos('lowerarm_' + s)) / (jpos('hand_' + s) - jpos('lowerarm_' + s)).length_squared < 0.97)(
    sum((body.data.vertices[v.index].co for v in f.verts), Vector()) / len(f.verts), 'l' if f.calc_center_median().x > 0 else 'r') and fw(f, ('lowerarm',)) > 0.5,
    lambda v, co, n: 0.009, (0.96, 0.96, 0.96, 1), smooth=0, rough=0.8)  # over the glove's cuff
# a straight top edge on each band (face-picked, it was ragged: Dec 3), cut across the forearm
for _s in ('l', 'r'):
    _a, _h = jpos('lowerarm_' + _s), jpos('hand_' + _s); _d = (_h - _a).normalized(); _L = (_h - _a).length
    _side = 1 if _s == 'l' else -1
    bmw = bmesh.new(); bmw.from_mesh(wb.data)
    geom = [g for g in bmw.verts[:] + bmw.edges[:] + bmw.faces[:]]
    # only this arm's band: bisect the whole mesh, then drop the far side of this arm's band (x sign keeps them apart)
    res = bmesh.ops.bisect_plane(bmw, geom=geom, plane_co=_a + _d * _L * 0.74, plane_no=_d)
    gone = [f for f in bmw.faces if (f.calc_center_median().x > 0) == (_s == 'l') and (f.calc_center_median() - (_a + _d * _L * 0.74)).dot(_d) < 0]
    bmesh.ops.delete(bmw, geom=gone, context='FACES')
    bmw.to_mesh(wb.data); bmw.free(); wb.data.update()

# Helmet: the CC0 BlendSwap helmet (shell, facemask, strap / padding / fixings), fitted to this head and riding the head bone.
# The download is not in the repo (its pictures carry real logos): fetch it (CREDITS.md) to rebuild.
HELMET_BLEND = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'art', 'blendswap', 'American Football Helmet.zip')
def add_helmet():
    import zipfile, tempfile
    tmp = tempfile.mkdtemp()
    with zipfile.ZipFile(HELMET_BLEND) as z:
        name = [n for n in z.namelist() if n.endswith('.blend')][0]; z.extract(name, tmp)
    path = os.path.join(tmp, name)
    want = ['Helmet', 'Helmet Grill', 'Helmet Strap', 'Helmet Padding', 'Helmet Fixings']
    with bpy.data.libraries.load(path) as (src, dst): dst.objects = [n for n in src.objects if n in want]
    parts = [o for o in dst.objects if o]
    for o in parts: scene.collection.objects.link(o)
    # Bake every part's modifiers (mirror / subsurf refer to the original placement) into plain meshes first.
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    for o in parts:
        o.data = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.clear()
    # Fit: the head's skin (vertices mostly on the head bone) sets the size and center; the shell is ~1.32x the skull's width.
    hv = [body.data.vertices[i].co for i in range(len(body.data.vertices)) if wsum(i, ('head',)) > 0.6]
    lo = Vector([min(v[k] for v in hv) for k in range(3)]); hi = Vector([max(v[k] for v in hv) for k in range(3)])
    shell = next(o for o in parts if o.name == 'Helmet')
    bb = [shell.matrix_world @ Vector(c) for c in shell.bound_box]
    slo = Vector([min(v[k] for v in bb) for k in range(3)]); shi = Vector([max(v[k] for v in bb) for k in range(3)])
    k = (hi.x - lo.x) * 1.32 / (shi.x - slo.x)
    head_top = hi.z
    for o in parts:
        o.matrix_world = Matrix.Translation(Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2 + 0.012, head_top + 0.035))) @ Matrix.Scale(k, 4) @ Matrix.Translation(-Vector(((slo.x + shi.x) / 2, (slo.y + shi.y) / 2, shi.z))) @ o.matrix_world
        mw = o.matrix_world.copy(); o.parent = rig; o.parent_type = 'BONE'; o.parent_bone = 'head'; o.matrix_world = mw
    mt = bpy.data.materials.new('HelmetShell'); mt.use_nodes = True
    b = mt.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (0.07, 0.12, 0.32, 1); b.inputs['Roughness'].default_value = 0.18
    b.inputs['Coat Weight'].default_value = 1.0
    shell.data.materials.clear(); shell.data.materials.append(mt)
    # The helmet stays exactly as it is (the user, Dec 3: "the helmet is good, stop touching it").
    return parts
try:
    helmet = add_helmet()
except Exception as e:
    print('helmet skipped:', e); helmet = []

# Neck (the user's list, Dec 3): a thin skin neck stood in a wide collar with a dark gap around it. An undershirt neck
# (dark, like a compression shirt) now fills it: from the collar up to just under the helmet, a bit thicker than the neck,
# flaring out at the base to meet the collar (pulling the collar in instead made the trim jagged).
UNDER_C = (0.02, 0.03, 0.07, 1)
NECK_TOP = Z_NECK + 0.075
def neck_face(f):
    z = fz(f)
    return Z_NECK - 0.05 <= z <= NECK_TOP and fw(f, ('neck', 'spine_03', 'clavicle')) > 0.45 and fw(f, ('head',)) < 0.6
def neck_push(v, co, n):
    return 0.012 + 0.024 * (1 - smooth01(Z_NECK - 0.02, NECK_TOP - 0.015, co.z))  # flares out to meet the collar (no gap; wider since the Dec 3 face)
neckwear = piece('Undershirt', neck_face, neck_push, UNDER_C, smooth=4, rough=0.75)
cut(neckwear, Vector((0, 0, NECK_TOP)), Vector((0, 0, 1)))

# Glove straps (the user's list: glove details): a band around the hand just past the wristband, in the jersey color, cut
# with two planes across the forearm so its edges are straight (painting colors onto the coarse hand faces left ragged
# patches; a painted glove texture, with a grip palm, comes with the stage 3 textures).
def strap_for(side):
    a, e = jpos('lowerarm_' + side), jpos('hand_' + side)
    d = (e - a).normalized()
    def keep(f):
        c = sum((body.data.vertices[v.index].co for v in f.verts), Vector()) / len(f.verts)
        return (c.x > 0) == (side == 'l') and fw(f, ('hand', 'lowerarm', 'thumb')) > 0.5 and 0.96 < along_forearm(c, side) < 1.2
    o = piece('GloveStrap_' + side, keep, lambda v, co, n: 0.0065, JERSEY_C, smooth=0, rough=0.55)
    L = (e - a).length
    cut(o, a + d * L * 1.0, -d)   # the wristband side
    cut(o, a + d * L * 1.12, d)   # toward the knuckles
    return o
glove_straps = [strap_for('l'), strap_for('r')]

# Folds (the user's list): soft horizontal creases behind each knee and where the pants gather at the hips, and the socks
# bunch above the ankle. Real geometry (the game has no cloth sim): one subdivision for room, then a displacement along
# the normals by height, with a little variation around the leg so no two creases line up.
def fold_pass(o, fn):
    sd = o.modifiers.new('FoldSub', 'SUBSURF'); sd.levels = 1; sd.render_levels = 1
    bpy.context.view_layer.objects.active = o; o.modifiers.move(len(o.modifiers) - 1, 0)
    bpy.ops.object.modifier_apply(modifier=sd.name)
    me_ = o.data; me_.update()
    for v in me_.vertices:
        d = fn(v.co, v.normal)
        if d: v.co = v.co + v.normal * d
    me_.update()
def pants_folds(co, n):
    side = 1 if co.x > 0 else -1
    ang = math.atan2(co.y, (co.x - side * abs(jpos('thigh_l').x)))
    back = max(0.0, n.y)                     # the back of the leg faces +Y
    kz = co.z - (Z_KNEE + 0.03)
    knee = back * math.exp(-(kz / 0.07) ** 2) * math.sin(kz / 0.018 * math.pi + 0.8 * math.sin(ang * 2.0))
    hz = co.z - (Z_HIP - 0.02)
    hip = max(0.0, -n.y) * math.exp(-(hz / 0.05) ** 2) * math.sin(hz / 0.016 * math.pi + ang * 1.5) * 0.5
    # the front: diagonal creases from the crotch toward the hips, and soft vertical folds down the thigh (ref04.2 / .3)
    front = max(0.0, -n.y)
    lx = abs(co.x) - abs(jpos('thigh_l').x)
    crotch = front * math.exp(-((co.z - (Z_HIP - 0.06)) / 0.07) ** 2) * math.sin((co.z * 1.0 + abs(co.x) * 1.4) / 0.045 * math.pi)  # few, broad
    thigh = front * smooth01(Z_KNEE + 0.10, Z_KNEE + 0.25, co.z) * (1 - smooth01(Z_HIP - 0.12, Z_HIP - 0.02, co.z)) * math.sin(lx / 0.03 * math.pi + co.z * 6.0)
    # satin wrinkles (ref16.13): long shallow diagonal creases across the upper leg, all the way around, varied per leg
    up_leg = smooth01(Z_KNEE + 0.04, Z_KNEE + 0.14, co.z) * (1 - smooth01(Z_HIP - 0.10, Z_HIP - 0.02, co.z))
    diag = up_leg * math.sin((co.z + side * 0.55 * co.y + 0.35 * lx) / 0.05 * math.pi + 1.7 * math.sin(ang * 1.3 + side))
    diag *= 0.55 + 0.45 * math.sin(ang * 2.0 + co.z * 9.0)
    return 0.009 * knee + 0.0025 * hip + 0.0018 * crotch + 0.003 * thigh + 0.0035 * diag  # big enough to read at game distance
def sock_folds(co, n):
    side = 1 if co.x > 0 else -1
    ang = math.atan2(co.y, co.x - side * abs(jpos('calf_l').x))
    az = co.z - (Z_ANKLE + 0.06)
    w = math.exp(-(az / 0.045) ** 2)
    return 0.0055 * w * (0.6 + 0.4 * math.sin(ang * 3.0)) * math.sin(az / 0.016 * math.pi + 0.9 * math.sin(ang * 2.0))
# relax the crotch / seat first (the body's topology there left lumps that read as noise, not folds: Dec 3)
_bmp = bmesh.new(); _bmp.from_mesh(pants.data)
_cv = [v for v in _bmp.verts if Z_HIP - 0.17 < v.co.z < Z_HIP + 0.03 and abs(v.co.x) < 0.11]
for _ in range(10): bmesh.ops.smooth_vert(_bmp, verts=_cv, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
# padded pants hide the muscles (the quads / inner thigh showed through, 2016-look pass): smooth the whole leg, keeping the
# hems and the waistband where they are, then push back out what the smoothing shrank
_lv = [v for v in _bmp.verts if Z_KNEE - 0.04 < v.co.z < WAIST - 0.04 and not v.is_boundary]
_before = {v: v.co.copy() for v in _lv}
for _ in range(12): bmesh.ops.smooth_vert(_bmp, verts=_lv, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
_bmp.normal_update()
_sh = [(v.co - _before[v]).length for v in _lv]
_avg = sum(_sh) / max(1, len(_sh))
for v in _lv: v.co += v.normal * _avg * 0.8
print(f'pants smoothed: {len(_lv)} verts, mean shrink {_avg * 1000:.1f} mm')
_bmp.to_mesh(pants.data); _bmp.free(); pants.data.update()
fold_pass(pants, pants_folds)
fold_pass(socks, sock_folds)
# Jersey wrinkles (ref04.2 / .3: the cloth gathers at the belly where it tucks in, and pulls under the arms). The jersey
# is already subdivided once: a displacement only, no more subdivision.
def jersey_folds(co, n):
    side = max(0.0, abs(n.x))
    belly = smooth01(WAIST - 0.02, WAIST + 0.03, co.z) * (1 - smooth01(WAIST + 0.12, WAIST + 0.20, co.z))
    gather = belly * math.sin((co.z - WAIST) / 0.028 * math.pi + math.sin(co.x * 18.0) * 0.9) * (0.5 + 0.5 * (1 - side))
    arm = smooth01(SH_X * 0.6, SH_X * 0.95, abs(co.x)) * smooth01(Z_SH - 0.32, Z_SH - 0.22, co.z) * (1 - smooth01(Z_SH - 0.14, Z_SH - 0.06, co.z))
    pull = arm * side * math.sin((co.z * 1.0 - co.y * 1.3) / 0.03 * math.pi)
    # tension creases (ref16.13 / .5): the cloth pulls diagonally from the pad edges down across the chest and back
    # sides toward the waist, a few long shallow ridges, strongest at the side seams
    sideband = smooth01(SH_X * 0.45, SH_X * 0.8, abs(co.x)) * (1 - smooth01(SH_X * 1.05, SH_X * 1.2, abs(co.x)))
    zb = smooth01(WAIST + 0.06, WAIST + 0.16, co.z) * (1 - smooth01(Z_SH - 0.22, Z_SH - 0.12, co.z))
    fb = max(abs(n.y), 0.35)
    tension = sideband * zb * fb * math.sin((co.z + 0.9 * abs(co.x)) / 0.045 * math.pi + 0.6 * math.sin(co.x * 23.0))
    # soft vertical drape below the chest plate, front and back (the cloth hangs off the pads)
    drape = smooth01(WAIST + 0.08, WAIST + 0.2, co.z) * (1 - smooth01(Z_SH - 0.3, Z_SH - 0.2, co.z)) * (1 - sideband) * abs(n.y)
    hang = drape * math.sin(co.x / 0.055 * math.pi + 0.7)
    return 0.0045 * gather + 0.004 * pull + 0.0065 * tension + 0.004 * hang
jme_ = jersey.data
for v in jme_.vertices:
    d = jersey_folds(v.co, v.normal)
    if d: v.co = v.co + v.normal * d
jme_.update()
# Subdividing the pants pulled their surface in a little, and the nearest-point tuck can't see through thin spots (the
# jersey poked out at the front centre, Dec 3). Tuck again, from the inside: a ray from the middle of the body out through
# each low jersey point; wherever it meets the pants first, the jersey stays 1.2 cm inside that.
def radial_tuck(top):
    b = BVHTree.FromObject(pants, bpy.context.evaluated_depsgraph_get())
    pv = [v.co for v in pants.data.vertices]
    moved = 0
    for v in jersey.data.vertices:
        c = v.co
        if c.z >= top: continue
        ring = [q.y for q in pv if abs(q.z - c.z) < 0.02]
        yc = (min(ring) + max(ring)) / 2 if ring else 0.0
        o = Vector((0.0, yc, c.z)); d = Vector((c.x, c.y - yc, 0.0))
        r = d.length
        if r < 1e-4: continue
        d /= r
        hit = b.ray_cast(o, d)
        if hit[0] is None: continue
        lim = (hit[0] - o).length - 0.012
        if r > lim: v.co = o + d * lim; moved += 1
    jersey.data.update()
    return moved
def outside_count():
    b = BVHTree.FromObject(pants, bpy.context.evaluated_depsgraph_get())
    n_out = 0
    for v in jersey.data.vertices:
        if v.co.z < WAIST:
            h = b.find_nearest(v.co)
            if h[0] is not None and (v.co - h[0]).dot(h[1]) > -0.002: n_out += 1
    return n_out
print('jersey tuck:', radial_tuck(WAIST + 0.01), 'moved; outside the pants now:', outside_count())
# Blousing (ref16.5): just above the belt the jersey puffs out over the pants' top edge, so the open waistband never
# shows. Each low jersey point is pushed out to the pants' rim radius (a ray from the body's middle at the rim height).
def blouse():
    b = BVHTree.FromObject(pants, bpy.context.evaluated_depsgraph_get())
    pv = [v.co for v in pants.data.vertices if abs(v.co.z - WAIST) < 0.02]
    yc = (min(q.y for q in pv) + max(q.y for q in pv)) / 2
    moved = 0
    for v in jersey.data.vertices:
        c = v.co
        w = smooth01(WAIST - 0.006, WAIST + 0.004, c.z) * (1 - smooth01(WAIST + 0.02, WAIST + 0.07, c.z))
        if w <= 0: continue
        d = Vector((c.x, c.y - yc, 0.0)); r = d.length
        if r < 1e-4: continue
        d /= r
        hit = b.ray_cast(Vector((0.0, yc, WAIST - 0.006)), d)
        if hit[0] is None: continue
        want = (hit[0] - Vector((0.0, yc, WAIST - 0.006))).length + 0.006
        if want > r:
            k = (want - r) * w
            c.x += d.x * k; c.y += d.y * k; moved += 1
    jersey.data.update()
    return moved
print('jersey blouse:', blouse())
# The tucked bottom of the jersey moves with the hips, not the chest (bent forward, the hem slid behind the belt): blend
# its weights toward the pelvis, all the way at the waistband, none 9 cm up.
def to_pelvis(o, lo, hi, up=False):
    """Blend o's weights toward the pelvis: all of it below lo, none above hi (up: none below lo, all above hi)."""
    pel = {g.name: g for g in o.vertex_groups}['pelvis']
    n = 0
    for v in o.data.vertices:
        k = smooth01(lo, hi, v.co.z) if up else 1 - smooth01(lo, hi, v.co.z)
        if k <= 0: continue
        tot = 0.0
        for g in list(v.groups):
            if g.group != pel.index:
                w = g.weight * (1 - k); o.vertex_groups[g.group].add([v.index], w, 'REPLACE'); tot += w
        pel.add([v.index], max(0.0, 1 - tot), 'REPLACE'); n += 1
    return n
# the pants' waistband too (it followed the chest a little), so the belt, the pants and the tucked hem stay together
print('waist on the pelvis: jersey', to_pelvis(jersey, WAIST, WAIST + 0.09), 'pants', to_pelvis(pants, WAIST - 0.10, WAIST - 0.03, up=True))

# Eyes and a face (Dec 3, toward ref04.*: faces read through the facemask). MakeHuman's own eyeball meshes (CC0, the
# helper-l/r-eye groups of base.obj) with a white, an iris and a pupil looking straight ahead, riding the head bone; on the
# skin a "FacePaint" color multiplies in darker brows, shaded eye sockets and lips (no skin texture exists for this mesh:
# MakeHuman's skin images aren't in the repository we use). The skin gets a soft subsurface look and fine pores (render only).
EYE_C = {}
eye_objs = []
for side, fl in EYE_FACES.items():
    used_e = sorted({i for f in fl for i in f})
    rm = {v: k for k, v in enumerate(used_e)}
    pts = [conv(ATH[i]) for i in used_e]
    c = sum(pts, Vector()) / len(pts); EYE_C[side] = c
    m = bpy.data.meshes.new('Eye_' + side); m.from_pydata(pts, [], [[rm[i] for i in f] for f in fl]); m.update()
    for pl in m.polygons: pl.use_smooth = True
    col = m.color_attributes.new('EyeColor', 'FLOAT_COLOR', 'POINT')
    for k, pnt in enumerate(pts):
        d = (pnt - c).normalized()
        a = d.dot(Vector((0, -1, 0)))
        rgb = (0.03, 0.02, 0.02) if a > 0.955 else (0.20, 0.11, 0.05) if a > 0.86 else (0.86, 0.84, 0.80)
        col.data[k].color = (*rgb, 1)
    mt = bpy.data.materials.new('Eye'); mt.use_nodes = True
    nt_ = mt.node_tree; bs_ = nt_.nodes['Principled BSDF']; bs_.inputs['Roughness'].default_value = 0.08
    at_ = nt_.nodes.new('ShaderNodeAttribute'); at_.attribute_name = 'EyeColor'
    nt_.links.new(at_.outputs['Color'], bs_.inputs['Base Color'])
    m.materials.append(mt)
    o = bpy.data.objects.new('Eye_' + side, m); scene.collection.objects.link(o)
    mw = o.matrix_world.copy(); o.parent = rig; o.parent_type = 'BONE'; o.parent_bone = 'head'; o.matrix_world = mw
    eye_objs.append(o)
if EYE_C:
    E = (EYE_C['l'] + EYE_C['r']) / 2
    eye_r = max((p_ - EYE_C['l']).length for p_ in [conv(ATH[i]) for f in EYE_FACES['l'] for i in f])
    bv = body.data.vertices
    fp = body.data.color_attributes.new('FacePaint', 'FLOAT_COLOR', 'POINT')
    front_y = {}
    for i, v in enumerate(bv):
        co = v.co
        r, g, b = 1.0, 1.0, 1.0
        if wsum(i, ('head',)) > 0.5 and co.y < E.y + 0.03:
            for ec in EYE_C.values():
                out = 1 if ec.x > 0 else -1
                dx = (co.x - ec.x) * out
                # brows: a band above each eye, thicker toward the middle, fading at the temples
                # two brows with a gap over the nose (dx: + = toward the temple), arched a little, thinning toward the ends
                bx = (dx - 0.004) / 0.020
                arch = 0.0035 * (1 - bx * bx)
                bz = (co.z - (ec.z + eye_r * 1.12 + arch)) / (0.0062 * (1 - 0.35 * max(0.0, bx)))
                brow = math.exp(-bz * bz) * max(0.0, 1 - abs(bx) ** 3) * smooth01(0.1, 0.45, -v.normal.y) * (1 if co.y < ec.y - 0.005 else 0)
                # sockets: the skin right around the eye, a little darker (lids, lashes)
                sock = math.exp(-(((co - ec).length - eye_r * 1.05) / 0.006) ** 2)
                k = max(0.0, 1 - 0.80 * min(1.0, 1.5 * brow)) * (1 - 0.35 * sock)
                r *= k; g *= k; b *= k
            # lips: a soft band across the mouth, a touch redder and darker
            mz = E.z - 0.074
            lip = math.exp(-((co.z - mz) / 0.0075) ** 2) * max(0.0, 1 - (co.x / 0.026) ** 2) * (1 if co.y < E.y - 0.02 else 0)
            r *= 1 - 0.18 * lip; g *= 1 - 0.38 * lip; b *= 1 - 0.32 * lip
        fp.data[i].color = (r, g, b, 1)
    snt = mat.node_tree; sb = snt.nodes['Principled BSDF']
    fa = snt.nodes.new('ShaderNodeAttribute'); fa.attribute_name = 'FacePaint'
    mx_ = snt.nodes.new('ShaderNodeMix'); mx_.data_type = 'RGBA'; mx_.blend_type = 'MULTIPLY'; mx_.inputs['Factor'].default_value = 1.0
    mx_.inputs['A'].default_value = sb.inputs['Base Color'].default_value[:]
    snt.links.new(fa.outputs['Color'], mx_.inputs['B']); snt.links.new(mx_.outputs['Result'], sb.inputs['Base Color'])
    sb.inputs['Subsurface Weight'].default_value = 0.15
    sb.inputs['Subsurface Radius'].default_value = (1.0, 0.4, 0.25)
    sb.inputs['Subsurface Scale'].default_value = 0.012
    sb.inputs['Roughness'].default_value = 0.40  # a little sweat sheen (ref16.13)
    tc = snt.nodes.new('ShaderNodeTexCoord'); nz = snt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 900; nz.inputs['Detail'].default_value = 2
    bp = snt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.06
    snt.links.new(tc.outputs['Object'], nz.inputs['Vector']); snt.links.new(nz.outputs['Fac'], bp.inputs['Height']); snt.links.new(bp.outputs['Normal'], sb.inputs['Normal'])
    # Skin variation and stubble (ref16.13): a blotchy tone (redder cheeks / nose, a touch darker elsewhere) and a fine
    # dark stubble speckle on the jaw / chin / upper lip, from a per-vertex "Beard" mask and a fine noise in the shader.
    bd = body.data.color_attributes.new('Beard', 'FLOAT_COLOR', 'POINT')
    for i, v in enumerate(bv):
        co = v.co; w = 0.0
        if wsum(i, ('head', 'neck')) > 0.4 and co.y < E.y + 0.06:
            below = smooth01(E.z - 0.055, E.z - 0.085, co.z) if False else 1 - smooth01(E.z - 0.085, E.z - 0.05, co.z)
            lip = math.exp(-((co.z - (E.z - 0.060)) / 0.006) ** 2) * max(0.0, 1 - (co.x / 0.024) ** 2)
            w = max(below * smooth01(E.z - 0.20, E.z - 0.15, co.z), 0.8 * lip)
            w *= 1 - math.exp(-((co.z - (E.z - 0.074)) / 0.005) ** 2) * max(0.0, 1 - (co.x / 0.024) ** 2)  # not on the lips
        bd.data[i].color = (w, w, w, 1)
    ba = snt.nodes.new('ShaderNodeAttribute'); ba.attribute_name = 'Beard'
    bn = snt.nodes.new('ShaderNodeTexNoise'); bn.inputs['Scale'].default_value = 2600; bn.inputs['Detail'].default_value = 0
    snt.links.new(tc.outputs['Object'], bn.inputs['Vector'])
    bth = snt.nodes.new('ShaderNodeMapRange'); bth.inputs['From Min'].default_value = 0.42; bth.inputs['From Max'].default_value = 0.56
    snt.links.new(bn.outputs['Fac'], bth.inputs['Value'])
    bmul = snt.nodes.new('ShaderNodeMath'); bmul.operation = 'MULTIPLY'
    snt.links.new(ba.outputs['Fac'], bmul.inputs[0]); snt.links.new(bth.outputs['Result'], bmul.inputs[1])
    bmul2 = snt.nodes.new('ShaderNodeMath'); bmul2.operation = 'MULTIPLY'; bmul2.inputs[1].default_value = 0.8
    snt.links.new(bmul.outputs['Value'], bmul2.inputs[0])
    shadow = snt.nodes.new('ShaderNodeMath'); shadow.operation = 'MULTIPLY'; shadow.inputs[1].default_value = 0.30  # a soft five o'clock shadow too
    snt.links.new(ba.outputs['Fac'], shadow.inputs[0])
    btot = snt.nodes.new('ShaderNodeMath'); btot.operation = 'ADD'; btot.use_clamp = True
    snt.links.new(bmul2.outputs['Value'], btot.inputs[0]); snt.links.new(shadow.outputs['Value'], btot.inputs[1])
    bmx = snt.nodes.new('ShaderNodeMix'); bmx.data_type = 'RGBA'; bmx.inputs['B'].default_value = (0.05, 0.035, 0.03, 1)
    snt.links.new(mx_.outputs['Result'], bmx.inputs['A']); snt.links.new(btot.outputs['Value'], bmx.inputs['Factor'])
    # tone: a large soft noise between a warmer / redder and a slightly darker version of the skin
    tn_ = snt.nodes.new('ShaderNodeTexNoise'); tn_.inputs['Scale'].default_value = 60; tn_.inputs['Detail'].default_value = 3
    snt.links.new(tc.outputs['Object'], tn_.inputs['Vector'])
    tmx = snt.nodes.new('ShaderNodeMix'); tmx.data_type = 'RGBA'; tmx.blend_type = 'MULTIPLY'
    tmx.inputs['B'].default_value = (1.0, 0.86, 0.82, 1)
    tf = snt.nodes.new('ShaderNodeMapRange'); tf.inputs['From Min'].default_value = 0.4; tf.inputs['From Max'].default_value = 0.7
    tf.inputs['To Max'].default_value = 0.6
    snt.links.new(tn_.outputs['Fac'], tf.inputs['Value']); snt.links.new(tf.outputs['Result'], tmx.inputs['Factor'])
    snt.links.new(bmx.outputs['Result'], tmx.inputs['A'])
    snt.links.new(tmx.outputs['Result'], sb.inputs['Base Color'])

    # Eye black (ref16.13 / .1): a dark smear on each cheekbone, under the eye.
    for i, v in enumerate(bv):
        co = v.co
        if wsum(i, ('head',)) < 0.5 or co.y > E.y: continue
        k = 1.0
        for ec in EYE_C.values():
            out = 1 if ec.x > 0 else -1
            dx = (co.x - ec.x) * out
            ex = (dx - 0.003) / 0.017
            ez = (co.z - (ec.z - eye_r * 1.95)) / 0.0105
            eb = max(0.0, 1 - abs(ex) ** 4) * math.exp(-ez ** 4) * smooth01(0.05, 0.3, -v.normal.y)
            k *= 1 - 0.95 * eb
        if k < 1:
            c_ = fp.data[i].color
            fp.data[i].color = (c_[0] * k, c_[1] * k, c_[2] * k, 1)

# ---------------------------------------------------------------- 2016-look pass (Dec 3): materials and gear
# ref16.*: jerseys are a visible mesh knit (dark holes, twill numbers on top), pants are glossy satin with stretched
# highlights, a belt shows at the waist, black wristbands. Render-side shading here; the game gets the same as textures.
def node_input(bs, *names):
    for n_ in names:
        if n_ in bs.inputs: return bs.inputs[n_]
    return None
jnt = jersey.data.materials[0].node_tree; jbs = jnt.nodes['Principled BSDF']
col_in = jbs.inputs['Base Color'].links[0].from_socket
num_alpha = TWILL_ALPHA
tco = jnt.nodes.new('ShaderNodeTexCoord')
vor = jnt.nodes.new('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 140; vor.inputs['Randomness'].default_value = 0.0
jnt.links.new(tco.outputs['Object'], vor.inputs['Vector'])
hole = jnt.nodes.new('ShaderNodeMapRange'); hole.inputs['From Min'].default_value = 0.20; hole.inputs['From Max'].default_value = 0.32
hole.inputs['To Min'].default_value = 1.0; hole.inputs['To Max'].default_value = 0.0
jnt.links.new(vor.outputs['Distance'], hole.inputs['Value'])
if num_alpha:  # no holes in the twill numbers
    inv = jnt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
    jnt.links.new(num_alpha, inv.inputs[1])
    hm = jnt.nodes.new('ShaderNodeMath'); hm.operation = 'MULTIPLY'
    jnt.links.new(hole.outputs['Result'], hm.inputs[0]); jnt.links.new(inv.outputs['Value'], hm.inputs[1])
    hole_out = hm.outputs['Value']
else:
    hole_out = hole.outputs['Result']
# mesh in the body panels (front / back); solid side panels and sleeves (stretch fabric), like the references
_ptc = jnt.nodes.new('ShaderNodeTexCoord'); _psp = jnt.nodes.new('ShaderNodeSeparateXYZ'); jnt.links.new(_ptc.outputs['Object'], _psp.inputs['Vector'])
_pab = jnt.nodes.new('ShaderNodeMath'); _pab.operation = 'ABSOLUTE'; jnt.links.new(_psp.outputs['X'], _pab.inputs[0])
_prm = jnt.nodes.new('ShaderNodeMapRange'); _prm.interpolation_type = 'SMOOTHSTEP'
_prm.inputs['From Min'].default_value = SH_X * 0.70; _prm.inputs['From Max'].default_value = SH_X * 0.76
_prm.inputs['To Min'].default_value = 1.0; _prm.inputs['To Max'].default_value = 0.0
jnt.links.new(_pab.outputs['Value'], _prm.inputs['Value'])
_pm = jnt.nodes.new('ShaderNodeMath'); _pm.operation = 'MULTIPLY'
jnt.links.new(hole_out, _pm.inputs[0]); jnt.links.new(_prm.outputs['Result'], _pm.inputs[1])
hole_out = _pm.outputs['Value']
dk = jnt.nodes.new('ShaderNodeMix'); dk.data_type = 'RGBA'; dk.blend_type = 'MULTIPLY'
dk.inputs['B'].default_value = (0.68, 0.68, 0.72, 1)
jnt.links.new(hole_out, dk.inputs['Factor']); jnt.links.new(col_in, dk.inputs['A'])
jnt.links.new(dk.outputs['Result'], jbs.inputs['Base Color'])
jb = jnt.nodes.new('ShaderNodeBump'); jb.inputs['Strength'].default_value = 0.15; jb.inputs['Distance'].default_value = 0.002
jb.invert = True
jnt.links.new(hole_out, jb.inputs['Height'])
# twill: the numbers and the name are sewn-on layers, a raised edge catches the light
tb = jnt.nodes.new('ShaderNodeBump'); tb.inputs['Strength'].default_value = 0.5; tb.inputs['Distance'].default_value = 0.0015
jnt.links.new(num_alpha, tb.inputs['Height']); jnt.links.new(jb.outputs['Normal'], tb.inputs['Normal'])
jnt.links.new(tb.outputs['Normal'], jbs.inputs['Normal'])
jbs.inputs['Roughness'].default_value = 0.62  # knit: duller than before, the sheen comes from the pants now
s_ = node_input(jbs, 'Sheen Weight'); s_ and setattr(s_, 'default_value', 0.12)  # more washed the color out

# Pants: satin. Lower roughness, anisotropic highlights running along the leg, a soft sheen at grazing angles.
pnt = pants.data.materials[0].node_tree; pbs = pnt.nodes['Principled BSDF']
# The user (Dec 3, morning): "remove the satin, just keep a base color": plain matte cloth (no coat, sheen or streaked
# highlights). The folds, seams and the fine weave stay.
pbs.inputs['Roughness'].default_value = 0.72
pbs.inputs['Coat Weight'].default_value = 0.0
s_ = node_input(pbs, 'Specular IOR Level'); s_ and setattr(s_, 'default_value', 0.35)
tg = pnt.nodes.new('ShaderNodeTangent'); tg.direction_type = 'UV_MAP'; tg.uv_map = 'UVMap'
# fine twill weave on the satin (reads only up close, like ref16.13)
pw = pnt.nodes.new('ShaderNodeTexWave'); pw.inputs['Scale'].default_value = 420; pw.wave_type = 'BANDS'; pw.bands_direction = 'DIAGONAL'
ptc = pnt.nodes.new('ShaderNodeTexCoord'); pnt.links.new(ptc.outputs['Object'], pw.inputs['Vector'])
pbp = pnt.nodes.new('ShaderNodeBump'); pbp.inputs['Strength'].default_value = 0.08; pbp.inputs['Distance'].default_value = 0.0005
pnt.links.new(pbp.outputs['Normal'], pbs.inputs['Normal'])
# seams (ref16.13): a sunken line with a dashed stitch along both edges of the side stripe and down the inseam (u = 0.75),
# from the pants' cylindrical UVs (u = angle around the leg)
puvn = pnt.nodes.new('ShaderNodeUVMap'); puvn.uv_map = 'UVMap'
psep = pnt.nodes.new('ShaderNodeSeparateXYZ'); pnt.links.new(puvn.outputs['UV'], psep.inputs['Vector'])
def pm(op, a, b=None):
    n_ = pnt.nodes.new('ShaderNodeMath'); n_.operation = op
    for k_, s_ in enumerate((a, b)):
        if s_ is None: continue
        if isinstance(s_, (int, float)): n_.inputs[k_].default_value = s_
        else: pnt.links.new(s_, n_.inputs[k_])
    return n_.outputs['Value']
u_ = pm('FRACT', psep.outputs['X'])
def seam_at(c, w=0.0035):
    d = pm('ABSOLUTE', pm('SUBTRACT', u_, c))
    return pm('SUBTRACT', 1.0, pm('MINIMUM', 1.0, pm('DIVIDE', d, w)))
seams = pm('MAXIMUM', pm('MAXIMUM', seam_at(0.25 - 0.025), seam_at(0.25 + 0.025)), seam_at(0.75))
dash = pm('GREATER_THAN', pm('SINE', pm('MULTIPLY', psep.outputs['Y'], 900.0)), 0.0)
groove = pm('MULTIPLY', seams, pm('ADD', 0.6, pm('MULTIPLY', dash, 0.4)))
hgt = pm('SUBTRACT', pm('MULTIPLY', pw.outputs['Fac'], 0.3), groove)
pnt.links.new(hgt, pbp.inputs['Height'])
pbp.inputs['Strength'].default_value = 0.25

# Belt: the top 3.5 cm of the pants, copied, pushed out a few millimetres and cut straight; a buckle clip at the front.
belt = pants.copy(); belt.data = pants.data.copy(); belt.name = 'Belt'; scene.collection.objects.link(belt)
BELT_TOP, BELT_BOT = WAIST + 0.01, WAIST - 0.032
bmb = bmesh.new(); bmb.from_mesh(belt.data); bmb.faces.ensure_lookup_table()
bmesh.ops.delete(bmb, geom=[f for f in bmb.faces if not (BELT_BOT - 0.02 < f.calc_center_median().z < BELT_TOP + 0.02)], context='FACES')
bmesh.ops.delete(bmb, geom=[v for v in bmb.verts if not v.link_faces], context='VERTS')
bmb.normal_update()
for v in bmb.verts: v.co = v.co + v.normal * 0.0035
bmb.to_mesh(belt.data); bmb.free()
cut(belt, Vector((0, 0, BELT_TOP)), Vector((0, 0, 1)))
cut(belt, Vector((0, 0, BELT_BOT)), Vector((0, 0, -1)))
so = belt.modifiers.new('Thick', 'SOLIDIFY'); so.thickness = 0.0025; so.offset = -1
bpy.context.view_layer.objects.active = belt; belt.modifiers.move(len(belt.modifiers) - 1, 0); bpy.ops.object.modifier_apply(modifier=so.name)
bmat = bpy.data.materials.new('BeltMat'); bmat.use_nodes = True
bb_ = bmat.node_tree.nodes['Principled BSDF']; bb_.inputs['Base Color'].default_value = (0.70, 0.70, 0.69, 1); bb_.inputs['Roughness'].default_value = 0.65  # the pants' own color (ref16.5)
belt.data.materials.clear(); belt.data.materials.append(bmat)
# buckle: a small dark rounded block at the front centre
fy = min(v.co.y for v in belt.data.vertices if abs(v.co.x) < 0.02)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, fy + 0.0005, BELT_BOT + 0.012))  # mostly sunk in the belt: stays under the jersey's blouse
buckle = bpy.context.active_object; buckle.name = 'Buckle'; buckle.scale = (0.042, 0.005, 0.017)
bv_ = buckle.modifiers.new('Bevel', 'BEVEL'); bv_.width = 0.003; bv_.segments = 2
bpy.ops.object.modifier_apply(modifier=bv_.name); bpy.ops.object.transform_apply(scale=True)
kmat = bpy.data.materials.new('BuckleMat'); kmat.use_nodes = True
kb = kmat.node_tree.nodes['Principled BSDF']; kb.inputs['Base Color'].default_value = (0.03, 0.03, 0.035, 1); kb.inputs['Roughness'].default_value = 0.3
buckle.data.materials.append(kmat)
mw = buckle.matrix_world.copy(); buckle.parent = rig; buckle.parent_type = 'BONE'; buckle.parent_bone = 'pelvis'; buckle.matrix_world = mw

# Gloves: team-color backs, white palms (ref16.5 / .13). A per-pixel mask from the smooth normal (the back of the hand
# faces out, away from the body, in the A pose), so the edge is clean on the coarse hand mesh.
gnt = gloves.data.materials[0].node_tree; gbs = gnt.nodes['Principled BSDF']
# the back of each hand from its bones: across the knuckles x along the hand, signed away from the thumb (palm side)
gattr = gloves.data.color_attributes.new('GloveBack', 'FLOAT_COLOR', 'POINT')
BACK = {}
for sd_ in ('l', 'r'):
    h_ = jpos('hand_' + sd_); d_ = (jpos('middle_01_' + sd_) - h_).normalized()
    w_ = (jpos('index_01_' + sd_) - jpos('pinky_01_' + sd_)); w_ = (w_ - d_ * w_.dot(d_)).normalized()
    n_ = d_.cross(w_)
    th = jpos('thumb_02_' + sd_) - h_
    if n_.dot(th) > 0: n_ = -n_
    BACK[sd_] = n_
# per vertex, then averaged with the neighbors a few times (the hand mesh is coarse: a raw threshold left blotches)
vals = [v.normal.dot(BACK['l' if v.co.x > 0 else 'r']) for v in gloves.data.vertices]
nbr = [[] for _ in vals]
for e in gloves.data.edges:
    a_, b_ = e.vertices; nbr[a_].append(b_); nbr[b_].append(a_)
for _ in range(4):
    vals = [0.5 * vals[i] + 0.5 * (sum(vals[j] for j in nbr[i]) / len(nbr[i]) if nbr[i] else vals[i]) for i in range(len(vals))]
for v in gloves.data.vertices:
    t_ = vals[v.index]
    gattr.data[v.index].color = (t_ * 0.5 + 0.5,) * 3 + (1,)
_ts = sorted(gattr.data[i].color[0] for i in range(len(gloves.data.vertices)))
print('glove back', {k: tuple(round(x, 2) for x in v) for k, v in BACK.items()}, 'dots p10/50/90', [round(_ts[int(len(_ts) * q)], 2) for q in (0.1, 0.5, 0.9)])
gat = gnt.nodes.new('ShaderNodeAttribute'); gat.attribute_name = 'GloveBack'
gmr = gnt.nodes.new('ShaderNodeMapRange'); gmr.interpolation_type = 'SMOOTHSTEP'
gmr.inputs['From Min'].default_value = 0.60; gmr.inputs['From Max'].default_value = 0.66
gnt.links.new(gat.outputs['Fac'], gmr.inputs['Value'])
gmx = gnt.nodes.new('ShaderNodeMix'); gmx.data_type = 'RGBA'
gmx.inputs['A'].default_value = (0.92, 0.92, 0.92, 1); gmx.inputs['B'].default_value = JERSEY_C
gnt.links.new(gmr.outputs['Result'], gmx.inputs['Factor']); gnt.links.new(gmx.outputs['Result'], gbs.inputs['Base Color'])
gbs.inputs['Roughness'].default_value = 0.4

# Socks: a ribbed knit (vertical ribs, a soft sheen), ref16.13.
snt_ = socks.data.materials[0].node_tree; sbs_ = snt_.nodes['Principled BSDF']
stc = snt_.nodes.new('ShaderNodeTexCoord'); sw = snt_.nodes.new('ShaderNodeTexWave')
sw.wave_type = 'BANDS'; sw.bands_direction = 'X'; sw.inputs['Scale'].default_value = 160; sw.inputs['Distortion'].default_value = 0.0
# ribs run along the leg: bands across x and y (object space), so each leg gets vertical ribs from the front and the side
sxz = snt_.nodes.new('ShaderNodeVectorMath'); sxz.operation = 'MULTIPLY'; sxz.inputs[1].default_value = (1.0, 1.0, 0.0)
snt_.links.new(stc.outputs['Object'], sxz.inputs[0]); snt_.links.new(sxz.outputs['Vector'], sw.inputs['Vector'])
sw2 = snt_.nodes.new('ShaderNodeTexWave'); sw2.wave_type = 'BANDS'; sw2.bands_direction = 'Y'; sw2.inputs['Scale'].default_value = 160
snt_.links.new(sxz.outputs['Vector'], sw2.inputs['Vector'])
sad = snt_.nodes.new('ShaderNodeMath'); sad.operation = 'ADD'
snt_.links.new(sw.outputs['Fac'], sad.inputs[0]); snt_.links.new(sw2.outputs['Fac'], sad.inputs[1])
sbp = snt_.nodes.new('ShaderNodeBump'); sbp.inputs['Strength'].default_value = 0.25; sbp.inputs['Distance'].default_value = 0.001
snt_.links.new(sad.outputs['Value'], sbp.inputs['Height']); snt_.links.new(sbp.outputs['Normal'], sbs_.inputs['Normal'])
sbs_.inputs['Roughness'].default_value = 0.7
s_ = node_input(sbs_, 'Sheen Weight'); s_ and setattr(s_, 'default_value', 0.4)

# Wristbands: black, a little thicker (ref16.13).
wmt = wb.data.materials[0].node_tree.nodes['Principled BSDF']
wmt.inputs['Base Color'].default_value = (0.025, 0.025, 0.03, 1); wmt.inputs['Roughness'].default_value = 0.7
for v in wb.data.vertices: v.co = v.co + v.normal * 0.004
wb.data.update()

# Arm gear (ref16.7 / .9): a black compression sleeve over the left elbow, white tape on the right wrist above the band.
def arm_piece(name, side, t0, t1, push, color, rough):
    a, e = jpos('upperarm_' + side), jpos('lowerarm_' + side)
    h = jpos('hand_' + side)
    def at(c):  # 0 = shoulder, 1 = elbow, 2 = wrist
        u = (c - a).dot(e - a) / (e - a).length_squared
        return u if u <= 1 else 1 + (c - e).dot(h - e) / (h - e).length_squared
    def keep(f):
        c = sum((body.data.vertices[v.index].co for v in f.verts), Vector()) / len(f.verts)
        return (c.x > 0) == (side == 'l') and fw(f, ('upperarm', 'lowerarm')) > 0.5 and t0 - 0.06 < at(c) < t1 + 0.06
    before = set(COVERED)
    def outward(v, co, n):  # a narrow strip's normals can come out inward: push away from the bone's axis regardless
        u = (co - a).dot(e - a) / (e - a).length_squared
        p0_, p1_ = (a, e) if u <= 1 else (e, h)
        d_ = (p1_ - p0_).normalized(); r_ = (co - p0_) - d_ * (co - p0_).dot(d_)
        return push if n.dot(r_) >= 0 else -push
    o = piece(name, keep, outward, color, smooth=0, rough=rough)
    # the margin past each cut isn't covered by the piece after cutting: give that skin back (it left a hole in the arm)
    for fi in list(COVERED - before):
        f = body.data.polygons[fi]
        c = sum((body.data.vertices[vi].co for vi in f.vertices), Vector()) / len(f.vertices)
        if not (t0 + 0.02 < at(c) < t1 - 0.02): COVERED.discard(fi)
    d1 = (e - a).normalized(); d2 = (h - e).normalized()
    def plane(t):
        return (a + (e - a) * t, d1) if t <= 1 else (e + (h - e) * (t - 1), d2)
    p0, n0 = plane(t0); p1, n1 = plane(t1)
    cut(o, p0, -n0); cut(o, p1, n1)
    return o
elbow_sleeve = arm_piece('ElbowSleeve', 'l', 0.72, 1.45, 0.006, (0.02, 0.02, 0.025, 1), 0.55)
wrist_tape = arm_piece('WristTape', 'r', 1.52, 1.68, 0.0075, (0.93, 0.93, 0.92, 1), 0.85)

# Hidden skin: delete the body faces under the uniform (nothing can poke through, fewer triangles). The faces along each
# hem stay (one ring), so no gap ever shows at a cuff, a sleeve or the top of a sock.
bm = bmesh.new(); bm.from_mesh(body.data); bm.faces.ensure_lookup_table()
edge_of = set()
for f in bm.faces:
    if f.index in COVERED and any(any(g.index not in COVERED for g in e.link_faces) for e in f.edges):
        edge_of.update(v.index for v in f.verts)
hidden = [f for f in bm.faces if f.index in COVERED and not any(v.index in edge_of for v in f.verts)]
bmesh.ops.delete(bm, geom=hidden, context='FACES_ONLY')
bm.to_mesh(body.data); bm.free()
print(f'hidden skin removed: {len(hidden)} faces')

# ---------------------------------------------------------------- report + save
heights = [v.co.z for v in me.vertices]
print(f'body: {len(me.vertices)} verts, {len(me.polygons)} faces, height {max(heights):.3f} m; bones {len(arm_data.bones)}')
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'player_base.blend'))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'player_base.glb'), export_format='GLB', use_selection=True, export_skins=True, export_morph=True, export_animations=False)

# ---------------------------------------------------------------- preview renders (front / side / back, neutral studio)
if '--no-render' not in sys.argv:
    scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 24
    # Standard view transform: the default (AgX) washed the navy jersey out to light blue; team colors should read strong.
    scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'; scene.view_settings.exposure = -0.8
    scene.render.resolution_x, scene.render.resolution_y = 520, 760
    world = bpy.data.worlds.new('W'); scene.world = world; world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.08, 0.09, 0.11, 1)
    # 2016-look pass: the stadium the game uses lights the model (reflections on the satin, the helmet, the eyes); the
    # camera still sees the plain backdrop.
    HDR = os.path.join(ROOT, 'src/assets/env/orlando_stadium_1k.hdr')
    if os.path.exists(HDR):
        wn = world.node_tree.nodes; wl = world.node_tree.links
        env = wn.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(HDR)
        eb = wn.new('ShaderNodeBackground'); eb.inputs['Strength'].default_value = 0.6
        wl.new(env.outputs['Color'], eb.inputs['Color'])
        lp = wn.new('ShaderNodeLightPath'); mx_w = wn.new('ShaderNodeMixShader')
        wl.new(lp.outputs['Is Camera Ray'], mx_w.inputs['Fac'])
        wl.new(eb.outputs['Background'], mx_w.inputs[1]); wl.new(wn['Background'].outputs['Background'], mx_w.inputs[2])
        wl.new(mx_w.outputs['Shader'], wn['World Output'].inputs['Surface'])
    # Stadium-like: a strong key high to one side, a weak fill (folds and muscles need shadow to read), a rim from behind.
    for name, loc, e in (('Key', (2.8, -2.6, 4.2), 620), ('Fill', (-3.2, -2.2, 1.6), 70), ('Rim', (-0.5, 3.2, 3.0), 600)):
        L = bpy.data.lights.new(name, 'AREA'); L.energy = e; L.size = 2.5
        o = bpy.data.objects.new(name, L); o.location = loc; scene.collection.objects.link(o)
        o.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam')); scene.collection.objects.link(cam); scene.camera = cam
    cam.data.lens = 70
    for view, ang in (('front', 0), ('side', 90), ('back', 180), ('three_quarter', 35)):
        a = math.radians(ang); d = 6.2
        cam.location = (d * math.sin(a), -d * math.cos(a), 1.0)
        cam.rotation_euler = (Vector((0, 0, 0.95)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(OUT, f'preview_{view}.png')
        bpy.ops.render.render(write_still=True)
    # Hero shots, framed like the reference screenshots (ref04.*): waist up, three-quarter, and a low full-body angle.
    for view, tgt, ang, d, up, lens, res in (('hero_upper', Vector((0, 0, Z_SH - 0.22)), 28, 3.0, 0.02, 70, (640, 640)),
                                               ('hero_full', Vector((0, 0, 0.98)), 22, 5.2, -0.02, 60, (520, 760))):
        scene.render.resolution_x, scene.render.resolution_y = res
        a = math.radians(ang); cam.data.lens = lens
        cam.location = tgt + Vector((d * math.sin(a), -d * math.cos(a), up * d))
        cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(OUT, f'{view}.png')
        bpy.ops.render.render(write_still=True)
    # Close-ups of the details the user reviews (neck / collar / helmet gap, gloves, pants and sock folds, pad tops).
    scene.render.resolution_x, scene.render.resolution_y = 520, 520
    hand = jpos('hand_l') * 0.5 + jpos('middle_01_l') * 0.5
    for view, tgt, ang, d, up, lens in (
        ('detail_neck_side', Vector((0, 0.02, Z_NECK + 0.06)), 80, 1.6, 0.05, 85),
        ('detail_neck_34', Vector((0, 0, Z_NECK + 0.04)), 30, 1.6, 0.10, 85),
        ('detail_pads_top', Vector((0, 0.02, Z_SH - 0.02)), 25, 1.8, 0.95, 70),
        ('detail_glove', hand, -20, 0.9, 0.15, 85),
        ('detail_legs', Vector((0, 0, Z_KNEE - 0.05)), 35, 2.6, 0.0, 70),
        ('detail_legs_back', Vector((0, 0, Z_KNEE - 0.05)), 160, 2.2, 0.0, 70),
        ('detail_cleats', Vector((0.0, -0.02, 0.06)), 35, 1.3, 0.35, 70),
        ('detail_ankle_side', Vector((0.24, 0.0, 0.10)), 90, 0.9, 0.05, 70),
        ('detail_ankle_front', Vector((0.24, -0.02, 0.10)), 15, 0.9, 0.12, 70),
        ('detail_face', Vector((0, -0.08, Z_NECK + 0.13)), 12, 0.75, -0.04, 85),
        ('detail_waist', Vector((0, -0.05, Z_HIP + 0.12)), 10, 1.3, 0.25, 70),
        ('detail_elbow', jpos('lowerarm_l') * 0.6 + jpos('hand_l') * 0.4, 55, 1.0, 0.15, 85),

    ):
        a = math.radians(ang)
        cam.data.lens = lens
        cam.location = tgt + Vector((d * math.sin(a), -d * math.cos(a), up * d))
        cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(OUT, f'{view}.png')
        bpy.ops.render.render(write_still=True)
    # The palm (grip side) faces the thigh in the A pose: look at it from in front of the body, a little inside the hand.
    cam.data.lens = 85
    cam.location = hand + Vector((-0.30 if hand.x > 0 else 0.30, -0.60, -0.04))
    cam.rotation_euler = (hand - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUT, 'detail_palm.png')
    bpy.ops.render.render(write_still=True)
    scene.render.resolution_x, scene.render.resolution_y = 520, 760
    cam.data.lens = 70
    # Rig check: a pose that bends every major joint (arm raised, elbow bent, a knee up, head turned, fingers curled).
    pb = rig.pose.bones
    def turn(name, axis, deg):
        b = pb[name]; b.rotation_mode = 'XYZ'; r = list(b.rotation_euler); r['XYZ'.index(axis)] = math.radians(deg); b.rotation_euler = r
    turn('upperarm_l', 'X', -70); turn('lowerarm_l', 'X', -60); turn('upperarm_r', 'Z', 40); turn('thigh_r', 'X', 70); turn('calf_r', 'X', -90)
    turn('spine_02', 'X', 12); turn('head', 'Y', 25)
    for f in ('index', 'middle', 'ring', 'pinky'):
        for j in (1, 2, 3): turn(f'{f}_0{j}_r', 'X', 50)
    for view, ang in (('pose_front', 20), ('pose_side', 80)):
        a = math.radians(ang); d = 6.2
        cam.location = (d * math.sin(a), -d * math.cos(a), 1.0)
        cam.rotation_euler = (Vector((0, 0, 0.95)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = os.path.join(OUT, f'{view}.png')
        bpy.ops.render.render(write_still=True)
print('done:', OUT)
