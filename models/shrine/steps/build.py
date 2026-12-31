"""Blender 4.5. Fifty steps, landings and adjacent seabed, in the approach coordinate frame."""

from pathlib import Path
from math import cos, sin, tau, pi, exp
import random, sys
import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

root = Path(__file__).resolve().parent
dest = root.parents[2] / "web/scenes/steps"
dest.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(root))
from materials import generate

if "--textures" in sys.argv or not (root / "ash.png").exists():
    generate(root)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
sc = bpy.context.scene
rng = random.Random(3356)
u = rng.uniform


def clamp(x):
    return max(0, min(1, x))


def field(p, f):
    return noise.noise(p * f, noise_basis="PERLIN_NEW")


sys.path.insert(0, str(root.parent))
from fronds import bind
from approach import steps, level, rise, temple, occupied

# Blender multiplies the vertex patina here. glTF does that automatically.
albedo = {}


def material(name, file=None, normal=False, rough=False, cutout=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = normal
    nodes = mat.node_tree.nodes
    wire = mat.node_tree.links.new

    def node(typ, x, y):
        n = nodes.new("ShaderNode" + typ)
        n.location = (x, y)
        return n

    def tex(suffix, y, color=False):
        n = node("TexImage", -940, y)
        n.image = bpy.data.images.load(str(root / (file + suffix + ".png")))
        if not color:
            n.image.colorspace_settings.name = "Non-Color"
        return n

    bs = nodes["Principled BSDF"]
    bs.inputs["Roughness"].default_value = 0.87
    color = node("VertexColor", -628, 451)
    color.layer_name = "Patina"
    if file:
        base = tex("", 642, True)
        albedo[mat] = base.outputs[0]
        mult = node("MixRGB", -293, 449)
        mult.blend_type = "MULTIPLY"
        mult.inputs[0].default_value = 1
        wire(base.outputs[0], mult.inputs[1])
        wire(color.outputs[0], mult.inputs[2])
        wire(mult.outputs[0], bs.inputs["Base Color"])
        if cutout:
            cut = node("Math", -336, 141)
            cut.operation = "GREATER_THAN"
            cut.inputs[1].default_value = 0.42
            wire(base.outputs["Alpha"], cut.inputs[0])
            wire(cut.outputs[0], bs.inputs["Alpha"])
    else:
        wire(color.outputs[0], bs.inputs["Base Color"])
    if normal:
        n = node("NormalMap", -397, -303)
        wire(tex("-n", -263).outputs[0], n.inputs[1])
        wire(n.outputs[0], bs.inputs["Normal"])
    if rough:
        sep = node("SeparateColor", -453, 54)
        wire(tex("-orm", 133).outputs[0], sep.inputs[0])
        wire(sep.outputs[1], bs.inputs["Roughness"])
        wire(sep.outputs[2], bs.inputs["Metallic"])
    return mat


ash = material("Hewn andesite", "ash", True, True)
silt = material("Shell sand", "silt", True)
weed = material("Feather algae", "feather", cutout=True)
grass = material("Eelgrass")


def layer(title):
    global group
    group = bpy.data.collections.new(title)
    sc.collection.children.link(group)


parts = []


def mesh(name, mat, v, f, tone, uv=None, smooth=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(v, [], f)
    data.materials.append(mat)
    data.update()
    ob = bpy.data.objects.new(name, data)
    group.objects.link(ob)
    parts.append(ob)
    attr = data.color_attributes.new(name="Patina", type="BYTE_COLOR", domain="POINT")
    data.color_attributes.active_color = attr
    for i, vert in enumerate(data.vertices):
        attr.data[i].color = (*(tone(i, vert.co) if callable(tone) else tone), 1)
    dx, dy = u(-2, 2), u(-2, 2)
    scale = u(0.83, 1.23) if mat == ash else 1.62
    tex = data.uv_layers.new(name="Stone") if mat != grass else None
    for poly in data.polygons:
        poly.use_smooth = smooth
        axis = max(range(3), key=lambda k: abs(poly.normal[k]))
        for k in poly.loop_indices:
            i = data.loops[k].vertex_index
            p = data.vertices[i].co
            if not tex:
                continue
            if uv:
                st = uv[i]
            elif mat == silt:
                st = ((p.x + p.y * 0.32) / scale, p.y / scale)
            else:
                st = (dx + p[(axis + 1) % 3] / scale, dy + p[(axis + 2) % 3] / scale)
            tex.data[k].uv = st
    return ob


def bridge(n, count, cap=True):
    f = []
    for j in range(count - 1):
        for i in range(n):
            a = j * n + i
            b = j * n + (i + 1) % n
            f.append((a, b, b + n, a + n))
    if cap:
        f.append(tuple(range((count - 1) * n, count * n)))
    return f


def stone_top(v, n, center):
    # A fan works for most slabs. If the split curls back past its centre,
    # let Blender tessellate the concave rim instead of overlapping triangles.
    last = len(v)
    cap = []
    for i in range(n):
        a = last - n + i
        b = last - n + (i + 1) % n
        if (Vector(v[b]) - Vector(v[a])).cross(Vector(center) - Vector(v[a])).z <= 0:
            return [tuple(range(last - n, last))]
        cap.append((a, b, last))
    v.append(center)
    return cap


def rocktone(p, c, bias, light):
    moss = clamp(
        (0.75 * field(p, 4) + 0.49 * field(p, 13) + 0.24 * field(p, 46) + bias - 0.47) * 1.8
    )
    tint = Vector(c).lerp(Vector((0.255, 0.38, 0.044)), moss)
    return tint * light * (0.88 + 0.24 * field(p, 8) + 0.145 * field(p, 34))


# Paired fracture faces share a jagged fault line. Only the unsupported
# fragment slips down the slope, leaving a narrow, tapering crevice.
def fracture(x0, x1, y0, y1, top, h, near, far, drop, seed):
    rand = random.Random(seed)
    w, d = x1 - x0, y1 - y0
    dx = rand.uniform(0.035, 0.072) * (1 if near > far else -1)
    seam = [
        (x0 + w * (near + (far - near) * t) + k * dx, y0 + d * t)
        for t, k in [(0, 0), (0.21, 0.25), (0.39, -0.7), (0.62, 0.48), (0.77, -0.18), (1, 0)]
    ]
    for side in (-1, 1):
        loose = side * drop > 0
        edge = x0 if side == -1 else x1
        ridge = [
            (x + side * (0.005 + 0.011 * (1 - i / 5) ** 2), y) for i, (x, y) in enumerate(seam)
        ]
        clip = min(rand.uniform(0.048, 0.119), 0.32 * abs(edge - ridge[0][0]))
        lip = (edge + ridge[0][0]) * 0.5
        outline = ridge + [
            (edge - side * 0.047, y1),
            (edge, y1 - 0.052),
            (edge, y0 + clip),
            (edge - side * clip, y0),
            (lip, y0 + (0.064 if loose else 0.008)),
        ]
        if side == 1:
            outline.reverse()
        n = len(outline)
        cx = sum(x for x, y in outline) / n
        cy = (y0 + y1) / 2

        def cap(x, y):
            t = (y - y0) / d
            sink = (
                abs(drop) * (1.12 - 0.62 * t) + 0.11 * side * (cx - x)
                if loose
                else 0.009 + 0.034 * side * (x - cx)
            )
            return top - sink - 0.012 * exp(-x * x / 0.46)

        v = []
        for j in range(4):
            for i, (x, y) in enumerate(outline):
                fault = (x, y) in ridge
                inset = (0.006, 0, 0.007, 0.016)[j] * (0.76 if fault else 1.4)
                wear = rand.uniform(0.7, 1.25)
                z = cap(x, y) + (-h, -0.049, -0.015, 0)[j] * wear
                if abs(y - y0) < 0.1 and loose and not fault:
                    z -= 0.042
                v.append(
                    (
                        x + (cx - x) * inset * 5 + rand.uniform(-0.003, 0.003),
                        y + (cy - y) * inset * 2 / d + rand.uniform(-0.004, 0.004),
                        z + rand.uniform(-0.004, 0.004),
                    )
                )
        f = bridge(n, 4, False) + stone_top(v, n, (cx, cy, cap(cx, cy)))

        def patina(i, p):
            face = i < 3 * n and outline[i % n] in ridge
            return rocktone(
                p,
                (0.68, 0.661, 0.61),
                0.24 + 0.32 * clamp(abs(p.x) - 0.4),
                (0.19, 0.86, 0.99, 1, 1)[i // n] * (0.60 if face else 1),
            )

        ob = mesh("Slipped fragment" if loose else "Broken stone", ash, v, f, patina)
        for e in ob.data.edges:
            a, b = e.vertices
            if a // n != b // n and max(a, b) < 4 * n:
                e.use_edge_sharp = True


# Asymmetric chamfers and several extra stations on the leading edge only.
def slab(name, x0, x1, y0, y1, top, h, walk=False, settle=(0, 0, 0)):
    w = x1 - x0
    d = y1 - y0
    cx = (x0 + x1) / 2
    cy = (y0 + y1) / 2
    a, b, c, e = [u(0.02, 0.113) * min(1, min(w, d) * 2.22) for _ in range(4)]
    notch = u(0.26, 0.74)
    span = u(0.08, 0.18)
    bite = u(0.013, 0.091) * (0.29 if int(14 * cx + 19 * cy) % 3 == 0 else 1)
    rim = [
        (x0 + a, y0),
        (x1 - b, y0),
        (x1, y0 + b * 0.87),
        (x1, y1 - c),
        (x1 - c, y1),
        (x0 + e, y1),
        (x0, y1 - e),
        (x0, y0 + a * 0.85),
    ]
    if walk:
        rim[1:1] = [
            (x0 + a + (w - a - b) * t, y0 + q * bite)
            for t, q in [
                (notch - span, 0.02),
                (notch - 0.035, 0.86),
                (notch + 0.034, 0.57),
                (notch + span, 0.03),
            ]
        ]
    n = len(rim)
    wear = exp(-(((cx - 0.14 * sin(3 * cy)) / 0.76) ** 2)) if walk else 0
    slope = u(-0.028, 0.028)
    cross = u(-0.027, 0.027)
    drop, tilt, pitch = settle
    top -= drop
    slope += tilt
    cross += pitch

    def surface(x, y):
        return top + (x - cx) * slope + (y - cy) * cross - 0.018 * wear * exp(-x * x / 0.62)

    cuts = [u(0.012, 0.033) + (0.017 * wear if y < cy else 0) for x, y in rim]
    verts = []
    for j in range(4 if walk else 3):
        for i, (x, y) in enumerate(rim):
            rr = cuts[i]
            ledge = (0.02, 0, 0.46 * rr, rr * 1.47)[j] if walk else (0.023, 0, rr * 1.48)[j]
            height = (-h, -1.36 * rr, -0.44 * rr, 0)[j] if walk else (-h, -rr * 1.32, 0)[j]
            X = x + (cx - x) * 2 * ledge / w + u(-0.008, 0.008)
            Y = y + (cy - y) * 2 * ledge / d + u(-0.007, 0.007)
            z = surface(X, Y) + height + u(-0.006, 0.006)
            if walk and i in (2, 3):
                z -= bite * (0.55 if i == 2 else 0.24)
            verts.append((X, Y, z))
    count = len(verts) // n
    edges = bridge(n, count, False)
    center = len(verts)
    edges.extend(stone_top(verts, n, (cx, cy, surface(cx, cy))))
    shade = u(0.54, 0.91) if walk else u(0.32, 0.65)
    tint = (shade * 0.94, shade * 0.98, shade)

    def colour(i, p):
        bio = (0.21 if walk else 0.41) + 0.50 * clamp(abs(p.x) - 0.58)
        return rocktone(p, tint, bio - (0.34 if i == center else 0), (0.25 if i < n else 1))

    ob = mesh(name, ash, verts, edges, colour)
    for edge in ob.data.edges:
        i, j = edge.vertices
        if i // n != j // n and max(i, j) < center and (not walk or i % n not in (1, 2, 3, 4)):
            edge.use_edge_sharp = True
    return ob


front = -4.35
end = 2.3
rows = [front + 0.775 * i for i in range(6)] + [0.3 + 0.4 * i for i in range(6)]
# Row / stone, left to right. Keep stones under lanterns seated.
faults = {
    (2, 1): (0.40, 0.69, -0.059),
    (3, 2): (0.72, 0.34, 0.043),
    (4, 1): (0.59, 0.28, -0.073),
    (6, 1): (0.34, 0.68, -0.072),
    (7, 3): (0.42, 0.70, 0.095),
    (8, 2): (0.66, 0.35, 0.068),
    (10, 1): (0.57, 0.28, 0.045),
}
settled = {
    (2, 2): (0.019, 0.089, 0.031),
    (3, 0): (0.066, 0.117, 0.05),
    (4, 2): (0.025, -0.068, 0.04),
    (5, 1): (0.019, 0.05, 0.023),
    (6, 0): (0.042, -0.094, 0.105),
    (6, 3): (0.03, -0.072, -0.06),
    (7, 1): (0.028, 0.091, 0.071),
    (7, 2): (0.037, -0.106, 0.074),
    (8, 0): (0.062, 0.157, -0.034),
    (9, 1): (0.024, 0.063, 0.106),
    (9, 2): (0.016, -0.054, 0.008),
}
layer("01 | Forecourt")
for row, (a, b) in enumerate(zip(rows, rows[1:])):
    if row == 6:
        layer("02 | Five risers")
    xs = [-1.77, u(-1.12, -0.68), u(-0.43, 0.43), u(0.67, 1.14), 1.77]
    for col, (lo, hi) in enumerate(zip(xs, xs[1:])):
        bounds = (
            lo + 0.006,
            hi - 0.006,
            a + 0.004,
            b - 0.003,
            level((a + b) / 2) + u(-0.011, 0.011),
            0.39,
        )
        ob = slab(
            "Riser" if row >= 6 else "Flagstone", *bounds, True, settled.get((row, col), (0, 0, 0))
        )
        if (row, col) in faults:
            # Replace the slab without disturbing the layout seed of other rows.
            parts.remove(ob)
            bpy.data.objects.remove(ob, do_unlink=True)
            state = rng.getstate()
            fracture(*bounds, *faults[row, col], row * 10 + col)
            rng.setstate(state)
layer("03 | Dry stone retaining walls")
for s in (-1, 1):
    for a, b in zip(rows, rows[1:]):
        z = level((a + b) / 2)
        left, right = sorted((s * 1.749, s * u(2.074, 2.168)))
        slab("Coping", left, right, a, b, z + u(0.035, 0.122), 0.34)
    for course in range(2):
        y = front
        while y < end:
            limit = y + u(0.58, 1.03)
            if limit > end - 0.31:
                limit = end
            lo, hi = sorted((s * 1.77, s * u(2.12, 2.24)))
            slab("Wall", lo, hi, y, limit, level(limit - 0.01) - 0.138 - course * 0.332, 0.53)
            y = limit

# The toe slopes up against the wall; the outer and end rows sink into the old seabed.
layer("04 | Seabed")


def shelf(x, y):
    a = abs(x)
    z = 0.39 * max(0, y + 0.08) - 0.26 - 0.29 * (a - 2)
    return z + 0.10 * sin(3 * x + 1.4 * y) + 0.061 * sin(5.7 * y + 0.6 * x)


for s in [-1, 1]:
    v = []
    faces = []
    for j in range(24):
        y = front + (end - front) * j / 23
        for i in range(10):
            x = s * (1.87 + 0.284 * i)
            z = shelf(x, y)
            if j in (0, 23) or i == 9:
                z -= 0.68
            v.append((x, y, z + u(-0.038, 0.038)))
            k = len(v) - 1
            if i * j:
                f = (k - 11, k - 10, k, k - 1)
                faces.append(f if s > 0 else f[::-1])
    mesh("Shelf", silt, v, faces, (0.75, 0.78, 0.8))


def boulder(name, p, r, d, h, n=8, small=False):
    x, y, z = p
    angle = u(0, tau)
    lean = u(-0.29, 0.29)
    base = [
        (u(0.73, 1.15) * cos(angle + tau * i / n), u(0.76, 1.14) * sin(angle + tau * i / n))
        for i in range(n)
    ]
    v = []
    for t, m in (
        [(-0.46, 0.88), (0.44, 0.67)]
        if small
        else [(-0.92, 0.82), (0.07, 1), (0.63, 0.81), (0.91, 0.42)]
    ):
        for a, b in base:
            v.append(
                (
                    x + r * (a * m + lean * t + u(-0.08, 0.08)),
                    y + d * (b * m + u(-0.093, 0.093)),
                    z + h * (t + lean * b + u(-0.119, 0.12)),
                )
            )
    shade = u(0.33, 0.68) if not small else u(0.38, 1.03)
    tint = (shade, shade * u(0.85, 1.12), shade * u(0.76, 1.08))

    def bio(i, q):
        return rocktone(q, tint, 0.35 + 0.24 * i / len(v), 0.49 + 0.63 * i / len(v))

    mesh(name, ash, v, bridge(n, len(v) // n), bio if not small else tint)


for side in [-1, 1]:
    for i in range(18):
        y = u(front + 0.25, 1.89)
        x = side * u(2.35, 3.92)
        r = min(u(0.26, 0.81), abs(x) - 1.93)
        boulder("Reef", (x, y, shelf(x, y) - 0.052), r, r * u(0.77, 1.35), r * u(0.75, 1.57))
    for i in range(11):
        y = u(front + 0.14, 2.16)
        x = side * u(1.65, 2.04)
        if abs(y) < 0.53 or y > 1.45:
            continue
        r = u(0.11, 0.32)
        boulder("Rubble", (x, y, level(y) + r * 0.13), r, r * 0.85, r * 1.15, 7)

drifts = []


# Sand fans out from the joint, with the steep back of the bank embedded
# in the next riser. Shorter streaks collect in the sunken flagstones.
def drift(x, y, z, w, d, h, bank, n=13):
    v = []
    rim = [(cos(i * tau / n) * u(0.77, 1.16), sin(i * tau / n) * u(0.74, 1.21)) for i in range(n)]
    for r, q in [(1, -0.066), (0.76, h * 0.18), (0.43, h * 0.77), (0.18, h)]:
        for a, b in rim:
            dy = b * d * r * (0.52 if bank and b > 0 else 1)
            height = q + u(-0.007, 0.007) + 0.014 * a * r
            if bank and z > 0:
                # Tuck the skirt into the broken tread before its downhill edge.
                height -= 0.16 * clamp((-dy - 0.15) / 0.17) ** 2 + 0.09 * clamp((r - 0.76) / 0.24)
                dy = max(dy, -0.315)
            v.append((x + a * w * r + dy * (0.47 if x < 0 else -0.53), y + dy, z + height))
    drifts.append(
        mesh(
            "Sand drift",
            silt,
            v,
            bridge(n, 4),
            lambda i, p: Vector((0.71, 0.73, 0.68)) * (0.48 + 0.18 * (i // n)),
        )
    )


for j, x, w, d, h in [
    (5, -1.24, 0.99, 0.88, 0.094),
    (5, 1.42, 0.73, 0.71, 0.044),
    (6, 1.45, 0.92, 0.392, 0.083),
    (6, -1.39, 0.59, 0.37, 0.038),
    (7, 1.51, 0.86, 0.427, 0.061),
    (8, -1.36, 0.91, 0.43, 0.079),
    (9, -1.37, 0.69, 0.39, 0.052),
    (10, 0.92, 0.61, 0.35, 0.033),
]:
    drift(x, rows[j + 1] - 0.053, level(rows[j] + 0.01), w, d, h, True)
for x, y, w, d, h in [
    (-1.42, -0.58, 0.57, 0.91, 0.054),
    (-1.38, -1.67, 0.73, 0.65, 0.064),
    (-0.85, -2.07, 0.78, 0.34, 0.037),
    (0.99, -0.89, 0.81, 0.25, 0.036),
    (1.38, -2.67, 0.69, 1.17, 0.08),
    (0.98, -3.46, 0.93, 0.44, 0.045),
    (-1.28, -3.84, 0.87, 0.64, 0.036),
]:
    drift(x, y, 0, w, d, h, False)


# Project holdfasts and individual stones onto the actual built surfaces.
def make_tree(objects):
    v = []
    f = []
    for ob in objects:
        k = len(v)
        v.extend(a.co.copy() for a in ob.data.vertices)
        f.extend([k + i for i in poly.vertices] for poly in ob.data.polygons)
    return BVHTree.FromPolygons(v, f)


# One top-down height field for the fringe of loose grains on the stone.
# 5 x 40 m chart. Two linear channels retain millimetre precision on the climb.
def bake_deposits():
    import numpy as np
    from materials import png

    bed = make_tree(drifts)
    pixels = np.zeros((2048, 256, 3), dtype=np.float32)
    for j in range(2048):
        for i in range(256):
            pt = bed.ray_cast(((i + 0.5) / 51.2 - 2.5, 30 - (j + 0.5) / 51.2, 12), (0, 0, -1), 14)[
                0
            ]
            if pt:
                high, low = divmod(round((pt.z + 0.5) * 25 * 255), 255)
                pixels[j, i] = ((high + 0.25) / 255, (low + 0.25) / 255, 1)
    png(dest / "deposits.png", pixels)


support = make_tree(parts)


def hit(x, y):
    if abs(x) < 1.93 and (abs(y) < 0.48 or y > 1.48) and abs(x) > 1.06:
        return None
    p, n, _, _ = support.ray_cast((x, y, 3), (0, 0, -1), 5)
    return p if n and n.z > 0.48 else None


layer("05 | Gravel")
for i in range(41):
    x = rng.choice([-1, 1]) * u(0.76, 1.971)
    y = u(-3.99, 2.21)
    for j in range(7):
        p = hit(x + rng.gauss(0, 0.134), y + rng.gauss(0, 0.085))
        if p is None:
            continue
        r = u(0.028, 0.081) if j < 2 else u(0.012, 0.037)
        boulder("Shingle", p, r, 0.71 * r, 0.61 * r, 5, True)

layer("06 | Red algae and eelgrass")
vegetation = group


def garden(p, size, red, fern, segments=5):
    mat = weed if fern else grass
    count = rng.randint(5, 8) if fern else rng.randint(8, 13)
    v = []
    f = []
    uv = []
    colors = []
    tone = Vector(
        rng.choice([(0.68, 0.085, 0.028), (0.48, 0.036, 0.019), (0.68, 0.15, 0.044)])
        if red
        else rng.choice([(0.21, 0.33, 0.045), (0.071, 0.241, 0.089), (0.33, 0.306, 0.026)])
    )
    for j in range(count):
        a = u(0, tau)
        rot = u(0, tau)
        pitch = u(0.21, 0.97)
        root = p + Vector((u(-0.029, 0.029), u(-0.029, 0.029), -0.022))
        h = size * u(0.51, 1.31)
        w = h * (u(0.102, 0.18) if fern else u(0.023, 0.059))
        sway = u(0.14, 0.47)
        twist = u(-2, 2)
        if p.y < -1.85 and p.x < 0:
            # Keep the nearby fronds from crossing the whole lower frame.
            sway *= 0.54
            if fern:
                w *= 1.21
            else:
                w *= 1.12
                twist *= 0.71
        for k in range(segments + 1):
            t = k / segments
            spread = h * (pitch * t**1.25 + 0.061 * sin(6.4 * t + 0.3 * a))
            q = root + Vector(
                (spread * cos(a) + h * sway * t * t, spread * sin(a), h * (t - 0.41 * pitch * t**3))
            )
            width = (
                w
                if fern
                else w * (0.2 + 0.8 * sin(pi * (t * 0.91 + 0.08)) ** 0.7) * (1 - 0.89 * t**6)
            )
            cross = Vector((cos(rot + twist * t), sin(rot + twist * t), -0.11)) * width
            for i in [-1, 1]:
                v.append(q + i * cross)
                uv.append(((1 + i) * 0.499, 0.007 + 0.986 * t))
                colors.append(
                    tone * (0.38 + 0.73 * t) * u(0.81, 1.13) * (1 + 0.22 * i if not fern else 1)
                )
            if k:
                m = len(v)
                f.append((m - 4, m - 3, m - 1, m - 2))
    bind(mesh("Dulse" if red else "Wrack", mat, v, f, lambda i, p: colors[i], uv), segments)


for side in [-1, 1]:
    for i in range(19):
        x = side * u(1.52, 2.84)
        y = u(-3.58, 2.27)
        p = hit(x, y)
        if p is not None:
            garden(p, u(0.23, 0.59) if abs(x) > 1.9 else u(0.116, 0.29), u(0, 1) < 0.31, i % 3 != 0)
# Keep one warm foreground cluster on the left and a lower echo on the right.
for x, y, h in [
    (-0.91, -2.29, 0.58),
    (-0.97, -2.54, 0.50),
    (-0.74, -2.62, 0.32),
    (1.19, -2.15, 0.42),
    (1.31, -2.4, 0.26),
    (-1.4, 0.96, 0.35),
    (1.4, 0.52, 0.23),
]:
    p = hit(x, y)
    if p is not None:
        garden(p, h, True, True)

for x, y, h in [
    (-1.33, -0.76, 0.22),
    (-1.58, -0.82, 0.29),
    (-1.21, 0.74, 0.28),
    (-1.42, 1.31, 0.16),
    (1.37, -0.69, 0.31),
    (0.95, -2.62, 0.23),
    (1.48, 0.69, 0.23),
    (1.21, 1.33, 0.29),
]:
    p = hit(x, y)
    if p is not None:
        garden(p, h, False, False)

# Stranded valves with radiating ribs. A single open fan rests on the substrate.
layer("07 | Shell fragments")


def valve(p, n, r):
    a = u(0, tau)
    t = Vector((cos(a), sin(a), 0))
    t = (t - n * t.dot(n)).normalized()
    b = n.cross(t)
    v = [p - n * 0.002]
    f = []
    for i in range(15):
        theta = (i / 14 - 0.5) * 1.77
        ray = t * cos(theta) + b * sin(theta)
        z = (0.26 if i % 2 else 0.191) * cos(theta)
        v.extend([p + r * (ray * 0.58 + n * z), p + r * (ray * u(0.89, 1.08) - n * 0.056)])
        if i:
            k = len(v) - 1
            f.extend([(0, k - 3, k - 1), (k - 3, k - 2, k, k - 1)])
    tone = rng.choice([(0.94, 0.77, 0.54), (0.62, 0.35, 0.184), (0.89, 0.82, 0.74)])
    mesh(
        "Valve",
        grass,
        v,
        f,
        lambda i, p: Vector(tone) * (0.57 if i % 4 in (0, 1) else 0.96),
        smooth=False,
    )


for x, y in [
    (-1.04, 0.20),
    (-1.48, 0.67),
    (1.28, 0.84),
    (-0.67, -1.93),
    (0.94, -0.558),
    (0.55, -0.526),
    (-2.36, 1.08),
    (-2.25, -0.02),
    (2.38, 0.91),
    (-1.18, -0.58),
    (0.84, -3.49),
    (-0.92, -0.83),
]:
    p, n, _, _ = support.ray_cast((x, y, 3), (0, 0, -1), 5)
    if p and n.z > 0.83:
        valve(p, n, u(0.034, 0.071))
group = vegetation
for x, y, h in [
    (-0.79, -2.11, 0.43),
    (-0.86, -2.38, 0.51),
    (1.02, -2.53, 0.33),
    (-1.59, 0.68, 0.37),
    (1.71, 0.71, 0.27),
    (-2.33, 0.58, 0.45),
    (2.26, 0.18, 0.32),
]:
    p = hit(x, y)
    if p is not None:
        garden(p, h, x < 0, False)

# Grow colonies around the loose outer stones. Keep the central walking
# line and the two lantern footings clear. Short leaves need fewer bends.
for x, y, size in [
    (-1.46, -2.04, 0.56),
    (0.93, -2.42, 0.39),
    (-1.26, -0.86, 0.34),
    (1.62, -0.81, 0.52),
    (-1.39, 0.78, 0.39),
    (1.39, 1.16, 0.36),
    (-2.17, -0.52, 0.72),
    (2.32, 0.63, 0.57),
    (-2.45, 1.24, 0.63),
    (2.06, -1.97, 0.68),
    (-1.97, -2.93, 0.65),
    (1.12, -3.22, 0.38),
]:
    for j in range(3):
        p = hit(x + u(-0.174, 0.174), y + u(-0.19, 0.19))
        if p is None:
            continue
        height = size * u(0.63, 1.14)
        garden(
            p, height, (x < 0 and y < -1.6) or (x > 0 and j == 2), j != 1, 4 if height > 0.41 else 3
        )
print("Foreground vegetation clumps", len(group.objects))


# The rest of the causeway shares one set of materials with the foreground.
# Preserve the foreground seed when editing a flight.
def paving_rows():
    for i in range(6):
        yield -9 + i * 0.775, -9 + (i + 1) * 0.775, 0
    for i, a in enumerate(steps[5:], 6):
        b = steps[i] if i < len(steps) else temple
        n = max(1, round((b - a) / 0.76))
        for j in range(n):
            yield a + (b - a) * j / n, a + (b - a) * (j + 1) / n, i


# Keep both exposed flanks, the split corners and an irregular bevel.
# The underside is permanently inside the foundation.
def block(name, x0, x1, a, b, z, h, dip=0, tilt=0, wall=False):
    w = x1 - x0
    d = b - a
    cx = (x1 + x0) * 0.5
    cy = (a + b) * 0.5
    r = min(0.136, w * 0.31, d * 0.34)
    l, t, k, s = [u(0.025, r) for _ in range(4)]
    rim = [
        (x0 + l, a),
        (x1 - t, a),
        (x1, a + t),
        (x1, b - k),
        (x1 - k, b),
        (x0 + s, b),
        (x0, b - s),
        (x0, a + l),
    ]
    bite = 0
    if not wall and u(0, 1) < 0.48:
        bite = u(0.026, 0.10)
        m = u(0.26, 0.73)
        rim[1:1] = [
            (x0 + l + (w - l - t) * (m + dx), a + v * bite)
            for dx, v in [(-0.145, 0), (0, 1), (0.111, 0)]
        ]
    n = len(rim)
    rake = u(-0.057, 0.052)

    def top(x, y):
        return (
            z
            - dip
            + tilt * (x - cx)
            + rake * (y - cy)
            - (0.014 if not wall else 0) * exp(-x * x / 0.51)
        )

    cuts = [u(0.013, 0.044) for p in rim]
    v = []
    for j in range(3):
        for i, (x, y) in enumerate(rim):
            bevel = cuts[i]
            inset = (0.012, 0, bevel)[j]
            X = x + 2 * inset * (cx - x) / w + u(-0.005, 0.005)
            Y = y + 2 * inset * (cy - y) / d + u(-0.006, 0.006)
            Z = top(X, Y) + (-h, -bevel * 1.18, 0)[j] + u(-0.006, 0.006)
            if i == 2:
                Z -= 0.65 * bite
            v.append((X, Y, Z))
    f = bridge(n, 3, False) + stone_top(v, n, (cx, cy, top(cx, cy)))
    value = u(0.39, 0.63) if wall else u(0.55, 0.87)
    base = (value * 0.97, value, value * 0.96)

    def patina(i, p):
        edge = clamp(abs(p.x) - 0.49)
        return rocktone(
            p, base, 0.15 + 0.54 * edge + (0.13 if wall else 0), (0.28, 0.77, 1, 1)[i // n]
        )

    ob = mesh(name, ash, v, f, patina)
    for edge in ob.data.edges:
        i, j = edge.vertices
        if i // n != j // n and max(i, j) < 3 * n and not (bite and i % n == 2):
            edge.use_edge_sharp = True


upper = list(paving_rows())
assert sorted({j for a, b, j in upper if j}) == list(range(6, 51))
layer("08 | Upper flights and landings")
for a, b, j in upper:
    y = (a + b) * 0.5
    z = level(y)
    # Joint spacing shifts between courses. A broad centre stone opens
    # the crossing under each gate, narrower repairs run up the open flights.
    gap = 3 if b - a > 0.6 or j % 5 in (2, 4) else 4
    edges = (
        [-1.772] + [-1.772 + 3.544 * i / gap + u(-0.206, 0.206) for i in range(1, gap)] + [1.772]
    )
    for col, (lo, hi) in enumerate(zip(edges, edges[1:])):
        mid = (lo + hi) * 0.5
        base = occupied(mid, y, (hi - lo) * 0.4) or (
            abs(mid) > 1 and occupied(1.67 if mid > 0 else -1.67, y, 0.26)
        )
        # Two settled stretches below gates 2 and 3, with isolated fractures elsewhere.
        slump = exp(-(((y - 7.08) / 0.96) ** 2)) * clamp(0.6 - mid) + exp(
            -(((y - 16.8) / 1.37) ** 2)
        ) * clamp(0.76 + mid)
        split = not base and u(0, 1) < 0.082 + 0.36 * slump
        args = (lo + 0.005, hi - 0.005, a + 0.004, b - 0.003, z + u(-0.009, 0.009), 0.43)
        if split:
            fracture(
                *args,
                u(0.33, 0.67),
                u(0.32, 0.68),
                rng.choice([-1, 1]) * u(0.039, 0.081),
                round(a * 1000) + col,
            )
        else:
            depth = 0 if base else u(0, 0.024) + slump * 0.071
            tilt = u(-0.025, 0.025) if base else u(-0.072, 0.079) + slump * 0.068
            block(f"Course {j:02}", *args, depth, tilt)

layer("09 | Retaining courses and core")
for a, b, j in upper:
    z = level((a + b) / 2)
    # Recessed dark bedding closes the deep cracks, including on the uphill side.
    v = [(x, y, z - 0.38) for y in (a, b) for x in (-1.83, 1.83)]
    v.extend([(x, a, z - 0.59) for x in (-1.83, 1.83)])
    mesh("Bedding", ash, v, [(0, 1, 3, 2), (4, 5, 1, 0)], (0.05, 0.053, 0.041), smooth=False)
    for side in (-1, 1):
        lo, hi = sorted((side * 1.762, side * u(2.07, 2.208)))
        cap = z + (0.013 if occupied(1.88 * side, (a + b) / 2, 0.17) else u(0.037, 0.145))
        block("Upper coping", lo, hi, a, b, cap, 0.53, wall=True)
for side in (-1, 1):
    for start, limit in [(-9, front), (end, temple)]:
        a = start
        while a < limit:
            b = a + u(0.54, 1.06)
            if b > limit - 0.32:
                b = limit
            lo, hi = sorted((side * 1.78, side * u(2.13, 2.3)))
            block("Lower course", lo, hi, a, b, level(b - 0.001) - 0.283, 1.12, wall=True)
            a = b


# A continuous bank from the base of the first gate to the sanctuary.
# Smooth the step function only on the seabed, independent from the stone joints.
def bank_z(x, y):
    climb = sum(clamp((y - a + 0.57) / 1.16) for a in steps) * rise
    r = abs(x) - 2
    return (
        climb
        - 0.29
        - 0.186 * r
        - 0.41 * max(0, r - 1.18)
        + 0.16 * sin(1.45 * y + 0.7 * x)
        + 0.09 * sin(3.17 * x - 0.97 * y)
        + 0.05 * sin(x * 6.1 + y * 2.39)
    )


layer("10 | Outer banks and rock falls")
for side in (-1, 1):
    v = []
    f = []
    columns = [1.85, 2.23, 2.56, 3.03, 3.59, 4.22, 4.97, 5.81, 6.65]
    n = len(columns)
    for j in range(76):
        y = 1.77 + (temple + 0.41 - 1.77) * j / 75
        for i, r in enumerate(columns):
            x = side * r
            z = bank_z(x, y) + u(-0.052, 0.052)
            if j in (0, 75) or i == n - 1:
                z -= 1.38
            v.append((x, y, z))
            k = len(v) - 1
            if i * j:
                face = (k - n - 1, k - n, k, k - 1)
                f.append(face if side > 0 else face[::-1])
    mesh(
        "Sand apron",
        silt,
        v,
        f,
        lambda i, p: Vector((0.57, 0.66, 0.61)) * (0.84 + 0.23 * field(p, 3)),
    )
    for i in range(55):
        y = u(2.36, temple - 0.35)
        if 2.65 < y < 5.41:
            continue  # keep the path to the fallen lamp open
        x = side * u(2.45, 5.27)
        r = min(abs(x) - 1.96, u(0.45, 1.56))
        h = r * u(0.81, 1.87)
        boulder("Outcrop", (x, y, bank_z(x, y) - 0.07), r, r * u(0.8, 1.44), h, 7)
    for i in range(50):
        y = u(2.38, temple - 0.2)
        x = side * u(1.57, 2.42)
        if occupied(x, y, 0.26):
            continue
        r = u(0.115, 0.446)
        z = level(y) - 0.053 if abs(x) < 2.10 else bank_z(x, y)
        boulder("Spall", (x, y, z), r, r * 0.88, r * u(0.86, 1.52), 6)
layer("11 | Sediment")
for a, b, j in upper:
    side = -1 if sin(0.88 * a + 0.37) + u(-0.42, 0.42) < 0 else 1
    x = side * u(1.14, 1.59)
    if occupied(x, b - 0.10, 0.13) or u(0, 1) < 0.21:
        continue
    drift(
        x,
        b - 0.07,
        level((a + b) / 2),
        u(0.43, 1.05),
        min(0.52, b - a) * 0.94,
        u(0.034, 0.101),
        True,
        n=9,
    )
bake_deposits()
support = make_tree([ob for ob in parts if ob.data.materials[0] in (ash, silt)])


def seat(x, y, margin):
    if occupied(x, y, margin) or (abs(x) > 1.98 and 3.17 < y < 4.93):
        return None
    p, n, _, _ = support.ray_cast((x, y, 12), (0, 0, -1), 16)
    return p if n and n.z > 0.46 and p.z > level(y) - 1.21 else None


layer("12 | Shingle and shells")
for i in range(46):
    y = u(2.5, temple - 0.36)
    x = rng.choice([-1, 1]) * u(0.86, 1.84)
    for j in range(4):
        xx = x + u(-0.14, 0.14)
        yy = y + u(-0.104, 0.104)
        p = seat(xx, yy, 0.064)
        if p is None:
            continue
        r = u(0.019, 0.077)
        if j == 0 and i % 3 == 0:
            normal = support.ray_cast((xx, yy, 12), (0, 0, -1), 16)[1]
            valve(p, normal, 0.047)
        else:
            boulder("Shingle", p, r, r * 0.68, r * 0.71, 5, True)

layer("13 | Upper gardens")
for side in (-1, 1):
    for j in range(39):
        y = 2.61 + j * 0.657 + u(-0.3, 0.3)
        # Two sheltered beds, with a clear stretch at each gate.
        x = side * u(1.34, 2.76)
        red = (side > 0 and 6.4 < y < 9.5) or (side < 0 and 15 < y < 17.6) or y > 24 and j % 3 == 1
        for i in range(3):
            xx = x + u(-0.23, 0.23)
            yy = y + u(-0.2, 0.2)
            p = seat(xx, yy, 0.14)
            if p is None:
                continue
            height = u(0.41, 0.964) if abs(xx) > 2.12 else u(0.18, 0.49)
            garden(p, height, red and i != 1, i != 2, 4 if height > 0.52 else 3)

# Elongated trails of broken gravel along the edge of the deposits.
# Exclude the walk line and the lantern pads, and seat each chip by raycast.
layer("14 | Wash lines")
for x, y in [
    (-0.45, -2.24),
    (-0.69, -2.14),
    (-0.96, -1.97),
    (0.68, -1.04),
    (-0.76, 0.15),
    (1.02, 0.58),
    (-0.91, 1.33),
    (-0.93, 6.71),
    (0.88, 7.95),
    (-1.21, 12.39),
    (0.74, 16.24),
    (-0.78, 18.11),
    (1.2, 20.5),
    (-1.1, 23.68),
    (0.81, 25.81),
]:
    for i in range(9):
        xx = x + rng.gauss(0, 0.124)
        yy = y - 0.19 * (xx - x) + rng.gauss(0, 0.044)
        p = seat(xx, yy, 0.04)
        if p is None:
            continue
        r = u(0.026, 0.061) if i < 2 else u(0.009, 0.026)
        boulder("Grit", p, r, r * u(0.63, 0.98), r * u(0.31, 0.64), 5, True)

# Short range contact shading stored in existing colour channels, no light direction.
for ob in parts:
    mat = ob.data.materials[0]
    if mat not in (ash, silt):
        continue
    attr = ob.data.color_attributes["Patina"]
    for vert in ob.data.vertices:
        n = vert.normal
        occ = weight = 0
        for i in range(14):
            z = (i + 0.5) / 7 - 1
            ray = Vector((cos(i * 2.4) * (1 - z * z) ** 0.5, sin(i * 2.4) * (1 - z * z) ** 0.5, z))
            w = ray.dot(n)
            if w <= 0:
                continue
            weight += w
            d = support.ray_cast(vert.co + n * 0.004, ray, 0.29)[3]
            if d != None:
                occ += w * (1 - d / 0.29)
        c = attr.data[vert.index]
        c.color = (*(Vector(c.color[:3]) * (1 - 0.87 * occ / max(weight, 0.01))), 1)
for g in sc.collection.children:
    print(g.name, sum(len(p.vertices) - 2 for ob in g.objects for p in ob.data.polygons))
for img in bpy.data.images:
    if img.source == "FILE":
        img.pack()
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.wm.save_as_mainfile(filepath=str(root / "steps.blend"), compress=True)
for mat in (ash, silt, weed, grass):
    nodes = mat.node_tree.nodes
    if mat in albedo:
        mat.node_tree.links.new(albedo[mat], nodes["Principled BSDF"].inputs["Base Color"])
    else:
        # The colour attribute is already applied in the GLB.
        socket = nodes["Principled BSDF"].inputs["Base Color"]
        mat.node_tree.links.remove(socket.links[0])
        socket.default_value = (1, 1, 1, 1)
    batch = [o for o in sc.objects if o.data.materials[0] == mat]
    for o in batch:
        o.select_set(True)
    bpy.context.view_layer.objects.active = batch[0]
    bpy.ops.object.join()
    batch[0].name = mat.name
    bpy.ops.object.select_all(action="DESELECT")
bpy.ops.export_scene.gltf(
    filepath=str(dest / "steps.glb"),
    export_format="GLB",
    export_vertex_color="ACTIVE",
    export_attributes=True,
    export_animations=False,
)
