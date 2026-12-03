# Action shots of the player model (Madden 16 pass, Dec 3): the saved art/model/player_base.blend posed in an athletic
# stance on grass, lit by the stadium image the game uses, the stadium visible behind (framed like the reference screenshots).
# Render only: nothing here changes the model.
#   python tools/blender/render_action.py -- art/model            (bpy, or: blender -b -P tools/blender/render_action.py -- art/model)
import bpy, math, os, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'art/model'
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
bpy.ops.wm.open_mainfile(filepath=os.path.join(OUT, 'player_base.blend'))
scene = bpy.context.scene
rig = next(o for o in scene.objects if o.type == 'ARMATURE')
pb = rig.pose.bones

def turn(name, axis, deg):
    b = pb[name]; b.rotation_mode = 'XYZ'; r = list(b.rotation_euler); r['XYZ'.index(axis)] = math.radians(deg); b.rotation_euler = r

from mathutils import Matrix
def wturn(name, axis, deg):
    """Rotate a bone about a body axis ('X' = sideways: + leans the chest / head forward, flexes thighs and arms back;
    'Z' = up; 'Y' = front-back) through its own joint, in armature space (the rig stands at the origin facing -Y)."""
    b = pb[name]; bpy.context.view_layer.update()
    M = b.matrix.copy(); h = M.to_translation()
    ax = {'X': Vector((1, 0, 0)), 'Y': Vector((0, 1, 0)), 'Z': Vector((0, 0, 1))}[axis]
    b.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, ax) @ Matrix.Translation(-h) @ M
    bpy.context.view_layer.update()

POSES = {
    'rest': dict(spine=(0, 0, 0), neck=0, head=0, thigh=0, calf=0, foot=0, spreadleg=0, upper=0, lower=0, armin=0, fingers=0),
    # a ready stance: knees bent, chest forward, hands up in front (a linebacker / receiver at the line)
    'ready': dict(spine=(14, 10, 6), neck=-14, head=-10, thigh=-50, calf=74, foot=-24, spreadleg=6,
                  upper=-34, lower=-44, armin=34, fingers=25),
    # standing tall, a little bend at the knees, hands relaxed, head turned
    'tall': dict(spine=(0, 0, 0), neck=0, head=0, thigh=-8, calf=14, foot=-6, spreadleg=0,
                 upper=-8, lower=-25, armin=30, fingers=15, look=20),
    # running: left knee driving up, right leg pushing off behind, arms pumping opposite (per-side keys override)
    'run': dict(spine=(10, 8, 4), neck=-8, head=-6, thigh=0, calf=0, foot=0, spreadleg=2, upper=0, lower=-85, armin=10,
                fingers=35, thigh_l=-68, calf_l=100, foot_l=10, thigh_r=20, calf_r=18, foot_r=22,
                upper_l=34, lower_l=-55, upper_r=-34, lower_r=-62, look=-6),
}

def pose(p):
    for b in pb: b.rotation_mode = 'XYZ'; b.rotation_euler = (0, 0, 0); b.location = (0, 0, 0)
    bpy.context.view_layer.update()
    for name, v in zip(('spine_01', 'spine_02', 'spine_03'), p['spine']): wturn(name, 'X', v)
    wturn('neck_01', 'X', p['neck']); wturn('head', 'X', p['head'])
    if p.get('look'): wturn('head', 'Z', p['look'])
    for s, sx in (('l', 1), ('r', -1)):
        g = lambda k: p.get(k + '_' + s, p[k])
        wturn('thigh_' + s, 'X', g('thigh'))
        if p['spreadleg']: wturn('thigh_' + s, 'Y', -sx * p['spreadleg'])
        wturn('calf_' + s, 'X', g('calf')); wturn('foot_' + s, 'X', g('foot'))
        if p['armin']: wturn('upperarm_' + s, 'Y', sx * p['armin'])
        wturn('upperarm_' + s, 'X', g('upper'))
        wturn('lowerarm_' + s, 'X', g('lower'))
        for f in ('index', 'middle', 'ring', 'pinky'):
            for j in (1, 2, 3): turn(f'{f}_0{j}_{s}', 'X', p['fingers'])
    bpy.context.view_layer.update()
    # feet back on the ground: the lowest cleat point at z = 0
    dg = bpy.context.evaluated_depsgraph_get()
    low = 1e9
    for o in scene.objects:
        if o.type == 'MESH' and o.name.startswith('Cleat'):
            e = o.evaluated_get(dg); low = min(low, min((e.matrix_world @ v.co).z for v in e.data.vertices))
    rig.location.z -= low
    bpy.context.view_layer.update()

