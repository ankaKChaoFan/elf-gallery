"""Tileable stone, light sand and pinnate marine fronds. Blender's NumPy."""

import sys, struct, zlib
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "torii"))
from surfaces import fields, clip, mix, normals, png


def algae(path):
    # Trace tapering veins into a cutout, then wrap it over curved strips in 3D.
    h, w = 512, 256
    y, x = np.indices((h, w), dtype=np.float32)
    x = x / w
    y = 1 - y / h
    rng = np.random.default_rng(241)

    def stem(t):
        return 0.49 + 0.032 * np.sin(13 * t) + 0.055 * t

    shape = np.abs(x - stem(y)) < (0.022 - 0.015 * y)
    veins = np.zeros_like(y)
    for i in range(39):
        level = 0.085 + i * 0.022
        ht = rng.uniform(0.06, 0.175) * (1 - level**5)
        width = rng.uniform(0.26, 0.43) * (1 - level**3)
        t = clip((x - stem(level)) * (-1) ** i / width)
        d = y - (level + ht * t**1.44 + 0.012 * np.sin(t * 7 + i) * t)
        thick = rng.uniform(0.008, 0.021) * clip(np.sin(t * np.pi)) ** 0.64 + 0.004 * (1 - t)
        mask = (t > 0) & (t < 1) & (abs(d) < thick)
        shape |= mask
        veins += mask * (0.28 * (1 - abs(d) / np.maximum(thick, 0.001)) + 0.25 * t)
    tone = (
        0.48
        + 0.24 * y
        + 0.22 * (abs(x - stem(y)) < 0.007)
        + 0.065 * rng.standard_normal(y.shape)
        + veins
    )
    rgba = np.concatenate([tone[..., None] * [1, 0.955, 0.81], shape[..., None]], 2)

    def chunk(key, raw):
        return struct.pack("!I", len(raw)) + key + raw + struct.pack("!I", zlib.crc32(key + raw))

    rows = b"".join(b"\0" + row.tobytes() for row in (clip(rgba) * 255).astype("uint8"))
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack("!IIBBBBB", w, h, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows, 7))
        + chunk(b"IEND", b"")
    )


def generate(root):
    x, y, f = fields(768, 854)
    cloud = f(6) * 0.64 + f(13) * 0.45 + f(23) * 0.34 + f(58) * 0.26 + f(133) * 0.17
    sand = f(381) * 0.47 + f(768) * 0.59
    chips = f(176) * 0.68 + f(257) * 0.32 + 0.3 * sand
    knots = clip((f(104) * 0.74 + 0.44 * chips + 0.19 * cloud - 1.44) * 5)
    feldspar = clip((chips - 0.91) * 4)
    vein = f(7) + 0.33 * f(21) + 0.12 * f(54) + 0.061 * chips
    crack = clip(1 - abs(vein) * 19) * clip(0.44 + cloud)
    scale = clip((0.83 * f(10) + 0.49 * f(53) + 0.27 * chips + 0.24 * sand - 1.16) * 4)
    rock = (
        0.646
        + 0.078 * cloud
        + 0.044 * chips
        + 0.054 * sand
        - 0.233 * knots
        + 0.112 * feldspar
        - 0.24 * crack
    )
    tint = rock[..., None] * [1.007, 1.014, 0.973]
    tint = mix(tint, (0.54 + 0.082 * sand)[..., None] * [0.88, 0.83, 0.415], scale * 0.70)
    height = (
        0.225 * cloud
        + 0.083 * chips
        + 0.052 * sand
        - 0.42 * knots
        + 0.057 * feldspar
        - 0.29 * crack
        + 0.069 * scale
    )
    png(root / "ash.png", tint)
    png(root / "ash-n.png", normals(height))
    rough = clip(0.8 + 0.08 * cloud + 0.06 * sand - 0.16 * feldspar)
    png(root / "ash-orm.png", np.stack([np.ones_like(x), rough, np.zeros_like(x)], 2))
    x, y, f = fields(512, 174)
    ripple = np.sin(np.pi * 2 * (y * 6 + x + f(4) * 0.17))
    grit = f(512) * 0.59 + f(236) * 0.39 + f(18) * 0.18
    fleck = clip((abs(grit) - 1.26) * 6)
    png(
        root / "silt.png",
        (0.77 + 0.088 * grit + 0.045 * ripple - 0.15 * fleck)[..., None] * [1.0, 0.91, 0.746],
    )
    png(root / "silt-n.png", normals(0.097 * grit + 0.058 * fleck + 0.76 * ripple))
    algae(root / "feather.png")
