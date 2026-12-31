"""Generate periodic mineral, roughness and tangent normal fields from a common height field."""

import numpy as np
import struct, zlib


def png(path, data):
    h, w, c = data.shape

    def chunk(key, raw):
        return struct.pack("!I", len(raw)) + key + raw + struct.pack("!I", zlib.crc32(key + raw))

    rows = b"".join(b"\0" + row.tobytes() for row in np.clip(data * 255, 0, 255).astype("uint8"))
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack("!IIBBBBB", w, h, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows, 7))
        + chunk(b"IEND", b"")
    )


def generate(folder, N=1024):
    rng = np.random.default_rng(7392)
    y, x = np.indices((N, N), dtype="float32") / N

    def field(n, xx=x, yy=y):
        grid = rng.standard_normal((n, n), dtype="float32")
        p, q = xx * n, yy * n
        i, j = np.floor(p).astype(int), np.floor(q).astype(int)
        a, b = p - i, q - j
        a = a * a * (3 - 2 * a)
        b = b * b * (3 - 2 * b)
        return (1 - b) * ((1 - a) * grid[j % n, i % n] + a * grid[j % n, (i + 1) % n]) + b * (
            (1 - a) * grid[(j + 1) % n, i % n] + a * grid[(j + 1) % n, (i + 1) % n]
        )

    def cut(z, at, slope):
        return np.clip((z - at) * slope, 0.0, 1.0)

    warp = field(4) * 0.019 + field(17) * 0.0029
    u = x + warp
    v = y + warp * 0.78
    veins = field(6, u, v) * 0.60 + field(15, u, v) * 0.32 + field(42, u, v) * 0.23
    blotch = field(9) * 0.48 + field(21) * 0.29 + field(47) * 0.21 + field(130) * 0.25
    mineral = field(151, u, v) + 0.51 * field(255) + 0.24 * field(640)
    grit = field(415) * 0.55 + field(N) * 0.40
    fleck = cut(mineral + 0.54 * grit, 0.80, 3)
    mica = cut(-mineral + grit * 0.4, 0.90, 2.5)
    pits = cut(field(78, u, v) + 0.38 * mineral + 0.55 * grit, 1.50, 4)
    fissure = (1 - cut(abs(veins + 0.024 * grit), 0.005, 32)) * cut(blotch, -0.3, 1.6)
    height = (
        0.55 * veins
        + 0.49 * blotch
        + 0.115 * mineral
        + 0.085 * grit
        + 0.04 * fleck
        - 0.17 * mica
        - 0.41 * pits
        - 0.27 * fissure
    )
    tone = (
        0.62
        + 0.048 * veins
        + 0.097 * blotch
        + 0.087 * grit
        + 0.14 * fleck
        - 0.28 * mica
        - 0.20 * pits
        - 0.19 * fissure
    )
    rock = tone[:, :, None] * np.array([1.04, 1.0, 0.902])
    rust = cut(veins + blotch * 0.31, 0.19, 1.55)
    rock += rust[:, :, None] * np.array([0.045, 0.003, -0.05])
    png(folder / "granite.png", rock)
    dx = np.roll(height, 1, axis=1) - np.roll(height, -1, axis=1)
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    normal = np.stack([dx, dy, np.full_like(dx, 1.24)], 2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    png(folder / "granite-n.png", 0.5 + 0.5 * normal)
    rough = np.clip(0.76 + 0.09 * blotch + 0.09 * grit - 0.18 * fleck + 0.07 * mica, 0.33, 0.98)
    png(folder / "granite-orm.png", np.stack([np.ones_like(x), rough, np.zeros_like(x)], 2))


def diffuser(path):
    n = 192
    y, x = np.indices((n, n), dtype="float32") * 2 / (n - 1) - 1
    light = np.exp(-1.86 * (x * x + (y - 0.05) ** 2))
    grain = np.random.default_rng(13).normal(1, 0.039, (n, n))
    rgb = np.stack((0.39 + 0.65 * light, 0.141 + 0.666 * light, 0.032 + 0.41 * light), axis=2)
    png(path, rgb * grain[:, :, None])
