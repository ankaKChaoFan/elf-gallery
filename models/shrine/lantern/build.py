"""Build the first forecourt tōrō. Blender Z up, metres, camera faces +Y."""

import bpy, bmesh, sys, random
from pathlib import Path
from math import cos, sin, pi, tau, ceil
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

here = Path(__file__).resolve().parent
dest = here.parents[2] / "web/scenes/lantern"
dest.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(here))
sys.path.insert(0, str(here.parent))
from fronds import bind
from granite import generate, diffuser

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
noise.seed_set(812)
rng = random.Random(582)
u = rng.uniform


def clamp(v):
    return min(1, max(0, v))


def field(p, s):
    return noise.noise(p * s, noise_basis="PERLIN_NEW")


def material(name, color, rough=0.72, metal=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    node = m.node_tree.nodes.get("Principled BSDF")
    node.inputs["Base Color"].default_value = (*color, 1)
    node.inputs["Metallic"].default_value = metal
    node.inputs["Roughness"].default_value = rough
    return m


stone = material("Tidal granite", (0.37, 0.35, 0.29))
metal = material("Verdigris", (0.064, 0.084, 0.055), 0.45, 0.58)
rim = material("Exposed copper", (0.38, 0.159, 0.046), 0.42, 0.60)
glass = material("Oil screen", (0.063, 0.039, 0.026), 0.75)
shell = material("Acorn shells", (0.55, 0.415, 0.282))
gill = material("Apertures", (0.035, 0.027, 0.018))
kelp = material("Brown kelp", (0.125, 0.156, 0.028))
rust = material("Dulse", (0.27, 0.055, 0.029))
glass_node = glass.node_tree.nodes["Principled BSDF"]
diffuser(here / "diffuser.png")
falloff = glass.node_tree.nodes.new("ShaderNodeTexImage")
falloff.location = (-500, 160)
falloff.image = bpy.data.images.load(str(here / "diffuser.png"))
glass.node_tree.links.new(falloff.outputs[0], glass_node.inputs["Emission Color"])
glass_node.inputs["Emission Strength"].default_value = 3.8

if "--textures" in sys.argv or not (here / "granite.png").exists():
    generate(here)
nodes = stone.node_tree.nodes
links = stone.node_tree.links
bs = nodes["Principled BSDF"]


def texture(file, y, srgb=False):
    node = nodes.new("ShaderNodeTexImage")
    node.image = bpy.data.images.load(str(here / file))
    node.image.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
    node.location = (-950, y)
    return node.outputs[0]


color = texture("granite.png", 490, True)
normal = nodes.new("ShaderNodeNormalMap")
normal.location = (-425, -400)
links.new(texture("granite-n.png", -350), normal.inputs["Color"])
links.new(normal.outputs[0], bs.inputs["Normal"])
sep = nodes.new("ShaderNodeSeparateColor")
sep.location = (-416, -80)
links.new(texture("granite-orm.png", 50), sep.inputs[0])
links.new(sep.outputs[1], bs.inputs["Roughness"])
links.new(sep.outputs[2], bs.inputs["Metallic"])
tint = nodes.new("ShaderNodeVertexColor")
tint.layer_name = "Patina"
tint.location = (-670, 260)
blend = nodes.new("ShaderNodeMixRGB")
blend.blend_type = "MULTIPLY"
blend.inputs[0].default_value = 1
blend.location = (-320, 420)
links.new(color, blend.inputs[1])
links.new(tint.outputs["Color"], blend.inputs[2])
links.new(blend.outputs[0], bs.inputs["Base Color"])

parts = []


def layer(title):
    global group
    group = bpy.data.collections.new(title)
    scene.collection.children.link(group)


def mesh(name, mat, v, f, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(v, [], f)
    data.materials.append(mat)
    data.update()
    ob = bpy.data.objects.new(name, data)
    group.objects.link(ob)
    parts.append(ob)
    if smooth:
        for p in data.polygons:
            p.use_smooth = True
    return ob


def bridge(rings):
    k, n = len(rings), len(rings[0])
    faces = [tuple(reversed(range(n))), tuple(range(n * (k - 1), n * k))]
    for j in range(k - 1):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    return sum(rings, []), faces


# A profile is (elevation, half-width, optional corner lift). Points are cast
# along the perimeter. Eaves and ledges have real, irregular fracture planes.
def carve(
    name, profile, power=9, n=88, chip=(), center=(0, 0), grain=0.003, spacing=0.024, flutes=0
):
    path = []
    for z, r, *lift in profile:
        pt = Vector((z, r, lift[0] if lift else 0))
        if path:
            last = path[-1]
            count = ceil((pt - last).length / spacing)
            path.extend(last.lerp(pt, i / count) for i in range(1, count))
        path.append(pt)
    rings = []
    for z, r, lift in path:
        ring = []
        for i in range(n):
            a = i * tau / n
            x, y = cos(a), sin(a)
            fac = (abs(x) ** power + abs(y) ** power) ** (-1 / power)
            h = z + lift * (abs(sin(2 * a)) ** 5)
            if flutes:
                r0 = r * (1 + 0.053 * cos(flutes * a))
            else:
                r0 = r
            p = Vector((x * r0 * fac, y * r0 * fac, h))
            p.x += center[0]
            p.y += center[1]
            p += grain * (
                noise.noise_vector(p * 14)
                + noise.noise_vector(p * 46) * 0.54
                + noise.noise_vector(p * 103) * 0.32
            )
            ring.append(tuple(p))
        rings.append(ring)
    v, f = bridge(rings)
    ob = mesh(name, stone, v, f, True)
    ob.data.polygons[0].use_smooth = ob.data.polygons[1].use_smooth = False
    if chip:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        for sx, sy, stop, grade in chip:
            # Cut the full silhouette, closing it with a rough fracture surface.
            normal = Vector((sx, sy, -grade)).normalized()
            pivot = Vector((stop / sx, 0, profile[1][0]))
            bmesh.ops.bisect_plane(
                bm,
                geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                dist=0.00001,
                plane_co=pivot,
                plane_no=normal,
                clear_outer=True,
            )
            border = [e for e in bm.edges if e.is_boundary]
            caps = bmesh.ops.holes_fill(bm, edges=border, sides=0)["faces"]
            for face in caps:
                face.smooth = False
                for e in face.edges:
                    e.smooth = False
            fragments = bmesh.ops.triangulate(bm, faces=caps)["faces"]
            edges = dict.fromkeys(
                e for face in fragments for e in face.edges if e.calc_length() > 0.045
            )
            if edges:
                bmesh.ops.subdivide_edges(bm, edges=list(edges), cuts=2)

            for v in bm.verts:
                q = v.co
                if abs((q - pivot).dot(normal)) < 0.00003:
                    q += (
                        normal
                        * grain
                        * (3.15 * field(q, 17) + 1.58 * field(q, 48) + 0.82 * field(q, 104))
                    )
        bm.normal_update()
        bm.to_mesh(ob.data)
        bm.free()
        ob.data.update()
    return ob


layer("01 | Foot and plinth")
carve(
    "Foundation",
    [
        (-0.045, 0.302),
        (0.012, 0.348),
        (0.095, 0.345),
        (0.118, 0.336),
        (0.139, 0.311),
        (0.141, 0.263),
    ],
    12,
    chip=[(-1, -1, 0.539, 0.18), (1, 1, 0.567, -0.14)],
    grain=0.007,
)
carve(
    "Lower moulding",
    [
        (0.134, 0.263),
        (0.148, 0.289),
        (0.174, 0.286),
        (0.184, 0.275),
        (0.216, 0.218),
        (0.237, 0.204),
        (0.255, 0.21),
        (0.274, 0.207),
        (0.281, 0.174),
    ],
    chip=[(1, -1, 0.453, -0.12)],
    grain=0.0044,
)
layer("02 | Shaft")
carve(
    "Reeded foot",
    [
        (0.27, 0.139),
        (0.282, 0.167),
        (0.323, 0.167),
        (0.334, 0.149),
        (0.356, 0.136),
        (0.372, 0.145),
        (0.399, 0.142),
        (0.415, 0.127),
    ],
    4,
    flutes=8,
)
carve(
    "Waisted pillar",
    [
        (0.405, 0.124),
        (0.426, 0.124),
        (0.446, 0.113),
        (0.535, 0.102),
        (0.714, 0.099),
        (0.757, 0.106),
        (0.777, 0.12),
        (0.804, 0.121),
    ],
    5,
    64,
    chip=[(-1, -1, 0.151, 0.056)],
    spacing=0.017,
)
carve(
    "Neck",
    [
        (0.793, 0.117),
        (0.803, 0.139),
        (0.824, 0.142),
        (0.836, 0.13),
        (0.864, 0.152),
        (0.89, 0.183),
        (0.912, 0.211),
    ],
    4,
    flutes=8,
)
layer("03 | Platform")
carve(
    "Shoulder",
    [
        (0.903, 0.185),
        (0.917, 0.226),
        (0.933, 0.233),
        (0.948, 0.28),
        (0.967, 0.30),
        (1.021, 0.302),
        (1.038, 0.287),
        (1.04, 0.249),
    ],
    14,
    104,
    chip=[(-1, -1, 0.462, 0.1), (1, 1, 0.49, -0.28)],
    grain=0.0047,
    spacing=0.018,
)
carve(
    "Seat",
    [(1.029, 0.225), (1.051, 0.251), (1.08, 0.25), (1.095, 0.23), (1.096, 0.191)],
    13,
    grain=0.0027,
)
layer("04 | Chamber")
for x in (-0.186, 0.186):
    for y in (-0.186, 0.186):
        carve(
            "Jamb",
            [
                (1.087, 0.051),
                (1.115, 0.048),
                (1.13, 0.04),
                (1.397, 0.038),
                (1.418, 0.048),
                (1.444, 0.05),
            ],
            7,
            28,
            center=(x, y),
            grain=0.00186,
            spacing=0.018,
        )
carve(
    "Lintel",
    [(1.426, 0.216), (1.437, 0.249), (1.468, 0.249), (1.48, 0.231)],
    12,
    chip=[(1, -1, 0.397, 0.44)],
)
layer("05 | Swept canopy")
carve(
    "Kasa",
    [
        (1.459, 0.191),
        (1.467, 0.28, 0.014),
        (1.466, 0.369, 0.056),
        (1.479, 0.416, 0.085),
        (1.512, 0.425, 0.087),
        (1.549, 0.420, 0.082),
        (1.568, 0.394, 0.074),
        (1.581, 0.323, 0.052),
        (1.606, 0.247, 0.03),
        (1.643, 0.18, 0.017),
        (1.707, 0.109, 0.006),
        (1.722, 0.096),
    ],
    14,
    176,
    chip=[
        (1, -1, 0.565, 0.055),
        (1, -0.78, 0.462, 0.62),
        (0.68, -1, 0.53, -0.69),
        (1, -1, 0.687, -0.98),
        (-1, 1, 0.68, -0.04),
        (-1, -1, 0.755, -0.11),
    ],
    grain=0.0054,
    spacing=0.013,
)
layer("06 | Jewel")
carve(
    "Pedestal",
    [(1.705, 0.098), (1.72, 0.123), (1.748, 0.122), (1.76, 0.098), (1.782, 0.064)],
    2,
    64,
    grain=0.0023,
)
carve(
    "Hoju",
    [
        (1.768, 0.045),
        (1.789, 0.071),
        (1.818, 0.093),
        (1.852, 0.104),
        (1.894, 0.094),
        (1.923, 0.065),
        (1.95, 0.037),
        (1.992, 0.011),
        (1.995, 0.006),
    ],
    2,
    64,
    grain=0.0026,
    spacing=0.012,
)

# Recessed screens and openwork copper. A broken strip is missing on the back.
layer("07 | Window grilles")


def beam(name, a, b, r, mat, depth=None, tr=Matrix.Identity(4)):
    p, q = Vector(a), Vector(b)
    axis = (q - p).normalized()
    side = axis.cross(Vector((0, 1, 0))).normalized()
    offset = axis.cross(side)
    rings = []
    for v in (p, q):
        rings.append(
            [
                tuple(tr @ (v + side * i * r + offset * j * (depth or r)))
                for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))
            ]
        )
    return mesh(name, mat, *bridge(rings))


