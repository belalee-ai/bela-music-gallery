"""
Procedural high-fidelity CD jewel case for Bela Music Gallery.

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
      --python blender/build_jewel_case.py -- public/models/jewel_case.glb [preview.png]

All dimensions are authored in *three.js space* (Y up, +Z towards viewer),
1 unit = 100 mm (real jewel case: 142 x 125 x 10.4 mm), matching
src/geometry/jewelCase.js. Helpers convert to Blender space (Z up) so that
the glTF exporter (+Y up) lands every vertex back at its three.js coordinate.

Exported objects (each with origin at 0,0,0 of its parent frame):
  Body frame (bodyGroup):  Base_pane, Base_rim, Tray, Hub, Spine_cover
  Lid frame  (lidPivot):   Lid_pane, Lid_rim, Lid_detail
"""
import bpy
import bmesh
import math
import sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "public/models/jewel_case.glb"
PREVIEW = argv[1] if len(argv) > 1 else None

# ---------------------------------------------------------------- constants
CASE_W, CASE_H, CASE_D = 1.42, 1.25, 0.104
SPINE_W = 0.125
DISC_X = SPINE_W * 0.5
DISC_R = 0.582
HINGE_X = -CASE_W * 0.5 + SPINE_W - 0.008     # -0.593
LID_Z = 0.024                                  # lidPivot z in body frame
LID_W = CASE_W * 0.5 - HINGE_X                 # right edge flush with base

Z0 = -CASE_D * 0.5        # -0.052  back face
BASE_TOP = 0.020          # top of base walls
BACK_T = 0.011            # back plate thickness
WALL_T = 0.013            # side wall thickness


def b(x, y, z):
    """three.js coordinate -> Blender coordinate"""
    return Vector((x, -z, y))


