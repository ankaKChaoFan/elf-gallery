"""Periodic material fields for the firebox, sampled by Blender and WebGL."""

import numpy as np
import struct, zlib
from pathlib import Path

root = Path(__file__).resolve().parent
dest = root.parents[1] / "web" / "scenes" / "hearth"


def sat(v):
    return np.clip(v, 0, 1)


def pack(name, r, g, h):
    # Albedo value, fracture mask and two components of tangent-space relief
    a = np.roll(h, 1, 1) - np.roll(h, -1, 1)
    b = np.roll(h, 1, 0) - np.roll(h, -1, 0)
    k = 0.5 / np.sqrt(a * a + b * b + 1)
    arr = (sat(np.stack((r, g, 0.5 + a * k, 0.5 + b * k), 2)) * 255 + 0.5).astype("uint8")
    height, w, _ = arr.shape

    def chunk(tag, s):
        return struct.pack("!I", len(s)) + tag + s + struct.pack("!I", zlib.crc32(tag + s))

    raw = b"".join(b"\0" + row.tobytes() for row in arr)
    (dest / (name + ".png")).write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack("!IIBBBBB", w, height, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw, 6))
        + chunk(b"IEND", b"")
    )


def generate():
    dest.mkdir(exist_ok=True, parents=True)
    rand = np.random.default_rng(6743)
    n = 1024
    v, u = np.indices((n, n), dtype="f") / n

    def f(nx, ny=None, x=u, y=v):
        ny = ny or nx
        g = rand.standard_normal((ny, nx), dtype="f")
        a, b = x * nx, y * ny
        i, j = np.floor(a).astype("i"), np.floor(b).astype("i")
        a -= i
        b -= j
        a = a * a * (3 - 2 * a)
        b = b * b * (3 - 2 * b)
        return (1 - b) * ((1 - a) * g[j % ny, i % nx] + a * g[j % ny, (i + 1) % nx]) + b * (
            (1 - a) * g[(j + 1) % ny, i % nx] + a * g[(j + 1) % ny, (i + 1) % nx]
        )

    def fracture(nx, ny, x, y):
        s, t = x * nx, y * ny
        i, j = np.floor(s).astype("i"), np.floor(t).astype("i")
        a, b, c = rand.random((3, ny, nx), dtype="f")
        first = np.full_like(u, 20)
        second = first.copy()
        val = np.zeros_like(u)
        for dx in [-1, 0, 1]:
            for dy in [-1, 0, 1]:
                m, l = i + dx, j + dy
                p = abs(s - m - 0.15 - 0.7 * a[l % ny, m % nx])
                q = abs(t - l - 0.15 - 0.7 * b[l % ny, m % nx])
                d = np.maximum(p, q) + 0.26 * np.minimum(p, q)
                val = np.where(first > d, c[l % ny, m % nx], val)
                second = np.minimum(second, np.maximum(first, d))
                first = np.minimum(first, d)
        return second - first, val

    grit = 0.5 * f(1000) + 0.35 * f(526) + 0.2 * f(223)
    cloud = 0.55 * f(6) + 0.34 * f(16) + 0.25 * f(38) + 0.19 * f(86) + 0.14 * f(177)
    warp = v + 0.009 * f(4, 7) + 0.002 * f(18, 26) + 0.00085 * f(80) + 0.0006 * grit
    cross = u + 0.008 * f(8, 7) + 0.003 * f(21) + 0.0013 * f(67) + 0.00085 * f(194)
    fibre = 0.5 * f(19, 342, u, warp) + 0.32 * f(53, 730, u, warp) + 0.23 * f(7, 154, u, warp)
    d, cell = fracture(17, 30, cross, warp)
    e, small = fracture(42, 55, cross, warp)
    recess = sat(1 - d * 5.0) ** 2
    smallcut = sat(1 - e * 9.0) * sat(0.68 + 0.48 * cloud)
    seam = sat((f(9, 85, u, warp) + 0.31 * fibre + 0.1 * grit - 1.12) * 3.0)
    crack = sat(1.0 - d * 11.0 + 0.14 * grit)
    chip = sat((f(134) + 0.35 * f(310) + 0.23 * fibre - 1.24) * 2)
    level = (
        0.52
        + 0.16 * cloud
        + 0.24 * (cell - 0.5)
        + 0.13 * (small - 0.5)
        + 0.092 * fibre
        + 0.1 * grit
        - 0.4 * recess
        - 0.26 * smallcut
        - 0.36 * seam
        - 0.18 * chip
    )
    h = (
        2.6 * cell
        + 0.59 * small
        + 1.6 * cloud
        - 5.8 * recess
        - 1.3 * smallcut
        - 1.35 * seam
        + 0.36 * fibre
        + 0.24 * grit
        - 0.55 * chip
    )
    pack("bark", level, sat(0.93 * crack + 0.47 * recess + 0.31 * seam + 0.32 * smallcut), h)
    print("bark", flush=True)
    # Irregular end grain with summer growth, radial checks and saw marks.
    x, y = (u - 0.5) * 2, (v - 0.5) * 2
    angle = np.arctan2(y, x)
    r = np.hypot(x + 0.095, y - 0.04)
    w = r + 0.015 * cloud + 0.004 * f(60) + 0.0015 * grit
    ring = w * 31 + 0.29 * np.sin(w * 34) + 0.18 * f(6) + 0.19 * np.sin(w * 12)
    late = sat((np.sin(ring * 6.283) - 0.31) * 1.65)
    split = np.zeros_like(r)
    for a, length, width in [
        (1.05, 0.95, 0.04),
        (-1.82, 0.86, 0.021),
        (0.05, 0.53, 0.014),
        (2.98, 0.77, 0.017),
        (-0.85, 0.72, 0.012),
        (2.02, 0.39, 0.014),
    ] + [
        (rand.uniform(-3, 3), rand.uniform(0.1, 0.63), rand.uniform(0.003, 0.01)) for i in range(19)
    ]:
        along = np.cos(a) * x + np.sin(a) * y
        offset = np.sin(a) * x - np.cos(a) * y
        spread = width * sat((along - 1 + length) / length) ** 0.7
        split = np.maximum(
            split,
            sat(
                (
                    spread
                    - abs(offset + 0.009 * cloud + 0.002 * grit + 0.014 * np.sin(along * 12 + a))
                )
                * 410
            )
            * sat((along - 1 + length) * 60),
        )
    rays = np.sin(angle * 255 + 0.58 * grit + 0.46 * cloud)
    saw = f(17, 480, u, v + 0.13 * u)
    tone = (
        0.61
        + 0.055 * cloud
        - 0.147 * late
        + 0.045 * saw
        + 0.025 * rays
        + 0.079 * grit
        - 0.61 * split
    )
    pack("end", tone, split, 0.16 * saw + 0.14 * grit - 0.29 * late - 3.4 * split + 0.28 * cloud)
    p = 0.55 * f(5) + 0.36 * f(12) + 0.28 * f(29) + 0.2 * f(71) + 0.16 * f(167) + 0.1 * grit
    pit = sat((f(120) + 0.39 * f(360) + 0.21 * grit - 1.07) * 2.0)
    pack(
        "stone",
        0.5 + 0.14 * p + 0.07 * cloud + 0.11 * grit - 0.25 * pit,
        sat(0.5 + 0.26 * cloud + 0.08 * grit),
        2.4 * p + 0.41 * grit + 0.43 * f(280) - 0.78 * pit,
    )
    return h
