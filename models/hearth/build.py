"""Blender 4.5. Work in gallery space (metres, Y up) until the final mesh write."""

import bpy, bmesh, random, sys
from math import sin, cos, tau, pi, exp
from mathutils import Vector as V
from pathlib import Path

base = Path(__file__).resolve().parent
sys.path.insert(0, str(base))
from fields import generate, dest

relief = generate()
bpy.ops.wm.read_factory_settings(use_empty=True)
r = random.Random(71912)
u = r.uniform


def clip(x):
    return min(1, max(0, x))


def blender(p):
    return (p[0], -p[2], p[1])


def material(name, col):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
        m.diffuse_color = (*col, 1)
        m.roughness = 0.89
    return m


def make(name, mat, col, verts, faces, uv=None, mask=None, smooth=False):
    g = bpy.data.meshes.new(name)
    g.from_pydata([blender(p) for p in verts], [], faces)
    g.update()
    g.materials.append(material(mat, col))
    if uv:
        layer = g.uv_layers.new(name="Chart")
        for loop in g.loops:
            a, b = uv[loop.vertex_index]
            layer.data[loop.index].uv = (a, 1 - b)
    if mask or mat == "Bed":
        if not mask:
            mask = [(0.0, 0.0, 0.0)] * len(verts)
        layer = g.color_attributes.new("Heat", type="FLOAT_COLOR", domain="POINT")
        for i, a in enumerate(mask):
            layer.data[i].color = (*a, 1.0)
        g.color_attributes.active_color = layer
    if smooth:
        for p in g.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, g)
    bpy.context.collection.objects.link(ob)
    return ob


def log(name, start, stop, radius, seed, scorch, cut=-1, detail=1):
    origin = V(start)
    length = (V(stop) - origin).length
    axis = (V(stop) - origin).normalized()
    right = axis.cross(V((0, 1, 0))).normalized()
    up = right.cross(axis)
    count = round(110 * detail)
    steps = round(114 * detail)
    phase = seed * 2.717

    def section(t, j):
        a = tau * j / count
        x, y = cos(a), sin(a)
        if y < cut:
            y = cut + (y - cut) * 0.055 + 0.025 * sin(x * 7 + seed)
        z = t + 0.006 * sin(a * 5 + seed) * (0.5 - t) + 0.0014 * sin(a * 27)
        q = (t * length / 0.49 + 0.23 * seed, j / count + 0.141 * seed)
        h = float(relief[int(q[1] * 1024) % 1024, int(q[0] * 1024) % 1024])
        scale = (
            1
            + 0.043 * sin(a * 3 + phase)
            + 0.029 * cos(a * 7 + 3 * t)
            + 0.027 * sin(a * 11 + phase + t)
            + 0.025 * cos(10 * t + phase)
        )
        # Uneven spalling and a strip of exposed wood near the sawn end.
        raw = (
            clip((0.225 - t + 0.057 * sin(a * 4 + 1.8) + 0.017 * h) * 27) if name == "Bridge" else 0
        )
        scale += 0.0145 * h * (1 - 0.9 * raw) - 0.087 * raw
        scale -= 0.098 * clip((0.034 - min(t, 1 - t)) / 0.034) * scorch
        scale -= 0.13 * exp(-(((a - 1.05) / 0.048) ** 2)) * exp(-9 * t)
        return right * x * scale + up * y * scale, (x, y), q, z, raw

    verts = []
    faces = []
    uv = []
    mask = []
    for i in range(steps + 1):
        t = i / steps
        for j in range(count + 1):
            dp, xy, q, z, raw = section(t, j)
            verts.append(origin + axis * (z * length) + dp * radius)
            uv.append(q)
            mask.append((raw, scorch, t))
            k = len(verts) - 1
            if i * j:
                faces.append((k - count - 2, k - 1, k, k - count - 1))
    make(name, "Char", (0.085, 0.04, 0.017), verts, faces, uv, mask, True)
    for side in (0, 1):
        verts = [origin + axis * (length * side)]
        uv = [(0.5, 0.5)]
        mask = [(0, scorch, 0.5)]
        faces = []
        for i in range(1, 10):
            f = i / 9
            for j in range(count):
                dp, xy, q, z, raw = section(side, j)
                a = tau * j / count
                # Recess the centre of the deep radial check into the end grain.
                check = exp(-(((a - 1.05) / 0.045) ** 2)) * f
                recess = (
                    (1 - 2 * side) * (0.00032 * sin(17 * a + f * 5) + 0.009 * check) * sin(f * pi)
                )
                verts.append(
                    origin + axis * (length * (side + (z - side) * f) + recess) + dp * (radius * f)
                )
                uv.append((0.5 + 0.427 * f * dp.dot(right), 0.5 + 0.427 * f * dp.dot(up)))
                mask.append((f, scorch, seed * 0.071))
                k = len(verts) - 1
                nxt = k + 1 if j < count - 1 else k - count + 1
                face = (0, k, nxt) if i == 1 else (k - count, k, nxt, nxt - count)
                faces.append(face[::-1] if side else face)
        make(name + " cut " + str(side), "Heart", (0.30, 0.125, 0.04), verts, faces, uv, mask, True)


