"""Shrine and reef in metres. Blender +Y runs uphill."""

from pathlib import Path
from math import pi, tau, sin, cos
import random, sys
import bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

base = Path(__file__).resolve().parent
sys.path.insert(0, str(base))
from approach import gates, lamps, steps, level, temple, post_lean

dest = base.parents[1] / "web/scenes/shrine"
dest.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rand = random.Random(211)
u, pick = rand.uniform, rand.choice
mats = {}


def paint(name, color):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*color, 1)
    node = mat.node_tree.nodes["Principled BSDF"]
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Roughness"].default_value = 0.88
    mats[name] = mat
    return name


red = paint("Lacquer", (0.59, 0.052, 0.016))
shade = paint("Old red", (0.31, 0.033, 0.009))
cap = paint("Bronze", (0.038, 0.082, 0.069))
gold = paint("Brass", (0.55, 0.24, 0.046))
dark = paint("Soot", (0.062, 0.040, 0.023))
rock = paint("Basalt", (0.155, 0.179, 0.144))
stone = paint("Granite", (0.385, 0.361, 0.266))
moss = paint("Greenstone", (0.177, 0.215, 0.103))
sand = paint("Sand", (0.334, 0.304, 0.207))
reed = paint("Kelp", (0.125, 0.202, 0.050))
leaf = paint("Red algae", (0.368, 0.070, 0.032))
warm = paint("Amber", (1, 0.42, 0.069))
mats[warm].node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (
    1,
    0.42,
    0.069,
    1,
)
mats[warm].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 3
root = bpy.context.scene.collection
objects = []


def start(name):
    global group
    group = bpy.data.collections.new(name)
    root.children.link(group)


def shape(name, mat, verts, faces, edge=0, transform=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mats[mat])
    if transform is not None:
        mesh.transform(transform)
    mesh.update()
    if edge:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.bevel(
            bm, geom=list(bm.edges), offset=edge, segments=1, affect="EDGES", clamp_overlap=True
        )
        bm.to_mesh(mesh)
        bm.free()
    obj = bpy.data.objects.new(name, mesh)
    group.objects.link(obj)
    objects.append(obj)
    return obj


def loft(name, mat, rings, edge=0, tr=None):
    n, k = len(rings[0]), len(rings)
    f = [tuple(reversed(range(n))), tuple(range(n * (k - 1), n * k))]
    for j in range(k - 1):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            f.append((a, b, b + n, a + n))
    return shape(name, mat, sum(rings, []), f, edge, tr)