# lights: the stadium image (visible behind, a little soft), a key from one side, a rim from behind
world = bpy.data.worlds.new('Stadium'); scene.world = world; world.use_nodes = True
wn, wl = world.node_tree.nodes, world.node_tree.links
env = wn.new('ShaderNodeTexEnvironment'); env.image = bpy.data.images.load(os.path.join(ROOT, 'src/assets/env/orlando_stadium_1k.hdr'))
wl.new(env.outputs['Color'], wn['Background'].inputs['Color']); wn['Background'].inputs['Strength'].default_value = 0.75
for o in [o for o in scene.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o, do_unlink=True)
for name, loc, e in (('Key', (3.2, -2.4, 5.0), 700), ('Rim', (-1.5, 3.5, 3.2), 500)):
    L = bpy.data.lights.new(name, 'AREA'); L.energy = e; L.size = 3.0
    o = bpy.data.objects.new(name, L); o.location = loc; scene.collection.objects.link(o)
    o.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
# turf: a big plane, grass color with a mowing stripe and fine noise
bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
turf = bpy.context.active_object
tm = bpy.data.materials.new('Turf'); tm.use_nodes = True; tn = tm.node_tree
tb = tn.nodes['Principled BSDF']; tb.inputs['Roughness'].default_value = 0.85
tc = tn.nodes.new('ShaderNodeTexCoord'); wave = tn.nodes.new('ShaderNodeTexWave'); wave.wave_type = 'BANDS'; wave.bands_direction = 'X'
wave.wave_profile = 'SAW'; wave.inputs['Scale'].default_value = 0.6
nz = tn.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 400
tn.links.new(tc.outputs['Object'], wave.inputs['Vector']); tn.links.new(tc.outputs['Object'], nz.inputs['Vector'])
st = tn.nodes.new('ShaderNodeMath'); st.operation = 'GREATER_THAN'; st.inputs[1].default_value = 0.5; tn.links.new(wave.outputs['Fac'], st.inputs[0])
mx = tn.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
mx.inputs['A'].default_value = (0.035, 0.09, 0.02, 1); mx.inputs['B'].default_value = (0.05, 0.12, 0.03, 1)
tn.links.new(st.outputs['Value'], mx.inputs['Factor'])
mx2 = tn.nodes.new('ShaderNodeMix'); mx2.data_type = 'RGBA'; mx2.blend_type = 'MULTIPLY'; mx2.inputs['Factor'].default_value = 0.35
tn.links.new(mx.outputs['Result'], mx2.inputs['A']); tn.links.new(nz.outputs['Fac'], mx2.inputs['B'])
tn.links.new(mx2.outputs['Result'], tb.inputs['Base Color'])
turf.data.materials.append(tm)

scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = 48
scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'Medium High Contrast'; scene.view_settings.exposure = -0.5
LOOK = [a[7:] for a in sys.argv if a.startswith('--look=')]
if LOOK:
    vt, lk, ex = (LOOK[0].split(':') + ['', ''])[:3]
    scene.view_settings.view_transform = vt
    if lk:
        try: scene.view_settings.look = lk
        except Exception as e: print('look:', e)
    if ex: scene.view_settings.exposure = float(ex)
    print('view:', scene.view_settings.view_transform, scene.view_settings.look, scene.view_settings.exposure)