log("Hearth split", (0.117, 0.104, 0.219), (-0.11, 0.128, -0.192), 0.111, 1, 0.26, -0.55)
log("Bridge", (-0.209, 0.159, 0.19), (0.235, 0.345, -0.11), 0.087, 2, 0.47)
log("Back split", (-0.253, 0.28, -0.120), (0.181, 0.392, -0.219), 0.071, 3, 0.76, -0.72, 0.73)
log("Cradle", (0.247, 0.136, -0.035), (0.20, 0.188, -0.243), 0.078, 4, 0.82, -0.97, 0.56)
log("Coal", (-0.186, 0.058, 0.191), (-0.013, 0.058, 0.171), 0.038, 5, 0.98, -0.9, 0.45)
log("Stump", (-0.252, 0.091, 0.08), (-0.178, 0.174, -0.228), 0.089, 7, 0.9, -0.77, 0.55)


# Firebrick, staggered joints and narrow projecting iron lip.
def brick(pos, size, mat="Firebrick", edge=0.005):
    x, y, z = pos
    a, b, c = size
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co.x *= a
        v.co.y *= b
        v.co.z *= c
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=edge, segments=2, affect="EDGES")
    bm.verts.index_update()
    vs = [
        V(pos) + v.co + V((u(-0.001, 0.001), u(-0.001, 0.001), u(-0.001, 0.001))) for v in bm.verts
    ]
    fs = [tuple(v.index for v in f.verts) for f in bm.faces]
    make(mat, mat, (0.13, 0.085, 0.057), vs, fs)
    bm.free()


for i in range(7):
    height = 0.188
    y = i * height + 0.088
    off = 0.142 if i % 2 else -0.11
    for lo, hi in [(-0.36, off), (off, 0.36)]:
        brick(
            ((lo + hi) / 2, y, -0.335 + u(-0.005, 0.005)), (hi - lo - 0.002, height - 0.003, 0.052)
        )
    for sign in [-1, 1]:
        brick((sign * (0.354 + u(-0.003, 0.003)), y, -0.022), (0.062, height - 0.002, 0.58))
brick((0, 1.255, -0.05), (0.86, 0.08, 0.68))
brick((0, -0.03, -0.033), (0.86, 0.069, 0.72), "Iron")
brick((0, -0.16, 0.279), (0.99, 0.225, 0.089), "Iron", 0.012)
for sign in [-1, 1]:
    brick((sign * 0.429, 0.52, 0.26), (0.21, 1.56, 0.113), "Iron", 0.012)