def rect(x, y, z, w, d):
    return [(x + sx * w / 2, y + sy * d / 2, z) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def box(name, mat, x, y, z, w, d, h, e=0.012, tr=None):
    return loft(name, mat, [rect(x, y, z, w, d), rect(x, y, z + h, w, d)], e, tr)


def pillar(name, mat, x, y, profile, n=24, tr=None):
    return loft(
        name,
        mat,
        [
            [(x + r * cos(tau * i / n), y + r * sin(tau * i / n), z) for i in range(n)]
            for z, r in profile
        ],
        0,
        tr,
    )


def roof(name, mat, x, y, z, w, d, h, lift, tr=None):
    # Vertical sections across a swept, upswept beam.
    v = []
    f = []
    for i in range(21):
        q = i / 10 - 1
        for side, up in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
            v.append(
                (
                    x + q * (w - 0.13 * (1 - up)) / 2,
                    y + side * d * (0.44 + 0.06 * up),
                    z + up * h + lift * q**4,
                )
            )
        if i:
            for j in range(4):
                a = (i - 1) * 4 + j
                b = (i - 1) * 4 + (j + 1) % 4
                f.append((a, b, b + 4, a + 4))
    f.extend([(3, 2, 1, 0), (80, 81, 82, 83)])
    shape(name, mat, v, f, 0.012, tr)


# The landings set the elevations of the three gates and the sanctuary.
def floor_z(x, y):
    ridge = max(0, min(1, (10 - abs(x)) / 7))
    return level(y) * ridge - 0.43 - 0.082 * abs(x) + 0.11 * sin(y * 1.25 + x) * sin(x * 1.7)


start("01 Approach")
shore_proxy = []
for j, (a, b) in enumerate(zip([-9] + steps, steps + [37])):
    z = level(a)
    rows = max(1, round((b - a) / 0.76))
    for k in range(rows):
        y = a + (b - a) * (k + 0.5) / rows
        begin = len(objects)
        edges = [-1.86, u(-1.12, -0.71), u(-0.4, 0.34), u(0.69, 1.15), 1.86]
        for i, (l, r) in enumerate(zip(edges, edges[1:])):
            box(
                "Tread",
                stone if rand.random() < 0.83 else rock,
                (l + r) / 2,
                y,
                z - 0.31,
                r - l - 0.012,
                (b - a) / rows - 0.012,
                0.31 + u(-0.017, 0.012),
                u(0.019, 0.043),
            )
        for side in [-1, 1]:
            box(
                "Retainer",
                rock,
                side * 1.96,
                y,
                z - 1.18,
                0.43,
                (b - a) / rows - 0.012,
                1.23 + u(-0.035, 0.045),
                0.042,
            )
        if y < temple:
            shore_proxy.extend(objects[begin:])
    core = box("Stair core", rock, 0, (a + b) * 0.5, z - 1.35, 3.7, b - a, 1)
    if b <= temple:
        shore_proxy.append(core)
for side in [-1, 1]:
    for i in range(7):
        box(
            "Side path",
            rock if i % 3 == 2 else stone,
            side * (2.32 + i * 0.69),
            3.93 + i * 0.07,
            0.46 - 0.12 * i,
            0.684,
            1.32,
            0.54,
            0.048,
        )
start("02 Torii")
gate_proxy = []
for idx, (y, s) in enumerate(gates):
    first = len(objects)
    tr = Matrix.Translation((0, y, level(y))) @ Matrix.Scale(s, 4)
    for x in [-1.99, 1.99]:
        post = tr.copy()
        post[0][2] = s * post_lean * (1 if x < 0 else -1)
        pillar("Plinth", rock, x, 0, [(-0.48, 0.54), (0.13, 0.54), (0.19, 0.48)], tr=post)
        pillar("Collar", cap, x, 0, [(0.19, 0.362), (0.45, 0.362), (0.48, 0.326)], tr=post)
        pillar(
            "Hashira",
            red,
            x,
            0,
            [(0.42 + 0.435 * i, 0.332 - 0.005 * i) for i in range(11)],
            32,
            post,
        )
        pillar(
            "Neck",
            shade,
            x,
            0,
            [(4.58, 0.312), (4.71, 0.312), (4.83, 0.405), (4.91, 0.405)],
            tr=post,
        )
        box("Wedge", shade, x, 0, 3.978, 1.08, 0.19, 0.10, 0.01, post)
    box("Nuki", red, 0, 0, 3.60, 6.03, 0.29, 0.392, 0.022, tr)
    box("Gakuzuka", shade, 0, 0, 3.98, 0.47, 0.215, 0.83, 0.022, tr)
    roof("Shimaki", red, 0, 0, 4.75, 6.43, 0.55, 0.30, 0.345, tr)
    roof("Kasagi", shade, 0, 0, 5.04, 6.84, 0.74, 0.16, 0.38, tr)
    roof("Copper cap", cap, 0, 0, 5.19, 6.96, 0.81, 0.122, 0.39, tr)
    if idx == 0:
        gate_proxy.extend(objects[first:])


def lantern(x, y, z, s, fallen=False):
    tr = Matrix.Translation((x, y, z)) @ Matrix.Rotation(u(-0.14, 0.14), 4, "Z")
    if fallen:
        tr = tr @ Matrix.Rotation(1.40, 4, "X")
    tr = tr @ Matrix.Scale(s, 4)

    def block(name, mat, z, w, h):
        box(name, mat, 0, 0, z, w, w, h, 0.016, tr)

    block("Foot", rock, -0.21, 0.71, 0.35)
    block("Base", stone, 0.135, 0.585, 0.129)
    loft(
        "Stem",
        stone,
        [
            rect(0, 0, h, w, w)
            for h, w in [(0.26, 0.41), (0.38, 0.262), (0.77, 0.22), (0.91, 0.403)]
        ],
        0.012,
        tr,
    )
    block("Gallery", rock, 0.90, 0.594, 0.12)
    block("Firebox", dark if fallen else warm, 1.025, 0.356, 0.386)
    for i in [-1, 1]:
        for j in [-1, 1]:
            box("Corner", stone, i * 0.194, j * 0.194, 1.01, 0.073, 0.073, 0.414, 0.008, tr)
    loft(
        "Canopy",
        moss,
        [
            rect(0, 0, h, w, w)
            for h, w in [(1.41, 0.68), (1.49, 0.752), (1.55, 0.525), (1.72, 0.187)]
        ],
        0.014,
        tr,
    )
    pillar(
        "Finial",
        stone,
        0,
        0,
        [(1.71, 0.114), (1.78, 0.066), (1.844, 0.119), (1.925, 0.086), (1.979, 0.012)],
        12,
        tr,
    )


start("03 Lanterns")
for i, y in enumerate(lamps):
    for side in [-1, 1]:
        yy = y + (0.39 if side == 1 and not i else 0.04 * side)
        # The detailed version is loaded separately by the browser.
        if i == 0 and side == -1:
            u(-0.14, 0.14)  # preserve the seeded arrangement of subsequent scenery
            continue
        lantern(
            side * (1.405 if i == 0 else 1.67), yy, level(yy), 1.03 if i == 0 else u(0.77, 0.94)
        )
lantern(-3.86, 4.21, 0.88, 0.91, True)

start("04 Sanctuary")
z = level(31)
box("Stylobate", rock, 0, 31, z - 0.82, 8, 6, 1.20, 0.07)
box("Hall", shade, 0, 31, z + 0.38, 5.65, 4, 3.62, 0.03)
for x in [-1.42, 0, 1.42]:
    box("Doors", dark, x, 28.935, z + 0.47, 1.32, 0.15, 2.68)
    for i in [-1, 1]:
        box("Screen", gold, x + i * 0.312, 28.845, z + 1.65, 0.53, 0.07, 0.932)
box("Crossbeam", dark, 0, 28.61, z + 3.24, 7.44, 0.42, 0.39)
box("Lintel", red, 0, 28.61, z + 3.21, 7.59, 0.50, 0.12)
for y in [28.57, 33.43]:
    for x in [-3, -1, 1, 3]:
        pillar("Pillar", red, x, y, [(z + 0.38, 0.178), (z + 3.89, 0.159)])
    for x in [-1.96, 1.96]:
        box("Lamp", warm, x, y, z + 1.31, 0.36, 0.34, 0.64)
# Curved roof sweeping up at the corners.
loft(
    "Hipped roof",
    cap,
    [
        [(x * w, y * d + 31, z + h) for x, y in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
        for w, d, h in [
            (4.49, 3.64, 3.77),
            (4.51, 3.65, 4.08),
            (3.1, 1.7, 4.62),
            (2.79, 0.085, 5.98),
        ]
    ],
)
roof("Ridge", cap, 0, 31, z + 5.89, 6.57, 0.43, 0.30, 0.32)
for dy in [-3.6, 3.6]:
    roof("Eave", cap, 0, 31 + dy, z + 3.67, 9.64, 0.63, 0.29, 0.49)
    roof("Frieze", shade, 0, 31 + dy, z + 3.43, 8.99, 0.51, 0.24, 0.39)

start("05 Seabed")
verts = []
faces = []
for j in range(92):
    for i in range(55):
        x, y = i - 27, j - 40
        verts.append((x, y, floor_z(x, y) + u(-0.13, 0.12) - max(0, -9 - y) * 0.50))
        if i and j:
            a = j * 55 + i
            faces.append((a - 56, a - 55, a, a - 1))
shelf = shape("Sand shelf", sand, verts, faces)


def outcrop(x, y, z, w, d, h, mat):
    n = pick([6, 7, 8])
    ring = [(cos(tau * i / n) * u(0.78, 1.1), sin(tau * i / n) * u(0.79, 1.13)) for i in range(n)]
    rings = []
    for v, r in [(-0.61, 0.77), (0.04, 1), (0.51, 0.72), (0.68, 0.35)]:
        rings.append(
            [
                (
                    x + a * r * w + u(-0.07, 0.07) * w,
                    y + b * r * d + u(-0.06, 0.06) * d,
                    z + (v + u(-0.115, 0.115)) * h,
                )
                for a, b in ring
            ]
        )
    piece = loft("Reef", mat, rings)
    if (-6 < y < 2.3 and abs(x) < 3.34) or (2.3 <= y < temple and abs(x) < 5.8):
        shore_proxy.append(piece)


for side in [-1, 1]:
    for i in range(130):
        y = u(-6, 35)
        x = side * u(2.48, 6.5)
        if 1.36 < y < 6.0:
            continue
        r = min((abs(x) - 1.81), u(0.46, 2.22))
        outcrop(
            x,
            y,
            floor_z(x, y) + 0.32,
            r,
            r * u(0.68, 1.42),
            r * u(0.64, 1.59),
            pick([rock, rock, moss]),
        )
    for i in range(39):
        y = u(-5, 41)
        x = side * u(8.9, 16)
        outcrop(x, y, floor_z(x, y), u(1.6, 4.6), u(2.3, 4.8), u(4.5, 13), rock)
    for i in range(130):
        y = u(-4, 26)
        x = side * u(1.42, 2.17)
        r = u(0.06, 0.28)
        outcrop(x, y, level(y) + 0.016, r, r * 0.91, r * 0.73, pick([rock, moss, stone]))

for j in range(11):
    x = pick([-1, 1]) * u(5.4, 13.6)
    outcrop(x, u(-17, -10), -2, u(1.7, 3.6), u(2, 4), u(3, 8), rock)
start("06 Seagrass masses")
for j in range(105):
    x = pick([-1, 1]) * u(1.77, 3.15)
    y = u(-4, 23)
    z = level(y) - 0.099
    v = []
    f = []
    for i in range(11):
        a = u(0, tau)
        b = u(0.15, 0.61)
        h = u(0.34, 1.24)
        w = u(0.037, 0.115)
        for k in range(6):
            t = k / 5
            c = (b * t**1.41) + 0.056 * sin(5 * t)
            for p in (-1, 1):
                r = p * w * (1 - t * t * 0.98)
                v.append(
                    (x + c * cos(a) - r * sin(a) + 0.11 * t, y + c * sin(a) + r * cos(a), z + t * h)
                )
            if k:
                end = len(v) - 1
                f.append((end - 3, end - 2, end, end - 1))
    clump = shape("Fronds", pick([leaf, reed, reed, reed]), v, f)
    # Keep vegetation clear of the footings.
    if any((abs(px) - 2.02) ** 2 + (py - 3.42) ** 2 < 0.52**2 for px, py, pz in v):
        gate_proxy.append(clump)
    else:
        shore_proxy.append(clump)

# Hang vegetation from the rim.
first = len(objects)
for j in range(27):
    x = u(-3.22, 3.22)
    y = 3.42 + pick([-0.36, 0.36])
    z = level(3.42) + 5.28 + 0.38 * (x / 3.41) ** 4
    if abs(x) < 0.62:
        continue
    outcrop(x, y, z, 0.34, 0.155, u(0.09, 0.29), moss)
    v = []
    f = []
    for i in range(rand.randint(3, 6)):
        h = u(0.19, 1.14)
        w = u(0.011, 0.034)
        b = u(-0.23, 0.23)
        for k in range(6):
            t = k / 5
            for side in (-1, 1):
                v.append(
                    (
                        x + b + side * w * (1 - 0.86 * t) + 0.037 * sin(k * 1.8 + i) + 0.065 * t,
                        y + (0.095 + 0.06 * sin(k + i)) * (1 if y > 3.42 else -1),
                        z - t * h,
                    )
                )
            if k:
                a = len(v) - 1
                f.append((a - 3, a - 2, a, a - 1))
    shape("Drapes", reed, v, f)
gate_proxy.extend(objects[first:])
for side in [-1, 1]:
    for j in range(6):
        x = side * u(1.04, 1.33)
        y = u(-2.69, -1.9)
        outcrop(x, y, 0.008, 0.29, 0.34, 0.32, rock)
        v = []
        f = []
        for i in range(14):
            h = u(0.14, 0.71)
            w = u(0.02, 0.065)
            b = u(-0.4, 0.39)
            for k in range(6):
                t = k / 5
                for a in (-1, 1):
                    v.append(
                        (
                            x + b * t**1.36 + a * w * (1 - 0.96 * t * t) + 0.031 * sin(k + i),
                            y + 0.12 * cos(k * 0.5 + i),
                            t * h,
                        )
                    )
                if k:
                    a = len(v) - 1
                    f.append((a - 3, a - 2, a, a - 1))
        shore_proxy.append(shape("Fronds", pick([leaf, reed]), v, f))
# Replace the layout proxies after scattering to preserve the random sequence.
from reef import populate

removed = set(gate_proxy + shore_proxy)
removed.update(
    o
    for o in objects
    if o.name.startswith(("Side path", "Tread", "Retainer", "Stair core"))
    or o.users_collection[0].name.startswith(("02 ", "03 ", "04 "))
)
objects = [o for o in objects if o not in removed]
for o in removed:
    bpy.data.objects.remove(o, do_unlink=True)
shore_proxy.clear()
gate_proxy.clear()
populate(start, box, loft, pillar, roof, outcrop, shape, paint)

# Low-frequency contact occlusion for the layout, packed in vertex colors.
verts = []
faces = []
for obj in objects:
    offset = len(verts)
    verts.extend(v.co.copy() for v in obj.data.vertices)
    faces.extend([offset + i for i in p.vertices] for p in obj.data.polygons)
tree = BVHTree.FromPolygons(verts, faces)
print("Layout", len(objects), len(verts), len(faces), flush=True)
rays = [Vector((cos(i * 2.4), sin(i * 2.4), u(-0.55, 1.5))).normalized() for i in range(20)]
for obj in objects:
    mesh = obj.data
    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="POINT")
    scale = u(0.80, 1.08)
    for vert in mesh.vertices:
        p = vert.co + vert.normal * 0.029
        weight = 0
        hidden = 0
        for ray in rays:
            dot = vert.normal.dot(ray)
            if dot <= 0:
                continue
            weight += dot
            d = tree.ray_cast(p, ray, 1.34)[3]
            if d is not None:
                hidden += dot * (1 - d / 1.34)
        a = min(1, scale * (1 - 0.91 * hidden / max(0.01, weight)))
        attr.data[vert.index].color = (a, a, a, 1)
    mesh.color_attributes.active_color = attr
# Keep editable parts in Blender. Batch the browser export per collection/material.
scene = bpy.context.scene
scene.world = bpy.data.worlds.new("Sea")
scene.world.color = (0.07, 0.18, 0.21)
bpy.ops.object.camera_add(location=(0, -5.03, 0.98))
cam = bpy.context.object
cam.rotation_euler = (pi / 2 + 0.1545, 0, 0)
cam.data.sensor_fit = "VERTICAL"
cam.data.angle_y = 79 * pi / 180
scene.camera = cam
scene.render.resolution_x = 540
scene.render.resolution_y = 1080
scene.render.resolution_percentage = 100
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(base / "reef.blend"), compress=True)
# Keep a fine grid near shore. The outer shelf runs out into the fog.
grid = shelf.data
knots = [i for i in range(55) if abs(i - 27) <= 7 or i % 4 == 0 or i == 54]
bands = [j for j in range(92) if -10 <= j - 40 <= 33 or j % 4 == 0 or j == 91]
chosen = [j * 55 + i for j in bands for i in knots]
coords = [grid.vertices[i].co.copy() for i in chosen]
colors = [tuple(grid.color_attributes["Color"].data[i].color) for i in chosen]
m = len(knots)
faces = [(a - m - 1, a - m, a, a - 1) for a in range(m + 1, len(chosen)) if a % m]
grid.clear_geometry()
grid.from_pydata(coords, [], faces)
grid.update()
attr = grid.color_attributes.get("Color") or grid.color_attributes.new(
    name="Color", type="BYTE_COLOR", domain="POINT"
)
for item, c in zip(attr.data, colors):
    item.color = c
grid.color_attributes.active_color = attr
bpy.ops.object.select_all(action="DESELECT")
for group in root.children:
    for name in mats:
        parts = [o for o in group.objects if o.type == "MESH" and o.data.materials[0].name == name]
        if not parts:
            continue
        for o in parts:
            o.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        if len(parts) > 1:
            bpy.ops.object.join()
        parts[0].name = group.name + " " + name
        parts[0].select_set(False)
bpy.ops.export_scene.gltf(
    filepath=str(dest / "approach.glb"),
    export_format="GLB",
    export_vertex_color="ACTIVE",
    export_cameras=False,
    export_animations=False,
)