for face in range(4):
    tr = Matrix.Rotation(face * pi / 2, 4, "Z")

    def bar(x, z, X, Z, w=0.0033, y=-0.199, mat=metal):
        beam("Kumiko", (x, y, z + 1.26), (X, y, Z + 1.26), w, mat, 0.0045, tr)

    beam("Diffuser", (0, -0.165, 1.087), (0, -0.165, 1.439), 0.181, glass, 0.003, tr)
    for s in [-1, 1]:
        bar(s * 0.145, -0.173, s * 0.145, 0.173, 0.009)
        bar(-0.146, s * 0.162, 0.146, s * 0.162, 0.009)
        bar(s * 0.131, -0.154, s * 0.131, 0.154, 0.002, -0.205, rim)
        bar(-0.13, s * 0.148, 0.13, s * 0.148, 0.002, -0.205, rim)
    for i in [-1, 0, 1]:
        bar(i * 0.065, -0.156, i * 0.065, 0.156)
        bar(-0.137, i * 0.074, 0.137, i * 0.074)
    for i in range(4):
        for j in range(4):
            if face == 2 and i == 1 and j in (2, 3):
                continue
            x = (i - 1.5) * 0.065
            z = (j - 1.5) * 0.074
            # A small central diamond and diagonals at the four corners.
            for sx in (-1, 1):
                for sz in (-1, 1):
                    bar(x + sx * 0.0325, z, x, z + sz * 0.037, 0.00165, -0.197)
            if (i + j) % 2 == 0:
                bar(x - 0.0325, z - 0.037, x + 0.0325, z + 0.037, 0.0019, -0.197)
            else:
                bar(x - 0.0325, z + 0.037, x + 0.0325, z - 0.037, 0.0019, -0.197)