# Continuous ash base below the loose cinders.
def bed(x, z):
    return (
        0.022
        + 0.013 * sin(29 * x + z) * cos(18 * z - 6 * x)
        + 0.007 * sin(90 * z + 17 * x)
        + 0.004 * cos(157 * x + 86 * z)
        + 0.023 * clip((-z + 0.10) * 5)
    )


verts = []
faces = []
for i in range(103):
    for j in range(90):
        x = -0.335 + i * 0.67 / 102
        z = -0.308 + j * 0.611 / 89
        verts.append((x, bed(x, z) + u(-0.006, 0.006), z))
        k = len(verts) - 1
        if i * j:
            faces.append((k - 91, k - 90, k, k - 1))
make("Bank", "Bed", (0.15, 0.09, 0.056), verts, faces)
verts = []
faces = []
mask = []
bm = bmesh.new()
bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
bm.verts.index_update()
pattern = [tuple(v.index for v in f.verts) for f in bm.faces]
for i in range(2980):
    x = u(-0.317, 0.317)
    z = u(-0.28, 0.29) if i < 880 else u(0.14, 0.299)
    size = u(0.008, 0.031) if i < 470 and z < 0.22 else u(0.0017, 0.0097)
    y = bed(x, z) + size * u(-0.06, 0.62) + u(0, 0.002)
    p = V((x, y, z))
    scale = V((size * u(0.64, 1.46), size * u(0.34, 0.81), size * u(0.75, 1.38)))
    k = len(verts)
    color = (r.random(), r.random(), r.random())
    for v in bm.verts:
        a, b, c = v.co
        verts.append(p + V((scale.x * a, scale.y * b, scale.z * c)) * u(0.55, 1.41))
        mask.append(color)
    faces.extend([tuple(k + i for i in f) for f in pattern])
bm.free()
make("Clinker", "Cinder", (0.18, 0.14, 0.114), verts, faces, mask=mask, smooth=True)
# Bake short-range contact occlusion from the actual pile. The third
# channel is independent of the two material masks and fire animation.
from mathutils.bvhtree import BVHTree

scene = bpy.context.scene
points = []
polygons = []
for ob in scene.objects:
    first = len(points)
    points.extend(v.co.copy() for v in ob.data.vertices)
    polygons.extend(tuple(i + first for i in f.vertices) for f in ob.data.polygons)
tree = BVHTree.FromPolygons(points, polygons)
dirs = []
for i in range(16):
    h = (i + 0.5) / 16
    a = i * 2.39996
    dirs.append(V((cos(a) * h**0.5, sin(a) * h**0.5, (1 - h) ** 0.5)))
for ob in scene.objects:
    mesh = ob.data
    if "Heat" not in mesh.color_attributes:
        continue
    data = mesh.color_attributes["Heat"].data
    for v in mesh.vertices:
        normal = v.normal
        start = v.co + normal * 0.00046
        rot = normal.to_track_quat("Z", "Y")
        blocked = 0.0
        for d in dirs:
            dist = tree.ray_cast(start, rot @ d, 0.093)[3]
            if dist is not None:
                blocked += 0.011 / (0.011 + dist)
        data[v.index].color[2] = clip(1.0 - 1.27 * blocked / len(dirs))
    print("Contact", ob.name, flush=True)

bpy.ops.object.camera_add(location=(0, -1.13, 0.44))
scene.camera = bpy.context.object
scene.camera.rotation_euler = ((pi / 2 - 0.012), 0, 0)
scene.camera.data.sensor_fit = "VERTICAL"
scene.camera.data.angle_y = 1.082
scene.render.resolution_x = 540
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(base / "hearth.blend"), compress=True)
for mat in bpy.data.materials:
    objs = [o for o in scene.objects if o.type == "MESH" and o.data.materials[0] == mat]
    if not objs:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
bpy.ops.export_scene.gltf(
    filepath=str(dest / "hearth.glb"),
    export_format="GLB",
    export_vertex_color="ACTIVE",
    export_animations=False,
    export_cameras=False,
)