# ---------------------------------------------------------------- utilities
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def activate(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def rrect_outline(x0, x1, y0, y1, r, seg=10):
    """Rounded-rect outline in three XY plane, CCW."""
    r = min(r, (x1 - x0) / 2 - 1e-5, (y1 - y0) / 2 - 1e-5)
    pts = []
    corners = [
        (x1 - r, y0 + r, -math.pi / 2),
        (x1 - r, y1 - r, 0.0),
        (x0 + r, y1 - r, math.pi / 2),
        (x0 + r, y0 + r, math.pi),
    ]
    for cx, cy, a0 in corners:
        for i in range(seg + 1):
            a = a0 + (math.pi / 2) * i / seg
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def prism(name, outline, z0, z1):
    """Extrude a three-XY outline between three z0..z1 into a closed solid."""
    bm = bmesh.new()
    bot = [bm.verts.new(b(x, y, z0)) for x, y in outline]
    top = [bm.verts.new(b(x, y, z1)) for x, y in outline]
    bm.faces.new(bot)
    bm.faces.new(list(reversed(top)))
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([bot[i], bot[j], top[j], top[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(bpy.data.objects.new(name, me))


def rbox(name, x0, x1, y0, y1, z0, z1, r, seg=10):
    return prism(name, rrect_outline(x0, x1, y0, y1, r, seg), z0, z1)


def cylinder_z(name, cx, cy, z0, z1, r, verts=128):
    """Cylinder whose axis is three +Z."""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts, radius=r, depth=(z1 - z0),
        location=b(cx, cy, (z0 + z1) / 2), rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object
    o.name = name
    return o


def cylinder_y(name, cx, cz, y0, y1, r, verts=32):
    """Cylinder whose axis is three +Y (= Blender +Z)."""
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts, radius=r, depth=(y1 - y0),
        location=b(cx, (y0 + y1) / 2, cz))
    o = bpy.context.active_object
    o.name = name
    return o


def boolean(target, cutter, op="DIFFERENCE", keep=False):
    activate(target)
    m = target.modifiers.new("bool", "BOOLEAN")
    m.operation = op
    m.object = cutter
    m.solver = "EXACT"
    bpy.ops.object.modifier_apply(modifier=m.name)
    if not keep:
        bpy.data.objects.remove(cutter, do_unlink=True)
    return target


def bevel(obj, width, segments=3, angle_deg=40):
    activate(obj)
    m = obj.modifiers.new("bevel", "BEVEL")
    m.width = width
    m.segments = segments
    m.limit_method = "ANGLE"
    m.angle_limit = math.radians(angle_deg)
    m.profile = 0.5
    m.miter_outer = "MITER_ARC"
    m.harden_normals = False
    m.use_clamp_overlap = True
    bpy.ops.object.modifier_apply(modifier=m.name)


def finish(obj, smooth_angle=35):
    """Clean topology, smooth-by-angle normals, weighted normals, UVs."""
    activate(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-6)
    bpy.ops.mesh.dissolve_limited(angle_limit=math.radians(0.5))
    bpy.ops.mesh.quads_convert_to_tris(quad_method="BEAUTY", ngon_method="BEAUTY")
    bpy.ops.mesh.tris_convert_to_quads()
    bpy.ops.uv.cube_project(cube_size=1.42, correct_aspect=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    m = obj.modifiers.new("wn", "WEIGHTED_NORMAL")
    m.keep_sharp = True
    m.weight = 50
    bpy.ops.object.modifier_apply(modifier=m.name)


def split_pane_rim(obj, pane_name, rim_name, thresh=0.82):
    """Faces facing +/-Z (three) become the thin 'pane'; the rest become 'rim'
    (bevels, walls, skirts) so the web shader can give rims more opacity."""
    me = obj.data
    pane_mat = bpy.data.materials.get("PANE") or bpy.data.materials.new("PANE")
    rim_mat = bpy.data.materials.get("RIM") or bpy.data.materials.new("RIM")
    me.materials.clear()
    me.materials.append(pane_mat)
    me.materials.append(rim_mat)
    for p in me.polygons:
        nz3 = -p.normal.y  # three z
        p.material_index = 0 if abs(nz3) > thresh else 1
    activate(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.separate(type="MATERIAL")
    bpy.ops.object.mode_set(mode="OBJECT")
    parts = [o for o in bpy.context.selected_objects]
    for o in parts:
        p0 = o.data.polygons[0]
        mname = o.material_slots[p0.material_index].material.name
        o.name = pane_name if mname.startswith("PANE") else rim_name
        o.data.name = o.name
    return parts


def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    o.data.name = name
    return o


# ================================================================== BUILD
reset_scene()

# ------------------------------------------------------------------ BASE
ox0, ox1 = -CASE_W / 2, CASE_W / 2
oy0, oy1 = -CASE_H / 2, CASE_H / 2
base = rbox("Base", ox0, ox1, oy0, oy1, Z0, BASE_TOP, 0.022, 12)
pocket = rbox("pocket", ox0 + WALL_T * 0.9, ox1 - WALL_T, oy0 + WALL_T, oy1 - WALL_T,
              Z0 + BACK_T, BASE_TOP + 0.05, 0.010, 10)
boolean(base, pocket)

# Hinge sockets: small rounded bosses on the inside of top/bottom walls at the spine,
# with a bore for the lid knuckle pin. They read as moulded detail when the lid opens.
for sgn in (1, -1):
    y_in = sgn * (CASE_H / 2 - WALL_T)
    y_a, y_b = sorted((y_in, y_in - sgn * 0.022))
    boss = rbox("boss", HINGE_X - 0.020, HINGE_X + 0.020, y_a, y_b,
                Z0 + BACK_T, BASE_TOP, 0.008, 6)
    boolean(base, boss, op="UNION")
    bore = cylinder_y("bore", HINGE_X, LID_Z + 0.004, y_a - 0.01, y_b + 0.01, 0.0075, 24)
    boolean(base, bore)

# Shallow label-recess on the back face (classic moulded back-tray step)
recess = rbox("recess", ox0 + SPINE_W + 0.02, ox1 - 0.05, oy0 + 0.05, oy1 - 0.05,
              Z0 - 0.01, Z0 + 0.0012, 0.014, 8)
boolean(base, recess)

bevel(base, 0.0042, segments=4, angle_deg=40)
finish(base)
base_parts = split_pane_rim(base, "Base_pane", "Base_rim")

# ------------------------------------------------------------------ TRAY
TRAY_Z0, TRAY_Z1 = -0.030, 0.004
tx0, tx1 = HINGE_X + 0.012, ox1 - WALL_T - 0.004
ty0, ty1 = oy0 + WALL_T + 0.004, oy1 - WALL_T - 0.004
tray = rbox("Tray", tx0, tx1, ty0, ty1, TRAY_Z0, TRAY_Z1, 0.010, 8)

WELL_FLOOR = -0.014
well = cylinder_z("well", DISC_X, 0, WELL_FLOOR, TRAY_Z1 + 0.05, DISC_R + 0.012, 192)
boolean(tray, well)

# Two thumb-access dips at 3 and 9 o'clock (spherical scoops into the rim)
for sx in (1, -1):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=64, ring_count=32, radius=0.075,
        location=b(DISC_X + sx * (DISC_R + 0.010), 0, TRAY_Z1 + 0.058))
    boolean(tray, bpy.context.active_object)

# Hollow the underside (real trays are thin-walled shells on legs)
under = rbox("under", tx0 + 0.02, tx1 - 0.02, ty0 + 0.02, ty1 - 0.02,
             TRAY_Z0 - 0.01, WELL_FLOOR - 0.006, 0.02, 8)
boolean(tray, under)

# Fine concentric moulding ring on the well floor (catches a hairline highlight)
ring_o = cylinder_z("ring_o", DISC_X, 0, WELL_FLOOR - 0.001, WELL_FLOOR + 0.0025, 0.30, 160)
ring_i = cylinder_z("ring_i", DISC_X, 0, WELL_FLOOR - 0.01, WELL_FLOOR + 0.01, 0.292, 160)
boolean(ring_o, ring_i)
boolean(tray, ring_o, op="UNION")

bevel(tray, 0.0032, segments=3, angle_deg=40)
finish(tray)
tray.data.materials.append(bpy.data.materials.new("TRAY"))

# ------------------------------------------------------------------ HUB (rosette)
HUB_Z0 = WELL_FLOOR - 0.0005
pedestal = cylinder_z("Hub", DISC_X, 0, HUB_Z0, -0.008, 0.118, 128)
# petals: annulus r 0.040..0.0715, lip r ..0.0785
pet = cylinder_z("pet", DISC_X, 0, -0.0085, 0.0075, 0.0715, 128)
pet_in = cylinder_z("pet_in", DISC_X, 0, -0.02, 0.02, 0.040, 96)
boolean(pet, pet_in)
lip = cylinder_z("lip", DISC_X, 0, 0.0035, 0.0085, 0.0782, 128)
lip_in = cylinder_z("lip_in", DISC_X, 0, -0.02, 0.02, 0.060, 96)
boolean(lip, lip_in)
boolean(pet, lip, op="UNION")
# 12 radial slots
for t in range(12):
    a = (t + 0.5) / 12 * math.tau
    bpy.ops.mesh.primitive_cube_add(size=1)
    slot = bpy.context.active_object
    slot.scale = (0.10, 0.0085, 0.08)  # local x radial, y tangential, z = three(-z)
    slot.rotation_euler = (0, 0, a)
    slot.location = b(DISC_X + math.cos(a) * 0.06, math.sin(a) * 0.06, 0)
    # rotation in Blender XY plane: blender y = -three z, so radial dir in three XY
    # maps to blender (x, z); rotate around blender Y instead.
    slot.rotation_euler = (0, -a, 0)
    slot.scale = (0.10, 0.08, 0.0085)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    boolean(pet, slot)
# centre push button with soft dome
button = cylinder_z("button", DISC_X, 0, -0.0085, 0.0040, 0.032, 96)
bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=24, radius=0.06,
                                     location=b(DISC_X, 0, 0.004 - 0.06 + 0.0045))
dome = bpy.context.active_object
dome_clip = cylinder_z("dome_clip", DISC_X, 0, -0.02, 0.03, 0.032, 96)
boolean(dome, dome_clip, op="INTERSECT")
boolean(button, dome, op="UNION")
boolean(pet, button, op="UNION")
boolean(pedestal, pet, op="UNION")
hub = pedestal
bevel(hub, 0.0014, segments=2, angle_deg=40)
finish(hub, smooth_angle=30)
hub.data.materials.append(bpy.data.materials.new("HUB"))

# ------------------------------------------------------------------ SPINE COVER
sx0, sx1 = ox0 + WALL_T * 0.9 + 0.002, HINGE_X - 0.002
spine = rbox("Spine_cover", sx0, sx1, oy0 + WALL_T + 0.002, oy1 - WALL_T - 0.002,
             0.010, 0.0175, 0.006, 6)
for i in range(-2, 3):
    x = (sx0 + sx1) / 2 + i * 0.017
    rib = cylinder_y("rib", x, 0.0175, oy0 + 0.06, oy1 - 0.06, 0.0034, 16)
    boolean(spine, rib, op="UNION")
bevel(spine, 0.0018, segments=2, angle_deg=40)
finish(spine)
spine.data.materials.append(bpy.data.materials.new("RIM"))

# ------------------------------------------------------------------ LID (lid-local frame)
# lidPivot at body (HINGE_X, 0, LID_Z). Lid spans x 0..LID_W, faces +Z.
PLATE_Z0, PLATE_Z1 = 0.0095, 0.0235
SKIRT_Z0 = BASE_TOP - LID_Z + 0.0005       # sits just on the base wall
SK = WALL_T                                # skirt thickness (flush with base wall)
lx0, lx1 = -0.004, LID_W
lid = rbox("Lid", lx0, lx1, oy0, oy1, SKIRT_Z0, PLATE_Z1, 0.022, 12)
# Hollow inside: open on the hinge side (x<0.03), skirts on top/bottom/right
cav = rbox("cav", lx0 - 0.05, lx1 - SK, oy0 + SK, oy1 - SK, SKIRT_Z0 - 0.02, PLATE_Z0, 0.010, 8)
boolean(lid, cav)
# Hinge side: trim skirts back so the knuckles can swing inside the base walls
trim = rbox("trim", lx0 - 0.05, 0.034, oy0 - 0.05, oy1 + 0.05, SKIRT_Z0 - 0.05, PLATE_Z0, 0.002, 2)
boolean(lid, trim)

# Knuckles + arms
for sgn in (1, -1):
    y_out = sgn * (CASE_H / 2 - WALL_T - 0.001)
    y_a, y_b = sorted((y_out, y_out - sgn * 0.020))
    kn = cylinder_y("kn", 0.0, 0.004, y_a, y_b, 0.0068, 32)
    arm = rbox("arm", -0.006, 0.040, y_a, y_b, 0.0, PLATE_Z0 + 0.002, 0.004, 4)
    boolean(arm, kn, op="UNION")
    boolean(lid, arm, op="UNION")

# Booklet retainer tabs (inside, right side top/bottom + hinge side pair)
for sgn in (1, -1):
    y_in = sgn * (CASE_H / 2 - SK)
    ya, yb = sorted((y_in + sgn * 0.002, y_in - sgn * 0.026))
    for cx, w in ((LID_W - 0.27, 0.13), (0.16, 0.10)):
        tab = rbox("tab", cx - w / 2, cx + w / 2, ya, yb, 0.0035, PLATE_Z0 + 0.001, 0.004, 4)
        boolean(lid, tab, op="UNION")

bevel(lid, 0.0045, segments=4, angle_deg=40)
finish(lid)
lid_parts = split_pane_rim(lid, "Lid_pane", "Lid_rim")

# ------------------------------------------------------------------ report / export
tri_total = 0
for o in bpy.context.scene.objects:
    if o.type != "MESH":
        continue
    o.data.calc_loop_triangles()
    n = len(o.data.loop_triangles)
    tri_total += n
    print(f"[mesh] {o.name:14s} tris={n}")
print(f"[mesh] TOTAL tris={tri_total}")

import os
os.makedirs(os.path.dirname(os.path.abspath(OUT)), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=os.path.abspath(OUT),
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="PLACEHOLDER",
    export_extras=False,
    export_draco_mesh_compression_enable=True,
    export_draco_mesh_compression_level=8,
    export_draco_position_quantization=16,
    export_draco_normal_quantization=12,
    export_draco_texcoord_quantization=10,
)
print("[export]", os.path.abspath(OUT))

# ------------------------------------------------------------------ preview render
if PREVIEW:
    scn = bpy.context.scene
    # put lid in body frame + slightly open for the preview
    for o in scn.objects:
        if o.name.startswith("Lid"):
            o.matrix_world = (Matrix.Translation(b(HINGE_X, 0, LID_Z)) @
                              Matrix.Rotation(math.radians(-115), 4, "Z") @ Matrix.Identity(4))
    clay = bpy.data.materials.new("clay")
    clay.use_nodes = True
    bsdf = clay.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.82, 0.84, 0.88, 1)
    bsdf.inputs["Roughness"].default_value = 0.35
    for o in scn.objects:
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(clay)
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 50
    cam = bpy.data.objects.new("cam", cam_d)
    link(cam)
    cam.location = (0.9, -3.6, 2.6)
    direction = Vector((-0.25, 0, -0.05)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scn.camera = cam
    for loc, e in (((2, -2, 3), 600), ((-3, -1, 2), 250), ((0, 3, 2), 200)):
        ld = bpy.data.lights.new("l", "AREA")
        ld.energy = e
        ld.size = 2
        lo = bpy.data.objects.new("l", ld)
        link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    world = bpy.data.worlds.new("w")
    scn.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.25, 0.26, 0.28, 1)
    scn.render.engine = "CYCLES"
    scn.cycles.samples = 48
    scn.cycles.device = "CPU"
    scn.render.resolution_x = 1400
    scn.render.resolution_y = 1000
    scn.render.filepath = os.path.abspath(PREVIEW)
    bpy.ops.render.render(write_still=True)
    print("[preview]", os.path.abspath(PREVIEW))