layer("08 | Encrustation")


def build_tree(objects):
    v = []
    f = []
    for ob in objects:
        k = len(v)
        v.extend(p.co.copy() for p in ob.data.vertices)
        f.extend([i + k for i in face.vertices] for face in ob.data.polygons)
    return BVHTree.FromPolygons(v, f)


stone_parts = [ob for ob in parts if ob.data.materials[0] == stone]
tree = build_tree(stone_parts)


def frame(n):
    a = n.orthogonal().normalized()
    return a, n.cross(a)


def colony(p, n, r):
    a, b = frame(n)
    rings = []
    phase = u(0, pi)
    for z, d in ((-0.19, 1.06), (0.41, 0.83), (0.72, 0.54), (0.66, 0.29)):
        ring = []
        for i in range(16):
            t = phase + i * tau / 16
            size = d * r * (1.10 if i % 2 else 0.86)
            ring.append(
                tuple(p + (a * cos(t) + b * sin(t)) * size + n * (z + u(-0.076, 0.076)) * r)
            )
        rings.append(ring)
    v, f = bridge(rings)
    ob = mesh("Balanus", shell, v, f)
    ob.data.materials.append(gill)
    ob.data.polygons[1].material_index = 1
    for face in ob.data.polygons[34:]:
        face.use_smooth = True


