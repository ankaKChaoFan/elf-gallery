"""First torii, Blender 4.5. Coordinates relative to the landing, in metres."""

from pathlib import Path
import sys, random, shutil
from math import sin, cos, tau, pi, exp
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parent
dest = root.parents[2] / "web/scenes/torii"
dest.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(root))
sys.path.insert(0, str(root.parent))
from approach import post_lean
from fronds import bind
from surfaces import generate, turf

if "--textures" in sys.argv or not (root / "rain.png").exists():
    generate(root)
if "--textures" in sys.argv or not (root / "turf.png").exists():
    turf(root)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
sc = bpy.context.scene
noise.seed_set(812)
rng = random.Random(277)
u = rng.uniform


def limit(x):
    return min(1, max(0, x))


def field(p, f):
    return noise.noise(p * f, noise_basis="PERLIN_NEW")


def surface(name, wood=False, metal=False, two=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = not two
    nodes = mat.node_tree.nodes
    wire = mat.node_tree.links.new
    bs = nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = 0.57 if metal else 0.87
    bs.inputs["Metallic"].default_value = 0.38 if metal else 0

    def node(kind, x, y):
        n = nodes.new("ShaderNode" + kind)
        n.location = (x, y)
        return n

    def tex(file, y, color=False):
        n = node("TexImage", -980, y)
        n.image = bpy.data.images.load(str(root / file), check_existing=True)
        n.image.colorspace_settings.name = "sRGB" if color else "Non-Color"
        return n.outputs[0]

    rgb = tex("cinnabar.png" if wood else "tide.png", 530, True)
    tint = node("VertexColor", -664, 221)
    tint.layer_name = "Tide"
    mult = node("MixRGB", -379, 470)
    mult.blend_type = "MULTIPLY"
    mult.inputs[0].default_value = 1
    wire(rgb, mult.inputs[1])
    wire(tint.outputs[0], mult.inputs[2])
    wire(mult.outputs[0], bs.inputs["Base Color"])
    if wood:
        # Match the browser erosion threshold in Cycles.
        rain = tex("rain.png", 1130)
        rain.node.location.x = -2070
        split = node("SeparateColor", -1730, 1130)
        wire(rain, split.inputs[0])
        attr = node("Attribute", -1740, 1510)
        attr.attribute_name = "_runoff"

        def math(op, x, y, *args, clamp=False):
            m = node("Math", x, y)
            m.operation = op
            m.use_clamp = clamp
            for socket, v in zip(m.inputs, args):
                if isinstance(v, float):
                    socket.default_value = v
                else:
                    wire(v, socket)
            return m.outputs[0]

        wet = attr.outputs["Fac"]
        level = math("MULTIPLY_ADD", -1520, 1340, wet, 0.48, split.outputs[0])
        loss = math("MULTIPLY_ADD", -1320, 1340, level, 21.0, -10.84, clamp=True)
        strength = math("MULTIPLY", -1320, 1540, wet, 8.0, clamp=True)
        weight = math("MULTIPLY", -1110, 1440, loss, strength)
        bare = node("VectorMath", -1440, 1000)
        bare.operation = "MULTIPLY_ADD"
        wire(split.outputs[1], bare.inputs[0])
        bare.inputs[1].default_value = (0.69, 0.42, 0.209)
        wire(split.outputs[2], bare.inputs[2])
        eroded = node("MixRGB", -649, 730)
        eroded.name = "Localized wear"
        wire(weight, eroded.inputs[0])
        wire(rgb, eroded.inputs[1])
        wire(bare.outputs[0], eroded.inputs[2])
        wire(eroded.outputs[0], mult.inputs[1])
        channels = node("SeparateColor", -457, -65)
        wire(tex("weather.png", 106), channels.inputs[0])
        wire(channels.outputs[1], bs.inputs["Roughness"])
        wire(channels.outputs[2], bs.inputs["Metallic"])
    if not two:
        nm = node("NormalMap", -456, -380)
        wire(tex("grain.png" if wood else "pits.png", -358), nm.inputs["Color"])
        wire(nm.outputs[0], bs.inputs["Normal"])
    return mat, rgb


wood, paint = surface("Cinnabar", wood=True)
metal, _ = surface("Copper", metal=True)
reef, _ = surface("Encrustation")
leaf, _ = surface("Wrack", two=True)
tuft = bpy.data.materials.new("Filaments")
tuft.use_nodes = True
nodes = tuft.node_tree.nodes
wire = tuft.node_tree.links.new
bs = nodes["Principled BSDF"]
bs.inputs["Roughness"].default_value = 0.95
fringe = nodes.new("ShaderNodeTexImage")
fringe.image = bpy.data.images.load(str(root / "turf.png"))
fringe.location = (-730, 520)
cut = nodes.new("ShaderNodeMath")
cut.operation = "GREATER_THAN"
cut.inputs[1].default_value = 0.44
cut.location = (-345, 185)
wire(fringe.outputs[0], bs.inputs["Base Color"])
wire(fringe.outputs[1], cut.inputs[0])
wire(cut.outputs[0], bs.inputs["Alpha"])
objects = []


def layer(title):
    global group
    group = bpy.data.collections.new(title)
    sc.collection.children.link(group)


def mesh(name, mat, verts, faces, tone, uv=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    data.materials.append(mat)
    ob = bpy.data.objects.new(name, data)
    group.objects.link(ob)
    objects.append(ob)
    colors = data.color_attributes.new(name="Tide", type="BYTE_COLOR", domain="POINT")
    data.color_attributes.active_color = colors
    for i, v in enumerate(data.vertices):
        c = tone(v.co, i) if callable(tone) else tone
        colors.data[i].color = (*c, 1.0)
    tex = data.uv_layers.new(name="Fibre")
    for poly in data.polygons:
        if uv is None:
            axis = max(range(3), key=lambda k: abs(poly.normal[k]))
            a, b = (axis + 1) % 3, (axis + 2) % 3
        for j in poly.loop_indices:
            i = data.loops[j].vertex_index
            p = data.vertices[i].co
            tex.data[j].uv = uv(poly.index, i, p) if uv else (p[a] * 1.6, p[b] * 1.6)
    return ob


def loft(name, mat, rings, tone, *, round=False, caps=True, buried=False):
    n = len(rings[0])
    end = n * (len(rings) - 1)
    faces = []
    for j in range(0, end, n):
        for i in range(n):
            a = j + i
            b = j + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    if caps:
        if not buried:
            faces.append(tuple(reversed(range(n))))
        faces.append(tuple(range(end, end + n)))
    # Length along the timber, perimeter across it. Unwrap the closing edge.
    q = [Vector(p) for p in rings[len(rings) // 2]]
    widths = [0.0]
    for i, p in enumerate(q):
        widths.append(widths[-1] + (p - q[(i + 1) % n]).length)
    ctr = [sum(map(Vector, r), Vector()) / n for r in rings]
    length = [0.0]
    for i in range(1, len(ctr)):
        length.append(length[-1] + (ctr[i] - ctr[i - 1]).length)
    a, b = u(0, 1), u(0, 1)
    scale = 2.28 if mat == wood else 0.67

    def uv(face, i, p):
        if face >= end:
            return (p.x + p.y) / scale, (p.z + p.y) / scale
        idx = i % n if i % n or face % n != n - 1 else n
        return a + widths[idx] / scale, b + length[i // n] / scale

    ob = mesh(name, mat, sum(rings, []), faces, tone, uv)
    if round:
        for poly in ob.data.polygons:
            poly.use_smooth = poly.index < end
        for e in ob.data.edges:
            i, j = e.vertices
            if i // n == j // n and (i // n in (0, len(rings) - 1) or mat == metal):
                e.use_edge_sharp = True
    return ob


bronze = (0.092, 0.238, 0.196)
brass = (0.68, 0.389, 0.13)
stone = (0.32, 0.362, 0.31)


def bronze_tint(p, i):
    t = limit(0.58 + field(p, 5) * 1.68 + field(p, 29) * 0.55)
    return Vector((0.165, 0.091, 0.042)).lerp(Vector(bronze), t)


def post_x(s, z):
    return s * (2.035 - z * post_lean)


def lathe(name, s, profile, mat, tone, n=28):
    rings = []
    for z, r in profile:
        row = []
        for i in range(n):
            a = tau * i / n + 0.64
            p = Vector((post_x(s, z) + r * cos(a), r * sin(a), z))
            if mat == wood:
                # A long gouge follows the fibres on the seaward post.
                split = 0.038 * exp(-(((z - 1.59) / 0.65) ** 2)) if s == 1 and i == 21 else 0
                p -= Vector((cos(a), sin(a), 0)) * (split + 0.006 * field(p, 5))
            if mat == reef:
                p += noise.noise_vector(p * 12) * 0.021
            row.append(p)
        rings.append(row)
    loft(name, mat, rings, tone, round=True, caps=name not in ("Neck ring", "Hashira"))


def peg(p, normal, r, h, tint=brass):
    n = Vector(normal).normalized()
    a = n.orthogonal().normalized()
    b = n.cross(a)
    loft(
        "Boss",
        metal,
        [
            [
                Vector(p) + n * z + rad * (a * cos(i * tau / 7) + b * sin(i * tau / 7))
                for i in range(7)
            ]
            for z, rad in [(-h * 0.64, r), (h, r * 0.71)]
        ],
        tint,
        round=True,
        buried=True,
    )


def section(d, h, b):
    return [
        (-d / 2 + b, 0),
        (d / 2 - b, 0),
        (d / 2, b),
        (d / 2, h - b),
        (d / 2 - b, h),
        (-d / 2 + b, h),
        (-d / 2, h - b),
        (-d / 2, b),
    ]


def timber(
    name,
    x0,
    x1,
    z,
    d,
    h,
    bevel,
    *,
    mat=wood,
    tone=(1, 1, 1),
    lift=0,
    flare=0,
    chip=None,
    count=1,
    slope=0,
):
    xs = [x0 + (x1 - x0) * i / count for i in range(count + 1)]
    if chip:
        at, width, loss = chip
        xs = [x for x in xs if abs(x - at) > width]
        xs.extend(at + k * width for k in [-1, -0.54, -0.37, -0.1, 0.23, 0.55, 1])
    rings = []
    for x in sorted(xs):
        t = 2 * (x - x0) / (x1 - x0) - 1
        ring = []
        for j, (y, dz) in enumerate(section(d, h, bevel)):
            if chip and abs(x - at) < width and j in (0, 7):
                l = loss * (1 - abs(x - at) / width) * u(0.53, 1.26)
                y += l * (0.94 if j == 0 else 0.27)
                dz += l * (0.22 if j == 0 else 1)
            X = x + t * flare * dz / h
            height = z + lift * (0.32 * t * t + 0.68 * t**4) + slope * t
            ring.append((X, y * (1 + 0.09 * dz / h), height + dz))
        rings.append(ring)
    if mat == wood:
        # Erode the exposed end corners. Keep the joints dark under the eaves.
        def shade(p, i):
            fade = 0.74 if i // 8 in (0, len(rings) - 1) else 1.0
            if chip and abs(p.x - at) < width and i % 8 in (0, 7):
                fade *= 0.67
            return Vector(tone) * fade

        return loft(name, mat, rings, shade)
    return loft(name, mat, rings, tone)


for s in [-1, 1]:
    layer("01 West post" if s < 0 else "02 East post")
    lathe(
        "Foundation",
        s,
        [(-0.46, 0.548), (0.074, 0.554), (0.151, 0.512), (0.18, 0.447)],
        reef,
        stone,
        19,
    )
    lathe(
        "Shoe",
        s,
        [(0.151, 0.397), (0.193, 0.401), (0.224, 0.365), (0.533, 0.357), (0.55, 0.344)],
        metal,
        bronze_tint,
    )
    for z, r in [(0.20, 0.387), (0.473, 0.371), (0.521, 0.37)]:
        lathe("Folded rim", s, [(z - 0.012, r - 0.009), (z, r), (z + 0.022, r)], metal, bronze_tint)
    for i in range(12):
        a = tau * i / 12
        n = Vector((cos(a), sin(a), 0))
        peg(Vector((post_x(s, 0.42), 0, 0.42)) + 0.361 * n, n, 0.022, 0.012)

    def stain(p, i):
        t = limit(0.46 - p.z * 0.28 + 0.36 * field(p, 3) + 0.12 * field(p, 19))
        return Vector((1, 1, 1)).lerp(Vector((0.23, 0.44, 0.29)), t)

    profile = [
        (z, 0.348 - 0.0143 * z)
        for z in [0.492, 0.61, 0.93, 1.36, 1.75, 2.35, 3.23, 3.58, 4.12, 4.56, 4.75]
    ]
    lathe("Hashira", s, profile, wood, stain, 36)
    lathe(
        "Daiwa",
        s,
        [(4.551, 0.298), (4.59, 0.329), (4.63, 0.329), (4.747, 0.406), (4.866, 0.408)],
        wood,
        (0.82, 0.83, 0.71),
        32,
    )
    lathe(
        "Neck ring",
        s,
        [(4.57, 0.308), (4.575, 0.335), (4.614, 0.335), (4.618, 0.32)],
        metal,
        bronze_tint,
    )
    lathe("Rain lip", s, [(4.741, 0.411), (4.771, 0.418), (4.793, 0.418)], metal, bronze_tint)
    x = post_x(s, 4.0)
    timber(
        "Kusabi",
        x - 0.568,
        x + 0.568,
        3.968,
        0.19,
        0.096,
        0.012,
        slope=0.026 * s,
        tone=(0.59, 0.55, 0.47),
    )

layer("03 Crosspieces")
timber("Nuki", -3.04, 3.04, 3.6, 0.297, 0.396, 0.021, chip=(-2.84, 0.164, 0.121), count=7)


# Short upright between tie and lintel, with two shallow shoulders.
def upright(name, w, d, lo, hi, tone):
    return loft(
        name, wood, [[(a, b - d / 2, z) for a, b in section(w, d, 0.016)] for z in [lo, hi]], tone
    )


upright("Gakuzuka", 0.447, 0.254, 3.974, 4.79, (0.86, 0.83, 0.76))
for z in (3.989, 4.696):
    upright("Shoulder", 0.53, 0.31, z, z + 0.062, (0.51, 0.46, 0.395))
for s in [-1, 1]:
    for z in [4.147, 4.57]:
        peg((0, 0.129 * s, z), (0, s, 0), 0.035, 0.012)
    for y in [-1, 1]:
        peg((2.887 * s, 0.157 * y, 3.816), (0, y, 0), 0.034, 0.014, bronze)
layer("04 Swept lintel")
timber(
    "Shimaki",
    -3.146,
    3.146,
    4.75,
    0.54,
    0.298,
    0.021,
    lift=0.305,
    flare=0.114,
    chip=(2.645, 0.325, 0.164),
    count=22,
)
timber(
    "Kasagi",
    -3.307,
    3.307,
    5.031,
    0.694,
    0.185,
    0.021,
    lift=0.338,
    flare=0.135,
    chip=(-1.48, 0.23, 0.085),
    count=26,
    tone=(0.84, 0.81, 0.76),
)
timber(
    "Copper flashing",
    -3.435,
    3.435,
    5.185,
    0.782,
    0.119,
    0.016,
    lift=0.371,
    flare=0.076,
    count=28,
    mat=metal,
    tone=bronze_tint,
)


def top(x):
    t = x / 3.511
    return 5.304 + 0.371 * (0.32 * t * t + 0.68 * t**4)


for i in range(-4, 5):
    x = i * 0.736 + 0.137
    loft(
        "Standing seam",
        metal,
        [
            [(k, y, top(k) + dz - 0.018) for y, dz in section(0.872, 0.039, 0.009)]
            for k in (x - 0.017, x + 0.017)
        ],
        bronze_tint,
    )


def tree_of(parts):
    verts = []
    faces = []
    for ob in parts:
        start = len(verts)
        verts.extend(v.co.copy() for v in ob.data.vertices)
        faces.extend([i + start for i in p.vertices] for p in ob.data.polygons)
    return BVHTree.FromPolygons(verts, faces)


tree = tree_of(objects)


def frame(n):
    a = n.orthogonal().normalized()
    return a, n.cross(a)


def mound(p, n, r, w):
    a, b = frame(n)
    a *= w
    rim = [u(0.77, 1.25) * (a * cos(tau * i / 6) + b * sin(tau * i / 6)) for i in range(6)]
    # Short blades in crossed fans. The core sits flush against the substrate.
    verts = [tree.find_nearest(p + r * q * 0.52)[0] - r * n * 0.04 for q in rim] + [
        p + r * n * 0.18
    ]
    ob = mesh("Turf", reef, verts, [(i, (i + 1) % 6, 6) for i in range(6)], (0.15, 0.196, 0.06))
    for poly in ob.data.polygons:
        poly.use_smooth = True
    v = []
    f = []
    uv = []
    for j in range(6):
        t = j * pi / 6 + p.z * 2.8 + p.x
        tangent = a * cos(t) + b * sin(t)
        out = n * (0.69 + 0.11 * sin(j * 2 + p.z)) + (a * sin(t) - b * cos(t)) * (
            0.34 if j % 2 else -0.32
        )
        m = len(v)
        for k in [0, 1]:
            for sign in [-1, 1]:
                v.append(p + r * (out * (k - 0.29) + tangent * sign * (0.49 + 0.43 * k)))
                uv.append((0.5 + 0.47 * sign, 0.5 * (j % 2) + 0.021 + 0.423 * k))
        f.append((m, m + 1, m + 3, m + 2))
    bind(mesh("Filaments", tuft, v, f, (1, 1, 1), lambda face, i, p: uv[i]), 1)


def shell(p, n, r):
    a, b = frame(n)
    n = n + u(-0.25, 0.25) * a
    count = 5 if r < 0.023 else 7
    rim = [
        u(0.89, 1.15) * (a * cos(tau * i / count) + b * sin(tau * i / count)) for i in range(count)
    ]
    profile = [(-0.24, 1), (0.69, 0.52), (0.51, 0.31)] if count > 5 else [(-0.25, 1), (0.62, 0.52)]
    rings = [[p + r * (n * z + d * q) for q in rim] for z, d in profile]

    def chalk(p, i):
        return Vector((0.97, 0.78, 0.54)) * u(0.61, 1.0) if i < 2 * count else (0.035, 0.034, 0.026)

    ob = loft("Volcano shell", reef, rings, chalk, buried=True)
    if count == 5:
        for v in ob.data.polygons[-1].vertices:
            ob.data.color_attributes["Tide"].data[v].color = (0.126, 0.089, 0.055, 1)


def sprig(p, side, length, dy):
    # Ribbon blades with twisting tips, front and back share the same faces.
    v = []
    f = []
    for i in range(rng.randint(4, 8)):
        phase = u(0, tau)
        width = u(0.004, 0.021)
        h = length * u(0.32, 1.25)
        shift = u(-0.19, 0.19)
        for k in range(8):
            t = k / 7
            center = p + Vector(
                (
                    shift * t + 0.03 * t * sin(7 * t + phase) + 0.11 * t * t,
                    side * (0.081 * sin(pi * t) + dy * t + 0.03 * sin(phase + 5 * t) * t),
                    -h * t,
                )
            )
            a = phase + 1.95 * t
            for j in [-1, 1]:
                v.append(
                    center
                    + j * width * (0.085 + sin(pi * t) ** 0.68) * Vector((cos(a), sin(a), 0.14))
                )
            if k:
                m = len(v)
                f.append((m - 4, m - 3, m - 1, m - 2))

    def green(p, i):
        return (
            Vector((0.167, 0.235, 0.045) if side < 0 else (0.235, 0.211, 0.039))
            * u(0.74, 1.19)
            * (0.64 + 0.43 * (i % 16) / 15)
        )

    bind(mesh("Wrack", leaf, v, f, green), 7)


layer("05 Marine growth")
for side, patches in [
    (
        -1,
        [
            (-3.23, 0.4),
            (-2.39, 0.52),
            (-1.48, 1.13),
            (-1.21, 0.78),
            (-0.97, 0.55),
            (0.27, 0.31),
            (1.36, 0.62),
            (2.92, 0.31),
        ],
    ),
    (1, [(-2.77, 0.75), (-0.74, 0.34), (0.94, 0.75), (1.83, 0.61), (2.21, 0.69), (3.26, 0.49)]),
]:
    for x, length in patches:
        sprig(Vector((x, side * 0.42, top(x) - 0.046)), side, length, 0.038)
        for i in range(4):
            X = x + u(-0.20, 0.20)
            p, n, _, _ = tree.find_nearest((X, side * u(0.24, 0.48), top(X) + u(-0.062, 0.05)))
            mound(p, n, u(0.059, 0.137), u(0.8, 1.32))
    for x, length in (
        [(-2.55, 0.74), (-2.32, 0.46), (0.58, 0.32), (1.45, 0.41), (2.61, 0.61)]
        if side < 0
        else [(-1.32, 0.32), (2.35, 0.68)]
    ):
        sprig(Vector((x, side * 0.156, 3.96)), side, length, 0.094)
        for i in range(3):
            p, n, _, _ = tree.find_nearest((x + u(-0.126, 0.126), side * 0.152, 4.017))
            mound(p, n, u(0.041, 0.119), 1.24)
for s in [-1, 1]:
    for i in range(12):
        a = u(0, tau)
        p, n, _, _ = tree.find_nearest((s * 2.02 + 0.388 * cos(a), 0.388 * sin(a), u(0.1, 0.745)))
        mound(p, n, u(0.037, 0.119), 1.39)
for origin, num, radius in [
    ((2.623, -0.29, 4.92), 26, 0.17),
    ((-1.38, -0.37, 5.17), 17, 0.128),
    ((3.22, 0.36, 5.57), 14, 0.132),
    ((-2.73, -0.16, 3.68), 19, 0.165),
    ((1.75, -0.23, 3.51), 22, 0.172),
    ((1.89, -0.31, 4.649), 24, 0.171),
    ((-2.16, -0.27, 1.22), 32, 0.207),
    ((-1.78, -0.275, 0.49), 22, 0.16),
    ((2.026, -0.35, 0.635), 22, 0.171),
    ((1.81, 0.28, 2.52), 23, 0.127),
    ((-1.91, 0.29, 3.81), 14, 0.127),
    ((2.27, 0.24, 0.448), 29, 0.18),
]:
    used = []
    for i in range(num):
        p, n, _, _ = tree.find_nearest(
            Vector(origin) + Vector([u(-radius, radius) for _ in range(3)])
        )
        r = u(0.009, 0.034)
        if any((p - q).length < 0.84 * (r + t) for q, t in used):
            continue
        used.append((p, r))
        shell(p, n, r)


def exposure(name, p, i):
    """Water traps around shoes, necks and the horizontal top of the tie."""
    x, y, z = p
    variation = 0.21 * field(p, 3.1) + 0.13 * field(p, 8.3)
    if name == "Hashira":
        base = limit((1.58 - z) / 0.82)
        ledge = limit(1 - abs(z - 4.0) / 0.32)
        collar = limit((z - 4.32) / 0.28)
        w = max(base, ledge * 0.94, collar * 0.66)
    elif name == "Nuki":
        # Tangential edges carry the seam down a short way on both faces.
        top = limit((z - 3.78) / 0.19)
        joint = limit(1 - abs(abs(x) - 1.95) / 0.89)
        w = max(top * (0.61 + 0.56 * joint), joint * 0.73, limit((abs(x) - 2.71) * 2.43))
    elif name == "Daiwa":
        w = 0.86 if z < 4.65 else 0.21
    elif name in ("Kusabi", "Shoulder"):
        w = 0.89
    elif name == "Gakuzuka":
        w = limit((4.27 - z) / 0.28)
    elif name in ("Kasagi", "Shimaki"):
        lip = 0.78 if i % 8 in (3, 4, 5, 6) else 0.04
        w = max(lip, limit((abs(x) - 2.82) * 1.75))
    else:
        w = 0
    return limit(w * (1 + variation) + min(w, 0.16) * field(p, 12))


# Bake contact attenuation only where the joinery catches light.
casts = [Vector((cos(i * 2.4), sin(i * 2.4), u(-0.55, 1.22))).normalized() for i in range(21)]
for ob in objects:
    if ob.data.materials[0] not in (wood, metal):
        continue
    data = ob.data
    if ob.data.materials[0] == wood:
        mask = data.attributes.new("_runoff", "FLOAT", "POINT")
        for v in data.vertices:
            mask.data[v.index].value = exposure(ob.name.split(".")[0], v.co, v.index)
    attr = data.color_attributes["Tide"]
    for v in data.vertices:
        n = v.normal
        shade = weight = 0
        for ray in casts:
            w = n.dot(ray)
            if w <= 0:
                continue
            weight += w
            d = tree.ray_cast(v.co + n * 0.006, ray, 0.37)[3]
            if d != None:
                shade += w * (1 - d / 0.37)
        val = attr.data[v.index]
        tone = Vector(val.color[:3]) * (1.0 - 0.72 * shade / max(weight, 0.001))
        val.color = (*tone, 1)
for g in sc.collection.children:
    print(g.name, sum(len(p.vertices) - 2 for ob in g.objects for p in ob.data.polygons))
for img in bpy.data.images:
    if img.source == "FILE":
        img.pack()
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.wm.save_as_mainfile(filepath=str(root / "torii.blend"), compress=True)
# GLTFLoader multiplies vertex colours by base colour automatically.
wood.node_tree.links.new(paint, wood.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
for mat in [metal, reef, leaf]:
    base = next(
        n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image.name == "tide.png"
    )
    mat.node_tree.links.new(
        base.outputs[0], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"]
    )
for mat in [wood, metal, reef, leaf, tuft]:
    batch = [ob for ob in sc.objects if ob.data.materials[0] == mat]
    for ob in batch:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = batch[0]
    bpy.ops.object.join()
    batch[0].name = mat.name
    bpy.ops.object.select_all(action="DESELECT")
bpy.ops.export_scene.gltf(
    filepath=str(dest / "torii.glb"),
    export_format="GLB",
    export_vertex_color="ACTIVE",
    export_attributes=True,
    export_animations=False,
)
shutil.copyfile(root / "rain.png", dest / "rain.png")
