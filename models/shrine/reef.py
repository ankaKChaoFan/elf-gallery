"""The inhabited parts of the reef, in the same metre frame as layout.py."""

from math import pi, sin, cos, tau
from random import Random
from mathutils import Matrix, Vector
from approach import lamps, level


def populate(start, box, loft, pillar, roof, outcrop, shape, paint):
    u = Random(511).uniform
    granite = paint("Salt granite", (0.44, 0.41, 0.325))
    tile = paint("Verdigris", (0.048, 0.19, 0.153))
    brass = paint("Worn gilt", (0.65, 0.352, 0.086))
    cedar = paint("Cedar", (0.132, 0.051, 0.019))
    red, black, basalt = "Lacquer", "Soot", "Basalt"

    def beam(a, b, r, mat, depth=None):
        p, q = Vector(a), Vector(b)
        delta = q - p
        tr = Matrix.Translation(p) @ delta.to_track_quat("Z", "Y").to_matrix().to_4x4()
        box("Tie", mat, 0, 0, 0, r, depth or r, delta.length, 0, tr)

    crust = paint("Shells", (0.55, 0.49, 0.357))
    drift = Random(265).uniform

    def growth(p, normal, size):
        # Low barnacles and tufts follow a few edges, leaving most stone bare.
        tr = Matrix.Translation(p) @ normal.to_track_quat("Z", "Y").to_matrix().to_4x4()
        for j in range(3):
            r = size * drift(0.35, 1.0)
            x, y = drift(-size, size), drift(-size, size)
            pillar(
                "Crust",
                crust if j % 3 else "Greenstone",
                x,
                y,
                [(-r, r), (0.49 * r, 0.89 * r), (0.84 * r, 0.42 * r)],
                5,
                tr,
            )

    start("07 Wayside lanterns")

    def lantern(x, y, z, s, turn, fallen=False):
        tr = Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Scale(s, 4)
        tr = tr @ Matrix.Rotation(1.84 if fallen else u(-0.026, 0.026), 4, "Y")

        def rings(name, profile, n=12, power=10, chip=0, transform=None):
            # Flared square sections with a different fractured corner on each stone.
            paths = []
            corner = u(0, 6.28) if not chip else (pi / 4 + int(u(0, 4)) * pi / 2)
            for h, r, *lift in profile:
                row = []
                for i in range(n):
                    a = i * tau / n
                    radius = r * (abs(cos(a)) ** power + abs(sin(a)) ** power) ** (-1 / power)
                    wear = chip * max(0, cos(a - corner)) ** 24 * u(0.63, 1.15)
                    radius = radius * (1 - wear) + u(-0.003, 0.003)
                    row.append(
                        (
                            cos(a) * radius,
                            sin(a) * radius,
                            h + (lift or [0])[0] * sin(a * 2) ** 6 + u(-0.003, 0.003),
                        )
                    )
                paths.append(row)
            space = transform if transform is not None else tr
            ob = loft(name, granite, paths, 0, space)
            if name in ("Jewel", "Carved shaft", "Swept canopy"):
                for f in ob.data.polygons[2:]:
                    f.use_smooth = True
            if name in ("Seat", "Swept canopy", "Plinth"):
                for j in range(4 if s > 1 else int(name == "Swept canopy")):
                    k = int(drift(0, n))
                    path = paths[4 if name == "Swept canopy" else 2]
                    p = space @ Vector(path[k])
                    growth(p, Vector((0, 0, 1)), drift(0.013, 0.031))
            return ob

        rings(
            "Plinth",
            [
                (-0.23, 0.347),
                (0.09, 0.343),
                (0.145, 0.298),
                (0.16, 0.259),
                (0.19, 0.26),
                (0.26, 0.16),
            ],
            16,
            12,
            0.16,
        )
        rings(
            "Carved shaft",
            [
                (0.25, 0.17),
                (0.327, 0.162),
                (0.38, 0.126),
                (0.42, 0.131),
                (0.47, 0.105),
                (0.68, 0.091),
                (0.78, 0.122),
                (0.82, 0.148),
                (0.858, 0.135),
                (0.93, 0.226),
            ],
            12,
            4,
            0.08,
        )
        rings(
            "Seat",
            [(0.91, 0.22), (0.96, 0.299), (1.02, 0.30), (1.048, 0.239), (1.096, 0.23)],
            16,
            12,
            0.21,
        )
        for i in (-1, 1):
            for j in (-1, 1):
                box("Stile", granite, 0.187 * i, 0.187 * j, 1.08, 0.075, 0.075, 0.38, 0.007, tr)
        box("Screen", "Soot" if fallen else "Amber", 0, 0, 1.096, 0.344, 0.344, 0.34, 0, tr)
        lid = (
            tr
            if not fallen
            else Matrix.Translation((x - 1.14, y - 0.53, z - 1.86))
            @ Matrix.Rotation(-0.34, 4, "Y")
            @ Matrix.Scale(s, 4)
        )
        rings(
            "Swept canopy",
            [
                (1.426, 0.242),
                (1.476, 0.266, 0.012),
                (1.46, 0.39, 0.067),
                (1.51, 0.428, 0.092),
                (1.555, 0.406, 0.082),
                (1.598, 0.26, 0.02),
                (1.656, 0.152),
                (1.727, 0.102),
            ],
            24,
            13,
            0.33,
            lid,
        )
        rings(
            "Jewel",
            [
                (1.70, 0.112),
                (1.749, 0.111),
                (1.779, 0.064),
                (1.838, 0.104),
                (1.898, 0.092),
                (1.95, 0.044),
                (1.992, 0.006),
            ],
            12,
            2,
            0,
            lid,
        )

    for i, y in enumerate(lamps):
        for sign in (-1, 1):
            if not i and sign < 0:
                continue
            yy = y + 0.39 if not i else min(y, 28.08) + 0.04 * sign
            lantern(
                sign * (1.405 if not i else 1.67),
                yy,
                level(yy),
                1.03 if not i else u(0.82, 0.95),
                u(-0.19, 0.19),
            )
    start("08 Broken path")
    for side in (-1, 1):
        for i in range(10):
            x = side * (2.44 + i * 0.62)
            y = 3.91 + 0.095 * i + side * 0.012 * i * i
            h = 1.012 - 0.13 * i - 0.017 * i * i
            for k in (-1, 1):
                if i > 5 and u(0, 1) < 0.24:
                    continue
                tr = Matrix.Translation((x, y + k * 0.34, h + u(-0.056, 0.024))) @ Matrix.Rotation(
                    u(-0.09, 0.09), 4, "Z"
                )
                box("Broken causeway", granite, 0, 0, -0.56, 0.615, 0.67, 0.56, u(0.022, 0.067), tr)
            if i > 1:
                for k in (-1, 1):
                    outcrop(
                        x, y + k * u(0.62, 1.18), h - 0.36, 0.41, 0.42, u(0.4, 0.92), "Greenstone"
                    )
    # A drowned light with its detached canopy half in the sand.
    lantern(-3.35, 4.07, 1.032, 0.87, 3.08, True)
    for i in range(20):
        x = u(-5.6, -3.18)
        outcrop(x, u(3.28, 3.9), 0.63 + 0.32 * (x + 3.35), 0.16, 0.19, u(0.12, 0.47), basalt)

    start("09 Inner sanctuary")
    z = level(31)

    def block(name, mat, x, y, h, w, d, t, edge=0):
        box(name, mat, x, y, z + h, w, d, t, edge)

    block("Terrace", basalt, 0, 31.37, -2.6, 8.44, 6.16, 2.67, 0.059)
    for i in range(22):
        x = drift(-4.34, 4.34)
        y = drift(33.39, 35.74)
        outcrop(x, y, z - 1.33, drift(0.56, 1.56), drift(0.58, 1.71), drift(1.21, 2.2), basalt)
    block("Timber deck", cedar, 0, 31.36, 0.12, 7.82, 5.83, 0.29, 0.028)
    for j in range(3):
        block("Threshold", granite, 0, 27.85 + 0.236 * j, 0.134 * j - 0.11, 2.39, 0.36, 0.25, 0.018)
    block("Inner hall", black, 0, 31.44, 0.41, 5.89, 3.97, 3.18)
    for side in (-1, 1):
        y = 31.44 + side * 2.05
        for i in range(-2, 3):
            x = i * 1.15
            block("Recess", cedar, x, y, 0.49, 1.11, 0.138, 2.59, 0.014)
            block("Raised panel", red, x, y + 0.076 * side, 0.65, 0.9, 0.042, 0.71, 0.014)
            block("Lattice backing", black, x, y + 0.076 * side, 1.48, 0.91, 0.04, 1.42)
            for k in range(-4, 5):
                block("Koshi", cedar, x + k * 0.104, y + 0.109 * side, 1.46, 0.034, 0.054, 1.48)
            for h in [1.41, 1.86, 2.37, 2.9]:
                block("Rail", red, x, y + 0.112 * side, h, 1.09, 0.068, 0.06)
            if not i:
                for k in (-1, 1):
                    block("Hinge", brass, x + k * 0.31, y + 0.15 * side, 1.22, 0.25, 0.027, 0.065)
                    block(
                        "Door pull",
                        brass,
                        x + k * 0.068,
                        y + 0.154 * side,
                        1.13,
                        0.056,
                        0.055,
                        0.28,
                    )
        # Balustrades surround the gallery and leave the front stair open.
        for axis in [0, 1]:
            span = 3.81 if not axis else 2.76

            def rail(x, h, w, t, m):
                if not axis:
                    block("Rail", m, x, 31.39 + side * 2.77, h, w, 0.083, t)
                else:
                    block("Rail", m, side * 3.77, 31.39 + x, h, 0.083, w, t)

            for k in (-1, 1):
                cut = 1.16 if not axis and side < 0 else 0
                for h in [0.62, 0.83, 1.056]:
                    rail(k * (span + cut) / 2, h, span - cut, 0.074, red if h < 1 else black)
                for j in range(1, 11):
                    a = cut + (span - cut) * j / 10
                    rail(k * a, 0.41, 0.054, 0.655, red)
                for a in [cut, span]:
                    if not a and k < 0:
                        continue
                    rail(k * a, 0.41, 0.132, 0.823, red)
                    rail(k * a, 1.23, 0.15, 0.063, brass)
        for y0 in [29.45, 30.77, 32.08, 33.43]:
            block("Wall post", red, side * 2.97, y0, 0.39, 0.164, 0.17, 2.95)
        for h in [0.58, 1.49, 2.92]:
            block("Side rail", red, side * 3.01, 31.43, h, 0.128, 4.18, 0.154)
        y = 31.39 + side * 2.55
        for x in [-3.23, -1.26, 1.26, 3.23]:
            pillar("Column", red, x, y, [(z + 0.4, 0.147), (z + 3.55, 0.129)], 16)
            for h in [0.46, 2.92]:
                pillar("Shoe", brass, x, y, [(z + h, 0.156), (z + h + 0.097, 0.156)], 12)
            for k in range(3):
                block(
                    "Bracket",
                    cedar if k % 2 else red,
                    x,
                    y,
                    3.02 + 0.174 * k,
                    0.44 + 0.32 * k,
                    0.57 + 0.39 * k,
                    0.163,
                    0.012,
                )
        block("Tie beam", red, 0, y, 2.99, 7.81, 0.282, 0.23, 0.016)
        block("Gilt rim", brass, 0, y + 0.147 * side, 3.1, 7.64, 0.022, 0.032)
        for x in [-2.19, 2.19]:
            yy = y + 0.47 * side
            pillar("Cord", black, x, yy, [(z + 2.39, 0.021), (z + 3.67, 0.021)], 6)
            block("Votive", "Amber", x, yy, 1.84, 0.371, 0.371, 0.62)
            for h in [1.77, 2.43]:
                pillar(
                    "Bronze hood",
                    tile,
                    x,
                    yy,
                    [(z + h, 0.347), (z + h + 0.063, 0.349), (z + h + 0.193, 0.114)],
                    8,
                )
            for dx in [-0.18, 0.18]:
                for dy in [-0.18, 0.18]:
                    block("Vertical frame", black, x + dx, yy + dy, 1.825, 0.036, 0.036, 0.635)

    # Twisted rice-straw rope and five waterlogged tassels at the entrance.
    straw = paint("Old straw", (0.321, 0.204, 0.078))

    def sag(t):
        return z + 2.54 + 0.35 * t * t

    for strand in range(3):
        rope = []
        for i in range(51):
            t = i / 25 - 1
            a = 30 * t + strand * tau / 3
            rope.append(
                [
                    (
                        1.26 * t,
                        28.734 + 0.034 * cos(a) + 0.044 * cos(j * tau / 5),
                        sag(t) + 0.034 * sin(a) + 0.044 * sin(j * tau / 5),
                    )
                    for j in range(5)
                ]
            )
        loft("Straw", straw, rope)
    for j in range(-2, 3):
        t = j * 0.376
        x = t * 1.26
        h = sag(t)
        pillar(
            "Binding",
            straw,
            x,
            28.733,
            [(h - 0.27, 0.073), (h - 0.125, 0.042), (h - 0.063, 0.061), (h, 0.039)],
            9,
        )
        for k in range(6):
            y = 28.73 + drift(-0.044, 0.044)
            beam(
                (x + drift(-0.083, 0.082), y, h - drift(0.287, 0.39)),
                (x, y, h - 0.16),
                0.014,
                straw,
            )
    for j in [-1, 1]:
        for k in [-1, 1]:
            x, y = j * 4.52, 31.39 + k * 3.49
            pillar("Suspension", black, x, y, [(z + 3.71, 0.014), (z + 4.07, 0.014)], 6)
            pillar(
                "Bell",
                tile,
                x,
                y,
                [
                    (z + 3.47, 0.119),
                    (z + 3.508, 0.128),
                    (z + 3.55, 0.084),
                    (z + 3.69, 0.066),
                    (z + 3.74, 0.031),
                ],
                10,
            )
            pillar("Clapper", brass, x, y, [(z + 3.31, 0.014), (z + 3.57, 0.014)], 6)

    # Concentric eave courses curve both along and across the hip.
    def course(h, w, d, rise):
        corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
        path = []
        for j, (a, b) in enumerate(corners):
            c, e = corners[(j + 1) % 4]
            for i in range(16):
                x = a + (c - a) * i / 16
                y = b + (e - b) * i / 16
                path.append((x * w, 31.39 + y * d, z + h + rise * (x * y) ** 4))
        return path

    loft("Purlins", cedar, [course(3.48, 4.47, 3.46, 0.47), course(3.62, 4.73, 3.63, 0.51)])
    profiles = [
        (3.69, 4.84, 3.75, 0.53),
        (3.84, 4.88, 3.79, 0.53),
        (3.95, 4.39, 3.31, 0.44),
        (4.16, 3.85, 2.78, 0.28),
        (4.54, 3.22, 2.15, 0.056),
        (4.79, 2.94, 1.71, 0),
    ]
    loft("Copper hips", tile, [course(*p) for p in profiles])
    # Standing seams break up grazing highlights on the roof.
    for i in range(0, 64, 2):
        if i % 16:
            line = [course(*row)[i] for row in profiles[1:]]
            for a, b in zip(line, line[1:]):
                beam(a, b, 0.052, tile)
    for i in range(64):
        x, y, h = course(3.68, 4.79, 3.71, 0.51)[i]
        beam((x, y, h), (x * 0.68, 31.39 + (y - 31.39) * 0.65, z + 3.47), 0.103, red)
        if i % 16 == 0:
            pts = [course(*p)[i] for p in profiles[1:]]
            for a, b in zip(pts, pts[1:]):
                beam(a, b, 0.134, tile)
            pillar(
                "End fitting",
                brass,
                x,
                y,
                [(h - 0.059, 0.084), (h + 0.28, 0.079), (h + 0.39, 0.012)],
                8,
            )
    # Gable above the lower hips, paired projecting bargeboards and a ridge cap.
    for sign in (-1, 1):
        ends = [(sign * x, 31.39, z + h) for x, h in [(3, 4.68), (3.04, 4.99), (3.26, 6.29)]]
        tri = [(ends[0][0], 31.39 + k * 1.79, z + 4.7) for k in [-1, 1]] + [ends[2]]
        shape("Gable", red, tri, [(0, 1, 2)])
        for k in [-1, 1]:
            beam(tri[(k + 1) // 2], tri[2], 0.162, cedar)
        loft(
            "Upper pitch",
            tile,
            [
                [(x, 31.39 + sign * d, z + h + 0.24 * (x / 3.49) ** 4) for x in (-w, w)]
                + [
                    (w, 31.39 + sign * (d + 0.126), z + h + 0.136),
                    (-w, 31.39 + sign * (d + 0.126), z + h + 0.136),
                ]
                for d, h, w in [(1.96, 4.65, 3.29), (1.22, 5.15, 3.32), (0.04, 6.14, 3.47)]
            ],
        )
    roof("Ridge", tile, 0, 31.39, z + 6.12, 7.1, 0.44, 0.34, 0.33)
    for j in range(-2, 3):
        pillar(
            "Ridge log",
            cedar,
            0,
            0,
            [(-0.64, 0.117), (0.64, 0.117)],
            10,
            Matrix.Translation((1.16 * j, 31.39, z + 6.55)) @ Matrix.Rotation(pi / 2, 4, "X"),
        )

    start("10 Outer channel")
    # A pierced stone spur frames the open sea when looking back down the climb.
    for i in range(15):
        a = pi * i / 14
        x = -4.11 + 4.96 * cos(a)
        y = -10.41 + 0.54 * sin(a * 3)
        h = -1.98 + 7.66 * sin(a)
        r = 1.06 + 0.87 * abs(cos(a))
        outcrop(x, y, h, r, r * 1.46, r * 1.59, basalt if i % 4 else "Greenstone")
    for i in range(35):
        x = u(-11, 11)
        y = u(-19, -8)
        outcrop(
            x, y, -0.49 + min(0, y + 9) * 0.47, u(0.34, 1.29), u(0.73, 2.21), u(0.64, 1.84), basalt
        )