for point, count, spread in [
    ((-0.26, -0.39, 1.52), 53, 0.064),
    ((0.14, -0.40, 1.54), 13, 0.045),
    ((-0.402, -0.16, 1.565), 24, 0.041),
    ((0.397, 0.26, 1.56), 46, 0.046),
    ((0.22, 0.185, 1.16), 17, 0.034),
    ((-0.194, -0.223, 1.34), 17, 0.036),
    ((0.19, -0.294, 0.991), 26, 0.042),
    ((-0.081, -0.108, 0.46), 19, 0.042),
    ((-0.323, -0.157, 0.09), 31, 0.047),
    ((0.147, -0.34, 0.105), 34, 0.046),
    ((0.10, 0.264, 0.97), 20, 0.043),
]:
    placed = []
    for _ in range(count * 4):
        loc = Vector(point) + Vector(rng.gauss(0, spread) for _ in range(3))
        p, n, _, d = tree.find_nearest(loc)
        r = u(0.004, 0.017)
        if d > 0.10 or any((p - q).length < (r + size) * 0.77 for q, size in placed):
            continue
        placed.append((p, r))
        colony(p, n, r)
        if len(placed) >= count:
            break


def tuft(p, n, r):
    a, b = frame(n)
    rings = []
    for h, d in [(-0.29, 0.68), (0.03, 1), (0.155, 0.71), (0.24, 0.35)]:
        rings.append(
            [
                tuple(
                    p
                    + n * h * r
                    + (a * cos(i * tau / 8) + b * sin(i * tau / 8)) * r * d * u(0.6, 1.19)
                )
                for i in range(8)
            ]
        )
    mesh("Turf cushion", stone, *bridge(rings), True)


for seed, count in [
    ((-0.31, -0.34, 1.61), 62),
    ((-0.35, 0.17, 1.59), 43),
    ((0.17, 0.25, 1.64), 37),
    ((0.017, -0.116, 1.734), 17),
    ((-0.188, -0.25, 1.025), 26),
    ((0.24, 0.13, 0.99), 16),
    ((-0.08, 0.11, 0.36), 21),
    ((-0.24, -0.24, 0.139), 39),
    ((0.27, 0.14, 0.17), 22),
]:
    for _ in range(count):
        pos = Vector(seed) + Vector((rng.gauss(0, 0.064), rng.gauss(0, 0.056), rng.gauss(0, 0.027)))
        p, n, _, d = tree.find_nearest(pos)
        if d < 0.08 and n.z > -0.13:
            tuft(p, n, u(0.009, 0.034))

