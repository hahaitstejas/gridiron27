# Bake the player model's procedural materials (mesh-knit jersey, satin pants, trim, numbers, seams, skin paint) into image
# textures, so a real-time engine can show them: glTF carries images, not Blender node trees. Step toward stage 4 (into the
# game). Reads art/model/player_base.blend, writes art/model/game/player.glb with its textures embedded (+ the PNGs).
#   python tools/blender/bake_player.py -- art/model [--size 1024] [--samples 16]
import bpy, os, sys, math

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS and not ARGS[0].startswith('--') else 'art/model'
def opt(name, default):
    return type(default)(ARGS[ARGS.index(name) + 1]) if name in ARGS else default
SIZE = opt('--size', 1024)
SAMPLES = opt('--samples', 16)
GAME = os.path.join(OUT, 'game'); os.makedirs(GAME, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=os.path.join(OUT, 'player_base.blend'))
scene = bpy.context.scene
scene.render.engine = 'CYCLES'; scene.cycles.device = 'CPU'; scene.cycles.samples = SAMPLES
scene.render.bake.margin = 6

# Which objects get baked: every mesh whose material does more than a flat color (procedural textures, attributes, images).
def busy(mat):
    if not mat or not mat.use_nodes: return False
    return any(n.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL') for n in mat.node_tree.nodes)
meshes = [o for o in scene.objects if o.type == 'MESH' and o.data.materials and busy(o.data.materials[0])
          and not o.name.startswith('Helmet')]  # the helmet is final (the user): exported as it is
print('baking:', [o.name for o in meshes])

def bake_uv(o):
    """A fresh non-overlapping UV map for the bake (the build's maps overlap: cylinders per leg, projections)."""
    me = o.data
    uv = me.uv_layers.get('BakeUV') or me.uv_layers.new(name='BakeUV')
    me.uv_layers.active = uv
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    return uv

# --lod N: a decimated copy for the game (N = target triangles for the whole player, e.g. 20000). The source .blend and its
# helmet are untouched: this only reduces the exported copy (shape kept, triangles merged).
if '--lod' in ARGS:
    target = opt('--lod', 20000)
    ms = [o for o in scene.objects if o.type == 'MESH']
    tri = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
    total = sum(tri(o) for o in ms)
    ratio = min(1.0, target / total)
    for o in ms:
        if tri(o) < 400: continue
        # the source UVs survive decimation badly (seams tear): the bake makes its own layout after this, so drop nothing
        bpy.context.view_layer.objects.active = o
        if o.data.shape_keys: o.shape_key_clear()
        d = o.modifiers.new('LOD', 'DECIMATE'); d.ratio = ratio; d.use_collapse_triangulate = True
        d.delimit = {'SEAM', 'UV'}  # keep UV islands whole: the numbers / trim are drawn through those maps
        o.modifiers.move(len(o.modifiers) - 1, 0)
        bpy.ops.object.modifier_apply(modifier=d.name)
    print(f'lod: {total} -> {sum(tri(o) for o in ms)} triangles')
SIZES = {'Jersey': 2048, 'PlayerBody': 2048, 'Pants': 2048}
for o in meshes:
    mat = o.data.materials[0]; nt = mat.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    # every other UV layer is only used by the material through explicit UV Map nodes; the bake target needs to be active
    # image / attribute nodes that read the default UV (no UV Map node) would read the new bake layer: pin them first
    prev_uv = next((l.name for l in o.data.uv_layers if l.active_render), o.data.uv_layers[0].name if o.data.uv_layers else None)
    if prev_uv:
        for n in list(nt.nodes):
            if n.type == 'TEX_IMAGE' and not n.inputs['Vector'].is_linked:
                um = nt.nodes.new('ShaderNodeUVMap'); um.uv_map = prev_uv; nt.links.new(um.outputs['UV'], n.inputs['Vector'])
    uv = bake_uv(o)
    for l in o.data.uv_layers: l.active_render = (l.name == 'BakeUV')
    # nodes that read the default UV (no UV Map node) would now read BakeUV: pin them to the layer they used before
    size = SIZES.get(o.name, SIZE)
    imgs = {}
    for kind in ('color', 'rough', 'normal'):
        im = bpy.data.images.new(f'{o.name}_{kind}', size, size, alpha=False)
        if kind != 'color': im.colorspace_settings.name = 'Non-Color'
        imgs[kind] = im
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.select = True; nt.nodes.active = tex
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    # color: the base color as the material computes it, no lighting
    # color: the Base Color input routed into an emission shader and baked as EMIT (no light, no occlusion: a DIFFUSE color
    # pass picked up the facemask's shadow on the chest)
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output)
    surf_from = out.inputs['Surface'].links[0].from_socket if out.inputs['Surface'].is_linked else None
    em = nt.nodes.new('ShaderNodeEmission')
    bc = bs.inputs['Base Color']
    if bc.is_linked: nt.links.new(bc.links[0].from_socket, em.inputs['Color'])
    else: em.inputs['Color'].default_value = bc.default_value
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    tex.image = imgs['color']
    bpy.ops.object.bake(type='EMIT', uv_layer='BakeUV')
    if surf_from: nt.links.new(surf_from, out.inputs['Surface'])
    tex.image = imgs['rough']
    bpy.ops.object.bake(type='ROUGHNESS', uv_layer='BakeUV')
    tex.image = imgs['normal']
    bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', uv_layer='BakeUV')
    for kind, im in imgs.items():
        im.filepath_raw = os.path.join(GAME, f'{o.name}_{kind}.png'); im.file_format = 'PNG'; im.save()
    # rewire: a plain Principled BSDF reading the baked images (what glTF can carry)
    m2 = bpy.data.materials.new(o.name + 'Baked'); m2.use_nodes = True
    n2 = m2.node_tree; b2 = n2.nodes['Principled BSDF']
    uvn = n2.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'BakeUV'
    def img(kind):
        t = n2.nodes.new('ShaderNodeTexImage'); t.image = imgs[kind]; n2.links.new(uvn.outputs['UV'], t.inputs['Vector']); return t
    n2.links.new(img('color').outputs['Color'], b2.inputs['Base Color'])
    n2.links.new(img('rough').outputs['Color'], b2.inputs['Roughness'])
    nm = n2.nodes.new('ShaderNodeNormalMap'); nm.uv_map = 'BakeUV'
    n2.links.new(img('normal').outputs['Color'], nm.inputs['Color']); n2.links.new(nm.outputs['Normal'], b2.inputs['Normal'])
    for k in ('Metallic', 'Coat Weight', 'Specular IOR Level'):  # no sheen: three.js's reads far stronger (washed the colors out)
        if k in bs.inputs and k in b2.inputs and not bs.inputs[k].is_linked: b2.inputs[k].default_value = bs.inputs[k].default_value
    o.data.materials[0] = m2
    # keep only the bake UV (glTF exports TEXCOORD_0 = the first layer)
    for l in [l for l in o.data.uv_layers if l.name != 'BakeUV']: o.data.uv_layers.remove(l)
    print('baked', o.name, size)

# the hidden lights / cameras / previews aren't part of the model
for o in [o for o in scene.objects if o.type in ('LIGHT', 'CAMERA')]: bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.object.select_all(action='SELECT')
NAME = 'player_lod.glb' if '--lod' in ARGS else 'player.glb'
bpy.ops.export_scene.gltf(filepath=os.path.join(GAME, NAME), export_format='GLB', use_selection=True, export_skins=True,
                          export_morph=True, export_animations=False, export_tangents=True, export_image_format=opt('--format', 'WEBP'))
print('wrote', os.path.join(GAME, NAME), os.path.getsize(os.path.join(GAME, NAME)) // 1024, 'KB')