cam = bpy.data.objects.new('ActionCam', bpy.data.cameras.new('ActionCam')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.dof.use_dof = True; cam.data.dof.aperture_fstop = 2.8

SHOTS = [  # name, pose, target height, angle (deg around), distance, height of the camera over the target, lens, size
    ('action_ready', 'ready', 0.95, 30, 4.0, -0.10, 50, (960, 640)),
    ('action_ready_close', 'ready', 1.25, 20, 2.0, -0.05, 70, (800, 800)),
    ('action_run', 'run', 0.88, 300, 4.8, -0.06, 55, (960, 640)),
    ('check_pants', 'ready', 0.65, 40, 1.8, 0.05, 70, (700, 700)),
    ('check_chest', 'tall', 1.38, 5, 1.1, 0.0, 85, (700, 700)),
    ('check_armpit', 'ready', 1.35, 95, 1.5, 0.0, 70, (640, 640)),
    ('check_waist_side', 'ready', 0.95, 75, 1.6, 0.05, 70, (640, 640)),
    ('check_waist_rest', 'rest', 0.95, 75, 1.6, 0.05, 70, (640, 640)),
    ('action_tall', 'tall', 1.15, 330, 3.2, -0.10, 60, (720, 900)),
]
# --away: the same model in a road set (white jersey with navy numbers / trim, navy pants, a different helmet COLOR only:
# the helmet's shape is final). Every color the build sets that matches the home set is swapped in the materials.
NAVY, WHITE, PANTS = (0.07, 0.12, 0.32), (0.95, 0.95, 0.95), (0.70, 0.70, 0.69)
AWAY = {NAVY: (0.93, 0.93, 0.92), WHITE: (0.035, 0.05, 0.13), PANTS: (0.035, 0.05, 0.13), (0.92, 0.92, 0.92): (0.93, 0.93, 0.92),
        (0.02, 0.03, 0.08): (0.62, 0.66, 0.74)}
if '--dark-gloves' in sys.argv: AWAY.pop((0.92, 0.92, 0.92))
def close(a, b): return all(abs(x - y) < 0.006 for x, y in zip(a, b))
def recolor(table, helmet):
    n = 0
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        for nd in m.node_tree.nodes:
            for sk in nd.inputs:
                if sk.type != 'RGBA' or sk.is_linked: continue
                c = tuple(sk.default_value[:3])
                if m.name == 'HelmetShell' and sk.name == 'Base Color':
                    sk.default_value = (*helmet, 1); n += 1; continue
                for k, v in table.items():
                    if close(c, k): sk.default_value = (*v, 1); n += 1; break
    for o in scene.objects:  # the per-vertex sleeve stripes / trim are mixed in the shader; socks are a plain color
        pass
    return n
if '--dark-gloves' in sys.argv:  # black gloves with a team-color back (a common modern look)
    for m in bpy.data.materials:
        if m.name.startswith('Gloves') and m.use_nodes:
            for nd in m.node_tree.nodes:
                if nd.type == 'MIX' and close(tuple(nd.inputs['A'].default_value[:3]), (0.92, 0.92, 0.92)):
                    nd.inputs['A'].default_value = (0.03, 0.03, 0.035, 1)
if '--away' in sys.argv:
    print('away colors:', recolor(AWAY, (0.10, 0.13, 0.26)))
    SUFFIX = '_away'
else:
    SUFFIX = ''
only = [a for a in sys.argv if a.startswith('--only=')]
for name, ps, tz, ang, d, up, lens, res in SHOTS:
    if only and name not in only[0][7:].split(','): continue
    if not only and name.startswith('check_'): continue  # checks only on request (--only=check_...)
    rig.location = (0, 0, 0); pose(POSES[ps])
    tgt = Vector((0, 0, tz + rig.location.z * 0.5))
    a = math.radians(ang)
    cam.location = tgt + Vector((d * math.sin(a), -d * math.cos(a), up * d))
    cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens; cam.data.dof.focus_distance = (tgt - cam.location).length
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.filepath = os.path.join(OUT, name + SUFFIX + '.png')
    bpy.ops.render.render(write_still=True)
print('done')