layer("09 | Tidal growth")
for origin, count, length, up in [
    ((-0.34, -0.42, 1.574), 18, 0.195, -1),
    ((0.4, 0.196, 1.53), 14, 0.137, -1),
    ((-0.29, 0.13, 0.984), 12, 0.13, -1),
    ((-0.254, -0.298, 0.084), 24, 0.147, 1),
    ((0.278, 0.197, 0.158), 17, 0.235, 1),
    ((0.296, -0.25, 0.095), 14, 0.09, 1),
]:
    for i in range(count):
        p, n, _, _ = tree.find_nearest(
            Vector(origin) + Vector((u(-0.049, 0.049), u(-0.039, 0.039), u(-0.029, 0.029)))
        )
        a = u(0, tau)
        h = length * u(0.42, 1.28)
        w = u(0.0025, 0.010)
        swing = u(-0.063, 0.066)
        v = []
        f = []
        for k in range(11):
            t = k * 0.1
            q = (
                p
                + n * 0.033 * sin(t * 2.04)
                + Vector(
                    (swing * t + 0.008 * sin(7 * t + a) * t, 0.012 * sin(5 * t + a) * t, up * h * t)
                )
            )
            for side in (-1, 1):
                q2 = q + side * w * (0.13 + 0.87 * sin(pi * t) ** 0.56) * Vector(
                    (cos(a + t * 2.2), sin(a + t * 2.2), 0.18)
                )
                v.append(tuple(q2))
            if k:
                f.append((2 * k - 2, 2 * k - 1, 2 * k + 1, 2 * k))
        bind(mesh("Blade", rust if up > 0 and i % 3 else kelp, v, f, True), 10)

# A fixed stone scale in metres across all blocks and returns, UV islands
# on the dominant axes. Color carries biological growth and contact shading.
casts = [Vector((cos(2.4 * i), sin(2.4 * i), u(-0.73, 1.34))).normalized() for i in range(13)]
for ob in parts:
    data = ob.data
    mat = data.materials[0]
    attr = data.color_attributes.new(name="Patina", type="BYTE_COLOR", domain="POINT")
    data.color_attributes.active_color = attr
    for vertex in data.vertices:
        p = vertex.co
        n = vertex.normal
        val = Vector((1, 1, 1))
        if mat == stone:
            total, shadow = 0, 0
            for ray in casts:
                w = ray.dot(n)
                if w <= 0:
                    continue
                total += w
                dist = tree.ray_cast(p + n * 0.003, ray, 0.24)[3]
                if dist is not None:
                    shadow += w * (1 - dist / 0.24)
            contact = shadow / max(total, 0.01)
            living = (
                0.37 * field(p, 6)
                + 0.24 * field(p, 17)
                + 0.16 * field(p, 51)
                + 0.32 * n.z
                - 0.26 * p.x
            )
            if p.z > 1.47:
                living += 0.114
            if p.z < 0.247:
                living += 0.17
            if 0.966 < p.z < 1.055:
                living += 0.091
            moss = clamp((living - 0.20) * 4.9)
            val = Vector((1.0, 0.996, 0.96)).lerp(Vector((0.27, 0.407, 0.074)), moss)
            val *= clamp(0.86 + 0.37 * field(p, 11) + 0.23 * field(p, 39) - 0.75 * contact)
            val *= 0.61 + 0.39 * clamp(p.z * 9)
            if ob.name.startswith("Turf"):
                val = Vector((0.34, 0.49, 0.081)) * u(0.34, 1.04)
        elif mat == shell:
            val *= u(0.43, 1.0)
        elif mat == glass:
            val = Vector((1, 0.82, 0.59))
        attr.data[vertex.index].color = (*val, 1)
    if mat == glass:
        uv = data.uv_layers.new(name="Pane")
        axis = 0 if abs(data.vertices[0].co.y - data.vertices[2].co.y) < 0.01 else 1
        for j, loop in enumerate(data.loops):
            p = data.vertices[loop.vertex_index].co
            uv.data[j].uv = (p[axis] / 0.362 + 0.5, (p.z - 1.087) / 0.352)
    if mat == stone:
        uv = data.uv_layers.new(name="Mineral")
        for f in data.polygons:
            k = max(range(3), key=lambda i: abs(f.normal[i]))
            a, b = (k + 1) % 3, (k + 2) % 3
            slope = 1 if f.center.x * f.center.y < 0 else -1
            for j in f.loop_indices:
                p = data.vertices[data.loops[j].vertex_index].co
                if not f.use_smooth and abs(f.normal.z) < 0.86:
                    uv.data[j].uv = ((p.x + slope * p.y) / 0.895, p.z / 0.63)
                else:
                    uv.data[j].uv = (p[a] / 0.66, p[b] / 0.66)

# Keep a modular, renderable master; batch the browser copy by material.
for tex in bpy.data.images:
    if tex.source == "FILE":
        tex.pack()
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.wm.save_as_mainfile(filepath=str(here / "lantern.blend"), compress=True)
from compact import export_lantern

export_lantern(dest / "lantern.glb")
